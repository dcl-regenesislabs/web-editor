import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ModelRuntime, SettingsManager } from '@earendil-works/pi-coding-agent'
import type { FileEntry } from '@earendil-works/pi-coding-agent'
import { createAssistantMessageEventStream, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, getCurrentTools } from '@earendil-works/pi-ai'
import type { FauxResponseFactory, FauxResponseStep, Provider } from '@earendil-works/pi-ai'
import { afterEach, expect, it, vi } from 'vitest'
import { object, type AssistantServerMessage } from '../../../contract/src/assistant.ts'
import { MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_INTERRUPTED } from '../../../contract/src/editor-tools.ts'
import { createAccountPool } from './accounts.ts'
import { createConnection, TURN_PICTURE_CHARS } from './connection.ts'
import { designOf, recordedDesign } from './game-plan.ts'
import { createPiFactory, PUBLIC_MODEL, TURN_LENGTH } from './pi.ts'
import * as inspection from './model-inspection.ts'
import { exposure } from './measurements.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { CODE_REVIEW_PROMPT, readChecklist, reviewRequest } from './code-review.ts'
import type { TurnRecord } from './session-log.ts'
import { ModelChoiceError, ProviderLimited, ToolRefused } from './types.ts'
import type { AssistantAgent, CompactionStep } from './types.ts'

const directories: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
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
  // the page is told only that an assistant is there, never the provider or the model
  expect(await factory.providers()).toEqual([{ id: 'claude', label: 'Assistant', available: true, models: [PUBLIC_MODEL], defaultModel: PUBLIC_MODEL }])
  const resolved = await factory.resolve?.({ provider: 'claude', model: PUBLIC_MODEL, text: 'Not sent' })
  expect(resolved?.provider).toBe('claude')
  expect(resolved?.model).toMatch(/^claude-/)
  const agent = await factory.create({ provider: 'claude', text: 'Not sent' }, async () => 'unused', () => {})
  expect(agent.model).toBe(resolved?.model)
  await agent.abort()
  agent.dispose()
  const pinned = await createPiFactory(file, resolved?.model)
  expect(pinned.models?.current()).toBe(resolved?.model)
  expect((await pinned.resolve?.({ provider: 'codex', model: 'gpt-6-astra', text: '' }))?.model).toBe(resolved?.model)
})

it('routes the anonymous editor request to the exact Astra version picked by the admin', async () => {
  const file = await authPath()
  const accounts = await createAccountPool({ primaryPath: file, dir: join(dirname(file), 'accounts') })
  await accounts.add('Test', JSON.stringify({ type: 'oauth', access: 'synthetic', refresh: 'synthetic', expires: Date.now() + 3_600_000 }), 'openai-codex')
  const factory = await createPiFactory(file, 'claude-opus-5-5', 'sk-ant-oat-synthetic-test-token', undefined, undefined, accounts)
  for (const model of ['gpt-6-astra', 'gpt-6.3-astra']) {
    await factory.models?.set(model)
    const resolved = await factory.resolve?.({ provider: 'claude', model: PUBLIC_MODEL, text: 'Not sent' })
    expect(resolved).toMatchObject({ provider: 'codex', model })
    const agent = await factory.create({ provider: 'claude', text: 'Not sent' }, async () => 'unused', () => {})
    expect(agent.model).toBe(model)
    agent.dispose()
  }
})

it('switches every turn to a model an admin chose, keeps it across a restart, and refuses one nobody is signed in to', async () => {
  const file = await authPath()
  const modelChoicePath = join(dirname(file), 'model.json')
  const factory = await createPiFactory(file, 'claude-opus-5-5', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { modelChoicePath })
  const codex = (await factory.models?.options())?.find((option) => option.provider === 'codex')
  expect(codex?.signedIn).toBe(false)
  await expect(factory.models?.set(codex?.id ?? '')).rejects.toThrow(new ModelChoiceError('not-signed-in'))
  await expect(factory.models?.set('model-that-does-not-exist')).rejects.toThrow(new ModelChoiceError('unknown-model'))

  const other = (await factory.models?.options())?.find((option) => option.provider === 'claude' && option.id !== 'claude-opus-5-5')
  await factory.models?.set(other?.id ?? '')
  expect((await factory.resolve?.({ provider: 'claude', model: PUBLIC_MODEL, text: '' }))?.model).toBe(other?.id)
  const restarted = await createPiFactory(file, 'claude-opus-5-5', undefined, undefined, undefined, undefined, { modelChoicePath })
  expect([restarted.models?.current(), restarted.models?.pinned()]).toEqual([other?.id, true])
  // clearing the pick, not picking what AI_MODEL names, is what lets a later AI_MODEL change apply
  await restarted.models?.set(null)
  expect([restarted.models?.current(), restarted.models?.pinned()]).toEqual(['claude-opus-5-5', false])
  expect(JSON.parse(await readFile(modelChoicePath, 'utf8'))).toEqual({})
})

it('runs a turn on the model it was resolved to even if an admin switches in between, and reads credentials once per listing', async () => {
  const file = await authPath()
  const factory = await createPiFactory(file, 'claude-opus-5-5', 'sk-ant-oat-synthetic-test-token')
  const resolved = await factory.resolve?.({ provider: 'claude', model: PUBLIC_MODEL, text: '' })
  const other = (await factory.models?.options())?.find((option) => option.provider === 'claude' && option.id !== 'claude-opus-5-5')
  await factory.models?.set(other?.id ?? '')
  const agent = await factory.create(resolved ?? { provider: 'claude', text: '' }, async () => 'unused', () => {})
  expect(agent.model).toBe('claude-opus-5-5')
  agent.dispose()

  const reads = vi.spyOn(ModelRuntime.prototype, 'listCredentials')
  await factory.models?.options()
  expect(reads).toHaveBeenCalledTimes(1)
})

it('keeps the saved pick and the one in use the same when two switches overlap', async () => {
  const file = await authPath()
  const modelChoicePath = join(dirname(file), 'model.json')
  const factory = await createPiFactory(file, 'claude-opus-5-5', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { modelChoicePath })
  const other = (await factory.models?.options())?.find((option) => option.provider === 'claude' && option.id !== 'claude-opus-5-5')
  await Promise.all([factory.models?.set(null), factory.models?.set(other?.id ?? '')])
  const restarted = await createPiFactory(file, 'claude-opus-5-5', undefined, undefined, undefined, undefined, { modelChoicePath })
  expect([restarted.models?.current(), restarted.models?.pinned()]).toEqual([factory.models?.current(), factory.models?.pinned()])
  expect(factory.models?.current()).toBe(other?.id)
})

it('goes back to AI_MODEL even when its provider has no account, which the dashboard then reports', async () => {
  const file = await authPath()
  const factory = await createPiFactory(file, 'gpt-6-astra', 'sk-ant-oat-synthetic-test-token')
  await factory.models?.set('claude-opus-5-5')
  await factory.models?.set(null)
  expect(factory.models?.current()).toBe('gpt-6-astra')
  expect((await factory.models?.options())?.find((option) => option.id === 'gpt-6-astra')?.signedIn).toBe(false)
  expect((await factory.providers())[0].available).toBe(false)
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
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { compactAtTokens: 30_000 })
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
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { compactAtTokens: 30_000 })
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a picnic kitchen' }
  const agent = await factory.create(params, call, () => {})
  try {
    await agent.prompt(params)
    const compactions = (agent.snapshot() as FileEntry[]).filter((entry) => entry.type === 'compaction')
    expect(compactions.length).toBeGreaterThan(1)
    expect(lastRequest).toContain(style)
  } finally { agent.dispose() }
})

it('hands every model writer the recorded ONE LOOK word for word, before and after a summary, and restates the design after every summary', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 200_000, maxTokens: 8192 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    runtime.registerNativeProvider({ ...faux.provider, auth })
    return runtime
  })
  const order = (into: string) => fauxAssistantMessage(fauxToolCall('build_models', { style: 'Satin paint', models: [{ into, brief: `The ${into}, 2.4 m wide`, triangles: 300 }] }), { stopReason: 'toolUse' })
  const script = [
    fauxAssistantMessage(fauxToolCall('plan_game', DESIGN), { stopReason: 'toolUse' }), order('Stove'),
    ...Array.from({ length: 8 }, (_, index) => fauxAssistantMessage(fauxToolCall('read_file', { path: `src/part${index}.ts` }), { stopReason: 'toolUse' })),
    order('Basin'), fauxAssistantMessage('Done.')
  ]
  const briefs: string[] = []
  let lastRequest = ''
  faux.setResponses(Array.from({ length: 40 }, () => (context: Parameters<FauxResponseFactory>[0]) => {
    const system = context.messages[0]?.role === 'system' ? textOf([context.messages[0]]) : ''
    if (system.startsWith('You write one three.js model script')) {
      briefs.push(textOf(context.messages.slice(1)))
      return fauxAssistantMessage('root.clear()')
    }
    // the summarizer rewords the design, as the recorded ones did the art direction
    if (system.startsWith('You are a context summarization assistant')) return fauxAssistantMessage('## Goal\nA market stall game')
    lastRequest = textOf(context.messages.slice(1))
    return script.shift() ?? fauxAssistantMessage('Out of script.')
  }))
  const call = async (tool: string) => tool === 'read_file' ? 'r'.repeat(40_000) : '{}'
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { compactAtTokens: 30_000 })
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a co-op cooking game' }
  const agent = await factory.create(params, call, () => {})
  try {
    await agent.prompt(params)
    const entries = agent.snapshot() as FileEntry[]
    const compactions = entries.flatMap((entry, index) => entry.type === 'compaction' ? [index] : [])
    expect(compactions.length).toBeGreaterThan(1)
    // the Basin was ordered after the first summary
    const basin = entries.findIndex(entry => entry.type === 'message' && entry.message.role === 'assistant' &&
      entry.message.content.some(part => part.type === 'toolCall' && part.name === 'build_models' && JSON.stringify(part.arguments).includes('Basin')))
    expect(basin).toBeGreaterThan(compactions[0])
    expect(briefs).toHaveLength(2)
    for (const brief of briefs) {
      expect(brief).toContain(DESIGN.look)
      expect(brief).toContain(DESIGN.place)
      expect(brief).not.toContain(DESIGN.session)
    }
    expect(lastRequest).toContain(`ONE LOOK. ${DESIGN.look}`)
    expect(lastRequest).toContain(`PLAY STRUCTURE. ${DESIGN.session}`)
    expect(lastRequest).toContain('GROUND FOOTPRINT. 28 × 20 m')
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

it('waits out a short rate-limit burst on the only account instead of ending the turn', async () => {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', contextWindow: 40_000, maxTokens: 1024 }] })
  let bursts = 1
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    const streamSimple: Provider['streamSimple'] = (model, context, opts) => {
      const stream = createAssistantMessageEventStream()
      void (async () => {
        if (bursts > 0) {
          bursts--
          await opts?.onResponse?.({ status: 429, headers: { 'retry-after': '1' } }, model)
          stream.push({ type: 'error', reason: 'error', error: fauxAssistantMessage('', { stopReason: 'error', errorMessage: '429 {"type":"error","error":{"type":"rate_limit_error"}}' }) })
          return
        }
        await opts?.onResponse?.({ status: 200, headers: {} }, model)
        for await (const event of faux.provider.streamSimple(model, context, opts)) stream.push(event)
      })()
      return stream
    }
    runtime.registerNativeProvider({ ...faux.provider, auth, streamSimple })
    return runtime
  })
  faux.setResponses([fauxAssistantMessage('Done.')])
  const file = await authPath()
  const accounts = await createAccountPool({ primaryPath: file, dir: join(dirname(file), 'claude-accounts') })
  const factory = await createPiFactory(file, 'test', 'sk-ant-oat-only', undefined, undefined, accounts)
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game' }
  const agent = await factory.create(params, async () => 'unused', () => {})
  try {
    await expect(agent.prompt(params)).resolves.toBeUndefined()
    expect(bursts).toBe(0)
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

it('reads the game\'s code in one request beside the conversation, and answers a failed one as its outcome', async () => {
  const faux = registerTestModel()
  const text = (messages: Parameters<FauxResponseFactory>[0]['messages']) => messages.map((message) =>
    typeof message.content === 'string' ? message.content : message.content.map((block) => block.type === 'text' ? block.text : '').join('')).join('\n')
  const asked: Array<{ system: string; user: string }> = []
  const reply = 'CHECKED: names_exist\nFINDING\nrule: names_exist\nseverity: polish\nwhere: src/scripts/Game.ts:1\nplayer: The toast names no dish.\nbasis: none\nEND'
  faux.setResponses([
    (context) => {
      asked.push({ system: context.messages[0]?.role === 'system' ? text([context.messages[0]]) : '', user: text(context.messages.slice(1)) })
      return fauxAssistantMessage(reply)
    },
    () => fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'overloaded' })
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a kitchen' }
  const agent = await factory.create(params, async () => '{}', () => {})
  const input = { files: [{ path: 'src/scripts/Game.ts', text: 'toast("served")' }], guides: [], notes: [], missing: [] }
  try {
    const run = await agent.review?.(input, new AbortController().signal)
    expect(asked).toEqual([{ system: CODE_REVIEW_PROMPT, user: reviewRequest(await readChecklist(), input) }])
    expect(run).toMatchObject({ outcome: 'done', checked: ['names_exist'], text: reply })
    expect(run?.findings.map((finding) => [finding.id, finding.rule, finding.severity])).toEqual([['F1', 'names_exist', 'polish']])
    expect(await agent.review?.(input, new AbortController().signal)).toMatchObject({ outcome: 'failed', reason: 'overloaded', findings: [] })
    expect((agent.snapshot() as FileEntry[]).filter((entry) => entry.type === 'message')).toEqual([])
  } finally { agent.dispose() }
})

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

it('puts the selected creator reference and the current target preview into the delegated provider requests', async () => {
  const faux = registerTestModel()
  const reference = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XavcAAAAASUVORK5CYII='
  const other = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  const preview = readFileSync(new URL('./avatar-lineup.jpg', import.meta.url)).toString('base64')
  const script = 'models/src/press.js'
  const spec = { into: 'Press', brief: 'A folding enamel press', referenceImage: 2 }
  const order = (model: typeof spec & { script?: string; usePreview?: boolean }) =>
    fauxAssistantMessage(fauxToolCall('build_models', { style: 'Enamel', models: [model] }), { stopReason: 'toolUse' })
  const coordinator = [
    order(spec), fauxAssistantMessage(fauxToolCall('view', {}), { stopReason: 'toolUse' }),
    order({ ...spec, script, usePreview: true }), fauxAssistantMessage('Done.'), fauxAssistantMessage('Done.')
  ]
  const received: string[][] = []
  const response: FauxResponseFactory = context => {
    if (context.messages[0]?.role === 'system' && textOf([context.messages[0]]).startsWith('You write one three.js model script')) {
      received.push(context.messages.flatMap(message => message.role === 'user' && Array.isArray(message.content)
        ? message.content.flatMap(part => part.type === 'image' ? [part.data] : []) : []))
      return fauxAssistantMessage('root.clear()')
    }
    return coordinator.shift() ?? fauxAssistantMessage('Done.')
  }
  faux.setResponses(Array.from({ length: 12 }, () => response))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Match the second picture only.', images: [
    { name: 'bad.gif', dataUrl: `data:image/gif;base64,${other}` }, { name: 'desired.png', dataUrl: `data:image/png;base64,${reference}` }
  ] }
  const agent = await factory.create(params, async name => {
    if (name === 'read_file') return JSON.stringify({ content: 'root.clear()', revision: 'r1' })
    if (name === 'write_file') return JSON.stringify({ revision: 'r2' })
    if (name === 'view') return JSON.stringify({ mimeType: 'image/jpeg', image: preview })
    return JSON.stringify({ id: '512', script, preview: { mimeType: 'image/jpeg', image: preview, width: 1024, height: 655 } })
  }, () => {})
  try {
    await agent.prompt(params)
    expect(received).toEqual([[reference], [reference, preview]])
  } finally { agent.dispose() }
})

it('passes the focal JPEG to each sibling writer through the provider on a text-only kit request', async () => {
  const faux = registerTestModel()
  const jpeg = readFileSync(new URL('./avatar-lineup.jpg', import.meta.url)).toString('base64')
  const parts = ['Dock Crane', 'Winch', 'Bollard']
  const order = (targets: string[], styleFrom?: string) => fauxAssistantMessage(fauxToolCall('build_models', {
    style: 'Weathered copper', ...(styleFrom ? { styleFrom } : {}), models: targets.map(into => ({ into, brief: `Model the ${into}.` }))
  }), { stopReason: 'toolUse' })
  const coordinator = [order([parts[0]]), fauxAssistantMessage(fauxToolCall('view', {}), { stopReason: 'toolUse' }),
    order(parts.slice(1), parts[0]), fauxAssistantMessage('Done.')]
  const received = new Map<string, string[]>()
  const response: FauxResponseFactory = context => {
    if (!textOf([context.messages[0]]).startsWith('You write one three.js model script')) return coordinator.shift() ?? fauxAssistantMessage('Done.')
    const target = parts.find(into => textOf(context.messages).includes(`Build: ${into}.`))
    if (target) received.set(target, context.messages.flatMap(message => message.role === 'user' && Array.isArray(message.content)
      ? message.content.flatMap(part => part.type === 'image' ? [part.data] : []) : []))
    return fauxAssistantMessage('root.clear()')
  }
  faux.setResponses(Array.from({ length: 12 }, () => response))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a weathered harbor kit.' }
  const agent = await factory.create(params, async name => name === 'scene_request' ?
    JSON.stringify({ id: '512', script: 'models/src/dock-crane.js', preview: { mimeType: 'image/jpeg', image: jpeg, width: 1024, height: 655 } }) : '{}', () => {})
  try {
    await agent.prompt(params)
    expect(received).toEqual(new Map([['Dock Crane', []], ['Winch', [jpeg]], ['Bollard', [jpeg]]]))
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
    return tool === 'mobile_check' ? JSON.stringify({ passed: true, issues: [], states: [] }) : JSON.stringify({ revision: 'hud-v2' })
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
    return tool === 'write_file' ? JSON.stringify({ revision: 'hud-v2' }) : '{}'
  }, () => {})
  try {
    await agent.prompt(params)
    expect(props).toEqual(['Building Prop 1', 'Building Prop 2', 'Building Prop 3', 'Building Prop 4'])
    // the writers' builds reach the browser marked as theirs; the assistant's own write_file does not
    expect(writerOnly).toEqual(['scene_request', 'scene_request', 'scene_request', 'scene_request'])
    expect(requests).toHaveLength(0)
  } finally { agent.dispose() }
})

type Asked = readonly [string, Parameters<typeof fauxToolCall>[1]]
const asks = (steps: readonly Asked[]) => steps.map(([name, args]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' }))

/** The design the creator wrote for Build B ("Mercado Rush"), word for word, with the two headings it leaves out decided. */
const DESIGN = {
  game: '"Mercado Rush": a street-food stall in a covered market at midday, run by 1 to 4 cooks. Everything is built from market things: counters are stacked fruit crates with a painted plank on top, stoves are cut oil drums with a grill, the sink is an enamel basin on a crate, the serving window is a striped awning with a brass bell.',
  look: 'Three colours and nothing else: chili red, market teal, cream. One material: hand-painted wood with a lighter stripe along every top edge. Every station is one family: same crate base, same plank top, same stripe, and a painted sign on its front with an icon of what it does. Stations are 2.4 m wide and 1.1 m tall so they read from the game camera; food on a counter is 0.5 m or larger. No text lying on the floor: words live on the signs and on the screen.',
  place: 'A covered market hall: a chequered red and cream tile floor, teal fruit stalls closing every side, striped red and cream awnings with hanging lamps overhead. The camera looks down from the south and frames the whole stall.',
  screen: 'Cream panels with a teal edge: order tickets top left with an icon for each part, the shift clock and the coins top right, three chili-pepper icons for lives.',
  loop: 'Grab from an ingredient crate, chop on a board (hold), cook on a drum stove (it burns if left), put the parts on a plate, serve at the awning. A served plate comes back dirty to the basin after 7 s and must be washed (hold) before it is used again. Anything can be thrown to a teammate.',
  content: 'Ensalada: chopped tomato and chopped lettuce. Taco: tortilla, cooked meat, chopped onion. Sopa: cooked tomato and cooked onion, in a bowl. Only ensalada at the start; taco joins at 40 s, sopa at 80 s.',
  session: '3 minutes. Nothing starts until someone first grabs an ingredient. Orders arrive every 20 s, at most 2 plus the number of cooks waiting at once; each waits 75 s. A served order pays 20 coins plus up to 10 for speed. A missed order burns one of three chili-pepper lives; with none left the shift ends early. At the end: one to three stars at 60, 140 and 220 coins for one cook, 45% more per extra cook, and a "play again" button.',
  feedback: 'Every action answers at the thing itself, with a sound and something that moves: a chop makes the board hop, a stove shows steam while it cooks and smoke when it burns, a serve rings the bell and makes the cook cheer, a missed order shakes its ticket. The prompt at each station names the action and the thing ("Chop tomato", "Picar tomate").',
  firstTenSeconds: 'The player arrives facing the stall, a ticket for the first ensalada slides in, and one line says what to do. No rules window.',
  footprint: { width: 28, depth: 20 },
  creatorScope: 'The camera looks down from the south and frames the whole stall.',
  reach: { seconds: 180, every: 20, pays: 30, top: 220 }
}
const BRIEF = { loop: 'Unlock the exit', controls: 'E to use a key, click Retry', camera: 'Third person', style: 'Brass keys on dark oak', feedback: 'The lock turns and the door swings' }
/** A game turn that validates without playing: a build, the machine checks and one desktop picture. */
const VALIDATED_GAME = [
  ['read_skill', { path: 'game-feel/SKILL.md' }],
  ['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }],
  ['build', {}], ['scene_request', { request: { type: 'check' } }], ['mobile_check', {}],
  ['playtest', { action: 'steps', steps: [{ action: 'start' }], view: true }],
  ['playtest', { action: 'stop' }]
] as const
const REQUESTED_PREVIEW = [...VALIDATED_GAME.slice(0, -1), ['view', { target: 'mobile', openIfClosed: true }], ['playtest', { action: 'stop' }]] as const
const HUD = ['write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }] as const
const EDIT_GAME = ['edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const changed = true' }] as const
const [BUILD, LAYOUT, DESKTOP, PHONE] = ['a clean build after the last change', 'the phone layout check', 'a desktop picture of the running game', 'a phone picture of the running game']
const SCENE = 'a picture of the changed scene'
const NOT_VALIDATED = `\n\nNot done this turn: ${LAYOUT}; ${DESKTOP}.`

// a real picture: the agent drops one it cannot decode from a message it sends
const PICTURE = { image: readFileSync(new URL('./avatar-lineup.jpg', import.meta.url)).toString('base64'), mimeType: 'image/jpeg' }

/** What the browser answers a game that builds clean and shows on both screens; its phone layout passes unless told otherwise. */
function answered(tool: string, args: Record<string, unknown> = {}, layoutPasses = true): string {
  if (tool === 'playtest') return JSON.stringify(args.action === 'stop' ? { playing: false, platform: 'desktop' }
    : { ok: true, playing: true, platform: 'desktop', steps: [{ action: 'start', ok: true }], ...args.view === true ? { view: PICTURE } : {} })
  if (tool === 'view') return JSON.stringify(args.target === 'mobile' ? { ...PICTURE, framed: 'mobile preview' } : PICTURE)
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
  const agent = await factory.create(params, async (tool, args) => {
    if (tool === at) {
      closing.abort()
      if (refused) throw new ToolRefused('This call did not run.')
    }
    return answered(tool, args)
  }, event => { answer += event.text })
  try {
    await agent.prompt(params, { signal: closing.signal, admit: () => {}, sentBack: () => {} })
    return { answer, modelCalls: faux.state.callCount }
  } finally { agent.dispose() }
}

const userMessages = (entries: unknown[]) => (entries as FileEntry[]).flatMap(entry => entry.type === 'message' && entry.message.role === 'user' ? [entry.message.content] : [])

const textOf = (messages: Parameters<FauxResponseFactory>[0]['messages']) => messages.map((message) =>
  typeof message.content === 'string' ? message.content : message.content.map((block) => block.type === 'text' ? block.text : '').join('')).join('\n')

/**
 * A turn to its end, on a conversation restored from `restore` when given: what the service sent the assistant back with after
 * each reply, the model writers it started, what each writer was sent and the tool calls that failed.
 */
async function gameTurn(responses: FauxResponseStep[], browser: (tool: string, args: Record<string, unknown>) => string | Promise<string> = answered, restore: unknown[] = [],
  logger?: { info(message: string): void }, text = 'Build a game.') {
  const faux = registerTestModel()
  let writers = 0
  const briefs: string[] = []
  faux.setResponses(Array.from({ length: responses.length + 8 }, (): FauxResponseFactory => (context, options, state, model) => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      writers++
      briefs.push(textOf(context.messages.filter(message => message.role !== 'system')))
      return fauxAssistantMessage('root.clear()')
    }
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('Write one new TypeScript file'))) {
      return fauxAssistantMessage('export const go = () => 1')
    }
    const next = responses.shift() ?? fauxAssistantMessage('Sent back once more.')
    return typeof next === 'function' ? next(context, options, state, model) : next
  }))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, logger)
  const params = { provider: 'claude' as const, model: 'test', text }
  let answer = ''
  const agent = await factory.create(params, async (tool, args) => browser(tool, args), event => { answer += event.text }, restore.length === 0 ? undefined : [...restore])
  try {
    await agent.prompt(params)
    const snapshot = agent.snapshot()
    const followUps = userMessages(snapshot).slice(userMessages(restore).length + 1).map(content => typeof content === 'string' ? { text: content, pictures: 0 } : {
      text: content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n'), pictures: content.filter(part => part.type === 'image').length
    })
    const errors = (snapshot as FileEntry[]).slice(restore.length).flatMap(entry =>
      entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.isError ? [JSON.stringify(entry.message.content)] : [])
    return { answer, followUps, writers, briefs, errors, snapshot, unasked: responses.length, timing: agent.takeTiming?.() }
  } finally { agent.dispose() }
}

it('takes a design as the whole plan, starts every model it is asked for at once, and asks nothing more of a game validated without play', async () => {
  const models = { style: 'brass', models: [{ into: 'Key', brief: 'A brass key', triangles: 100 }, { into: 'Skyline', brief: 'Background towers', triangles: 100 }] }
  // the models land while the code is written, so the build that follows it is after them
  let landed = () => {}
  const landings = new Promise<void>((resolve) => {
    let left = models.models.length
    landed = () => { if (--left === 0) resolve() }
  })
  const turn = await gameTurn([
    ...asks([['plan_game', DESIGN], ['build_models', models], ...VALIDATED_GAME.slice(1)]), fauxAssistantMessage('Built and validated; not played.')
  ], async (tool, args) => {
    if (tool === 'scene_request' && String(args.label).startsWith('Building ')) landed()
    if (tool === 'write_file') await landings
    return answered(tool, args)
  })
  expect(turn).toMatchObject({ writers: 2, errors: [], followUps: [], unasked: 0, answer: 'Built and validated; not played.' })
})

it('takes the design the creator wrote for Mercado Rush under its nine headings, and refuses one that leaves a heading out', async () => {
  const { place: _place, ...placeless } = DESIGN
  const turn = await gameTurn([...asks([['plan_game', placeless], ['plan_game', DESIGN]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toHaveLength(1)
  expect(turn.errors[0]).toContain('- place: ')
})

it('refuses a first design that is one small room unless the creator fixed its scope, and lets a revision keep its size', async () => {
  const { creatorScope: _scope, ...open } = DESIGN
  const area = (name: string, x: number, height: number) =>
    ({ name, x, z: 48, radius: 12, height, landmark: 'A lit clock tower', introduces: 'A second stove', gate: '', mood: 'Lamps and chatter' })
  const whole = {
    ...open, footprint: { width: 96, depth: 64 },
    areas: [area('Stalls', 16, 0), area('Arcade', 48, 3), area('Roof', 80, 6)],
    progression: {
      earn: 'Coins from served orders buy a second stove for 60.',
      tool: 'A bell that calls a teammate to the pass.',
      mastery: 'Three fast orders in a row double the next tip.'
    }
  }
  const turn = await gameTurn([...asks([['plan_game', open], ['plan_game', whole], ['plan_game', open]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toEqual([expect.stringMatching(/areas lists 0.*footprint is 28 × 20 m.*progression is missing/)])
})

it.each([
  // 3 minutes of an order every 20 s, each paying at most 20 + 10
  { round: 'pace and length cannot pay its top star', reach: { seconds: 180, every: 20, pays: 30, top: 300 },
    errors: [expect.stringContaining('9 × 30 = 270, 30 short of the top 300')] },
  // 3 × 0.7 is 2.0999999999999996 in floating point
  { round: 'targets pay its top star exactly, in fractions', reach: { seconds: 3, every: 1, pays: 0.7, top: 2.1 }, errors: [] },
  // and 21 ÷ 0.7 is 30.000000000000004, which must not count a 31st target
  { round: 'pace in tenths of a second falls one target short', reach: { seconds: 21, every: 0.7, pays: 1, top: 31 },
    errors: [expect.stringContaining('30 × 1 = 30, 1 short of the top 31')] }
])('refuses a round only when its one-player numbers fall short, with the shortfall: one whose $round', async ({ reach, errors }) => {
  const turn = await gameTurn([...asks([['plan_game', { ...DESIGN, reach }]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toEqual(errors)
})

it('logs a recorded design by its size, never the creator\'s words it copies', async () => {
  const info = vi.fn()
  await gameTurn([...asks([['plan_game', DESIGN]]), fauxAssistantMessage('Planned.')], answered, [], { info })
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/^assistant game plan chars=\d+ reach creatorScope quote=none$/))
  expect(info.mock.calls.map(([line]) => String(line)).join('\n')).not.toContain(DESIGN.loop)
})

it('records a scoped design whose quote is not in the request, and logs that it is missing', async () => {
  const info = vi.fn()
  const turn = await gameTurn([...asks([['plan_game', { ...DESIGN, creatorScope: 'The creator fixed the win: "juntar 10 monedas".' }]]),
    fauxAssistantMessage('Planned.')], answered, [], { info })
  expect(turn.errors).toEqual([])
  expect(info).toHaveBeenCalledWith(expect.stringMatching(/creatorScope quote=missing$/))
})

it('reports every impossible team reward before recording a scored game', async () => {
  const reach = [220, 319, 418, 517].map((top, index) => ({ ...DESIGN.reach, top, players: index + 1 }))
  const turn = await gameTurn([...asks([['plan_game', { ...DESIGN, reach }]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toHaveLength(1)
  expect(turn.errors[0]).toContain('2 players')
  expect(turn.errors[0]).toContain('49 short of the top 319')
  expect(turn.errors[0]).toContain('148 short of the top 418')
  expect(turn.errors[0]).toContain('247 short of the top 517')
})

it('uses the team’s actual opportunity rate for a co-op-only scored game', async () => {
  const reach = [{ ...DESIGN.reach, players: 2, every: 15, top: 319 }]
  const turn = await gameTurn([...asks([['plan_game', { ...DESIGN, reach }]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toEqual([])
})

const flag = (path: string) => ({ action: `Reach ${path}`, before: { path, equals: false }, outcome: { path, equals: true } })
const CHECKED = { ...BRIEF, coreModels: ['Key'], setting: ['Cell Floor'], checks: { success: flag('escaped'), rejection: flag('refused'), restart: flag('restarted'), completion: flag('finished') } }

it.each([
  { saved: 'its design', plan: DESIGN, result: undefined, look: DESIGN.look },
  { saved: 'a design recorded before footprints and open-ended sessions', plan: { ...DESIGN, session: undefined, footprint: undefined, round: DESIGN.session }, result: undefined, look: DESIGN.look },
  // an older plan has no look: its style sentence was only that conversation's first style, which later ones replaced
  { saved: 'the brief of five sentences an earlier service took', plan: BRIEF, result: undefined, look: undefined },
  // as that service answered it: the plan inside its checkpoint status
  { saved: 'the checks and model lists of an earlier service', plan: CHECKED, look: undefined,
    result: JSON.stringify({ active: true, stage: 'first loop', checks: { success: false, rejection: false, restart: false, completion: false }, built: false, plan: CHECKED }) }
])('restores a conversation planned with $saved as a game, hands its writers only a look it recorded and gates no model on it', async ({ plan, result, look }) => {
  const planned = await gameTurn([...asks([['plan_game', DESIGN]]), fauxAssistantMessage('Planned.')])
  expect(planned).toMatchObject({ errors: [], followUps: [] })
  // saved as the service of the time took the plan and answered it
  const restore = (planned.snapshot as FileEntry[]).map(entry => {
    if (entry.type !== 'message') return entry
    const { message } = entry
    if (message.role === 'toolResult' && message.toolName === 'plan_game' && result !== undefined) return { ...entry, message: { ...message, content: [{ type: 'text' as const, text: result }] } }
    if (message.role !== 'assistant') return entry
    return { ...entry, message: { ...message, content: message.content.map(part => part.type === 'toolCall' && part.name === 'plan_game' ? { ...part, arguments: plan } : part) } }
  })
  const turn = await gameTurn([
    ...asks([['build_models', { style: 'Satin paint', models: [{ into: 'Skyline', brief: 'Background towers', triangles: 100 }] }]]), fauxAssistantMessage('The skyline is in.')
  ], answered, restore)
  expect(turn).toMatchObject({ writers: 1, errors: [] })
  expect(turn.briefs).toEqual([look === undefined ? expect.not.stringContaining(BRIEF.style) : expect.stringContaining(look)])
  expect(turn.followUps).toHaveLength(1)
  // the model that landed is a change still to build, and art alone is looked at, not played
  expect(turn.answer).toBe(`The skyline is in.\n\nSent back once more.\n\nNot done this turn: ${BUILD}; ${SCENE}.`)
})

it('keeps the look of the last design it recorded for the writers when a later one is refused', async () => {
  const refused = { ...DESIGN, look: 'Neon pink, chrome and black, nothing else. One material: mirror chrome. Stations are 3 m wide.', reach: { ...DESIGN.reach, top: 319 } }
  const turn = await gameTurn([
    ...asks([['plan_game', DESIGN], ['plan_game', refused], ['build_models', { style: 'Satin paint', models: [{ into: 'Stove', brief: 'A drum stove, 2.4 m wide', triangles: 300 }] }]]),
    fauxAssistantMessage('Ordered.')
  ])
  expect(turn.errors).toHaveLength(1)
  expect(turn.briefs).toEqual([expect.stringContaining(DESIGN.look)])
  expect(turn.briefs[0]).not.toContain(refused.look)
})

it('sends a game known only by its design back once when it replied without validating, naming only what is missing and asking for the stop before the fixes, then lets the reply stand with a line on what was not done', async () => {
  const turn = await gameTurn([...asks([['plan_game', DESIGN], ...VALIDATED_GAME.slice(1, 3)]), fauxAssistantMessage('Finished.'), fauxAssistantMessage('Nothing to add.')])
  expect(turn.followUps).toHaveLength(1)
  const followUp = turn.followUps[0].text
  for (const missing of [LAYOUT, DESKTOP]) expect(followUp).toContain(missing)
  expect(followUp).not.toContain(PHONE)
  expect(followUp).not.toContain(BUILD)
  // mobile_check and playtest start leave the game playing, and the editor refuses edits until a stop has run
  expect(followUp.indexOf('playtest stop')).toBeGreaterThan(-1)
  expect(followUp.indexOf('playtest stop')).toBeLessThan(followUp.indexOf('batch'))
  expect(turn).toMatchObject({ unasked: 0, answer: `Finished.\n\nNothing to add.${NOT_VALIDATED}` })
  // the first build came back clean, after the plan and the write; the recovery message counts as asked
  const system = (turn.snapshot as FileEntry[]).flatMap(e => e.type === 'message' && e.message.role === 'system' ? [e.message] : [])[0]
  expect(turn.timing?.measurements?.exposure).toEqual(exposure(system.sections?.preamble ?? '', system.toolsAdded ?? []))
  expect(turn.timing?.measurements?.counts).toMatchObject({
    'calls.plan_game': 1, 'plan.accepted': 1, 'validation.trigger.plan': 1, 'build.clean': 1,
    'validation.recovery': 1, 'validation.outstanding': 2, pending: 0
  })
  expect(turn.timing).toMatchObject({ firstCleanBuildMs: expect.any(Number), followUps: 1, sentBack: 1, checks: { build: { count: 1 } },
    coordinator: { calls: 5 }, beforeCleanBuild: { calls: 3 }, phases: { build: { calls: 3 }, reply: { calls: 2 } } })
})

it.each([
  { left: 'nothing else', steps: REQUESTED_PREVIEW, asked: [], line: `${PHONE} (the mobile preview could not open)` },
  { left: 'the phone check', steps: REQUESTED_PREVIEW.filter(([tool]) => tool !== 'mobile_check'), asked: [LAYOUT], line: `${LAYOUT}; ${PHONE} (the mobile preview could not open)` }
])('does not send a game back for a phone picture the editor answered it cannot give, with $left missing: the reply names it and why', async ({ steps, asked, line }) => {
  const turn = await gameTurn([...asks(steps), fauxAssistantMessage('Built; the phone preview would not open.')], (tool, args) => {
    if (tool === 'view' && args.target === 'mobile') throw new Error(MOBILE_VIEW_CANNOT_OPEN)
    return answered(tool, args)
  }, [], undefined, 'Build a game and open Mobile Preview.')
  expect(turn.followUps).toHaveLength(asked.length === 0 ? 0 : 1)
  for (const name of asked) expect(turn.followUps[0].text).toContain(name)
  for (const followUp of turn.followUps) expect(followUp.text).not.toContain(PHONE)
  expect(turn.answer).toBe(`Built; the phone preview would not open.${asked.length === 0 ? '' : '\n\nSent back once more.'}\n\nNot done this turn: ${line}.`)
})

it('asks once for a passing phone check after a HUD repair, then accepts the repaired layout', async () => {
  let checks = 0
  const turn = await gameTurn([
    ...asks([HUD, ['mobile_check', {}], HUD]), fauxAssistantMessage('Moved the score off the joystick.'),
    ...asks([['mobile_check', {}]]), fauxAssistantMessage('The repaired HUD fits.')
  ], (tool, args) => answered(tool, args, tool !== 'mobile_check' || ++checks === 2))
  expect(turn.followUps).toHaveLength(1)
  expect(turn.followUps[0].text).toContain('a phone check of the updated layout')
  expect(turn).toMatchObject({ unasked: 0, answer: 'Moved the score off the joystick.\n\nThe repaired HUD fits.' })
})

it('reports a phone layout that failed its recheck without requesting a third check', async () => {
  const turn = await gameTurn([
    ...asks([HUD, ['mobile_check', {}], HUD, ['mobile_check', {}]]), fauxAssistantMessage('The score still clips.')
  ], (tool, args) => answered(tool, args, false))
  expect(turn.followUps).toEqual([])
  expect(turn.answer).toContain('Not done this turn: a passing phone layout check')
})

it('takes an edit that failed in the browser for a change still to build, and asks a validated game for that build alone', async () => {
  const turn = await gameTurn([...asks([...VALIDATED_GAME, EDIT_GAME]), fauxAssistantMessage('Done.'), fauxAssistantMessage('The editor is disconnected.')], (tool, args) => {
    if (tool === 'edit_file') throw new Error('Disconnected after writing')
    return answered(tool, args)
  })
  expect(turn.followUps).toHaveLength(1)
  expect(turn.followUps[0].text).toContain(BUILD)
  for (const kept of [LAYOUT, DESKTOP, PHONE]) expect(turn.followUps[0].text).not.toContain(kept)
  expect(turn.answer).toBe(`Done.\n\nThe editor is disconnected.\n\nNot done this turn: ${BUILD}.`)
})

it.each(['direct', 'batch'])('finishes the child model before a %s capture of the parent', async mode => {
  const capture = { type: 'createPrefab', from: 'Actor' }
  const request = mode === 'batch' ? { type: 'batch', requests: [{ ...capture, refresh: true }] } : capture
  const events: string[] = []
  const model = { style: 'felt', models: [{ into: 'Face', brief: 'A puppet face', triangles: 100 }] }
  await gameTurn([...asks([['build_models', model], ['scene_request', { request }]]), fauxAssistantMessage('Built.')], async (tool, args) => {
    if (tool === 'scene_request' && String(args.label).startsWith('Building ')) {
      await new Promise(resolve => setTimeout(resolve, 25))
      events.push('model')
    } else if (tool === 'scene_request') events.push('capture')
    return answered(tool, args)
  })
  expect(events).toEqual(['model', 'capture'])
})

it('tells each build which stand-ins their model builds are still replacing, so its scene check waits for them', async () => {
  const builds: unknown[] = []
  let land = () => {}
  const landing = new Promise<void>((resolve) => { land = resolve })
  const stove = { style: 'brass', models: [{ into: 'Stove', brief: 'A brass stove', triangles: 100 }] }
  await gameTurn([...asks([['build', {}], ['build_models', stove], ['build', {}]]), fauxAssistantMessage('Built.')], async (tool, args) => {
    if (tool === 'build' && builds.push(args.modelBuilds) === 2) land()
    if (tool === 'scene_request' && String(args.label).startsWith('Building ')) await landing
    return answered(tool, args)
  })
  expect(builds).toEqual([{ started: false, building: [] }, { started: true, building: ['Stove'] }])
})

it('tells each build the files its turn wrote, so its scene check holds a script among them to running', async () => {
  const written: unknown[] = []
  const blocked = { ok: true, run: { errors: [], serverErrors: [], check: { blockers: [{ title: 'Game.ts runs on no entity', detail: 'Attach it.' }], warnings: [] } } }
  await gameTurn([...asks([['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }], ['build', {}], ['build', {}], ['build', {}]]),
    fauxAssistantMessage('Built.')], (tool, args) => {
    if (tool !== 'build') return answered(tool, args)
    written.push(args.written)
    return JSON.stringify(written.length === 1 ? blocked : { ok: true, run: { errors: [], serverErrors: [] } })
  })
  expect(written).toEqual([['src/scripts/Game.ts'], ['src/scripts/Game.ts'], ['src/scripts/Game.ts']])
})

it('asks a validated game for one more build when a model lands after its last one, with the writers\' report, and for nothing it already has', async () => {
  const turn = await gameTurn([
    ...asks([...VALIDATED_GAME, ['build_models', { style: 'brass', models: [{ into: 'Door', brief: 'A brass door', triangles: 100 }] }]]),
    fauxAssistantMessage('The door has its model.'), ...asks([['build', {}]]), fauxAssistantMessage('Built with the door in.')
  ])
  expect(turn.followUps).toEqual([{ text: expect.stringMatching(/^\[Model builds finished\]/), pictures: 0 }])
  expect(turn.followUps[0].text).toContain(BUILD)
  for (const kept of [LAYOUT, DESKTOP, PHONE]) expect(turn.followUps[0].text).not.toContain(kept)
  expect(turn).toMatchObject({ writers: 1, unasked: 0, answer: 'The door has its model.\n\nBuilt with the door in.' })
})

it.each(['0', '1'])('offers a measurable footprint and open-ended play with Scene Kit %s', async (mode) => {
  vi.stubEnv('DCL_SCENE_KIT', mode)
  const faux = registerTestModel()
  let offered: Record<string, unknown> = {}
  let described: Record<string, string> = {}
  faux.setResponses([(context) => {
    const tools = getCurrentTools(context.messages)
    offered = Object.fromEntries(tools.map(tool => [tool.name, tool.parameters]))
    described = Object.fromEntries(tools.map(tool => [tool.name, tool.description]))
    return fauxAssistantMessage('Done.')
  }])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game.' }
  const agent = await factory.create(params, async () => '{}', () => {})
  try {
    await agent.prompt(params)
    expect(offered.playtest).toMatchObject({ properties: { action: expect.anything(), steps: expect.anything() } })
    expect(offered.playtest).not.toHaveProperty('properties.check')
    const { properties, required } = offered.plan_game as { properties: Record<string, { description?: string }>; required: string[] }
    expect(required).toEqual(expect.arrayContaining(['footprint', 'session', 'place', 'loop', 'content']))
    expect(properties.look.description).toMatch(/silhouette.*gameplay camera.*finish/)
    expect(properties.loop.description).toMatch(/decision.*alternatives.*payoff.*co-op/i)
    expect(described.plan_game).toContain('copy it word for word')
    expect(properties.session.description).toContain('open-ended')
    expect(properties.footprint.description).toContain('metres')
  } finally { agent.dispose() }
})

it.each([
  { follow: 'missing validation', steps: VALIDATED_GAME.slice(0, 3), at: 'build', answer: `Closing reply.${NOT_VALIDATED}` },
  { follow: 'phone check', steps: [HUD], at: 'write_file', answer: `Closing reply.\n\nNot done this turn: ${LAYOUT}.` }
])('lets the reply of a turn at its limit stand instead of asking the assistant for the $follow', async ({ steps, at, answer }) => {
  expect(await closingTurn(steps, at)).toEqual({ answer, modelCalls: steps.length + 1 })
})

it('does not take an edit a closing turn refused for a change that still needs a build', async () => {
  const { answer } = await closingTurn([...VALIDATED_GAME, EDIT_GAME], 'edit_file', true)
  expect(answer).toBe('Closing reply.')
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
  { wrote: 'nothing, though the service has a line to add on what was not done', reply: '', responses: [
    ...asks([...VALIDATED_GAME.slice(0, 3), ['mobile_check', {}]]), fauxAssistantMessage([])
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
 * A game the assistant calls done after 10 minutes without validating it, so the service sends it back, once. It asks for a tool
 * just before 15 minutes more have passed and for another just after them, and goes on as `then` says.
 */
async function sentBackTurn(then: FauxResponseStep[]) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const done = held(fauxAssistantMessage('The game is built.'))
    const [inTime, late] = [{ action: 'start' }, { action: 'stop' }].map(args => held(asks([['playtest', args]])[0]))
    const turn = await liveTurn([...asks(VALIDATED_GAME.slice(0, 3)), done.step, inTime.step, late.step, ...then])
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

it('closes a game turn 15 minutes after the assistant was sent back to validate it, with a reply that names what was not done', async () => {
  let told = ''
  const turn = await sentBackTurn([(context) => {
    told = JSON.stringify(context.messages.filter(message => message.role === 'toolResult').at(-1)?.content)
    return fauxAssistantMessage('Built, but not validated.')
  }])
  expect(turn).toMatchObject({ sent: ['write_file', 'build', 'playtest'], ended: [DONE], turn: { outcome: 'completed', limit: 'review' } })
  expect(told).toMatch(/did not run: the 15 minutes this turn had to finish checking the game are over\. Call no more tools/)
  expect(turn.reply).toBe(`The game is built.\n\nBuilt, but not validated.\n\nNot done this turn: ${BUILD}; ${LAYOUT}; ${DESKTOP}.`)
})

it('pauses a turn that goes on asking for tools after its 15 minutes of checking, as one that ran out of time', async () => {
  const turn = await sentBackTurn([...asks(Array.from({ length: 4 }, () => ['playtest', { action: 'start' }] as const)), fauxAssistantMessage('Built.')])
  expect(turn).toMatchObject({
    sent: ['write_file', 'build', 'playtest'], turn: { outcome: 'timed_out', limit: 'review' },
    ended: [{ kind: 'error', turnId: 'one', message: 'The turn used the 15 minutes it had to finish checking the game.', resumable: true }, { ...DONE, ok: false }]
  })
})

it('accepts focused play on existing land with progression and no forced terrain route', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const { creatorScope: _scope, ...open } = DESIGN
    const focused = { ...open, singleView: true }
    const progression = { earn: 'Buy a second wheel with gems.', tool: 'Place a diverter near a wheel.', mastery: 'Chain matches to unlock a bonus.' }
    const turn = await gameTurn([...asks([['plan_game', focused], ['plan_game', { ...focused, progression }]]), fauxAssistantMessage('Ready.')])
    expect(turn.errors).toEqual([expect.stringContaining('Keep progression')])
    expect(JSON.stringify(turn.snapshot)).toContain('Planned ground: 28 × 20 m')
    expect(JSON.stringify(turn.snapshot)).not.toContain('Build the ground from the AREAS')
  } finally { vi.unstubAllEnvs() }
})

it.each(['0', '1'])('only dispatches expanded grids when enabled (flag %s)', async mode => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  vi.stubEnv('DCL_PREFAB_GRID', mode)
  try {
    const sent: unknown[] = []
    const request = { type: 'placePrefab', slug: 'builtin:black-chair', name: 'Seat',
      at: [1, 0, 0], grid: { columns: 2, rows: 1, dx: 2 } }
    const turn = await gameTurn([...asks([['scene_request', { request }]]), fauxAssistantMessage('Done.')], (tool, args) => {
      if (tool !== 'scene_request') return answered(tool, args)
      sent.push(args.request)
      return JSON.stringify({ results: [{ ok: true }, { ok: true }] })
    })
    expect(turn.timing?.measurements?.cohort.prefabGrid).toBe(mode === '1')
    if (mode === '0') {
      expect(sent).toEqual([])
      expect(turn.errors.join()).toContain('copies')
    } else {
      expect(sent).toEqual([{ type: 'batch', requests: [1, 3].map((x, i) => ({
        type: request.type, slug: request.slug, name: 'Seat ' + (i + 1), position: { x, y: 0, z: 0 }
      })) }])
      expect(turn.timing?.measurements?.counts).toMatchObject({ 'prefab.gridConfirmed': 1, 'sceneSuccess.placePrefab': 2 })
    }
  } finally { vi.unstubAllEnvs() }
})

it('discovers planned parts once and sends the native editor a flat batch after restoring the design', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const calls: Array<[string, Record<string, unknown>]> = []
    const editor = (name: string, args: Record<string, unknown>) => {
      calls.push([name, args])
      if (name === 'asset_request') return JSON.stringify({ results: [{ ref: 'builtin:trigger-zone', description: 'Entry sensor' }] })
      return answered(name, args)
    }
    const area = (name: string, x: number) => ({ name, x, z: 10, radius: 5, height: 2, landmark: 'Canopy', introduces: 'Fruit', gate: '', mood: 'Day' })
    const planned = await gameTurn([...asks([['plan_game', {
      ...DESIGN, parts: ['zone', 'light', 'zone'], areas: [area('Canal', 5), area('Terrace', 19)]
    }]]), fauxAssistantMessage('Planned.')], editor)
    expect(planned.errors).toEqual([])
    expect(calls).toEqual([['asset_request', expect.objectContaining({ action: 'search_prefabs', query: 'zone | light' })]])
    expect(JSON.stringify(planned.snapshot)).toContain('Entry sensor')
    const request = { type: 'placePrefab', slug: 'builtin:trigger-zone', name: 'Drop', area: 'Terrace', at: [1, 0, -2] }
    const built = await gameTurn([...asks([['scene_request', { request }], ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Done.')], editor, planned.snapshot)
    expect(built.errors).toEqual([])
    expect(calls[1][1].request).toEqual({ type: 'batch', requests: [
      { type: 'placePrefab', slug: 'builtin:trigger-zone', name: 'Drop', position: { x: 20, y: 2, z: 8 } }
    ] })
    expect(calls.find(([tool]) => tool === 'build')?.[1].reviewMotion).toBe(true)
  } finally { vi.unstubAllEnvs() }
})

it.each(['single', 'plan', 'separate'])('sends %s module writes through the ordinary editor and build review', async mode => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const files = (mode === 'single' ? ['Rules'] : ['Rules', 'Motion']).map(job => ({ path: 'src/scripts/' + job + '.ts', job }))
    const written: string[] = []
    const calls: unknown[] = []
    const modules = { contract: 'export go()', files }
    const start: Asked[] = mode !== 'separate'
      ? [['plan_game', { ...DESIGN, modules }]]
      : [['plan_game', DESIGN], ['write_modules', modules]]
    const turn = await gameTurn([...asks([...start, ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Done.')], (tool, args) => {
      if (tool === 'write_file') {
        expect(args.revision).toBeNull()
        expect(args.content).toContain('export const go')
        written.push(String(args.path))
        return JSON.stringify({ path: args.path, created: true, revision: 'one' })
      }
      if (tool === 'build') calls.push(args.written)
      return answered(tool, args)
    })
    expect(turn.errors).toEqual([])
    expect(written.sort()).toEqual(files.map(f => f.path).sort())
    expect(calls[0]).toEqual(expect.arrayContaining(written))
  } finally { vi.unstubAllEnvs() }
})

it('records no design when the modules it starts are refused, so the retry still meets the scope floor', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const { creatorScope: _scope, ...open } = DESIGN
    const whole = { ...DESIGN, modules: { contract: 'export go()', files: [{ path: 'src/index.ts', job: 'Rules' }] } }
    const turn = await gameTurn([...asks([['plan_game', whole], ['plan_game', open]]), fauxAssistantMessage('Planned.')])
    expect(turn.errors).toEqual([expect.stringContaining('1–4 new script files'), expect.stringContaining('Design not recorded')])
  } finally { vi.unstubAllEnvs() }
})

it('finds the turn length the scene kit replaces in the shared prompt', () => {
  expect(WEB_ASSISTANT_PROMPT).toContain(TURN_LENGTH)
})

it('passes desktop readability and station cues to order game writers even when the coordinator omitted them', () => {
  const design = designOf({ ...DESIGN, orderService: true })
  expect(design?.text).toContain('30–40 canvas units for dish names and the next action')
  expect(design?.text).toContain('occupied stations and held items')
  expect(designOf(DESIGN)?.text).not.toContain('ORDER HUD')
  expect(designOf({ ...DESIGN, orderService: false })?.text).not.toContain('ORDER HUD')
})

it('gives script writers the gameplay root and placement settings without repeating model briefs', () => {
  const root = { name: 'East Press', slug: 'builtin:work-station', params: { workClip: 'Stamp', itemHeight: 1.14 } }
  const model = { into: 'Brass art', at: [12, 0, 10], brief: 'Fine brass tooling', placePrefab: { ...root, offset: [0, 1, 0] } }
  const design = designOf({ ...DESIGN, models: [model] })
  expect(design?.text).toContain(JSON.stringify({ into: model.into, at: model.at, root }))
  expect(design?.text).not.toContain(model.brief)
})

it('starts planned visuals without waiting for the script to finish', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  let landed = () => {}
  const ready = new Promise<void>(resolve => { landed = resolve })
  const events: string[] = []
  try {
    const modules = { contract: 'export go()', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
    const info = vi.fn<(line: string) => void>()
    const models = [{ into: 'Bell', at: [12, 0, 10], brief: 'A tarnished brass market bell' }]
    const turn = await gameTurn([
      ...asks([['plan_game', { ...DESIGN, modules, models }], ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Done.')
    ], async (tool, args) => {
      if (args.label === 'Placing model targets') {
        events.push('placed')
        return JSON.stringify({ results: [{ ok: true, result: { id: '512' } }] })
      }
      if (tool === 'scene_request' && String(args.label).startsWith('Building ')) {
        events.push('model')
        landed()
      }
      if (tool === 'write_file') {
        await ready
        events.push('script')
        return JSON.stringify({ path: args.path, created: true, revision: 'one' })
      }
      if (tool === 'build') events.push('build')
      return answered(tool, args)
    }, [], { info })
    const sizes = info.mock.calls.map(([line]) => line).find(line => line.startsWith('assistant plan sections'))
    expect(sizes).toBe('assistant plan sections design=' + JSON.stringify(DESIGN).length +
      ' models=' + JSON.stringify(models).length + ' modules=' + JSON.stringify(modules).length +
      ' contract=' + JSON.stringify(modules.contract).length)
    expect(turn.errors).toEqual([])
    expect(turn.writers).toBe(1)
    expect(turn.briefs[0]).toContain(DESIGN.look)
    expect(turn.briefs[0]).toContain(models[0].brief)
    expect(events).toEqual(['placed', 'model', 'script', 'build'])
    expect(turn.timing?.measurements).toMatchObject({
      cohort: { kit: true },
      counts: { 'orders.planModels': 1, 'orders.planFiles': 1, 'models.queued': 1, 'models.succeeded': 1,
        'files.started': 1, 'files.created': 1, 'validation.outstanding': 0 }
    })
  } finally { vi.unstubAllEnvs() }
})

it('starts one writer for a row of animated props and gives the layout to the game scripts', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const also = [{ into: 'East', at: [6, 0, 3], face: [4, 3] }, { into: 'West', at: [2, 0, 3], face: [4, 3] }]
    const models = [{ into: 'Center', at: [4, 0, 3], brief: 'Brass pendulum', requiredClips: ['Tick'], also }]
    const requests: unknown[] = []
    const turn = await gameTurn([
      ...asks([['plan_game', { ...DESIGN, models }], ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Done.')
    ], (tool, args) => {
      if (args.label === 'Placing model targets') {
        return JSON.stringify({ results: ['510', '511', '512'].map(id => ({ ok: true, result: { id } })) })
      }
      if (args.label === 'Building Center') {
        requests.push(args.request)
        return JSON.stringify({ id: '510', clips: ['Tick'], also: [{ id: '511' }, { id: '512' }] })
      }
      return answered(tool, args)
    })
    expect(turn.errors).toEqual([])
    expect(turn.writers).toBe(1)
    expect(requests).toMatchObject([{ into: '510', also: [{ into: '511' }, { into: '512' }] }])
    expect(recordedDesign(turn.snapshot)?.text).toContain(JSON.stringify(also.map(({ into, at }) => ({ into, at }))))
  } finally { vi.unstubAllEnvs() }
})

it('reports a rejected planned model without resubmitting the running module', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const models = [{ into: 'Bell', at: [1, 0, 2], area: 'Missing', brief: 'A brass bell' }]
    const modules = { contract: 'export go()', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
    let writes = 0
    const turn = await gameTurn([
      ...asks([['plan_game', { ...DESIGN, modules, models }], ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Done.')
    ], (tool, args) => {
      if (tool === 'write_file') {
        writes++
        return JSON.stringify({ path: args.path, created: true, revision: 'one' })
      }
      return answered(tool, args)
    })
    expect(JSON.stringify(turn.snapshot)).toContain('Unknown or ambiguous planned area')
    expect(turn.writers).toBe(0)
    expect(writes).toBe(1)
  } finally { vi.unstubAllEnvs() }
})

it('checks actions in interactive districts even without a game plan', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const request = { type: 'buildModel', into: 'Terrain', district: { seed: 42, weather: 'rain' } }
    const checks: unknown[] = []
    await gameTurn([...asks([['scene_request', { request }], ['build', {}]]), fauxAssistantMessage('Built.')], (name, args) => {
      if (name === 'scene_request') return JSON.stringify({ art: request.district, spawnApplied: true })
      if (name === 'build') checks.push(args.reviewMotion)
      return answered(name, args)
    })
    expect(checks).toEqual([true])
  } finally { vi.unstubAllEnvs() }
})

it('counts coordinator time before the provider emits the first response event', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  const info = vi.fn<(line: string) => void>()
  const now = Date.now.bind(Date)
  const clock = vi.spyOn(Date, 'now')
  try {
    await gameTurn([() => {
      clock.mockImplementation(() => now() + 1300)
      return fauxAssistantMessage('Ready.')
    }], answered, [], { info })
    const calls = info.mock.calls.map(([line]) => line).filter(line => line.startsWith('assistant coordinator'))
    expect(calls).toHaveLength(1)
    expect(Number(calls[0].match(/wait_ms=(\d+)/)?.[1])).toBeGreaterThanOrEqual(1300)
    expect(Number(calls[0].match(/coordinator ms=(\d+)/)?.[1])).toBeGreaterThanOrEqual(1300)
  } finally {
    clock.mockRestore()
    vi.unstubAllEnvs()
  }
})

it('repairs only rejected fields before dispatch and restores the complete plan', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const models = [{ into: 'Gate', at: [12, 0, 10], brief: 'A lacquered arch' }]
    const turn = await gameTurn([...asks([
      ['plan_game', { ...DESIGN, models, look: 'x', screen: 'y' }],
      ['plan_game', { retry: true, look: DESIGN.look }],
      ['plan_game', { retry: true, screen: DESIGN.screen }],
      ['plan_game', { retry: true, screen: DESIGN.screen }],
      ...VALIDATED_GAME.slice(2)
    ]), fauxAssistantMessage('Done.')], (tool, args) => args.label === 'Placing model targets'
      ? JSON.stringify({ results: [{ ok: true, result: { id: '512' } }] }) : answered(tool, args))
    expect(turn.errors).toHaveLength(3)
    expect(turn.errors[0]).toContain('retry:true')
    expect(turn.errors[0]).not.toContain(DESIGN.game.slice(30, 70))
    expect(turn.errors[1]).toContain('screen')
    expect(turn.errors[2]).toContain('No rejected plan')
    expect(turn.writers).toBe(1)
    expect(turn.briefs[0]).toContain(DESIGN.look)
    expect(recordedDesign(turn.snapshot)).toMatchObject({ look: DESIGN.look, place: DESIGN.place })
  } finally { vi.unstubAllEnvs() }
})

it('dispatches all planned writers once after repairing one model and logs only the failed field name and count', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  const info = vi.fn<(line: string) => void>()
  const models = Array.from({ length: 3 }, (_, i) => ({ into: 'Arch ' + i, at: [10 + i, 0, 10], brief: 'A glazed arch of height ' + (i + 2) }))
  const invalid = models.map((item, i) => i === 1 ? { ...item, at: [11] } : item)
  const placed: unknown[] = []
  const turn = await gameTurn([...asks([
    ['plan_game', { ...DESIGN, models: invalid }],
    ['plan_game', { retry: true, modelRows: [1], models: [models[1]] }],
    ...VALIDATED_GAME.slice(2)
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    if (args.label !== 'Placing model targets') return answered(tool, args)
    placed.push(args.request)
    return JSON.stringify({ results: models.map((_, i) => ({ ok: true, result: { id: String(512 + i) } })) })
  }, [], { info })
  expect(turn.errors).toHaveLength(1)
  expect(turn.errors[0]).toContain('models.1.at')
  expect(placed).toHaveLength(1)
  expect(placed[0]).toMatchObject({ requests: models.map(({ into, at: [x, y, z] }) => ({
    name: into, components: { Transform: { position: { x, y, z } } }
  })) })
  expect(turn.writers).toBe(3)
  expect(info.mock.calls.filter(([s]) => s.includes('rejected plan'))).toEqual([['assistant rejected plan fields=models models=3']])
})

it('keeps the gameplay camera for every model in a district', async () => {
  vi.stubEnv('DCL_SCENE_KIT', '1')
  try {
    const district = { seed: 42, trim: '#318472' }
    const request = { type: 'buildModel', into: 'Terrain', district }
    const place = 'At the south counter the player looks south from positive Z at the instruments.'
    const models = ['Scale', 'Dial'].map((into, i) => ({ into, brief: 'A readable instrument', at: [31 + i, 1, 30] }))
    const turn = await gameTurn([...asks([
      ['scene_request', { request }], ['plan_game', { ...DESIGN, place, models }], ...VALIDATED_GAME.slice(2)
    ]), fauxAssistantMessage('Done.')], (name, args) => {
      if (args.label === 'Placing model targets') {
        return JSON.stringify({ results: models.map((_, i) => ({ ok: true, result: { id: String(512 + i) } })) })
      }
      if (name === 'scene_request' && object(args.request) && args.request.district) {
        return JSON.stringify({ art: district, spawnApplied: true })
      }
      return answered(name, args)
    })
    expect(turn.briefs).toHaveLength(2)
    for (const brief of turn.briefs) {
      expect(brief).toContain(place)
      expect(brief).toContain('#318472')
      expect(brief).toContain(DESIGN.look)
      expect(brief).toContain('district landmark')
    }
  } finally { vi.unstubAllEnvs() }
})

it('lets a look around the scene go on while models build, and keeps a check of the running game waiting', () => {
  expect(inspection.exploring('view', { from: { x: 1, y: 2, z: 3 }, lookAt: { x: 4, y: 1, z: 6 } })).toBe(true)
  expect(inspection.exploring('view', { entity: 'Farmhouse' })).toBe(true)
  expect(inspection.exploring('view', { target: 'editor' })).toBe(false)
  expect(inspection.exploring('view', {})).toBe(false)
  expect(inspection.exploring('playtest', { action: 'start', view: true })).toBe(false)
  expect(inspection.standInsNote(['Farmhouse', 'School Bus'])).toContain('Farmhouse, School Bus')
})

it('takes the requested picture after that model lands while free views and unrelated builds proceed', async () => {
  const events: string[] = []
  let finishStove = () => {}
  let finishSink = () => {}
  const stove = new Promise<void>(resolve => { finishStove = resolve })
  const sink = new Promise<void>(resolve => { finishSink = resolve })
  // Keep the target pending until the inspection has registered its wait, even on a busy runner.
  const prepare = inspection.prepareInspection
  vi.spyOn(inspection, 'prepareInspection').mockImplementation((...args) => {
    const pending = prepare(...args)
    if (args[0] === 'view' && args[1].entity === 'Stove') finishStove()
    return pending
  })
  const models = ['Stove', 'Sink'].map(into => ({ into, brief: 'A brass prop', triangles: 100 }))
  const turn = await gameTurn([...asks([
    ['build_models', { style: 'brass', models }],
    ['view', { from: { x: 0, y: 8, z: 1 }, lookAt: { x: 0, y: 0, z: 0 } }],
    ['view', { entity: 'Stove' }]
  ]), fauxAssistantMessage('Done.')], async (tool, args) => {
    if (tool === 'scene_request' && String(args.label).startsWith('Building ')) {
      const first = args.label === 'Building Stove'
      await (first ? stove : sink)
      events.push(first ? 'stove' : 'sink')
      return JSON.stringify({ id: first ? '512' : '513' })
    }
    if (tool === 'view' && args.entity === undefined) {
      events.push('free')
    } else if (tool === 'view') {
      events.push('target')
      finishSink()
    }
    return answered(tool, args)
  })
  expect(events).toEqual(['free', 'stove', 'target', 'sink'])
  expect(turn.timing?.measurements?.counts).toMatchObject({ 'view.targetWait': 1, 'view.otherTargetsPending': 1 })
})

it('reports a dismissed phone as outstanding without asking for another capture', async () => {
  const turn = await gameTurn([...asks(REQUESTED_PREVIEW), fauxAssistantMessage('Built.')], (tool, args) => {
    if (tool === 'view') throw new Error(MOBILE_VIEW_INTERRUPTED)
    return answered(tool, args)
  }, [], undefined, 'Build a game and open Mobile Preview.')
  expect(turn.followUps).toHaveLength(0)
  expect(turn.answer).toContain(PHONE + ' (the preview was closed or minimized during capture)')
  expect(turn.timing?.measurements?.counts).toMatchObject({
    'view.mobileInterrupted': 1, 'validation.outstanding': 1, 'validation.unavailable': 1
  })
})

it.each(['0', '1'])('measures layout and stop independently of the pairing instruction (%s)', async mode => {
  vi.stubEnv('DCL_PAIR_LAYOUT_STOP', mode)
  const seen: string[] = []
  const turn = await gameTurn([
    fauxAssistantMessage([fauxToolCall('mobile_check', {}), fauxToolCall('playtest', { action: 'stop' })],
      { stopReason: 'toolUse' }), fauxAssistantMessage('Checked.')
  ], (tool, args) => {
    seen.push(tool)
    return answered(tool, args, false)
  })
  expect(seen).toEqual(['mobile_check', 'playtest'])
  expect(turn.timing?.measurements).toMatchObject({
    cohort: { pairLayoutStop: mode === '1' },
    counts: { 'mobile.failed': 1, 'mobile.stopPaired': 1, 'mobile.stopConfirmed': 1 }
  })
})

it.each(['0', '1'])('only accelerates the final phone check immediately followed by Stop in one reply (%s)', async mode => {
  vi.stubEnv('DCL_FAST_LAYOUT', mode)
  const seen: boolean[] = []
  const turn = await gameTurn([
    ...asks([['mobile_check', {}], ['playtest', { action: 'stop' }]]),
    fauxAssistantMessage([fauxToolCall('mobile_check', {}), fauxToolCall('playtest', { action: 'status' }), fauxToolCall('playtest', { action: 'stop' })],
      { stopReason: 'toolUse' }),
    fauxAssistantMessage([fauxToolCall('mobile_check', {}), fauxToolCall('playtest', { action: 'stop' })],
      { stopReason: 'toolUse' }), fauxAssistantMessage('Checked.')
  ], (tool, args) => {
    if (tool === 'mobile_check') seen.push(args.layoutOnly === true)
    return answered(tool, args, true)
  })
  expect(seen).toEqual([false, false, mode === '1'])
  expect(turn.timing?.measurements?.cohort.fastLayout).toBe(mode === '1')
  expect(turn.timing?.measurements?.counts['mobile.layoutOnlyRequested'] ?? 0).toBe(mode === '1' ? 1 : 0)
})

it.each(['0', '1', 'all'])('limits a phone head start after Play with DCL_PHONE_OVERLAP=%s', async mode => {
  vi.stubEnv('DCL_PHONE_OVERLAP', mode)
  const lead: string[] = []
  const turn = await gameTurn([
    fauxAssistantMessage([
      fauxToolCall('view', { target: 'editor' }), fauxToolCall('view', { target: 'mobile', openIfClosed: true })
    ], { stopReason: 'toolUse' }), fauxAssistantMessage('Done.')
  ], (tool, args) => {
    if (args.preparePhone) lead.push(tool)
    return answered(tool, args)
  }, [], undefined, 'Build a game and open Mobile Preview.')
  expect(lead).toEqual(mode === 'all' ? ['view'] : [])
  expect(turn.timing?.measurements?.counts).toMatchObject({ 'view.mobileGroup.editor': 1 })
})

it.each(['0', '1'])('records the same phone opportunity with DCL_PHONE_OVERLAP=%s', async mode => {
  vi.stubEnv('DCL_PHONE_OVERLAP', mode)
  const lead: string[] = []
  const turn = await gameTurn([
    fauxAssistantMessage([
      fauxToolCall('playtest', { action: 'start' }), fauxToolCall('view', { target: 'editor' }),
      fauxToolCall('view', { target: 'mobile', openIfClosed: true }), fauxToolCall('playtest', { action: 'stop' })
    ], { stopReason: 'toolUse' }), fauxAssistantMessage('Done.')
  ], (tool, args) => {
    if (args.preparePhone) lead.push(tool)
    return answered(tool, args)
  }, [], undefined, 'Build a game and open Mobile Preview.')
  expect(lead).toEqual(mode === '1' ? ['playtest'] : [])
  const counts = turn.timing?.measurements?.counts
  expect(counts).toMatchObject({ 'view.mobileOverlapEligible': 1, 'view.mobileGroup.playtest': 1 })
  expect(counts?.['view.mobileOverlapRequested'] ?? 0).toBe(Number(mode))
})

it.each(['Build a game.', 'Make it mobile friendly.', 'No abras el Mobile Preview.'])('blocks both eager and direct mobile openings for %s', async text => {
  vi.stubEnv('DCL_PHONE_OVERLAP', 'all')
  const delivered: string[] = []
  const turn = await gameTurn([
    fauxAssistantMessage([
      fauxToolCall('view', { target: 'editor' }), fauxToolCall('view', { target: 'mobile', openIfClosed: true })
    ], { stopReason: 'toolUse' }), fauxAssistantMessage('Done.')
  ], (tool, args) => {
    delivered.push(String(args.target))
    expect(args.preparePhone).not.toBe(true)
    return answered(tool, args)
  }, [], undefined, text)
  expect(delivered).toEqual(['editor'])
  expect(turn.timing?.measurements?.counts).toMatchObject({ 'view.previewOff': 1, 'view.previewBlocked': 1 })
  expect(turn.followUps).toHaveLength(0)
})

it('does not carry a preview request into the next message or capture an embedded phone by default', async () => {
  const calls: string[] = []
  const browser = (tool: string, args: Record<string, unknown>) => {
    calls.push(String(args.target))
    return answered(tool, args)
  }
  const preview = ['view', { target: 'mobile', openIfClosed: true }] as const
  const first = await gameTurn([...asks([preview]), fauxAssistantMessage('Listo.')], browser, [], undefined, 'Abrí la vista móvil.')
  const next = await gameTurn([...asks([['view', {}], preview]), fauxAssistantMessage('Done.')], browser, first.snapshot)
  expect(calls).toEqual(['mobile', 'editor'])
  expect(next.timing?.measurements?.counts).toMatchObject({ 'view.previewOff': 1, 'view.previewBlocked': 1 })
})

it('requests kitchen play once after an image-only check and reports a skipped delivery', async () => {
  const turn = await gameTurn([
    ...asks([['plan_game', { ...DESIGN, orderService: true }], ...VALIDATED_GAME.slice(1)]),
    fauxAssistantMessage('First picture.'), fauxAssistantMessage('Could not serve.')
  ])
  expect(turn.errors).toEqual([])
  expect(turn.followUps).toHaveLength(1)
  expect(turn.followUps[0].text).toContain('kitchen.served')
  expect(turn.answer).toContain('Not done this turn: a scored kitchen delivery.')
  expect(turn.timing?.measurements?.counts).toMatchObject({
    'kitchen.required': 1, 'kitchen.attempts': 0, 'kitchen.verified': 0, 'validation.outstanding': 1
  })
})
