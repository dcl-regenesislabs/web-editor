import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ModelRuntime, SettingsManager } from '@earendil-works/pi-coding-agent'
import type { FileEntry } from '@earendil-works/pi-coding-agent'
import { createAssistantMessageEventStream, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai'
import type { FauxResponseFactory, FauxResponseStep, Provider } from '@earendil-works/pi-ai'
import { afterEach, expect, it, vi } from 'vitest'
import type { AssistantServerMessage } from '../../../contract/src/assistant.ts'
import { createAccountPool } from './accounts.ts'
import { createConnection, TURN_PICTURE_CHARS } from './connection.ts'
import { GAME_PRESENTATION_PROMPT } from './game-review.ts'
import { createPiFactory } from './pi.ts'
import type { TurnRecord } from './session-log.ts'
import { ProviderLimited, ToolRefused } from './types.ts'
import type { AssistantAgent, CompactionStep } from './types.ts'

const directories: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true })
})

async function authPath() {
  const directory = await mkdtemp(join(tmpdir(), 'dcl-agent-security-'))
  directories.push(directory)
  return join(directory, '.auth.json')
}

it('creates a browser-only agent with synthetic OAuth credentials without calling a model', async () => {
  const file = await authPath()
  const factory = await createPiFactory(file, undefined, 'sk-ant-oat-synthetic-test-token')
  const providers = await factory.providers()
  const claude = providers.find((provider) => provider.id === 'claude')
  expect(claude?.available).toBe(true)
  expect(providers.find((provider) => provider.id === 'codex')?.available).toBe(false)
  const agent = await factory.create({ provider: 'claude', text: 'Not sent' }, async () => 'unused', () => {})
  await agent.abort()
  agent.dispose()
  const pinned = await createPiFactory(file, claude?.defaultModel)
  const models = await pinned.providers()
  expect(models.find((provider) => provider.id === 'claude')?.models).toEqual([claude?.defaultModel])
  expect(models.find((provider) => provider.id === 'codex')?.models).toEqual([])
})

it('fails closed when the configured model is unknown', async () => {
  await expect(createPiFactory(await authPath(), 'model-that-does-not-exist')).rejects.toThrow('AI_MODEL')
})

it('charges compaction and replies once, including after restoring a conversation, and credits Claude\'s plan headers to the account', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 40_000, maxTokens: 1024 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    const streamSimple: Provider['streamSimple'] = (model, context, opts) => {
      const stream = createAssistantMessageEventStream()
      void (async () => {
        await opts?.onResponse?.({ status: 200, headers: { 'anthropic-ratelimit-unified-5h-utilization': '0.03', 'x-other': 'kept' } }, model)
        for await (const event of faux.provider.streamSimple(model, context, opts)) {
          if (event.type === 'done') event.message.usage.cost = { input: 1, output: 0, cacheRead: 0, cacheWrite: 0, total: 1 }
          stream.push(event)
        }
      })()
      return stream
    }
    runtime.registerNativeProvider({ ...faux.provider, auth, streamSimple })
    return runtime
  })
  const originalSettings = SettingsManager.inMemory.bind(SettingsManager)
  vi.spyOn(SettingsManager, 'inMemory').mockImplementation((settings) => originalSettings({
    ...settings, compaction: { enabled: true, reserveTokens: 1000, keepRecentTokens: 1000 }
  }))
  faux.setResponses(Array.from({ length: 50 }, () => fauxAssistantMessage('Done.')))
  const file = await authPath()
  const accounts = await createAccountPool({ primaryPath: file, dir: join(dirname(file), 'claude-accounts') })
  const factory = await createPiFactory(file, 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, accounts)
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game' }
  let agent: AssistantAgent | undefined
  try {
    agent = await factory.create(params, async () => 'unused', () => {})
    let charged = 0
    let inputTokens = 0
    const compactions = () => (agent?.snapshot() as FileEntry[]).filter((entry) => entry.type === 'compaction').length
    for (let turn = 0; turn < 10; turn++) {
      const before = compactions()
      await agent.prompt({ ...params, text: `Request ${turn}: ${'x'.repeat(18_000)}` })
      const usage = agent.takeUsage()
      charged += usage.cost
      inputTokens += usage.tokens?.input ?? 0
      // the reply, and the summary call of each compaction
      expect(usage).toMatchObject({ calls: 1 + compactions() - before, unreported: 0, responseModel: 'test' })
      expect(agent.takeUsage()).toMatchObject({ cost: 0, calls: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } })
    }
    const entries = agent.snapshot() as FileEntry[]
    expect(entries.some((entry) => entry.type === 'compaction')).toBe(true)
    const actual = entries.reduce((total, entry) => {
      if (entry.type === 'message' && entry.message.role === 'assistant') return total + entry.message.usage.cost.total
      if (entry.type === 'compaction') return total + (entry.usage?.cost.total ?? 0)
      return total
    }, 0)
    expect(charged).toBe(actual)
    expect(accounts.quota().windows).toEqual([{ name: 'five_hour', percent: 3, resetsAt: null }])
    const actualInput = entries.reduce((total, entry) => {
      if (entry.type === 'message' && entry.message.role === 'assistant') return total + entry.message.usage.input
      if (entry.type === 'compaction') return total + (entry.usage?.input ?? 0)
      return total
    }, 0)
    expect(inputTokens).toBeGreaterThan(0)
    expect(inputTokens).toBe(actualInput)
    agent.dispose()
    agent = await factory.create(params, async () => 'unused', () => {}, entries)
    expect(agent.takeUsage()).toMatchObject({ cost: 0, calls: 0, tokens: { input: 0, output: 0 } })
    await agent.prompt(params)
    expect(agent.takeUsage().cost).toBe(1)
  } finally { agent?.dispose() }
})

it('summarizes the start of a long turn between its tool calls, keeping the request, the files written and recent results', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 200_000, maxTokens: 8192 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    runtime.registerNativeProvider({ ...faux.provider, auth })
    return runtime
  })
  const script = [
    fauxAssistantMessage(fauxToolCall('write_file', { path: 'src/game.ts', content: 'export {}', revision: null }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('read_file', { path: 'src/index.ts' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('build', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('read_file', { path: 'src/hud.ts' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('playtest', { action: 'status' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Done.')
  ]
  const summaries: string[] = []
  const text = (message: Parameters<FauxResponseFactory>[0]['messages'][number] | undefined) => message === undefined ? ''
    : typeof message.content === 'string' ? message.content
      : message.content.map((block) => block.type === 'text' ? block.text : '').join('')
  faux.setResponses(Array.from({ length: 20 }, () => (context: Parameters<FauxResponseFactory>[0]) => {
    const [system, request] = context.messages
    if (system?.role !== 'system' || !text(system).startsWith('You are a context summarization assistant')) {
      return script.shift() ?? fauxAssistantMessage('Out of script.')
    }
    summaries.push(text(request))
    return fauxAssistantMessage('## Goal\nA game in src/game.ts')
  }))
  // each result is about 10k tokens, so the context passes 30k after the third tool
  const call = async (tool: string) => tool === 'build' ? `Build failed: Cannot find name 'Door'. ${'b'.repeat(40_000)}` : 'r'.repeat(40_000)
  const steps: CompactionStep[] = []
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, 30_000)
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a co-op kitchen game' }
  const agent = await factory.create(params, call, () => {}, undefined, undefined, (step) => steps.push(step))
  try {
    await agent.prompt(params)
    const entries = agent.snapshot() as FileEntry[]
    const compactions = entries.filter((entry) => entry.type === 'compaction')
    expect(compactions.length).toBeGreaterThan(0)
    // within the one prompt: a single request, and the reply after the summary
    expect(entries.filter((entry) => entry.type === 'message' && entry.message.role === 'user')).toHaveLength(1)
    const last = entries.map((entry) => entry.type === 'message' && entry.message.role === 'assistant').lastIndexOf(true)
    expect(entries.findIndex((entry) => entry.type === 'compaction')).toBeLessThan(last)
    // one structured summary per compaction, with the start of the turn folded in and the editor's focus
    expect(summaries).toHaveLength(compactions.length)
    expect(summaries[0]).toContain('[User]: \n\nBuild a co-op kitchen game')
    expect(summaries[0]).toContain('## Constraints & Preferences')
    expect(summaries[0]).toContain('Additional focus: This is a Decentraland SDK7 scene')
    const [first] = compactions
    if (first.type !== 'compaction') throw new Error('No compaction')
    expect(first.summary).toContain('<modified-files>\nsrc/game.ts\n</modified-files>')
    // a later summary still lists it
    const latest = compactions.at(-1)
    expect(latest?.type === 'compaction' ? latest.summary : '').toContain('<modified-files>\nsrc/game.ts\n</modified-files>')
    expect(steps).toHaveLength(compactions.length)
    expect(steps[0]).toMatchObject({ ok: true, summaryChars: first.summary.length })
    expect(steps[0].tokensBefore).toBeGreaterThan(30_000)
    expect(steps[0].tokensAfter).toBeLessThan(steps[0].tokensBefore ?? 0)
    expect(agent.takeUsage()).toMatchObject({ calls: 6 + compactions.length, unreported: 0 })
  } finally { agent.dispose() }
})

it('restates the art direction of build_models word for word after every summary', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 200_000, maxTokens: 8192 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    runtime.registerNativeProvider({ ...faux.provider, auth })
    return runtime
  })
  const style = "Chunky picnic toys. addons.material('oak',{color:'#8a5a2b'}); " +
    "new THREE.MeshStandardMaterial({color:'#e63946',roughness:0.6}); new THREE.MeshStandardMaterial({color:'#f1faee',roughness:0.9})"
  const script = [
    fauxAssistantMessage(fauxToolCall('build_models', { style, models: [{ into: 'Stove', brief: 'A stove, 1 m wide', triangles: 300 }] }), { stopReason: 'toolUse' }),
    ...Array.from({ length: 8 }, (_, index) => fauxAssistantMessage(fauxToolCall('read_file', { path: `src/part${index}.ts` }), { stopReason: 'toolUse' })),
    fauxAssistantMessage('Done.')
  ]
  const text = (messages: Parameters<FauxResponseFactory>[0]['messages']) => messages.map((message) =>
    typeof message.content === 'string' ? message.content : message.content.map((block) => block.type === 'text' ? block.text : '').join('')).join('\n')
  let lastRequest = ''
  faux.setResponses(Array.from({ length: 30 }, () => (context: Parameters<FauxResponseFactory>[0]) => {
    const system = context.messages[0]?.role === 'system' ? text([context.messages[0]]) : ''
    if (system.startsWith('You write one three.js model script')) return fauxAssistantMessage('root.clear()')
    // the summarizer rewords the style, as the recorded ones did
    if (system.startsWith('You are a context summarization assistant')) return fauxAssistantMessage('## Goal\nA kitchen in a cartoon style')
    lastRequest = text(context.messages.slice(1))
    return script.shift() ?? fauxAssistantMessage('Out of script.')
  }))
  const call = async (tool: string) => tool === 'read_file' ? 'r'.repeat(40_000) : '{}'
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, 30_000)
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a picnic kitchen' }
  const agent = await factory.create(params, call, () => {})
  try {
    await agent.prompt(params)
    const compactions = (agent.snapshot() as FileEntry[]).filter((entry) => entry.type === 'compaction')
    expect(compactions.length).toBeGreaterThan(1)
    expect(lastRequest).toContain(style)
  } finally { agent.dispose() }
})

it('moves a turn to the next Claude account when one reaches its limit, and says so when all have', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 40_000, maxTokens: 1024 }] })
  const limited = new Set<string>()
  const served: string[] = []
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    const streamSimple: Provider['streamSimple'] = (model, context, opts) => {
      const stream = createAssistantMessageEventStream()
      const token = String(opts?.apiKey)
      void (async () => {
        if (limited.has(token)) {
          const reset = String(Math.floor(Date.now() / 1000) + 3600)
          await opts?.onResponse?.({ status: 429, headers: { 'anthropic-ratelimit-unified-status': 'rejected', 'anthropic-ratelimit-unified-reset': reset } }, model)
          stream.push({ type: 'error', reason: 'error', error: fauxAssistantMessage('', { stopReason: 'error', errorMessage: '429 rate_limit_error' }) })
          return
        }
        served.push(token)
        await opts?.onResponse?.({ status: 200, headers: {} }, model)
        for await (const event of faux.provider.streamSimple(model, context, opts)) stream.push(event)
      })()
      return stream
    }
    runtime.registerNativeProvider({ ...faux.provider, auth, streamSimple })
    return runtime
  })
  faux.setResponses(Array.from({ length: 5 }, () => fauxAssistantMessage('Done.')))
  const file = await authPath()
  const accounts = await createAccountPool({ primaryPath: file, dir: join(dirname(file), 'claude-accounts') })
  const factory = await createPiFactory(file, 'test', 'sk-ant-oat-first', undefined, undefined, accounts)
  await accounts.add('Second', 'sk-ant-oat-second')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game' }
  const agent = await factory.create(params, async () => 'unused', () => {})
  try {
    await agent.prompt(params)
    limited.add('sk-ant-oat-first')
    await agent.prompt(params)
    expect(served).toEqual(['sk-ant-oat-first', 'sk-ant-oat-second'])
    expect((await accounts.list()).map((account) => account.state)).toEqual(['limited', 'active'])

    limited.add('sk-ant-oat-second')
    const failure = await agent.prompt(params).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(ProviderLimited)
    expect(Date.parse((failure as ProviderLimited).until ?? '')).toBeGreaterThan(Date.now())
  } finally { agent.dispose() }
}, 30_000)

function registerTestModel() {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', input: ['text', 'image'], contextWindow: 40_000, maxTokens: 1024 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    runtime.registerNativeProvider({ ...faux.provider, auth })
    return runtime
  })
  return faux
}

it.each(['tool response', 'continuation'] as const)('delivers parallel-model previews to the coordinator through %s', async (delivery) => {
  const faux = registerTestModel()
  const image = (await readFile(new URL('./avatar-lineup.jpg', import.meta.url))).toString('base64')
  const requests = [
    fauxAssistantMessage(fauxToolCall('build_models', { style: 'Steel', models: [{ into: 'Press', brief: 'A working press', triangles: 1000 }] }), { stopReason: 'toolUse' }),
    delivery === 'tool response' ? fauxAssistantMessage(fauxToolCall('view', {}), { stopReason: 'toolUse' }) : fauxAssistantMessage('Built.'),
    fauxAssistantMessage('Inspected the model.')
  ]
  const roles: string[] = []
  let writers = 0
  const response: FauxResponseFactory = context => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      writers++
      return fauxAssistantMessage('root.clear()')
    }
    for (const message of context.messages) {
      if (Array.isArray(message.content) && message.content.some(part => part.type === 'image' && part.data === image)) roles.push(message.role)
    }
    const next = requests.shift()
    if (!next) throw new Error('Unexpected coordinator call')
    return next
  }
  faux.setResponses(Array.from({ length: 6 }, () => response))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a press' }
  const agent = await factory.create(params, async name => JSON.stringify(name === 'view'
    ? { mimeType: 'image/jpeg', image: 'scene-frame' }
    : { id: '512', script: 'models/src/press.js', stats: { triangles: 100, materials: 1 },
        preview: { mimeType: 'image/jpeg', image, width: 1024, height: 655 } }), () => {})
  try {
    await agent.prompt(params)
    expect(roles).toContain(delivery === 'tool response' ? 'toolResult' : 'user')
    expect(requests).toHaveLength(0)
    expect(writers).toBe(1)
    const saved = (agent.snapshot() as FileEntry[]).flatMap(entry =>
      entry.type === 'message' && (entry.message.role === 'user' || entry.message.role === 'toolResult') && Array.isArray(entry.message.content)
        ? entry.message.content : [])
    expect(saved.filter(part => part.type === 'image' && part.data === image)).toHaveLength(1)
  } finally { agent.dispose() }
})

it('defers both model writers and inline expansion until the declared loop passes, then requires current final evidence', async () => {
  const faux = registerTestModel()
  const plan = {
    loop: 'Unlock the exit', controls: 'E to use a key, click Retry', camera: 'Third person', style: 'Brass',
    feedback: 'The lock turns and the door swings', coreModels: ['Key'],
    checks: {
      success: { action: 'Use the matching key', before: { path: 'escaped', equals: false }, outcome: { path: 'escaped', equals: true } },
      rejection: { action: 'Use the wrong key', before: { hud: 'Door locked' }, outcome: { hud: 'Wrong key' } },
      restart: { action: 'Click Retry after escaping', before: { path: 'escaped', equals: true }, outcome: { path: 'attempt', changes: true } },
      completion: { action: 'Solve all rooms and leave the building', before: { path: 'finished', equals: false }, outcome: { path: 'finished', equals: true } }
    }
  }
  const tool = (name: string, args: Parameters<typeof fauxToolCall>[1]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })
  const play = (name: keyof typeof plan.checks, outcome: Parameters<typeof fauxToolCall>[1] = plan.checks[name].outcome) => tool('playtest', {
    action: 'steps', check: name, steps: [
      { action: 'waitFor', ...plan.checks[name].before },
      name === 'restart' ? { action: 'click', x: 0.5, y: 0.6 } : { action: 'input', keys: ['E'] },
      { action: 'waitFor', ...outcome }
    ]
  })
  const scenery = { style: 'brass', models: [{ into: 'Skyline', brief: 'Background towers', triangles: 100 }] }
  const place = { style: 'brass', models: [{ into: 'Cell Floor', brief: 'Flagstone floor', triangles: 100 }] }
  const requests = [
    tool('plan_game', { ...plan, setting: ['Cell Floor', 'Cell Walls', 'Vault', 'Torch'] }),
    tool('plan_game', { ...plan, setting: ['Cell Floor', 'Cell Walls', 'Vault'] }), tool('build_models', place), tool('build_models', scenery),
    tool('scene_request', { request: { type: 'batch', requests: [{ type: 'buildModel', into: 'Skyline', code: 'root.clear()' }] } }),
    tool('write_file', { path: 'src/game.ts', content: 'export {}', revision: null }), tool('build', {}),
    play('success', { path: 'clock', changes: true }), tool('build_models', scenery),
    play('success'), play('rejection'), play('restart'), tool('view', {}), tool('build_models', scenery),
    tool('build', {}), play('success'), play('rejection'), play('restart'), tool('view', {}),
    tool('view', { target: 'mobile' }), tool('mobile_check', {}), fauxAssistantMessage('First loop checked.'),
    play('completion'), fauxAssistantMessage('Full game checked.'), fauxAssistantMessage('Nothing looks wrong in either picture.')
  ]
  let writers = 0
  faux.setResponses(Array.from({ length: 30 }, () => context => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      writers++
      return fauxAssistantMessage('root.clear()')
    }
    const next = requests.shift()
    if (next === undefined) throw new Error('Unexpected follow-up')
    return next
  }))
  let placements = 0
  const picture = { mimeType: 'image/jpeg', image: 'fixture' }
  const call = async (name: string, args: Record<string, unknown>) => {
    if (name === 'scene_request') placements++
    if (name === 'playtest') return JSON.stringify({ ok: true, playing: true, platform: 'desktop',
      steps: (args.steps as Array<{ action: string }>).map(step => ({ action: step.action, ok: true })) })
    if (name === 'view') return JSON.stringify({ ...picture, ...(args.target === 'mobile' ? { framed: 'mobile preview' } : {}) })
    // the floor's writer can finish after the build: a look-only landing leaves that build standing
    if (name === 'scene_request' && JSON.stringify(args.request).includes('Cell Floor')) return '{"ok":true,"lookOnly":true}'
    return name === 'mobile_check' ? '{"passed":true}' : '{"ok":true}'
  }
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build an escape game.' }
  let answer = ''
  const agent = await factory.create(params, call, event => { answer += event.text })
  let snapshot: unknown[] = []
  try {
    await agent.prompt(params)
    snapshot = agent.snapshot()
    expect(writers).toBe(2)
    expect(placements).toBe(2)
    expect(answer).not.toContain('remains a prototype')
    expect(requests).toHaveLength(0)
    const errors = (snapshot as FileEntry[]).filter(entry => entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.isError)
    expect(errors).toHaveLength(4)
    expect(JSON.stringify(errors[0])).toContain('setting names at most three')
    expect(JSON.stringify(errors.slice(1))).toContain('Model expansion waits for the playable checkpoint')
  } finally { agent.dispose() }
  requests.push(tool('build_models', scenery), fauxAssistantMessage('The loop needs checking again.'))
  const restored = await factory.create(params, call, () => {}, snapshot)
  try {
    await restored.prompt({ ...params, text: 'Continue.' })
    expect(writers).toBe(2)
    expect(placements).toBe(2)
    expect(requests).toHaveLength(0)
  } finally { restored.dispose() }
})

it('sends a reviewed game back only for new pictures when a writer\'s model lands as a look-only change', async () => {
  const faux = registerTestModel()
  const flag = (path: string) => ({ action: `Reach ${path}`, before: { path, equals: false }, outcome: { path, equals: true } })
  const plan = {
    loop: 'Unlock the exit', controls: 'E to use a key', camera: 'Third person', style: 'Brass', feedback: 'The lock turns', coreModels: [],
    checks: { success: flag('escaped'), rejection: flag('refused'), restart: flag('restarted'), completion: flag('finished') }
  }
  const tool = (name: string, args: Parameters<typeof fauxToolCall>[1]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })
  const play = (name: keyof typeof plan.checks) => tool('playtest', { action: 'steps', check: name, steps: [
    { action: 'waitFor', ...plan.checks[name].before }, { action: 'input', keys: ['E'] }, { action: 'waitFor', ...plan.checks[name].outcome }
  ] })
  const requests = [
    tool('plan_game', plan), tool('write_file', { path: 'src/game.ts', content: 'export {}', revision: null }), tool('build', {}),
    play('success'), play('rejection'), play('restart'), play('completion'),
    tool('view', {}), tool('view', { target: 'mobile' }), tool('mobile_check', {}),
    tool('build_models', { style: 'brass', models: [{ into: 'Door Look', brief: 'A brass door', triangles: 100, collisions: 'none' }] }),
    fauxAssistantMessage('The door has its model.'), fauxAssistantMessage('Nothing else to do.'), fauxAssistantMessage('Finished.')
  ]
  faux.setResponses(Array.from({ length: 20 }, () => context => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) return fauxAssistantMessage('root.clear()')
    const next = requests.shift()
    if (next === undefined) throw new Error('Unexpected follow-up')
    return next
  }))
  const picture = { mimeType: 'image/jpeg', image: 'fixture' }
  const call = async (name: string, args: Record<string, unknown>) => {
    if (name === 'scene_request') return '{"id":"530","model":"models/door-look-1a2b.glb","lookOnly":true}'
    if (name === 'playtest') return JSON.stringify({ ok: true, playing: true, platform: 'desktop',
      steps: (args.steps as Array<{ action: string }>).map(step => ({ action: step.action, ok: true })) })
    if (name === 'view') return JSON.stringify({ ...picture, ...(args.target === 'mobile' ? { framed: 'mobile preview' } : {}) })
    return name === 'mobile_check' ? '{"passed":true}' : '{"ok":true}'
  }
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build an escape game.' }
  let answer = ''
  const agent = await factory.create(params, call, event => { answer += event.text })
  try {
    await agent.prompt(params)
    expect(requests).toHaveLength(0)
    expect(answer).toContain('Still unverified: the desktop gameplay camera with its HUD visible; the actual mobile runtime view.')
  } finally { agent.dispose() }
})

it('asks once for mobile_check when a turn changed screen UI without one, and not when it ran', async () => {
  const faux = registerTestModel()
  const hud = { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }
  faux.setResponses([
    fauxAssistantMessage(fauxToolCall('write_file', hud), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Done.'),
    fauxAssistantMessage(fauxToolCall('mobile_check', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Checked on a phone.'),
    fauxAssistantMessage(fauxToolCall('write_file', hud), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('mobile_check', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Done and checked.')
  ])
  const calls: string[] = []
  const call = async (tool: string) => {
    calls.push(tool)
    return tool === 'mobile_check' ? JSON.stringify({ passed: true, issues: [], states: [] }) : '{}'
  }
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Add a HUD' }
  const agent = await factory.create(params, call, () => {})
  try {
    await agent.prompt(params)
    expect(calls).toEqual(['write_file', 'mobile_check'])
    await agent.prompt(params)
    expect(calls).toEqual(['write_file', 'mobile_check', 'write_file', 'mobile_check'])
    expect(faux.state.callCount).toBe(7)
  } finally { agent.dispose() }
})

it('drains builds submitted during the mobile follow-up, sent as the writers\' own, and caps further writer rounds', async () => {
  const faux = registerTestModel()
  const hud = { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }
  const requests = [
    fauxAssistantMessage(fauxToolCall('write_file', hud), { stopReason: 'toolUse' }),
    fauxAssistantMessage('HUD ready.')
  ]
  for (let index = 1; index <= 5; index++) {
    const args = { style: 'steel', models: [{ into: `Prop ${index}`, brief: 'A stove', triangles: 100 }] }
    requests.push(fauxAssistantMessage(fauxToolCall('build_models', args), { stopReason: 'toolUse' }), fauxAssistantMessage('Done.'))
  }
  const response: FauxResponseFactory = (context) => {
    if (context.messages.some((msg) => msg.role === 'system' && JSON.stringify(msg.content).includes('You write one three.js model script'))) {
      return fauxAssistantMessage('root.clear()')
    }
    const next = requests.shift()
    if (next === undefined) throw new Error('Unexpected coordinator call')
    return next
  }
  faux.setResponses(Array.from({ length: 24 }, () => response))
  const props: unknown[] = []
  const writerOnly: string[] = []
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Add a HUD and props' }
  const agent = await factory.create(params, async (tool, args, _signal, options) => {
    if (tool === 'scene_request') props.push(args.label)
    if (options?.writerOnly === true) writerOnly.push(tool)
    return '{}'
  }, () => {})
  try {
    await agent.prompt(params)
    expect(props).toEqual(['Building Prop 1', 'Building Prop 2', 'Building Prop 3', 'Building Prop 4'])
    // the writers' builds reach the browser marked as theirs; the assistant's own write_file does not
    expect(writerOnly).toEqual(['scene_request', 'scene_request', 'scene_request', 'scene_request'])
    expect(requests).toHaveLength(0)
  } finally { agent.dispose() }
})

it('requests an image-grounded visual review even after behavior and layout coverage passes', async () => {
  const faux = registerTestModel()
  const image = (await readFile(new URL('./avatar-lineup.jpg', import.meta.url))).toString('base64')
  const requests = [
    ['read_skill', { path: 'game-feel/SKILL.md' }],
    ['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }],
    ['build', {}], ['playtest', { action: 'steps', steps: [{ action: 'input', keys: ['E'] }, { action: 'waitFor', path: 'won', equals: true }] }],
    ['view', { target: 'mobile' }], ['mobile_check', {}]
  ] as const
  let reviewed = false
  let reviewText = ''
  let reviewImages: boolean[] = []
  faux.setResponses([
    ...requests.map(([name, args]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })),
    fauxAssistantMessage('The game works. Should I add more content?'),
    context => {
      const message = context.messages.at(-1)
      reviewed = message?.role === 'user'
      if (Array.isArray(message?.content)) {
        reviewText = message.content.filter(part => part.type === 'text').map(part => part.text).join('\n')
        reviewImages = message.content.filter(part => part.type === 'image').map(part => part.data === image)
      }
      return fauxAssistantMessage('The work surface is obscured; the visual result remains a prototype.')
    }
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a repair game.' }
  const agent = await factory.create(params, async tool => {
    if (tool === 'playtest') return JSON.stringify({ ok: true, playing: true, platform: 'desktop',
      view: { image, mimeType: 'image/jpeg' },
      steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'won', ok: true }] })
    if (tool === 'view') return JSON.stringify({ image, mimeType: 'image/jpeg', framed: 'mobile preview' })
    if (tool === 'mobile_check') return '{"passed":true}'
    return '{"ok":true}'
  }, () => {})
  try {
    await agent.prompt(params)
    expect(reviewed).toBe(true)
    expect(reviewText).toBe(GAME_PRESENTATION_PROMPT)
    expect(reviewImages).toEqual([true, true])
    expect(faux.state.callCount).toBe(8)
  } finally { agent.dispose() }
})

it('requests game review after an untested build and preserves an honest prototype status when evidence remains missing', async () => {
  const faux = registerTestModel()
  faux.setResponses([
    fauxAssistantMessage(fauxToolCall('read_skill', { path: 'game-feel/SKILL.md' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('write_file', { path: 'src/scripts/Puzzle.ts', content: 'export {}', revision: null }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('build', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Finished.'),
    fauxAssistantMessage('The runtime is unavailable.'),
    fauxAssistantMessage('Still unavailable.')
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build an escape game.' }
  let answer = ''
  const agent = await factory.create(params, async tool => tool === 'build' ? '{"ok":true}' : '{}', event => { answer += event.text })
  try {
    await agent.prompt(params)
    expect(faux.state.callCount).toBe(6)
    expect(answer).toContain('This game remains a prototype')
    expect(answer).toContain('actual mobile runtime view')
  } finally { agent.dispose() }
})

it('does not accept a failed mobile layout check as completion evidence', async () => {
  const faux = registerTestModel()
  faux.setResponses([
    fauxAssistantMessage(fauxToolCall('write_file', { path: 'src/scripts/Hud.tsx', content: 'export {}', revision: null }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('mobile_check', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Done.'),
    fauxAssistantMessage(fauxToolCall('mobile_check', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage('Layout corrected.')
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Add a HUD.' }
  let checks = 0
  const agent = await factory.create(params, async tool => tool === 'mobile_check' ? JSON.stringify({ passed: ++checks > 1 }) : '{}', () => {})
  try { await agent.prompt(params); expect(checks).toBe(2) } finally { agent.dispose() }
})

it('requires fresh review after a tool throws with possibly applied edits', async () => {
  const faux = registerTestModel()
  const requests = [
    ['read_skill', { path: 'game-feel/SKILL.md' }],
    ['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }],
    ['build', {}], ['playtest', { action: 'steps', steps: [{ action: 'input', keys: ['E'] }, { action: 'waitFor', path: 'won', equals: true }] }],
    ['view', { target: 'mobile' }], ['mobile_check', {}],
    ['edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const changed = true' }]
  ] as const
  faux.setResponses([
    ...requests.map(([name, args]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })),
    fauxAssistantMessage('Done.'), fauxAssistantMessage('Unavailable.'), fauxAssistantMessage('Still unavailable.')
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game, then change its scoring.' }
  const image = { image: 'fixture', mimeType: 'image/jpeg' }
  let answer = ''
  const agent = await factory.create(params, async tool => {
    if (tool === 'edit_file') throw new Error('Disconnected after writing')
    if (tool === 'playtest') return JSON.stringify({ ok: true, playing: true, platform: 'desktop', view: image,
      steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'won', ok: true }] })
    if (tool === 'view') return JSON.stringify({ ...image, framed: 'mobile preview' })
    if (tool === 'mobile_check') return '{"passed":true}'
    return '{"ok":true}'
  }, event => { answer += event.text })
  try {
    await agent.prompt(params)
    expect(answer).toContain('This game remains a prototype')
    expect(answer).toContain('a successful build after the latest edits')
  } finally { agent.dispose() }
})

const PLAYED_GAME = [
  ['read_skill', { path: 'game-feel/SKILL.md' }],
  ['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }],
  ['build', {}], ['playtest', { action: 'steps', steps: [{ action: 'input', keys: ['E'] }, { action: 'waitFor', path: 'won', equals: true }] }],
  ['view', { target: 'mobile' }], ['mobile_check', {}]
] as const
type Asked = readonly [string, Parameters<typeof fauxToolCall>[1]]
const asks = (steps: readonly Asked[]) => steps.map(([name, args]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' }))

// a real picture: the agent drops one it cannot decode from a message it sends
const PICTURE = { image: readFileSync(new URL('./avatar-lineup.jpg', import.meta.url)).toString('base64'), mimeType: 'image/jpeg' }

/** What the browser answers a game that plays, shows on both screens and fits a phone. */
function played(tool: string, layoutPasses = true): string {
  if (tool === 'playtest') return JSON.stringify({ ok: true, playing: true, platform: 'desktop', view: PICTURE,
    steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'won', ok: true }] })
  if (tool === 'view') return JSON.stringify({ ...PICTURE, framed: 'mobile preview' })
  return tool === 'mobile_check' ? JSON.stringify({ passed: layoutPasses }) : '{"ok":true}'
}

/** A turn that reaches its limit while `at` is in the browser, or queued behind it when `refused`; the assistant then replies. */
async function closingTurn(steps: readonly Asked[], at: string, refused = false) {
  const faux = registerTestModel()
  faux.setResponses([...asks(steps), fauxAssistantMessage('Closing reply.')])
  const closing = new AbortController()
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game.' }
  let answer = ''
  const agent = await factory.create(params, async tool => {
    if (tool === at) {
      closing.abort()
      if (refused) throw new ToolRefused('This call did not run.')
    }
    return played(tool)
  }, event => { answer += event.text })
  try {
    await agent.prompt(params, { signal: closing.signal, admit: () => {}, sentBack: () => {} })
    return { answer, modelCalls: faux.state.callCount }
  } finally { agent.dispose() }
}

/** A game turn to its end: what the service sent the assistant back with after each reply, and the model writers it started. */
async function gameTurn(responses: FauxResponseStep[], layoutPasses: () => boolean = () => true) {
  const faux = registerTestModel()
  let writers = 0
  faux.setResponses(Array.from({ length: responses.length + 8 }, (): FauxResponseFactory => (context, options, state, model) => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      writers++
      return fauxAssistantMessage('root.clear()')
    }
    const next = responses.shift() ?? fauxAssistantMessage('Sent back once more.')
    return typeof next === 'function' ? next(context, options, state, model) : next
  }))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game.' }
  let answer = ''
  const agent = await factory.create(params, async tool => played(tool, tool !== 'mobile_check' || layoutPasses()), event => { answer += event.text })
  try {
    await agent.prompt(params)
    const followUps = (agent.snapshot() as FileEntry[]).flatMap(entry => entry.type === 'message' && entry.message.role === 'user' ? [entry.message.content] : [])
      .slice(1).map(content => typeof content === 'string' ? { text: content, pictures: 0 } : {
        text: content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n'), pictures: content.filter(part => part.type === 'image').length
      })
    return { answer, followUps, writers, unasked: responses.length }
  } finally { agent.dispose() }
}

it('holds the look review until no evidence is missing, then sends it alone and lets the reply to it stand', async () => {
  let layoutChecks = 0
  const turn = await gameTurn([
    ...asks(PLAYED_GAME), fauxAssistantMessage('The game works.'),
    ...asks([['mobile_check', {}]]), fauxAssistantMessage('The phone layout passes now.'),
    fauxAssistantMessage('Next step: the worktops read blue, top left of the desktop picture.')
  ], () => ++layoutChecks > 1)
  expect(turn.followUps).toEqual([
    { text: expect.stringContaining('still lacks review evidence: a passing mobile layout check.'), pictures: 0 },
    { text: GAME_PRESENTATION_PROMPT, pictures: 2 }
  ])
  expect(turn.followUps[0].text).not.toContain(GAME_PRESENTATION_PROMPT)
  expect(turn.answer).toMatch(/top left of the desktop picture\.$/)
})

it('lets the reply stand once the look review was sent, when the assistant edits and commissions a model after it', async () => {
  const turn = await gameTurn([
    ...asks(PLAYED_GAME), fauxAssistantMessage('The game works.'),
    ...asks([HUD, ['build_models', { style: 'Steel', models: [{ into: 'Worktop', brief: 'A neutral steel worktop', triangles: 100 }] }]]),
    fauxAssistantMessage('I moved the score.')
  ])
  expect(turn.followUps).toEqual([{ text: GAME_PRESENTATION_PROMPT, pictures: 2 }])
  expect(turn).toMatchObject({ writers: 0, unasked: 0 })
  expect(turn.answer).toMatch(/^The game works\.\n\nI moved the score\.\n\nThis game remains a prototype\. Still unverified: a successful build after the latest edits; /)
})

it.each([
  { follow: 'missing review evidence', steps: PLAYED_GAME.slice(0, 3), at: 'build',
    answer: expect.stringMatching(/^Closing reply\.\n\nThis game remains a prototype\. Still unverified: .*the actual mobile runtime view/) },
  { follow: 'phone check', steps: [['write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }]] as const, at: 'write_file',
    answer: 'Closing reply.' },
  { follow: 'visual review', steps: PLAYED_GAME, at: 'mobile_check',
    answer: 'Closing reply.\n\nThe game\'s look was not reviewed this turn.' }
])('lets the reply of a turn at its limit stand instead of asking the assistant for the $follow', async ({ steps, at, answer }) => {
  expect(await closingTurn(steps, at)).toEqual({ answer, modelCalls: steps.length + 1 })
})

it('does not take an edit a closing turn refused for a change that still needs a build', async () => {
  const edit = ['edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const changed = true' }] as const
  const { answer } = await closingTurn([...PLAYED_GAME, edit], 'edit_file', true)
  expect(answer).toBe('Closing reply.\n\nThe game\'s look was not reviewed this turn.')
})

it('stops the model writers when the turn reaches its limit, so the reply does not wait for work that cannot be placed', async () => {
  const faux = registerTestModel()
  const requests = asks([
    ['build_models', { style: 'Steel', models: [{ into: 'Press', brief: 'A working press', triangles: 1000 }] }],
    ['write_file', { path: 'src/game.ts', content: 'export {}', revision: null }]
  ])
  let started = () => {}
  const writing = new Promise<void>((resolve) => { started = resolve })
  faux.setResponses(Array.from({ length: 4 }, (): FauxResponseFactory => (context, options) => {
    if (!context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      return requests.shift() ?? fauxAssistantMessage('Closing reply.')
    }
    started()
    return new Promise((_resolve, reject) => { options?.signal?.addEventListener('abort', () => reject(new Error('Writer stopped'))) })
  }))
  const closing = new AbortController()
  const sent: string[] = []
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a press' }
  const agent = await factory.create(params, async tool => {
    sent.push(tool)
    await writing
    closing.abort()
    return '{}'
  }, () => {})
  try {
    await agent.prompt(params, { signal: closing.signal, admit: () => {}, sentBack: () => {} })
    expect(sent).toEqual(['write_file'])
  } finally { agent.dispose() }
}, 4000)

const HUD = ['write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }] as const
const EDIT = fauxToolCall('edit_file', { path: 'src/scripts/hud.tsx', old: 'left', new: 'right' })
const PAUSED = { kind: 'error', turnId: 'one', message: 'The turn read as much as one turn can hold.', resumable: true }
const DONE = { kind: 'done', turnId: 'one', ok: true }

/** What a browser whose phone check passes the turn's reading limit answers. */
const overread = (tool: string): string => tool !== 'mobile_check' ? '{}'
  : JSON.stringify({ passed: true, states: Array.from({ length: Math.ceil(2_000_000 / TURN_PICTURE_CHARS) }, () => ({ view: { mimeType: 'image/jpeg', image: 'A' } })) })

/** One turn of the real agent on a real connection. The browser answers every call at once. */
async function liveTurn(responses: FauxResponseStep[], turnTimeoutMs?: number, answers: (tool: string) => string = overread) {
  const faux = registerTestModel()
  faux.setResponses(responses)
  const events: AssistantServerMessage[] = []
  const record = vi.fn(async (_turn: TurnRecord) => {})
  const connection = createConnection({
    factory: await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token'), sessions: { record },
    logger: { error: vi.fn(), info: vi.fn() }, allowTurn: () => true, turnTimeoutMs,
    send: (event) => {
      events.push(event)
      if (event.kind !== 'call') return
      queueMicrotask(() => connection.receive({ kind: 'result', turnId: event.turnId, callId: event.callId, ok: true, text: answers(event.tool) }))
    }
  })
  connection.receive({ kind: 'prompt', turnId: 'one', projectId: 'scene', params: { provider: 'claude', model: 'test', text: 'Add a HUD' } })
  return async () => {
    try {
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ event: expect.objectContaining({ kind: 'done' }) })))
      return {
        sent: events.flatMap(event => event.kind === 'call' ? [event.tool] : []),
        reply: events.flatMap(event => event.kind === 'event' && event.event.kind === 'text' ? [event.event.text] : []).join(''),
        ended: events.flatMap(event => event.kind === 'event' && (event.event.kind === 'done' || event.event.kind === 'error') ? [event.event] : []),
        modelCalls: faux.state.callCount, turn: record.mock.calls[0]?.[0]
      }
    } finally { await connection.close() }
  }
}

it('ends a turn that read past its limit with the assistant\'s reply, refusing the tools it still asks for', async () => {
  let told = ''
  const ended = await liveTurn([
    ...asks([HUD, ['mobile_check', {}], ['read_skill', { path: 'game-feel/SKILL.md' }]]),
    context => {
      told = JSON.stringify(context.messages.filter(message => message.role === 'toolResult').slice(-2).map(message => message.content))
      return fauxAssistantMessage('Built the HUD. Its phone layout is unchecked.')
    }
  ])
  expect(await ended()).toMatchObject({ sent: ['write_file', 'mobile_check'], ended: [DONE], modelCalls: 4, turn: { outcome: 'completed', limit: 'reading' } })
  expect(told).toMatch(/Call no more tools.*did not run.*Call no more tools/)
})

it.each([
  { more: 3, ends: 'still ends with its reply', ended: [DONE], reply: 'Built the HUD.' },
  // paused by the fourth message, not when the limit was reached
  { more: 4, ends: 'is paused', ended: [PAUSED, { ...DONE, ok: false }], reply: '' }
])('counts against a closing turn each message that asks for tools after the assistant was told to stop: after $more it $ends', async ({ more, ended, reply }) => {
  const turn = await liveTurn([
    ...asks([['mobile_check', {}]]),
    fauxAssistantMessage(Array.from({ length: 5 }, () => EDIT), { stopReason: 'toolUse' }),
    ...asks(Array.from({ length: more - 1 }, () => ['read_skill', { path: 'game-feel/SKILL.md' }] as const)),
    fauxAssistantMessage('Built the HUD.')
  ])
  expect(await turn()).toMatchObject({ sent: ['mobile_check'], ended, reply, modelCalls: 5 })
})

it('does not count against a turn that began closing at its time limit the tools the assistant asked for before it was told', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    let thinking = () => {}
    const thought = new Promise<void>((resolve) => { thinking = resolve })
    let decide = () => {}
    const turn = await liveTurn([
      () => new Promise((resolve) => {
        decide = () => resolve(fauxAssistantMessage(Array.from({ length: 5 }, () => EDIT), { stopReason: 'toolUse' }))
        thinking()
      }),
      ...asks(Array.from({ length: 3 }, () => HUD)),
      fauxAssistantMessage('Built the HUD.')
    ], 20 * 60_000)
    await thought
    await vi.advanceTimersByTimeAsync(15 * 60_000 + 1000)
    decide()
    expect(await turn()).toMatchObject({ sent: [], ended: [DONE], reply: 'Built the HUD.', turn: { outcome: 'completed', limit: 'time' } })
  } finally { vi.useRealTimers() }
})

it.each([
  { wrote: 'only a remark before a tool that was refused', reply: 'Now the UI fixes.', responses: [
    ...asks([['mobile_check', {}]]), fauxAssistantMessage([fauxText('Now the UI fixes.'), EDIT], { stopReason: 'toolUse' }), fauxAssistantMessage([])
  ] },
  { wrote: 'nothing, though the service has a line to add on what is unverified', reply: '', responses: [
    ...asks([...PLAYED_GAME.slice(0, 3), ['mobile_check', {}]]), fauxAssistantMessage([])
  ] }
])('pauses a closing turn whose assistant wrote $wrote', async ({ responses, reply }) => {
  const turn = await liveTurn(responses)
  expect(await turn()).toMatchObject({ reply, ended: [PAUSED, { ...DONE, ok: false }] })
})

/** A model answer the test lets through by hand, to place it in the turn's time. */
function held(answer: ReturnType<typeof fauxAssistantMessage>) {
  let release = () => {}
  let reach = () => {}
  const reached = new Promise<void>((resolve) => { reach = resolve })
  const step: FauxResponseFactory = () => new Promise((resolve) => {
    release = () => resolve(answer)
    reach()
  })
  return { step, reached, release: () => release() }
}

/**
 * A game the assistant calls done after 10 minutes with nothing played, so the service sends it back. It asks for a tool just
 * before 15 minutes more have passed, is sent back a second time, asks for another just after them, and goes on as `then` says.
 */
async function sentBackTurn(then: FauxResponseStep[]) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const done = held(fauxAssistantMessage('The game is built.'))
    const [inTime, late] = [{ action: 'status' }, { action: 'start' }].map(args => held(asks([['playtest', args]])[0]))
    const turn = await liveTurn([...asks(PLAYED_GAME.slice(0, 3)), done.step, inTime.step, fauxAssistantMessage('Not played yet.'), late.step, ...then])
    await done.reached
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    done.release()
    await inTime.reached
    await vi.advanceTimersByTimeAsync(15 * 60_000 - 1000)
    inTime.release()
    await late.reached
    await vi.advanceTimersByTimeAsync(2000)
    late.release()
    return await turn()
  } finally { vi.useRealTimers() }
}

it('closes a game turn 15 minutes after the assistant was first sent back for evidence, with a reply that names what is unverified', async () => {
  let told = ''
  const turn = await sentBackTurn([(context) => {
    told = JSON.stringify(context.messages.filter(message => message.role === 'toolResult').at(-1)?.content)
    return fauxAssistantMessage('Built, but not played.')
  }])
  expect(turn).toMatchObject({ sent: ['write_file', 'build', 'playtest'], ended: [DONE], turn: { outcome: 'completed', limit: 'review' } })
  expect(told).toMatch(/did not run: the 15 minutes this turn had to finish checking the game are over\. Call no more tools/)
  expect(turn.reply).toMatch(/Built, but not played\.\n\nThis game remains a prototype\. Still unverified: a successful build after the latest edits; /)
})

it('pauses a turn that goes on asking for tools after its 15 minutes of checking, as one that ran out of time', async () => {
  const turn = await sentBackTurn([...asks(Array.from({ length: 4 }, () => ['playtest', { action: 'start' }] as const)), fauxAssistantMessage('Built.')])
  expect(turn).toMatchObject({
    sent: ['write_file', 'build', 'playtest'], turn: { outcome: 'timed_out', limit: 'review' },
    ended: [{ kind: 'error', turnId: 'one', message: 'The turn used the 15 minutes it had to finish checking the game.', resumable: true }, { ...DONE, ok: false }]
  })
})

it('closes a game turn 15 minutes after its look review when the assistant, never sent back for evidence, edits instead of replying', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const late = held(asks([['edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const changed = true' }]])[0])
    let told = ''
    const turn = await liveTurn([...asks(PLAYED_GAME), fauxAssistantMessage('The game works.'), late.step, (context) => {
      told = JSON.stringify(context.messages.filter(message => message.role === 'toolResult').at(-1)?.content)
      return fauxAssistantMessage('Next step: the worktops read blue.')
    }], undefined, played)
    await late.reached
    await vi.advanceTimersByTimeAsync(15 * 60_000 + 1000)
    late.release()
    expect(await turn()).toMatchObject({
      sent: ['write_file', 'build', 'playtest', 'view', 'mobile_check'], ended: [DONE], turn: { outcome: 'completed', limit: 'review' },
      reply: 'The game works.\n\nNext step: the worktops read blue.'
    })
    expect(told).toMatch(/did not run: the 15 minutes this turn had to finish checking the game are over\. Call no more tools/)
  } finally { vi.useRealTimers() }
})
