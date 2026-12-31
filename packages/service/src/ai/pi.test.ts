import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ModelRuntime, SettingsManager } from '@earendil-works/pi-coding-agent'
import type { FileEntry } from '@earendil-works/pi-coding-agent'
import { createAssistantMessageEventStream, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, getCurrentTools } from '@earendil-works/pi-ai'
import type { FauxResponseFactory, FauxResponseStep, Provider } from '@earendil-works/pi-ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { object, type AssistantServerMessage } from '../../../contract/src/assistant.ts'
import { readSceneDesign } from '../../../contract/src/scene-design.ts'
import { createSkillsComponent } from '../adapters/skills.ts'
import { createAccountPool } from './accounts.ts'
import { createConnection } from './connection.ts'
import { REVIEW_PROMPT, REVISION_PROMPT } from './craft.ts'
import { designOf, recordedDesign } from './game-plan.ts'
import { MODEL_WRITER_PROMPT } from './model-writer-prompt.ts'
import { MODULE_PROMPT } from './module-writer.ts'
import { createPiFactory, exploring, PUBLIC_MODEL, standInsNote } from './pi.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { CODE_REVIEW_PROMPT, readChecklist, reviewRequest } from './code-review.ts'
import type { Intent } from './turn-intent.ts'
import type { TurnRecord } from './session-log.ts'
import { ModelChoiceError, ProviderLimited, ToolRefused } from './types.ts'
import type { AssistantAgent, CompactionStep } from './types.ts'
import type { WalletSounds } from './make-sounds.ts'
import { createWalletImages, type WalletImages } from './thumbnail.ts'
import { tone, wav } from '../testing/wav.ts'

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

it('offers Opus 5.6 to admins and runs on it only once one picks it', async () => {
  const factory = await createPiFactory(await authPath(), 'claude-opus-5-5', 'sk-ant-oat-synthetic-test-token')
  expect(await factory.models?.options()).toContainEqual({ provider: 'claude', id: 'claude-opus-5-6', signedIn: true })
  const asked = { provider: 'claude', model: PUBLIC_MODEL, text: 'Not sent' } as const
  expect((await factory.resolve?.(asked))?.model).toBe('claude-opus-5-5')
  await factory.models?.set('claude-opus-5-6')
  expect((await factory.resolve?.(asked))?.model).toBe('claude-opus-5-6')
  const agent = await factory.create({ provider: 'claude', text: 'Not sent' }, async () => 'unused', () => {})
  expect(agent.model).toBe('claude-opus-5-6')
  agent.dispose()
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
    fauxAssistantMessage(fauxToolCall('write_file', { intent: 'edit', path: 'src/game.ts', content: 'export {}', revision: null }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('read_file', { path: 'src/index.ts' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('build', {}), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('read_file', { path: 'src/hud.ts' }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('read_file', { path: 'src/file.ts' }), { stopReason: 'toolUse' }),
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
    fauxAssistantMessage(fauxToolCall('build_models', { intent: 'asset', style, models: [{ into: 'Stove', brief: 'A stove, 1 m wide', triangles: 300 }] }), { stopReason: 'toolUse' }),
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
    fauxAssistantMessage(fauxToolCall('plan_game', {
      ...DESIGN, defer: { models: 'Order appliances separately', modules: 'Using kit behaviors' }
    }), { stopReason: 'toolUse' }), order('Stove'),
    fauxAssistantMessage(fauxToolCall('scene_request', { request: { type: 'sceneLight', ambient: '#8070cd' } }), { stopReason: 'toolUse' }),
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
  const call = async (tool: string, args: Record<string, unknown>) => {
    if (tool === 'scene_request' && object(args.request) && args.request.type === 'sceneLight') {
      return JSON.stringify({ hour: 22, ambient: '#8070cd', brightness: 1 })
    }
    return tool === 'read_file' ? 'r'.repeat(40_000) : '{}'
  }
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
    expect(lastRequest).toContain('#8070cd')
    expect(briefs[1]).toContain('#8070cd')
    expect(briefs).toHaveLength(2)
    for (const brief of briefs) {
      expect(brief).toContain(DESIGN.look)
      expect(brief).toContain(DESIGN.place)
      expect(brief).toContain(DESIGN.firstTenSeconds)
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

function registerTestModel(contextWindow = 40_000, reasoning = false) {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', reasoning, input: ['text', 'image'], contextWindow, maxTokens: 1024 }] })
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

it('sends the provider medium effort for the assistant, its writers, repairs and reviews', async () => {
  const faux = registerTestModel(400_000, true)
  const image = (await readFile(new URL('./avatar-lineup.jpg', import.meta.url))).toString('base64')
  const prompts = { repair: REVISION_PROMPT, review: REVIEW_PROMPT, module: MODULE_PROMPT, model: MODEL_WRITER_PROMPT }
  const replies = { repair: 'no patch', review: '{"finding":"ok","edits":[]}', module: 'export const go = 1', model: 'root.clear()' }
  const modules = { contract: 'export go', files: [{ path: 'src/scripts/Press.ts', job: 'Run the press' }] }
  const coordinator = [
    fauxAssistantMessage(fauxToolCall('plan_game', { intent: 'edit', ...DESIGN, modules }), { stopReason: 'toolUse' }),
    fauxAssistantMessage(fauxToolCall('build_models', { style: 'Steel', models: [{ into: 'Press', brief: 'A working press' }] }), { stopReason: 'toolUse' })
  ]
  const efforts: Record<string, unknown[]> = {}
  const response: FauxResponseFactory = (context, options) => {
    const system = JSON.stringify(context.messages[0])
    const role = (Object.keys(prompts) as (keyof typeof prompts)[]).find((name) => system.includes(JSON.stringify(prompts[name]).slice(1, -1)))
    ;(efforts[role ?? 'assistant'] ??= []).push(options !== undefined && 'reasoning' in options ? options.reasoning : undefined)
    return role === undefined ? coordinator.shift() ?? fauxAssistantMessage('Done.') : fauxAssistantMessage(replies[role])
  }
  faux.setResponses(Array.from({ length: 24 }, () => response))
  let exports = 0
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Add a press' }
  const agent = await factory.create(params, async (name, args) => {
    if (name === 'write_file') return JSON.stringify({ path: args.path, created: true, revision: 'one' })
    if (args.label === 'Building Press' && ++exports === 1) throw new Error('The model script failed: too small')
    return JSON.stringify({ id: '512', script: 'models/src/press.js', model: 'models/press.glb', sourceHash: 'hash', clips: [],
      preview: { mimeType: 'image/jpeg', image, width: 1024, height: 655 } })
  }, () => {})
  try {
    await agent.prompt(params)
    expect(new Set(efforts.assistant)).toEqual(new Set(['medium']))
    expect(efforts).toMatchObject({ model: ['medium', 'medium'], repair: ['medium'], review: ['medium'], module: ['medium'] })
  } finally { agent.dispose() }
})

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
    fauxAssistantMessage(fauxToolCall('build_models', { intent: 'asset', style: 'Steel', models: [{ into: 'Press', brief: 'A working press', triangles: 1000 }] }), { stopReason: 'toolUse' }),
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
    fauxAssistantMessage(fauxToolCall('build_models', { intent: 'asset', style: 'Enamel', models: [model] }), { stopReason: 'toolUse' })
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
    intent: 'asset', style: 'Weathered copper', ...(styleFrom ? { styleFrom } : {}), models: targets.map(into => ({ into, brief: `Model the ${into}.` }))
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

it('drains builds submitted during the build follow-up, sent as the writers\' own, and caps further writer rounds', async () => {
  const faux = registerTestModel()
  const hud = { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }
  const requests = [
    fauxAssistantMessage(fauxToolCall('read_skill', { intent: 'edit', path: 'game-feel/SKILL.md' }), { stopReason: 'toolUse' }),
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
const callsFor = (intent?: Intent) => (steps: readonly Asked[]) => steps.map(([name, args], index) =>
  fauxAssistantMessage(fauxToolCall(name, index === 0 && intent ? { intent, ...args } : args), { stopReason: 'toolUse' }))
const asks = callsFor('edit')
const newGame = callsFor('game')
const scenery = callsFor('scene')
const planning = callsFor('plan')
const unclassified = callsFor()

/** The design the creator wrote for Build B ("Mercado Rush"), word for word, with the two headings it leaves out decided. */
const DESIGN = {
  world: 'interior',
  playthrough: {
    shortcut: 'Keep chopping the first order.',
    change: 'A steaming pot warns the cook to leave the board or lose the soup. Resume chopping after serving.',
    mastery: 'Prepare the next order while keeping two soups off the boil.',
    action: 'chop', defeat: false
  },
  bindings: { owner: 'server', targets: ['Board'], actions: [{ id: 'chop', target: 'Board', input: 'hold', result: 'slice', via: 'work-station', avatar: 'chop', motion: 'knife stroke', contact: 'board height', feedback: 'tap on contact', cancel: 'release' }] },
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
/** A game turn that finishes after a clean build and scene checks. */
const VALIDATED_GAME = [
  ['read_skill', { path: 'game-feel/SKILL.md' }],
  ['write_file', { path: 'src/scripts/Game.ts', content: 'export {}', revision: null }],
  ['build', {}], ['scene_request', { request: { type: 'check' } }]
] as const
const HUD = ['write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)', revision: null }] as const
const EDIT_GAME = ['edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const changed = true' }] as const
const [BUILD, LAYOUT, DESKTOP, PHONE] = ['a clean build after the last change', 'the phone layout check', 'a desktop picture of the running game', 'a phone picture of the running game']
const SCENE = 'a picture of the changed scene'

// a real picture: the agent drops one it cannot decode from a message it sends
const PICTURE = { image: readFileSync(new URL('./avatar-lineup.jpg', import.meta.url)).toString('base64'), mimeType: 'image/jpeg' }

function answered(tool: string, args: Record<string, unknown> = {}): string {
  if (tool === 'scene_request' && object(args.request) && args.request.type === 'sceneSettings') return JSON.stringify({ previewReady: true })
  return tool === 'view' ? JSON.stringify(PICTURE) : '{"ok":true}'
}

/** A turn that reaches its limit while `at` is in the browser, or queued behind it when `refused`; the assistant then replies. */
async function closingTurn(steps: readonly Asked[], at: string, refused = false) {
  const faux = registerTestModel()
  faux.setResponses([...asks(steps), fauxAssistantMessage('Closing reply.')])
  const closing = new AbortController()
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Update the existing game.' }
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
  logger?: { info(message: string): void }, text = 'Update the current scene.', images?: { name: string; dataUrl: string }[], media?: WalletImages) {
  const faux = registerTestModel()
  let writers = 0
  const briefs: string[] = []
  const references: string[][] = []
  const moduleBriefs: string[] = []
  faux.setResponses(Array.from({ length: responses.length + 8 }, (): FauxResponseFactory => (context, options, state, model) => {
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('You write one three.js model script'))) {
      writers++
      briefs.push(textOf(context.messages.filter(message => message.role !== 'system')))
      references.push(context.messages.flatMap(m => Array.isArray(m.content)
        ? m.content.flatMap(part => part.type === 'image' ? [part.data] : []) : []))
      return fauxAssistantMessage('root.clear()')
    }
    if (context.messages.some(message => message.role === 'system' && JSON.stringify(message.content).includes('Write one new TypeScript file'))) {
      moduleBriefs.push(textOf(context.messages.filter(message => message.role !== 'system')))
      return fauxAssistantMessage('export const go = () => 1')
    }
    const next = responses.shift() ?? fauxAssistantMessage('Sent back once more.')
    return typeof next === 'function' ? next(context, options, state, model) : next
  }))
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, logger)
  const params = { provider: 'claude' as const, model: 'test', text, images }
  let answer = ''
  const agent = await factory.create(params, async (tool, args) => browser(tool, args), event => { answer += event.text }, restore.length === 0 ? undefined : [...restore], media)
  try {
    await agent.prompt(params)
    const snapshot = agent.snapshot()
    const followUps = userMessages(snapshot).slice(userMessages(restore).length + 1).map(content => typeof content === 'string' ? { text: content, pictures: 0 } : {
      text: content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n'), pictures: content.filter(part => part.type === 'image').length
    })
    const errors = (snapshot as FileEntry[]).slice(restore.length).flatMap(entry =>
      entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.isError ? [JSON.stringify(entry.message.content)] : [])
    return { answer, followUps, writers, briefs, references, moduleBriefs, errors, snapshot, unasked: responses.length, timing: agent.takeTiming?.() }
  } finally { agent.dispose() }
}

describe('background sounds', () => {
  const turn = async (generate: WalletSounds['generate'], messages: Array<Array<'make' | 'write' | 'build'>>) => {
    const faux = registerTestModel()
    const bell = { name: 'bell', kind: 'effect', description: 'A brass bell struck once', seconds: 1 }
    const calls = {
      make: fauxToolCall('make_sounds', { intent: 'edit', sounds: [bell] }), build: fauxToolCall('build', {}),
      write: fauxToolCall('write_file', { path: 'src/bell.ts', content: 'export {}', revision: null })
    }
    faux.setResponses([
      ...messages.map((names) => fauxAssistantMessage(names.map((name) => calls[name]), { stopReason: 'toolUse' })),
      ...Array.from({ length: 6 }, () => fauxAssistantMessage('Done.'))
    ])
    const events: string[] = []
    const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
    const params = { provider: 'claude' as const, model: 'test', text: 'Add a bell.' }
    const images = { ...createWalletImages(undefined, undefined, 0), sounds: { refusal: async () => null, generate } }
    const agent = await factory.create(params, async (tool, args) => {
      const request = object(args.request) ? args.request : {}
      events.push(tool === 'scene_request' ? String(request.type) : tool)
      if (request.type === 'soundPaths') return JSON.stringify({ paths: ['assets/audio/generated/bell.mp3'] })
      if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
      return answered(tool, args)
    }, () => {}, undefined, images)
    try {
      await agent.prompt(params)
      return { events, sent: userMessages(agent.snapshot()).slice(1).map((content) => JSON.stringify(content)), waits: agent.takeTiming?.()?.waits ?? {} }
    } finally { agent.dispose() }
  }
  const later = () => new Promise((resolve) => setTimeout(resolve, 150))
  const bell = async () => { await later(); return wav(1, tone) }
  const order = (events: string[]) => events.filter((event) => ['soundPaths', 'write_file', 'saveSound', 'build'].includes(event))
  it('continues writing but waits for sound files before building', async () => {
    const made = await turn(bell, [['make'], ['write'], ['build']])
    expect(order(made.events)).toEqual(['soundPaths', 'write_file', 'saveSound', 'build'])
    expect(made.waits['build:sounds']).toBeGreaterThan(0)
    expect(made.sent.some((text) => text.includes('ound'))).toBe(false)
  })

  it.each([['make', 'build'], ['build', 'make']] as const)('waits when one message asks for %s and %s', async (first, second) => {
    const made = await turn(bell, [[first, second]])
    expect(order(made.events)).toEqual(['soundPaths', 'saveSound', 'build'])
  })

  it('reports a failed sound without saving it', async () => {
    const failed = await turn(async () => { await later(); throw new Error('The sound model did not make it: blocked') }, [['make'], ['write']])
    expect(failed.events).not.toContain('saveSound')
    expect(failed.sent[0]).toContain('Sounds NOT made')
    expect(failed.sent[0]).toContain('assets/audio/generated/bell.mp3: The sound model did not make it: blocked')
  })
})

describe('game plan sounds', () => {
  const bell = { name: 'bell', kind: 'effect', description: 'A brass bell struck once', seconds: 1 }
  const modules = { contract: 'Use Board', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
  const plan = { ...DESIGN, modules, defer: { models: 'Use existing art' } }
  const play = async (generate?: WalletSounds['generate']) => {
    const events: string[] = []
    let told = ''
    const [first, ...rest] = newGame([['plan_game', { ...plan, sounds: [bell, bell] }], ['plan_game', { retry: true, sounds: [bell] }], ['build', {}]])
    const looked: FauxResponseFactory = (context) => {
      told = JSON.stringify(context.messages.filter(message => message.role !== 'user'))
      return first
    }
    const turn = await gameTurn([looked, ...rest, fauxAssistantMessage('Done.')], (tool, args) => {
      const request = object(args.request) ? args.request : {}
      events.push(tool === 'scene_request' ? String(request.type) : tool)
      if (request.type === 'soundPaths') return JSON.stringify({ paths: ['assets/audio/generated/bell-2.mp3'] })
      if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
      return tool === 'write_file' ? JSON.stringify({ created: true }) : answered(tool, args)
    }, [], undefined, 'Make a cooking game.', undefined, { ...createWalletImages(undefined, undefined, 0),
      ...generate === undefined ? {} : { sounds: { refusal: async () => null, generate } } })
    return { ...turn, told, sounds: events.filter(event => ['soundPaths', 'saveSound', 'build'].includes(event)) }
  }
  it('rejects duplicate names, then gives module writers the saved paths', async () => {
    const made = await play(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); return wav(1, tone) })
    expect(made.errors).toEqual([expect.stringContaining('Each sound needs a name of its own')])
    expect(made.sounds).toEqual(['soundPaths', 'saveSound', 'build'])
    expect(made.moduleBriefs).toEqual([expect.stringContaining('assets/audio/generated/bell-2.mp3 (effect): A brass bell struck once')])
    expect(made.told).toContain('Start make_sounds alongside models and modules')
    expect(made.told).toContain('It is the Sound plugin, already added')
    expect(made.told).toContain('include world, modules, models and sounds together')
  })

  it('keeps writing modules and reports the missing sound when generation fails', async () => {
    const failed = await play(async () => { throw new Error('blocked') })
    expect(failed.moduleBriefs).toHaveLength(1)
    expect(JSON.stringify(failed.snapshot)).toContain('assets/audio/generated/bell-2.mp3: blocked')
  })

  it('builds without ordering sounds when the provider is unavailable', async () => {
    const without = await play()
    expect(without.told).not.toContain('make_sounds')
    expect(without.told).toContain('use the closest and say so')
    expect(without.told).toContain('include world, modules and models together')
    expect(without.sounds).toEqual(['build'])
  })
})

it('hands the paths of planned sounds to modules written after the design was revised', async () => {
  const sounds = [{ name: 'bell', kind: 'effect', description: 'A brass bell struck once', seconds: 1 }]
  const modules = { contract: 'Use Board', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
  const turn = await gameTurn([...newGame([
    ['plan_game', { ...DESIGN, sounds, defer: { models: 'Use existing art', modules: 'Waits for the look' } }],
    ['plan_game', { revise: designOf(DESIGN)!.revision!, look: 'Enamel and copper' }], ['write_modules', modules], ['build', {}]
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    const request = object(args.request) ? args.request : {}
    if (request.type === 'soundPaths') return JSON.stringify({ paths: ['assets/audio/generated/bell-2.mp3'] })
    if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
    return tool === 'write_file' ? JSON.stringify({ created: true }) : answered(tool, args)
  }, [], undefined, 'Make a cooking game.', undefined, { ...createWalletImages(undefined, undefined, 0),
    sounds: { refusal: async () => null, generate: async () => wav(1, tone) } })
  expect(turn.errors).toEqual([])
  expect(turn.moduleBriefs).toEqual([expect.stringContaining('Enamel and copper')])
  expect(turn.moduleBriefs[0]).toContain('assets/audio/generated/bell-2.mp3 (effect): A brass bell struck once')
})

it('rejects invalid dialogue before starting work and restores the actual saved path and cast on edit', async () => {
  const voice = { speaker: 'Chef', profile: 'announcer', transcript: 'Last order!' }
  const sounds = [{ name: 'last-call', kind: 'voice', description: 'Urgent and close.', seconds: 2, voice }]
  const cue = { source: 'generated', clip: 'last-call', owner: 'src/scripts/Board.ts', emitter: 'Board',
    trigger: 'enter within 2m', volume: 0.7, playback: 'once', stop: 'rearm beyond 4m', fallback: 'show the line' }
  const modules = { contract: 'Use Board', files: [{ path: cue.owner, job: 'Cues' }] }
  const plan = { ...DESIGN, sounds, modules, defer: { models: 'Keep Board' } }
  const generate = vi.fn(async () => wav(1, tone))
  const path = 'assets/audio/generated/last-call-2.mp3'
  const saved = 'assets/audio/generated/last-call-3.mp3'
  const events: string[] = []
  const browser = (tool: string, args: Record<string, unknown>) => {
    const request = object(args.request) ? args.request : {}
    if (request.type === 'soundPaths') { events.push('reserve'); return JSON.stringify({ paths: [path] }) }
    if (request.type === 'saveSound') return JSON.stringify({ path: saved })
    if (tool === 'write_file') return JSON.stringify({ created: true })
    return answered(tool, args)
  }
  const media = { ...createWalletImages(undefined, undefined, 0), sounds: { refusal: async () => null, generate } }
  const rejected = await gameTurn([...newGame([
    ['plan_game', { ...plan, soundCues: 'silent' }],
    ['plan_game', { retry: true, soundCues: [{ ...cue, source: 'library', clip: 'coin' }] }],
    ['plan_game', { retry: true, soundCues: [{ ...cue, clip: 'unknown' }] }],
    ['plan_game', { retry: true, soundCues: [{ ...cue, owner: 'src/scripts/Lost.ts' }] }],
    ['plan_game', { retry: true, soundCues: [cue, cue] }],
    ['plan_game', { retry: true, soundCues: [{ ...cue, playback: 'loop' }] }]
  ]), fauxAssistantMessage('Stopped.')], browser, [], undefined, 'Make a voiced game.', undefined, media)
  expect(rejected.errors).toEqual(['silent', 'trigger', 'unknown', 'owner', 'one owner', 'once'].map(s => expect.stringContaining(s)))
  expect(rejected.moduleBriefs).toHaveLength(0)
  expect(generate).not.toHaveBeenCalled()
  const turn = await gameTurn([...newGame([
    ['plan_game', { ...plan, soundCues: [cue] }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], browser, [], undefined, 'Make a cooking game with the chef saying “Last order!”', undefined, media)
  expect(turn.errors).toEqual([])
  expect(generate).toHaveBeenCalledOnce()
  expect(turn.moduleBriefs).toHaveLength(1)
  const revision = recordedDesign(turn.snapshot)!.revision!
  const edit = await gameTurn([...asks([
    ['make_sounds', { intent: 'edit', sounds: [{ ...sounds[0], name: 'call-again', voice: { ...voice, profile: 'shadow' } }] }],
    ['plan_game', { revise: revision, look: 'Copper' }], ['write_modules', modules], ['build', {}]
  ]), fauxAssistantMessage('Done.')], browser, turn.snapshot, undefined, 'Change the look.', undefined, media)
  expect(edit.errors).toEqual([expect.stringContaining('Keep the announcer profile')])
  expect(edit.moduleBriefs).toHaveLength(1)
  expect(turn.moduleBriefs[0]).toContain(path)
  expect(edit.moduleBriefs[0]).not.toContain(path)
  expect(edit.moduleBriefs[0].split(saved)).toHaveLength(2)
  for (const brief of [turn.moduleBriefs[0], edit.moduleBriefs[0]]) {
    for (const word of ['Chef', voice.transcript, cue.trigger, cue.stop, cue.fallback]) expect(brief).toContain(word)
  }
  const replacement = { ...cue, source: 'library', clip: 'coin', fallback: 'flash the score' }
  const replaced = await gameTurn([...asks([
    ['plan_game', { revise: revision, soundCues: [{ ...cue, source: 'existing', clip: saved, playback: 'loop' }] }],
    ['plan_game', { revise: revision, soundCues: [replacement] }], ['write_modules', modules], ['build', {}]
  ]), fauxAssistantMessage('Done.')], browser, turn.snapshot, undefined, 'Replace the chef voice with a coin effect.', undefined, media)
  expect(replaced.errors).toEqual([expect.stringContaining('Set voice playback to once')])
  expect(replaced.moduleBriefs[0]).toContain('coin')
  expect(replaced.moduleBriefs[0]).not.toContain(saved)
  expect(replaced.moduleBriefs[0]).not.toContain(voice.transcript)
  const restored = recordedDesign(replaced.snapshot)!
  expect(restored.audio?.clips ?? []).toEqual([])
  expect(events).toEqual(['reserve'])
})

it('keeps standalone casting across reconnects and respects a recast after an unrelated design revision', async () => {
  const profiles: string[] = []
  const media: WalletImages = { ...createWalletImages(undefined, undefined, 0), sounds: {
    refusal: async () => null,
    generate: async request => {
      if (request.voice) profiles.push(request.voice.profile)
      return wav(1, tone)
    }
  } }
  const line = (name: string, choice: { profile?: string; recast?: boolean } = {}) => ({
    name, kind: 'voice', description: 'Urgent.', seconds: 2, voice: { speaker: 'Chef', transcript: 'Last order!', ...choice }
  })
  const turn = (steps: Asked[], restore: unknown[] = []) =>
    gameTurn([...asks([...steps, ['build', {}]]), fauxAssistantMessage('Done.')], (tool, args) => {
      const request = object(args.request) ? args.request : {}
      if (request.type === 'soundPaths') return JSON.stringify({ paths: [`assets/audio/generated/line-${profiles.length}.mp3`] })
      if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
      return answered(tool, args)
    }, restore, undefined, 'Add the new line for Chef.', undefined, media)

  const first = await turn([['make_sounds', { sounds: [line('call', { profile: 'announcer' })] }]])
  expect(first.errors).toEqual([])
  const second = await turn([
    ['make_sounds', { sounds: [line('wrong', { profile: 'shadow' })] }],
    ['plan_game', { ...DESIGN, sounds: [line('repeat')] }],
    ['make_sounds', { sounds: [line('change', { profile: 'shadow', recast: true })] }],
    ['plan_game', { revise: designOf(DESIGN)!.revision!, look: 'Copper' }]
  ], first.snapshot)
  expect(second.errors).toEqual([expect.stringContaining('Keep the announcer profile')])
  expect(recordedDesign(second.snapshot)?.audio?.clips[0].voice?.profile).toBe('announcer')
  const third = await turn([['make_sounds', { sounds: [line('later')] }]], second.snapshot)
  expect(third.errors).toEqual([])
  expect(profiles).toEqual(['announcer', 'announcer', 'shadow', 'shadow'])
})

it('approves a custom voice once in a game plan and reuses it privately after reconnecting', async () => {
  const id = 'voice_synthetic_saved_123'
  const saved = new Map<string, string>()
  const events: string[] = []
  const createVoice = vi.fn(async () => { events.push('create'); return id })
  const generate = vi.fn<WalletSounds['generate']>(async () => wav(1, tone))
  const media: WalletImages = {
    ...createWalletImages(undefined, undefined, 0),
    voices: {
      async save(key, value) { saved.set(key, value) },
      async read(key) { return saved.get(key) ?? '' }
    },
    sounds: { refusal: async () => null, createVoice, generate }
  }
  const custom = {
    closest: 'shadow', reason: 'The stock voice lacks the soft crackle of the kitchen spirit.',
    description: 'A fictional English-speaking kitchen spirit with a hollow, crackling whisper.',
    scriptHint: 'When the last of the market lights goes out, I still hear your footsteps moving between the empty tables.'
  }
  const voice = { speaker: 'Ember', transcript: 'Last order!', custom }
  const line = { name: 'last-order', kind: 'voice', seconds: 2, description: 'Quietly.', voice }
  const browser = vi.fn((tool: string, args: Record<string, unknown>) => {
    const request = object(args.request) ? args.request : {}
    if (request.type === 'confirmVoices') { events.push('approve'); return JSON.stringify({ approved: true }) }
    if (request.type === 'soundPaths') return JSON.stringify({ paths: [`assets/audio/generated/line-${generate.mock.calls.length}.mp3`] })
    if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
    return answered(tool, args)
  })
  const first = await gameTurn([...newGame([
    ['plan_game', { ...DESIGN, sounds: [line], defer: { models: 'Keep Board', modules: 'Use kit' } }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], browser, [], undefined, 'Give Ember a custom voice.', undefined, media)
  expect(first.errors).toEqual([])
  const next = { speaker: 'Ember', transcript: 'Closing time!' }
  const edit = await gameTurn([...asks([
    ['make_sounds', { sounds: [{ ...line, name: 'closing', voice: next }] }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], browser, first.snapshot, undefined, 'Add another line for Ember.', undefined, media)
  expect(edit.errors).toEqual([])
  expect(events).toEqual(['approve', 'create'])
  expect(createVoice).toHaveBeenCalledWith({ description: custom.description, scriptHint: custom.scriptHint }, expect.any(AbortSignal))
  expect(saved.size).toBe(1)
  expect(generate.mock.calls.map(([request, , savedId]) => [request.voice, savedId])).toEqual([
    [{ profile: 'custom', transcript: voice.transcript }, id],
    [{ profile: 'custom', transcript: next.transcript }, id]
  ])
  expect(JSON.stringify([first, edit, browser.mock.calls])).not.toContain(id)
})

it('blocks direct and batched voice approval requests before they reach the browser', async () => {
  const approval = { type: 'confirmVoices', voices: [{ speaker: 'Ember', description: 'A fictional spirit.' }] }
  const browser = vi.fn(() => JSON.stringify({ approved: true }))
  const turn = await gameTurn([...asks([
    ['scene_request', { request: approval }],
    ['scene_request', { request: { type: 'batch', requests: [{ type: 'outline' }, approval] } }]
  ]), fauxAssistantMessage('Done.')], browser)
  expect(turn.errors).toEqual(Array(2).fill(expect.stringContaining('Only the sound service can request voice approval.')))
  expect(browser).not.toHaveBeenCalled()
})

it('shares library and existing cues without a generator and can revise them to silence', async () => {
  const cue = { source: 'library', clip: 'coin', owner: 'src/scripts/Board.ts', emitter: 'global',
    trigger: 'order served', volume: 0.4, playback: 'once', stop: 'rearm on next order', fallback: 'animate score' }
  const soundCues = [cue, { ...cue, source: 'existing', clip: 'assets/audio/market.ogg', trigger: 'start shift', playback: 'loop' }]
  const plan = { ...DESIGN, soundCues }
  const voice = { ...cue, source: 'existing', clip: 'assets/audio/library/voice-you-win.mp3' }
  const loop = await gameTurn([...planning([['plan_game', { ...plan, soundCues: [{ ...voice, playback: 'loop' }] }]]), fauxAssistantMessage('Stopped.')])
  expect(loop.errors).toEqual([expect.stringContaining('once')])
  const planned = await gameTurn([...planning([['plan_game', plan]]), fauxAssistantMessage('Planned.')])
  expect(planned.errors).toEqual([])
  const previous = recordedDesign(planned.snapshot)!
  expect(previous.text).toContain('assets/audio/market.ogg')
  expect(previous.text).toContain('order served')
  const edit = await gameTurn([...asks([
    ['plan_game', { revise: previous.revision!, soundCues: 'silent' }]
  ]), fauxAssistantMessage('Revised.')], answered, planned.snapshot)
  expect(edit.errors).toEqual([])
  const updated = recordedDesign(edit.snapshot)!
  expect(updated.revision).not.toBe(previous.revision)
  expect(updated.text).toContain('Keep the game silent')
  expect(updated.text).not.toContain('market.ogg')
})

it('resolves a catalog action before script writing', async () => {
  const path = 'animations/Chop_emote.glb'
  const job = { action: 'chop', name: 'Slice', playback: 'emote', loop: true, ref: 'editor:chop' }
  const plan = {
    ...DESIGN, bindings: { ...DESIGN.bindings, actions: [{ ...DESIGN.bindings.actions[0], via: 'Prep', avatar: 'clip' }] },
    defer: { models: 'Keep the existing board' },
    modules: { contract: 'Control Board', files: [{ path: 'src/scripts/Prep.ts', job: 'Handle work' }] }
  }
  const events: string[] = []
  const turn = await gameTurn([...newGame([
    ['plan_game', plan], ['plan_game', { retry: true, avatarMotions: [job] }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    if (tool === 'asset_request' && args.action === 'import_animation') {
      events.push(String(args.ref))
      return JSON.stringify({ path, seconds: 0.6 })
    }
    if (tool === 'read_file' && args.path === 'src/scripts/runtime/avatarAction.ts')
      return JSON.stringify({ content: 'export function playAction() {}' })
    if (tool === 'write_file') {
      events.push('write')
      return JSON.stringify({ created: true })
    }
    if (tool === 'build') expect(args.plannedAvatarClips).toMatchObject([{ action: 'chop', playback: 'emote', path }])
    return answered(tool, args)
  }, [], undefined, 'Make a cooking game.')
  expect(turn.errors).toEqual([expect.stringContaining('needs avatarMotions')])
  expect(events).toEqual(['editor:chop', 'write'])
  expect(turn.moduleBriefs[0]).toContain(path)
  expect(turn.moduleBriefs[0]).toContain('avatarAction.ts')
  expect(recordedDesign(turn.snapshot)?.text).toContain(path)
  const edit = { ...DESIGN, bindings: plan.bindings, look: 'Enamel' }
  const revised = await gameTurn([...asks([['plan_game', edit], ['build', {}]]), fauxAssistantMessage('Updated.')], (tool, args) => {
    if (tool === 'build') expect(args.plannedAvatarClips).toMatchObject([{ action: 'chop', path }])
    return answered(tool, args)
  }, turn.snapshot)
  expect(revised.errors).toEqual([])
  const design = recordedDesign(revised.snapshot)!
  expect(design.source?.avatarClips).toEqual(recordedDesign(turn.snapshot)?.source?.avatarClips)
  const removed = await gameTurn([...asks([
    ['plan_game', { revise: design.revision!, bindings: DESIGN.bindings }]
  ]), fauxAssistantMessage('Revised.')], answered, revised.snapshot)
  expect(removed.errors).toEqual([])
  expect(recordedDesign(removed.snapshot)?.source).not.toHaveProperty('avatarClips')
})

it('repairs a missing avatar pose without dropping other changes in the same edit', async () => {
  const action = { ...DESIGN.bindings.actions[0], via: 'Prep', avatar: 'clip' }
  const edit = { revise: designOf(DESIGN)!.revision!, look: 'Copper', bindings: { actions: [action] } }
  const pose = { action: 'chop', name: 'Slice', playback: 'emote', loop: true, ref: 'editor:chop' }
  const turn = await gameTurn([...asks([
    ['plan_game', DESIGN], ['plan_game', edit], ['plan_game', { retry: true, avatarMotions: [pose] }]
  ]), fauxAssistantMessage('Updated.')], (tool, args) =>
    tool === 'asset_request' && args.action === 'import_animation'
      ? JSON.stringify({ path: 'animations/Chop_emote.glb', seconds: 0.6 }) : answered(tool, args))
  expect(turn.errors).toEqual([expect.stringContaining('needs avatarMotions')])
  expect(recordedDesign(turn.snapshot)?.source).toMatchObject({
    look: edit.look, avatarClips: [{ action: 'chop', path: 'animations/Chop_emote.glb' }]
  })
})

it('retains implementation ownership and untouched values across three restored edits without relaunching writers', async () => {
  const modules = { contract: 'Board owns prep progress', files: [{ path: 'src/scripts/Prep.ts', job: 'Handle work' }] }
  const settings = { counterHeight: 1, points: 4, rounds: 3 }
  const plan = { ...DESIGN, settings, modules, defer: { models: 'Use the existing board' } }
  const writes: string[] = []
  const browser = (tool: string, args: Record<string, unknown>) => {
    if (args.path === 'src/scripts/sceneDesign.ts') {
      const revision = writes.length ? String(writes.length) : null
      if (tool === 'read_file') return JSON.stringify({ content: writes.at(-1) ?? null, revision })
      expect(args.revision).toBe(revision)
      writes.push(String(args.content))
      return JSON.stringify({ revision: String(writes.length), created: writes.length === 1 })
    }
    if (tool === 'write_file') return JSON.stringify({ created: true })
    return answered(tool, args)
  }
  const preview = await gameTurn([...planning([['plan_game', { ...DESIGN, settings }]]), fauxAssistantMessage('Plan.')], browser)
  expect(preview.errors).toEqual([])
  expect(writes).toHaveLength(0)
  let turn = await gameTurn([...newGame([['plan_game', plan]]), fauxAssistantMessage('Built.')], browser)
  expect(turn.errors).toEqual([])
  expect(turn.moduleBriefs[0]).toContain('sceneDesign.settings')
  const edits: Asked[1][] = [{ settings: { points: 6 } }, { look: 'Midnight market' }, { settings: { counterHeight: 1.2 } }]
  for (const edit of edits) {
    const revise = recordedDesign(turn.snapshot)!.revision!
    turn = await gameTurn([...asks([['plan_game', { revise, ...edit }]]), fauxAssistantMessage('Edited.')], browser, turn.snapshot)
    expect(turn.errors).toEqual([])
    expect(turn.moduleBriefs).toHaveLength(0)
    expect(recordedDesign(turn.snapshot)?.source?.implementation).toEqual(modules)
  }
  expect(writes).toHaveLength(3)
  expect(readSceneDesign(writes.at(-1)!).settings).toEqual({ points: 6, rounds: 3, counterHeight: 1.2 })
  expect(recordedDesign(turn.snapshot)?.source).toMatchObject({ settings: { points: 6, rounds: 3, counterHeight: 1.2 }, look: 'Midnight market' })
})

it('waits for real avatar clips before dispatch and restores paths without the pose programs', async () => {
  const path = 'animations/kneel-20134a21_emote.glb'
  const job = { action: 'chop', name: 'Kneel', playback: 'movement', loop: true, code: 'pose(0,{});pose(1,{})' }
  const plan = {
    ...DESIGN, bindings: { ...DESIGN.bindings, actions: [{ ...DESIGN.bindings.actions[0], avatar: 'clip' }] }, avatarMotions: [job], defer: { models: 'Keep existing equipment' },
    modules: { contract: 'Use Board', files: [{ path: 'src/scripts/Control.ts', job: 'Control player' }] }
  }
  const events: string[] = []
  const turn = await gameTurn([...newGame([
    ['plan_game', { ...plan, avatarMotions: [{ ...job, action: 'unknown' }] }],
    ['plan_game', { retry: true, avatarMotions: [job] }],
    ['plan_game', { retry: true, avatarMotions: [job] }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    if (tool === 'scene_request' && object(args.request) && args.request.avatar === true) {
      expect(args.request).toEqual({ type: 'buildModel', avatar: true, name: 'Kneel', loop: true, code: job.code })
      events.push('bake')
      if (events.length === 1) throw Error('Foot out of reach')
      return JSON.stringify({ path, seconds: 1 })
    }
    if (tool === 'read_file' && args.path === 'src/scripts/runtime/motion.ts') return JSON.stringify({ content: 'export function createMotionController() {}' })
    if (tool === 'read_file' && String(args.path).startsWith('src/scripts/runtime/pure/')) return JSON.stringify({ content: 'export interface MotionInput {}' })
    if (tool === 'write_file') {
      events.push('write')
      return JSON.stringify({ created: true })
    }
    if (tool === 'build') expect(args.plannedAvatarClips).toMatchObject([{ action: 'chop', playback: 'movement', path }])
    return answered(tool, args)
  }, [], undefined, 'Make a game.')
  expect(turn.errors).toEqual([expect.stringContaining('Unknown avatar motion action'), expect.stringContaining('Foot out of reach')])
  expect(events).toEqual(['bake', 'bake', 'write'])
  expect(turn.moduleBriefs).toHaveLength(1)
  expect(turn.moduleBriefs[0]).toContain(path)
  expect(turn.moduleBriefs[0]).toContain('export function createMotionController() {}')
  expect(turn.moduleBriefs[0]).not.toContain(job.code)
  const design = recordedDesign(turn.snapshot)!
  expect(design.text).toContain(path)
  expect(design.source).not.toHaveProperty('avatarMotions')
})

it.each([
  'Make a multiplayer game on a tropical island.',
  'Build me a cozy farm where I grow and sell fruit.',
  'Haceme una granja donde pueda cultivar y vender fruta.',
  '果物を育てて売る小さな農場を作って。'
])('keeps a new game read-only through a failed design and dispatches ready jobs on acceptance for "%s"', async text => {
  const sent: string[] = []
  const land: unknown[] = []
  const settings = { type: 'sceneSettings', fitArea: DESIGN.footprint }
  const modules = { contract: 'Use Board', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
  const turn = await gameTurn([...newGame([
    ['scene_request', { request: { type: 'outline' } }],
    ['scene_request', { request: { type: 'batch', requests: [settings] } }],
    ['build_models', { style: 'oak', models: [{ into: 'Board', brief: 'Kitchen board', triangles: 100 }] }],
    ['asset_request', { action: 'import_prefab', ref: 'station' }],
    ['plan_game', DESIGN], HUD,
    ['plan_game', { retry: true, modules, defer: { models: 'Use existing art' } }], ['build', {}]
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    sent.push(tool)
    if (tool === 'scene_request' && object(args.request) && args.request.type === 'sceneSettings') land.push(args.request)
    if (tool === 'write_file') return JSON.stringify({ created: true })
    return answered(tool, args)
  }, [], undefined, text)
  expect(land).toEqual([{ ...settings, landscapeTerrain: false, interior: true }])
  expect(turn.errors.filter(e => e.includes('accepted plan_game'))).toHaveLength(4)
  expect(turn.errors.filter(e => e.includes('ready modules'))).toHaveLength(1)
  expect(turn.writers).toBe(0)
  expect(sent.sort()).toEqual(['build', 'scene_request', 'scene_request', 'write_file'])
})

it('holds an unclassified write and runs an import batched after a plan only once the plan passes', async () => {
  const sent: string[] = []
  const prefab = { action: 'import_prefab', ref: 'pickup' }
  const plan = { ...DESIGN, parts: ['pickup'], world: 'existing', defer: { models: 'Use the catalog', modules: 'Need pickup parameters' } }
  const turn = await gameTurn([
    ...unclassified([['asset_request', prefab]]),
    fauxAssistantMessage([fauxToolCall('plan_game', plan), fauxToolCall('asset_request', prefab)], { stopReason: 'toolUse' }),
    fauxAssistantMessage('Done.')
  ], async (tool, args) => {
    if (args.action === 'search_prefabs') await new Promise(resolve => setImmediate(resolve))
    sent.push(String(args.action))
    return answered(tool, args)
  }, [], undefined, 'Buscá dos tesoros en una cala pirata.')
  expect(turn.errors).toEqual([expect.stringContaining('accepted plan_game')])
  expect(sent).toEqual(['search_prefabs', 'import_prefab'])
})

it('refuses to switch a rejected game to an edit or to use the previous design as the new plan', async () => {
  const { place: _place, ...incomplete } = DESIGN
  const calls: string[] = []
  const previous = await gameTurn([...planning([['plan_game', DESIGN]]), fauxAssistantMessage('Planned.')])
  const revision = recordedDesign(previous.snapshot)!.revision!
  const turn = await gameTurn([...newGame([
    ['plan_game', incomplete],
    ['write_file', { ...HUD[1], intent: 'edit' }],
    ['plan_game', { revise: revision, look: 'painted' }], HUD,
    ['plan_game', { retry: true, place: 'A sheltered garden', defer: { models: 'Use existing art', modules: 'Use kit' } }]
  ]), fauxAssistantMessage('Waiting.')], (tool, args) => {
    calls.push(tool)
    return answered(tool, args)
  }, previous.snapshot, undefined, 'Ahora quiero cultivar tomates.')
  expect(recordedDesign(turn.snapshot)?.place).toContain('A sheltered garden')
  expect(turn.errors).toEqual([
    expect.stringContaining('- place:'), expect.stringContaining('intent'),
    expect.stringContaining('full plan'), expect.stringContaining('accepted plan_game')
  ])
  expect(calls).toEqual([])
})

it('keeps planning read-only, then allows an edit in the same conversation without passing intent to the browser', async () => {
  const faux = registerTestModel()
  const modules = { contract: 'Use Board', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
  const sounds = [{ name: 'bell', kind: 'effect', description: 'A brass bell struck once', seconds: 1 }]
  faux.setResponses([
    ...planning([['plan_game', { ...DESIGN, modules }], ['plan_game', { ...DESIGN, sounds }], ['plan_game', DESIGN], HUD]), fauxAssistantMessage('Planned.'),
    ...asks([HUD, ['build', {}]]), fauxAssistantMessage('Updated.')
  ])
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token')
  const params = { provider: 'claude' as const, model: 'test', text: 'Diseñame una cocina, solo el plan.' }
  const calls: [string, Record<string, unknown>][] = []
  const agent = await factory.create(params, async (tool, args) => {
    calls.push([tool, args])
    return answered(tool, args)
  }, () => {})
  try {
    await agent.prompt(params)
    const snapshot = agent.snapshot()
    expect(calls).toEqual([])
    expect(JSON.stringify(snapshot).match(/Planning is read-only/g)).toHaveLength(3)
    expect(recordedDesign(snapshot)?.revision).toBe(designOf(DESIGN)?.revision)
    await agent.prompt({ ...params, text: 'Ahora agregá el contador.' })
    expect(calls[0]).toEqual(HUD)
    expect(calls.map(([name]) => name)).toEqual(['write_file', 'build'])
  } finally { agent.dispose() }
})

it('leaves an ordinary edit writable after the plan it recorded on its own is refused', async () => {
  const { place: _place, ...placeless } = DESIGN
  const sent: string[] = []
  const turn = await gameTurn([...asks([['plan_game', placeless], HUD]), fauxAssistantMessage('Done.')], (tool, args) => {
    sent.push(tool)
    return tool === 'write_file' ? JSON.stringify({ created: true }) : answered(tool, args)
  }, [], undefined, 'Change the sign text.')
  expect(turn.errors).toHaveLength(1)
  expect(turn.errors[0]).toContain('- place: ')
  expect(sent).toContain('write_file')
})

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

it('holds the writers when an obstacle course can ship without a planned decision', async () => {
  const { playthrough: _playthrough, ...old } = DESIGN
  const course = {
    ...old, game: 'Collect three tokens and reach the arch', loop: 'Jump the same gap and sweeper each time',
    footprint: { width: 64, depth: 64 },
    bindings: { owner: 'local', targets: ['Gate'], actions: [{ id: 'pass', target: 'Gate', via: 'Rules', input: 'run', result: 'finish', avatar: 'walk' }] },
    modules: { contract: 'Use Gate', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] },
    defer: { models: 'Use existing objects' }
  }
  const calls: string[] = []
  const turn = await gameTurn([...unclassified([['plan_game', course]]), fauxAssistantMessage('Waiting.')], (tool, args) => {
    calls.push(tool)
    return answered(tool, args)
  }, [], undefined, 'Build a colourful rooftop platform game where I collect three tokens, dodge moving obstacles, and reach the finish.')
  expect(turn.errors).toEqual([expect.stringContaining('Include playthrough')])
  expect(calls).toEqual([])
})

it('fits the whole journey before placing art and retries a failed fit without starting writers', async () => {
  const area = (name: string, x: number) => ({
    name, x, z: 64, radius: 10, height: 1, landmark: name + ' beacon', introduces: 'Deliver to ' + name, gate: '', mood: 'Mist'
  })
  const trip = {
    ...DESIGN, world: 'existing', footprint: { width: 224, depth: 128 },
    areas: [area('Port', 20), area('Fort', 90), area('Cape', 196)],
    models: [{ into: 'Beacon', area: 'Cape', at: [1, 0, 0], brief: 'Tall lantern' }],
    defer: { modules: 'Use kit behaviors', surroundings: 'Existing coast and cliffs' }
  }
  const { models: _models, defer: _defer, ...outline } = trip
  const planned = await gameTurn([...planning([['plan_game', outline]]), fauxAssistantMessage('Planned.')],
    answered, [], undefined, 'Plan a delivery game.')
  expect(planned.errors).toEqual([])
  expect(planned.writers).toBe(0)

  const calls: unknown[] = []
  const turn = await gameTurn([...newGame([
    ['plan_game', trip], ['plan_game', { retry: true }], ...VALIDATED_GAME.slice(2)
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    if (tool === 'scene_request' && object(args.request)) {
      calls.push(args.request)
      if (args.request.type === 'sceneSettings') return JSON.stringify({ previewReady: calls.length > 1 })
      if (args.request.type === 'batch') return JSON.stringify({ results: [{ ok: true, result: { id: '501' } }] })
    }
    return answered(tool, args)
  }, [], undefined, 'Make a delivery game.')
  expect(turn.errors).toEqual([expect.stringContaining('Land fit failed')])
  const fit = { type: 'sceneSettings', fitArea: { width: 224, depth: 128 } }
  expect(calls[0]).not.toHaveProperty('landscapeTerrain')
  expect(calls.slice(0, 3)).toMatchObject([fit, fit, {
    type: 'batch', requests: [{ components: { Transform: { position: { x: 197, y: 1, z: 64 } } } }]
  }])
  expect(turn.writers).toBe(1)
  expect(turn.briefs[0]).toContain('Fort beacon')
  expect(JSON.stringify(turn.snapshot)).toContain('Land confirmed for 224 × 128 m')
})

it('keeps fixed land free of automatic parcel edits', async () => {
  const requests: unknown[] = []
  const editor = (tool: string, args: Record<string, unknown>) => {
    if (tool === 'scene_request') requests.push(args.request)
    return answered(tool, args)
  }
  const fixed = { ...DESIGN, footprint: { ...DESIGN.footprint, fit: false },
    modules: { contract: 'Board', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }, defer: { models: 'Existing art' } }
  const turn = await gameTurn([...newGame([['plan_game', fixed]]), fauxAssistantMessage('Done.')], editor, [], undefined, 'Make a game on this land.')
  expect(turn.errors).toEqual([])
  expect(JSON.stringify(turn.snapshot)).toContain('Keep the existing parcels')
  expect(requests).not.toContainEqual(expect.objectContaining({ type: 'sceneSettings' }))
})

it('allows compact games without a forced campaign and checks the extent of a journey', async () => {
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
  const turn = await gameTurn([...asks([['plan_game', open], ['plan_game', whole], ['plan_game', { ...whole, footprint: open.footprint }]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toEqual([expect.stringContaining('outside the planned ground')])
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

it('never forwards preview requests after a game HUD edit even if the model asks explicitly', async () => {
  const sent: string[] = []
  const turn = await gameTurn([
    ...asks([VALIDATED_GAME[0], HUD, ['playtest', { action: 'start' }], ['mobile_check', {}], ['ui_layout', {}],
      ['view', { target: 'mobile', openIfClosed: true }], ['build', {}]]), fauxAssistantMessage('Ready.')
  ], (name, args) => {
    sent.push(name)
    return answered(name, args)
  })
  expect(sent).toEqual(['write_file', 'build'])
  expect(turn.followUps).toEqual([])
})

it('requests only a clean build after a game fails to compile', async () => {
  const turn = await gameTurn([...asks(VALIDATED_GAME), fauxAssistantMessage('Done.')],
    tool => tool === 'build' ? '{"ok":false}' : '{}')
  expect(turn.followUps).toHaveLength(1)
  expect(turn.followUps[0].text).toContain(BUILD)
  expect(turn.followUps[0].text).not.toMatch(/playtest|mobile|phone/)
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

it('offers a measurable footprint, open-ended play and background game scripts', async () => {
  const faux = registerTestModel()
  let system = ''
  let offered: Record<string, unknown> = {}
  let described: Record<string, string> = {}
  faux.setResponses([(context) => {
    system = JSON.stringify(context.messages.filter(message => message.role === 'system'))
    const tools = getCurrentTools(context.messages)
    offered = Object.fromEntries(tools.map(tool => [tool.name, tool.parameters]))
    described = Object.fromEntries(tools.map(tool => [tool.name, tool.description]))
    return fauxAssistantMessage('Done.')
  }])
  const skills = await createSkillsComponent()
  expect(skills.gameDesign?.trim()).toBeTruthy()
  const updated = { ...skills, gameDesign: skills.gameDesign + '\nUse the dawn tide as an alternate route.' }
  const factory = await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', updated)
  const params = { provider: 'claude' as const, model: 'test', text: 'Build a game.' }
  const agent = await factory.create(params, async () => '{}', () => {})
  try {
    await agent.prompt(params)
    for (const tool of ['playtest', 'mobile_check', 'ui_layout']) expect(offered).not.toHaveProperty(tool)
    expect(offered.view).not.toHaveProperty('properties.openIfClosed')
    expect(offered).toHaveProperty('write_modules')
    const { properties, required } = offered.plan_game as { properties: Record<string, { description?: string }>; required: string[] }
    expect(required).toEqual(expect.arrayContaining(['footprint', 'session', 'place', 'loop', 'content']))
    expect(required).toContain('bindings')
    expect(described.plan_game).toContain('revise')
    expect(system).toContain('model-building/script.md')
    expect(system).not.toContain('addons.grainUVs')
    expect(system.match(/Use the dawn tide as an alternate route/g)).toHaveLength(1)
    expect(system.match(/aim past the control/gi)).toHaveLength(1)
    expect(system).toContain('one model entry per silhouette')
    expect(system).not.toMatch(/LOOP CHECK|mobile_check|check the action in Play/)
    expect(properties.footprint.description).toContain('metres')
  } finally { agent.dispose() }
})

it.each([
  { follow: 'missing validation', steps: VALIDATED_GAME.slice(0, 2), at: 'write_file', answer: 'Closing reply.\n\nNot done this turn: ' + BUILD + '.' },
  { follow: 'optional HUD inspection', steps: [HUD], at: 'write_file', answer: 'Closing reply.' }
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

const EDIT = fauxToolCall('edit_file', { intent: 'edit', path: 'src/scripts/hud.tsx', old: 'left', new: 'right' })
const PAUSED = { kind: 'error', turnId: 'one', message: 'The turn read as much as one turn can hold.', resumable: true }
const DONE = { kind: 'done', turnId: 'one', ok: true }

const overread = (tool: string): string => tool === 'read_file' ? ' '.repeat(401_000) : '{}'
const reads = Array.from({ length: 5 }, () => ['read_file', { path: 'src/file.ts' }] as const)

/** One turn of the real agent on a real connection. The browser answers every call at once. */
async function liveTurn(responses: FauxResponseStep[], turnTimeoutMs?: number, answers: (tool: string) => string = overread) {
  const faux = registerTestModel(3_000_000)
  faux.setResponses(responses)
  const events: AssistantServerMessage[] = []
  const record = vi.fn(async (_turn: TurnRecord) => {})
  const connection = createConnection({
    factory: await createPiFactory(await authPath(), 'test', 'sk-ant-oat-synthetic-test-token', undefined, undefined, undefined, { compactAtTokens: 2_000_000 }), sessions: { record },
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
    ...asks([HUD, ...reads, ['read_skill', { path: 'game-feel/SKILL.md' }]]),
    context => {
      told = JSON.stringify(context.messages.filter(message => message.role === 'toolResult').slice(-2).map(message => message.content))
      return fauxAssistantMessage('Built the HUD. Its phone layout is unchecked.')
    }
  ])
  expect(await ended()).toMatchObject({ sent: ['write_file', ...reads.map(() => 'read_file')], ended: [DONE], modelCalls: 8, turn: { outcome: 'completed', limit: 'reading' } })
  expect(told).toMatch(/Call no more tools.*did not run.*Call no more tools/)
})

it.each([
  { more: 3, ends: 'still ends with its reply', ended: [DONE], reply: 'Built the HUD.' },
  // paused by the fourth message, not when the limit was reached
  { more: 4, ends: 'is paused', ended: [PAUSED, { ...DONE, ok: false }], reply: '' }
])('counts against a closing turn each message that asks for tools after the assistant was told to stop: after $more it $ends', async ({ more, ended, reply }) => {
  const turn = await liveTurn([
    ...asks([...reads]),
    fauxAssistantMessage(Array.from({ length: 5 }, () => EDIT), { stopReason: 'toolUse' }),
    ...asks(Array.from({ length: more - 1 }, () => ['read_skill', { path: 'game-feel/SKILL.md' }] as const)),
    fauxAssistantMessage('Built the HUD.')
  ])
  expect(await turn()).toMatchObject({ sent: reads.map(() => 'read_file'), ended, reply, modelCalls: 9 })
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
    ...asks([...reads]), fauxAssistantMessage([fauxText('Now the UI fixes.'), EDIT], { stopReason: 'toolUse' }), fauxAssistantMessage([])
  ] },
  { wrote: 'nothing, though the service has a line to add on what was not done', reply: '', responses: [
    ...asks([...VALIDATED_GAME.slice(0, 2), ...reads]), fauxAssistantMessage([])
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
    const [inTime, late] = [{ path: 'src/a.ts' }, { path: 'src/b.ts' }].map(args => held(asks([['read_file', args]])[0]))
    const turn = await liveTurn([...asks(VALIDATED_GAME.slice(0, 2)), done.step, inTime.step, late.step, ...then], undefined, () => "{}")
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
  expect(turn).toMatchObject({ sent: ['write_file', 'read_file'], ended: [DONE], turn: { outcome: 'completed', limit: 'review' } })
  expect(told).toMatch(/did not run: the 15 minutes this turn had to finish checking the game are over\. Call no more tools/)
  expect(turn.reply).toBe(`The game is built.\n\nBuilt, but not validated.\n\nNot done this turn: ${BUILD}.`)
})

it('pauses a turn that goes on asking for tools after its 15 minutes of checking, as one that ran out of time', async () => {
  const turn = await sentBackTurn([...asks(Array.from({ length: 4 }, () => ['read_file', { path: 'src/file.ts' }] as const)), fauxAssistantMessage('Built.')])
  expect(turn).toMatchObject({
    sent: ['write_file', 'read_file'], turn: { outcome: 'timed_out', limit: 'review' },
    ended: [{ kind: 'error', turnId: 'one', message: 'The turn used the 15 minutes it had to finish checking the game.', resumable: true }, { ...DONE, ok: false }]
  })
})

it('accepts focused play on existing land with progression and no forced terrain route', async () => {
  const { creatorScope: _scope, ...open } = DESIGN
  const focused = { ...open, singleView: true }
  const progression = { earn: 'Buy a second wheel with gems.', tool: 'Place a diverter near a wheel.', mastery: 'Chain matches to unlock a bonus.' }
  const turn = await gameTurn([...asks([['plan_game', focused], ['plan_game', { ...focused, progression }]]), fauxAssistantMessage('Ready.')])
  expect(turn.errors).toEqual([])
  expect(JSON.stringify(turn.snapshot)).toContain('Planned ground: 28 × 20 m')
  expect(JSON.stringify(turn.snapshot)).not.toContain('Build the ground from the AREAS')
})

it('discovers planned parts once and sends the native editor a flat batch after restoring the design', async () => {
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
})

it.each(['single', 'plan', 'separate'])('sends %s module writes through the ordinary editor and build review', async mode => {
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
})

it('accepts a replacement after refusing invalid module jobs', async () => {
  const { creatorScope: _scope, ...open } = DESIGN
  const whole = { ...DESIGN, modules: { contract: 'export go()', files: [{ path: 'src/index.ts', job: 'Rules' }] } }
  const turn = await gameTurn([...asks([['plan_game', whole], ['plan_game', open]]), fauxAssistantMessage('Planned.')])
  expect(turn.errors).toEqual([expect.stringContaining('1–4 new script files')])
})

it('gives the coordinator edit-mode checks without automatic previews', () => {
  expect(WEB_ASSISTANT_PROMPT).toContain('VALIDATE IN EDIT MODE')
  expect(WEB_ASSISTANT_PROMPT).not.toMatch(/playtest|mobile_check|LOOP CHECK/)
})

it('gives script writers the gameplay root and placement settings without repeating model briefs', () => {
  const root = { name: 'East Press', slug: 'builtin:work-station', params: { workClip: 'Stamp', itemHeight: 1.14 } }
  const model = { into: 'Brass art', at: [12, 0, 10], brief: 'Fine brass tooling', placePrefab: { ...root, offset: [0, 1, 0] } }
  const design = designOf({ ...DESIGN, models: [model] })
  expect(design?.text).toContain(JSON.stringify({ into: model.into, at: model.at, root }))
  expect(design?.text).not.toContain(model.brief)
})

it('starts planned visuals without waiting for the script to finish', async () => {
  let landed = () => {}
  const ready = new Promise<void>(resolve => { landed = resolve })
  const events: string[] = []
  const modules = { contract: 'export go()', files: [{ path: 'src/scripts/Rules.ts', job: 'Rules' }] }
  const info = vi.fn<(line: string) => void>()
  const models = [{ into: 'Market', at: [12, 0, 10], brief: 'A covered market around the stalls', surroundings: true, view: 'distant' }]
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
  }, [], { info }, 'Create a cooking game.')
  const sizes = info.mock.calls.map(([line]) => line).find(line => line.startsWith('assistant plan sections'))
  expect(sizes).toBe('assistant plan sections design=' + JSON.stringify(DESIGN).length +
    ' models=' + JSON.stringify(models).length + ' modules=' + JSON.stringify(modules).length +
    ' contract=' + JSON.stringify(modules.contract).length)
  expect(turn.errors).toEqual([])
  expect(turn.writers).toBe(1)
  expect(turn.briefs[0]).toContain(DESIGN.look)
  expect(turn.briefs[0]).toContain(models[0].brief)
  expect(turn.briefs[0]).toContain('Frame the play space')
  expect(events).toEqual(['placed', 'model', 'script', 'build'])
})

it('starts one writer for a row of animated props and gives the layout to the game scripts', async () => {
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
})

it('rejects a missing location before starting either writer', async () => {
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
  expect(turn.errors[0]).toContain('Bell needs area Missing')
  expect(turn.writers).toBe(0)
  expect(writes).toBe(0)
})

it('checks actions in interactive districts even without a game plan', async () => {
  const request = { type: 'buildModel', into: 'Terrain', district: { seed: 42, weather: 'rain' } }
  const checks: unknown[] = []
  await gameTurn([...scenery([['scene_request', { request }], ['build', {}]]), fauxAssistantMessage('Built.')], (name, args) => {
    if (name === 'scene_request') return JSON.stringify({ art: request.district, spawnApplied: true })
    if (name === 'build') checks.push(args.reviewMotion)
    return answered(name, args)
  })
  expect(checks).toEqual([true])
})

it('stands the pieces designed for a custom world on its free spots once, also after the conversation is restored', async () => {
  const art = { seed: 7, alignedEntry: true, wall: '#123456', custom: { ground: '#7a4a6e', path: '#b8b2a8', sky: { zenith: '#101828', horizon: '#c05020' } } }
  const kit = { style: 'Glazed ceramic', models: [
    { into: 'Dome', brief: 'A pressurized dome', site: 'lots' }, { into: 'Spire', brief: 'A glowing plant', site: 'trees' }
  ] }
  const placed: { name: string; components: { Transform: { position: { x: number } } } }[] = []
  const browser = (name: string, args: Record<string, unknown>) => {
    if (name !== 'scene_request' || !object(args.request)) return answered(name, args)
    if (args.request.district) return JSON.stringify({ art, spawnApplied: true, trees: [[10, 0, 10], [50, 1, 30]] })
    if (args.label !== 'Placing model targets') return answered(name, args)
    const requests = args.request.requests as typeof placed
    placed.push(...requests)
    return JSON.stringify({ results: requests.map((_, i) => ({ ok: true, result: { id: String(512 + i) } })) })
  }
  const request = { type: 'buildModel', into: 'Terrain', district: art }
  const turn = await gameTurn([...scenery([['scene_request', { request }], ['build_models', kit]]), fauxAssistantMessage('Built.')], browser)
  expect(turn).toMatchObject({ writers: 2, errors: [] })
  expect(placed.filter(p => p.name.startsWith('Spire')).map(p => p.components.Transform.position.x)).toEqual([10, 50])
  const scale = placed.find(p => p.name === 'Spire 2')?.components.Transform
  expect(scale).toHaveProperty('scale.x', expect.any(Number))
  expect(placed.find(p => p.name === 'Dome 2')?.components.Transform).not.toHaveProperty('scale')
  expect(placed.filter(p => p.name.startsWith('Dome')).length).toBeGreaterThan(3)
  for (const brief of turn.briefs) {
    expect(brief).toContain('#7a4a6e')
    expect(brief).toContain('Glazed ceramic')
    expect(brief).not.toContain('#123456')
  }
  const again = await gameTurn([...asks([['build_models', { ...kit, models: [{ ...kit.models[0], into: 'Hut' }] }]]), fauxAssistantMessage('Done.')], browser, turn.snapshot as unknown[])
  expect(again.errors).toEqual([expect.stringContaining('The lots already have their pieces')])
})

it('shares only the applied sky and surfaces with later model writers, including after reopening', async () => {
  const custom = { ground: '#94bb61', path: '#ecc185', sky: { zenith: '#7569af', horizon: '#ffad82', hour: 17.8 } }
  const art = { seed: 7, custom }
  const sky = { zenith: '#110c32', horizon: '#603985', mist: 0.49, mistColor: '#8046ac', stars: 0.94 }
  const surfaces = { ground: '#674664', path: '#c18966', water: '#343568', textures: {} }
  const night = { hour: 22, ambient: '#c5baff', brightness: 1.16, sky }
  const kit = (into: string) => ({ style: 'Polished wood', models: [{ into, brief: 'Add a lantern' }] })
  const browser = (tool: string, args: Record<string, unknown>) => {
    if (tool !== 'scene_request' || !object(args.request)) return answered(tool, args)
    if (args.request.district) return JSON.stringify({ art, spawnApplied: true })
    if (args.request.type === 'batch') return JSON.stringify({ results: [
      { ok: true, result: night },
      { ok: true, result: { script: 'models/src/terrain.js', surfaces } },
      { ok: false, error: 'Scene light update failed' }
    ] })
    if (args.request.type === 'sceneLight') return JSON.stringify({ hour: 23, ambient: night.ambient, brightness: night.brightness })
    return answered(tool, args)
  }
  const turn = await gameTurn([...scenery([
    ['scene_request', { request: { type: 'buildModel', into: 'Terrain', district: art } }],
    ['scene_request', { request: { type: 'batch', requests: [
      { type: 'sceneLight', ...night }, { type: 'buildModel', into: 'Terrain', script: 'models/src/terrain.js' },
      { type: 'sceneLight', hour: 12 }
    ] } }],
    ['build_models', kit('Gate')]
  ]), fauxAssistantMessage('Changed.')], browser)
  const next = await gameTurn([...asks([
    ['scene_request', { request: { type: 'sceneLight', hour: 23 } }],
    ['build_models', kit('Cart')]
  ]), fauxAssistantMessage('Updated.')], browser, turn.snapshot)
  for (const [result, hour] of [[turn, 22], [next, 23]] as const) {
    expect(result.errors).toEqual([])
    expect(result.briefs).toHaveLength(1)
    const [brief] = result.briefs
    expect(brief).toContain('"hour":' + hour)
    expect(brief).toContain(sky.mistColor)
    expect(brief).toContain(surfaces.ground)
    expect(brief).not.toContain(custom.ground)
    expect(brief).not.toContain(custom.sky.horizon)
    expect(brief).toContain('district landmark')
  }
})

it('shares the edited lighting with game scripts without changing the design revision', async () => {
  const plan = await gameTurn([...planning([['plan_game', DESIGN]]), fauxAssistantMessage('Planned.')])
  const modules = { contract: 'Dim the sign after closing', files: [{ path: 'src/scripts/Sign.ts', job: 'Light the sign' }] }
  const turn = await gameTurn([...asks([
    ['scene_request', { request: { type: 'sceneLight', hour: 20, ambient: '#f5cc80' } }],
    ['write_modules', modules]
  ]), fauxAssistantMessage('Updated.')], (tool, args) => {
    if (tool === 'scene_request') return JSON.stringify({ hour: 20, ambient: '#f5cc80', brightness: 1 })
    return answered(tool, args)
  }, plan.snapshot)
  expect(turn.moduleBriefs).toHaveLength(1)
  expect(turn.moduleBriefs[0]).toContain('#f5cc80')
  expect(recordedDesign(turn.snapshot)?.revision).toBe(recordedDesign(plan.snapshot)?.revision)
})

it('counts coordinator time before the provider emits the first response event', async () => {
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
  const models = [{ into: 'Gate', at: [12, 0, 10], brief: 'A lacquered arch' }]
  const turn = await gameTurn([...asks([
    ['plan_game', { ...DESIGN, models, look: '', screen: ' ' }],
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
})

it('dispatches all planned writers once after repairing one model and logs only the failed field name and count', async () => {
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
  const district = { seed: 42, trim: '#318472' }
  const request = { type: 'buildModel', into: 'Terrain', district }
  const place = 'At the south counter the player looks south from positive Z at the instruments.'
  const models = ['Scale', 'Dial'].map((into, i) => ({ into, brief: 'A readable instrument', at: [31 + i, 1, 30] }))
  const turn = await gameTurn([...asks([
    ['scene_request', { request }], ['plan_game', { ...DESIGN, footprint: { width: 64, depth: 64 }, place, models }], ...VALIDATED_GAME.slice(2)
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
})

it('lets a look around the scene go on while models build, and keeps a check of the running game waiting', () => {
  expect(exploring('view', { from: { x: 1, y: 2, z: 3 }, lookAt: { x: 4, y: 1, z: 6 } })).toBe(true)
  expect(exploring('view', { entity: 'Farmhouse' })).toBe(true)
  expect(exploring('view', { target: 'editor' })).toBe(false)
  expect(exploring('view', {})).toBe(false)
  expect(exploring('playtest', { action: 'start', view: true })).toBe(false)
  expect(standInsNote(['Farmhouse', 'School Bus'])).toContain('Farmhouse, School Bus')
})

it('repairs an action before dispatch, restores the accepted revision and changes only the look', async () => {
  const bad = { ...DESIGN, bindings: { ...DESIGN.bindings, targets: ['Stove'] } }
  const first = await gameTurn([...asks([
    ['plan_game', bad], ['plan_game', { retry: true, bindings: { targets: ['Board'] } }]
  ]), fauxAssistantMessage('Planned.')])
  expect(first.errors).toEqual([expect.stringContaining('needs target Board')])
  const base = recordedDesign(first.snapshot)!
  const next = await gameTurn([...asks([
    ['plan_game', { revise: base.revision!, look: 'Enamel and copper' }]
  ]), fauxAssistantMessage('Revised.')], answered, first.snapshot)
  expect(next).toMatchObject({ errors: [], writers: 0, followUps: [] })
  const updated = recordedDesign(next.snapshot)!
  expect(updated.revision).not.toBe(base.revision)
  expect(updated.source).toEqual({ ...base.source, look: 'Enamel and copper' })
})

it('builds the designed game world once before the first art order, including on a corrected plan', async () => {
  const atmosphere = { ground: '#dada88', mist: 0.18 }
  const areas = [{ name: 'Picnic', x: 32, z: 14, height: 1, radius: 8, landmark: 'Tea cart', introduces: 'Feed your pet', mood: 'Honey sunlight', atmosphere }]
  const world = {
    ground: '#91cf85', path: '#ffdda2', sky: { zenith: '#77bcdf', horizon: '#ffddb1', mist: 0.25, hour: 14, ambient: '#ffe9d1', brightness: 1 },
    spawn: [32, 10], face: [32, 14], weather: 'petals', weatherColor: '#ff9ac0', weatherIntensity: 0.25, wear: 0.65
  }
  const cart = { into: 'Tea cart', area: 'Picnic', at: [0, 0, 0], brief: 'Painted berry cart', surroundings: true, referenceImage: 1 }
  const palette = { base: '#955342', trim: '#f3db98', accent: '#ac1d32', metal: '#947538', light: '#ffeba9' }
  const direction = { motifs: 'Twin scallops framing a tiny berry', materials: 'Glazed terracotta with brass edge bands' }
  const { world: _world, ...base } = DESIGN
  const draft = { ...base, palette, direction, footprint: { width: 128, depth: 128 }, areas, models: [cart], defer: { modules: 'Kit' } }
  const events: string[] = []
  const turn = await gameTurn([...newGame([
    ['plan_game', draft],
    ['plan_game', { retry: true, world, models: [cart, { into: 'Berry canopy', site: 'trees', brief: 'Rounded strawberry crowns' }] }],
    ...VALIDATED_GAME.slice(2)
  ]), fauxAssistantMessage('Done.')], (tool, args) => {
    if (tool === 'scene_request' && object(args.request)) {
      const r = args.request
      if (r.type === 'sceneSettings') events.push('fit')
      if (r.district) {
        events.push('world')
        expect(r).toMatchObject({ into: 'Terrain', district: {
          width: 128, depth: 128, weather: 'petals', weatherColor: '#ff9ac0', weatherIntensity: 0.25,
          custom: { sky: world.sky, ground: world.ground, wear: 0.65 }, map: { areas: [{ name: 'Picnic', height: 1, atmosphere }] }
        } })
        return JSON.stringify({ art: r.district, spawnApplied: true, sites: { trees: 1 }, trees: [[12, 1, 15]] })
      }
      if (r.type === 'batch') {
        events.push('targets')
        expect(r.requests).toMatchObject([{ components: { Transform: { position: { x: 32, y: 1, z: 14 } } } }, { name: 'Berry canopy' }])
        return JSON.stringify({ results: ['510', '511'].map(id => ({ ok: true, result: { id } })) })
      }
    }
    return answered(tool, args)
  }, [], undefined, 'Make me a cozy game.', [{ name: 'cart.png', dataUrl: 'data:image/png;base64,Y2FydA==' }])
  expect(turn.errors).toEqual([expect.stringContaining('world')])
  expect(events).toEqual(['fit', 'world', 'targets'])
  expect(turn.references).toEqual([['Y2FydA=='], []])
  expect(turn.briefs).toHaveLength(2)
  for (const brief of turn.briefs) {
    expect(brief).toContain(world.ground)
    expect(brief).toContain(atmosphere.ground)
    expect(brief).toContain(world.sky.horizon)
    expect(brief).toContain(palette.accent)
    expect(brief).toContain(direction.motifs)
    expect(brief).not.toContain('district landmark')
  }
  expect(recordedDesign(turn.snapshot)?.text).toContain(world.sky.ambient)
  const edit = await gameTurn([...asks([
    ['build_models', { style: '', models: [{ into: 'Extra canopy', site: 'trees', brief: 'More trees' }] }],
    ['build_models', { style: '', models: [{ into: 'Tea cart', brief: 'Add a glazed cup' }] }],
    ...VALIDATED_GAME.slice(2)
  ]), fauxAssistantMessage('Updated.')], answered, turn.snapshot)
  expect(edit.errors).toEqual([expect.stringContaining('already have their pieces')])
  expect(edit.briefs).toHaveLength(1)
  expect(edit.briefs[0]).toContain(world.sky.horizon)
  expect(edit.briefs[0]).toContain(palette.trim)
  expect(edit.briefs[0]).toContain(direction.materials)
  expect(edit.references).toEqual([[]])
})

it('keeps a world plan read-only until building and does not replace edited terrain on retry', async () => {
  const world = { ground: '#142640', path: '#84577a', sky: { zenith: '#10102c', horizon: '#94577e', mist: 0.44, hour: 11, ambient: '#a6aeec', brightness: 0.72 } }
  const areas = [{ name: 'Gate', x: 12, z: 10, radius: 6, height: 0, landmark: 'Iron gate', introduces: 'Ring the bell', mood: 'Fog' }]
  const plan = { ...DESIGN, areas, world, footprint: { width: 28, depth: 20, fit: false } }
  const seen: string[] = []
  const editor = (tool: string, args: Record<string, unknown>) => {
    if (tool === 'scene_request' && object(args.request) && args.request.district) {
      seen.push('world')
      throw Error('Needs untouched card terrain')
    }
    if (args.label === 'Placing model targets') {
      seen.push('targets')
      return JSON.stringify({ results: [{ ok: true, result: { id: '601' } }] })
    }
    return answered(tool, args)
  }
  const course = { width: 4, points: [[12, 0, 6], [12, 0, 14]] }
  const advice = await gameTurn([...planning([
    ['plan_game', { ...plan, world: { ...world, spawn: [12, 10] }, course: { ...course, points: [[12, 0, 6], [12, 8, 6]] } }],
    ['plan_game', { retry: true, course }]
  ]), fauxAssistantMessage('Planned.')], editor, [], undefined, 'Plan a horror game.')
  expect(advice.errors).toEqual([expect.stringContaining('horizontal separation')])
  expect(recordedDesign(advice.snapshot)?.source).toMatchObject({ course, world: { spawn: [12, 10] } })
  expect(seen).toEqual([])
  const jobs = { models: [{ into: 'Gate', at: [12, 0, 10], brief: 'Bent iron', surroundings: true }], defer: { modules: 'Kit' } }
  const turn = await gameTurn([...newGame([
    ['plan_game', { ...plan, ...jobs, world: { ...world, sky: { zenith: '#10102c' } } }],
    ['plan_game', { retry: true, world }],
    ['plan_game', { retry: true, world: 'existing' }], ...VALIDATED_GAME.slice(2)
  ]), fauxAssistantMessage('Built.')], editor, [], undefined, 'I want a horror game.')
  expect(turn.errors).toEqual([expect.stringContaining('world'), expect.stringContaining('untouched')])
  expect(seen).toEqual(['world', 'targets'])
  expect(turn.writers).toBe(1)
})

it('keeps playable work and reports just the failed sky when a small map has no tree sites', async () => {
  const world = { ground: '#142640', path: '#84577a', sky: { zenith: '#10102c', horizon: '#94577e', mist: 0.44, hour: 11, ambient: '#a6aeec', brightness: 0.72 } }
  const areas = [{ name: 'Gate', x: 8, z: 8, radius: 8, height: 0, landmark: 'Iron gate', introduces: 'Ring the bell', mood: 'Fog' }]
  const models: Asked[1][] = [{ into: 'Bell', at: [12, 0, 10], brief: 'Bent iron' }, { into: 'Ash', site: 'trees', brief: 'Twisted trees' }]
  const plan = { ...DESIGN, areas, models, world, footprint: { width: 16, depth: 16 }, defer: { modules: 'Kit' } }
  const turn = await gameTurn([...newGame([['plan_game', plan], ...VALIDATED_GAME.slice(2)]), fauxAssistantMessage('Stopped.')], (tool, args) => {
    if (tool === 'scene_request' && object(args.request) && args.request.district) {
      return JSON.stringify({ art: args.request.district, sites: { trees: 0 }, spawnApplied: true,
        error: 'Sky update interrupted', pending: ['Scene light'], retry: [{ type: 'sceneLight', sky: world.sky }] })
    }
    if (args.label === 'Placing model targets') return JSON.stringify({ results: [{ ok: true, result: { id: '512' } }] })
    return answered(tool, args)
  }, [], undefined, 'Make a horror game.')
  expect(turn.errors).toEqual([])
  expect(turn.writers).toBe(1)
  expect(turn.briefs[0]).toContain('Bent iron')
  expect(JSON.stringify(turn.snapshot)).toContain('Sky update interrupted')
})
