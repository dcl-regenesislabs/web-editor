import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'
import type { FileEntry } from '@earendil-works/pi-coding-agent'
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from '@earendil-works/pi-ai'
import type { FauxResponseFactory } from '@earendil-works/pi-ai'
import { afterEach, expect, it, vi } from 'vitest'
import { createFileTools, FILE_TOOLS, sameBytes, type FileToolName, type ProjectFiles } from '../../../ui/src/ai/file-tools.ts'
import type { AssistantServerMessage } from '../../../contract/src/assistant.ts'
import { createConnection } from './connection.ts'
import { CODE_REVIEW_PROMPT } from './code-review.ts'
import type { CodeReviewMode } from './code-review-turn.ts'
import { createPiFactory, type CodeReviewSettings } from './pi.ts'
import type { TurnRecord } from './session-log.ts'

const directories: string[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true })
})

const KITCHEN = [
  'let windowBusy = false',
  'const orders: string[] = []',
  'export function serve(dish: string): void {',
  '  if (windowBusy) return',
  '  if (!orders.includes(dish)) {',
  '    windowBusy = true',
  '    return',
  '  }',
  '  orders.splice(orders.indexOf(dish), 1)',
  '}',
  ...Array.from({ length: 30 }, (_, n) => `// station ${n + 1}: chop, cook and plate in this order, then carry the dish to the serving window`)
].join('\n')
const REVIEWED = [
  'CHECKED: refusal_leaves_play_open',
  'FINDING',
  'rule: refusal_leaves_play_open',
  'severity: breaks',
  'where: src/game.ts:5-8',
  'player: A dish nobody ordered shuts the serving window for good.',
  'basis: none',
  'EDIT src/game.ts',
  '<<<<<<< OLD',
  '    windowBusy = true',
  '    return',
  '=======',
  '    return',
  '>>>>>>> NEW',
  'END'
].join('\n')
const BOARD = {
  id: '512', name: 'Board 1', components: {
    Transform: { position: { x: 4, y: 0, z: 6 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 },
    'asset-packs::Script': { value: [{ path: 'custom/work_station/scripts/work-station.ts', priority: 0, layout: '{"params":{}}' }] }
  }
}

const textOf = (content: unknown): string => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((part: unknown) => typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' ? part.text : '').join('') : ''

type Step = FauxResponseFactory | ReturnType<typeof fauxAssistantMessage>

/**
 * One turn of the real agent on a real connection, its code review in `mode`. The page answers files from a project and inspect
 * from one entity; the model answers the reviewer with `review` and the assistant with the steps of `script`, which may wait
 * for the review's outcome.
 */
async function reviewedTurn(mode: CodeReviewMode | undefined, script: (reviewEnded: Promise<void>) => Step[],
  { settings = {}, review = fauxAssistantMessage(REVIEWED) }: { settings?: CodeReviewSettings; review?: ReturnType<typeof fauxAssistantMessage> } = {}) {
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', input: ['text', 'image'], contextWindow: 200_000, maxTokens: 1024 }] })
  const originalCreate = ModelRuntime.create.bind(ModelRuntime)
  vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const runtime = await originalCreate(options)
    const auth = runtime.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    runtime.registerNativeProvider({ ...faux.provider, auth })
    return runtime
  })
  const reviewer: string[] = []
  let ended = () => {}
  const reviewEnded = new Promise<void>((resolve) => { ended = resolve })
  const logger = { info: (message: string) => { if (message.startsWith('assistant code review outcome=')) ended() } }
  const steps = script(reviewEnded)
  faux.setResponses(Array.from({ length: steps.length + 4 }, (): FauxResponseFactory => (context, options, state, model) => {
    const system = context.messages.find((message) => message.role === 'system')
    if (system !== undefined && textOf(system.content) === CODE_REVIEW_PROMPT) {
      reviewer.push(context.messages.filter((message) => message.role !== 'system').map((message) => textOf(message.content)).join('\n'))
      return review
    }
    const next = steps.shift() ?? fauxAssistantMessage('Nothing more.')
    return typeof next === 'function' ? next(context, options, state, model) : next
  }))

  const encoder = new TextEncoder()
  const store = new Map<string, Uint8Array>([['scene.json', encoder.encode('{"scene":{"parcels":["0,0"],"base":"0,0"}}')], ['custom/work_station/ai.md', encoder.encode('Hold E to chop.')]])
  const project: ProjectFiles = {
    paths: async () => [...store.keys()],
    read: async (path) => store.get(path),
    write: async (path, bytes, expected) => {
      if (!sameBytes(store.get(path), expected)) throw new Error('The file changed.')
      store.set(path, bytes)
    }
  }
  const files = createFileTools(project)
  const answer = async (tool: string, args: Record<string, unknown>): Promise<string> => {
    if ((FILE_TOOLS as readonly string[]).includes(tool)) return files(tool as FileToolName, args, new AbortController().signal)
    if (tool === 'build') return JSON.stringify({ ok: true, run: { reloaded: true, errors: [], serverErrors: [] } })
    if (tool === 'scene_request') return JSON.stringify({ selected: [], editMode: true, total: 1, offset: 0, entities: [BOARD] })
    return '{}'
  }

  const directory = await mkdtemp(join(tmpdir(), 'dcl-code-review-'))
  directories.push(directory)
  const events: AssistantServerMessage[] = []
  const record = vi.fn(async (_turn: TurnRecord) => {})
  const factory = await createPiFactory(join(directory, '.auth.json'), 'test', 'sk-ant-oat-synthetic-test-token', undefined, logger, undefined,
    undefined, undefined, { mode, ...settings })
  let agentSnapshot: unknown[] = []
  const connection = createConnection({
    factory: {
      providers: () => factory.providers(),
      create: async (...args) => {
        const agent = await factory.create(...args)
        return { ...agent, model: agent.model, snapshot: () => (agentSnapshot = agent.snapshot()) }
      }
    },
    sessions: { record }, logger: { error: vi.fn(), info: vi.fn() }, allowTurn: () => true,
    send: (event) => {
      events.push(event)
      if (event.kind !== 'call') return
      void answer(event.tool, event.args).then((text) => connection.receive({ kind: 'result', turnId: event.turnId, callId: event.callId, ok: true, text }),
        (error: unknown) => connection.receive({ kind: 'result', turnId: event.turnId, callId: event.callId, ok: false, text: String(error) }))
    }
  })
  connection.receive({ kind: 'prompt', turnId: 'one', projectId: 'scene', params: { provider: 'claude', model: 'test', text: 'Build a kitchen game' } })
  try {
    await vi.waitFor(() => expect(record).toHaveBeenCalledOnce(), { timeout: 5_000 })
  } finally { await connection.close() }
  const turn = record.mock.calls[0][0]
  const told = (agentSnapshot as FileEntry[]).flatMap((entry) => entry.type === 'message' && (entry.message.role === 'toolResult' || entry.message.role === 'user')
    ? [textOf(entry.message.content)] : [])
  return {
    turn, reviewer, told, store,
    calls: events.flatMap((event) => event.kind === 'call' ? [{ tool: event.tool, args: event.args, label: event.label }] : []),
    reply: events.flatMap((event) => event.kind === 'event' && event.event.kind === 'text' ? [event.event.text] : []).join('')
  }
}

const asks = (name: string, args: Parameters<typeof fauxToolCall>[1]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })

it('reviews the game beside a live turn in shadow: its reads are the reviewer\'s steps, its request the reviewer\'s own, and only the turn\'s record keeps what it found', async () => {
  const { turn, reviewer, told, calls } = await reviewedTurn('shadow', (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    // the reply waits for the review: in shadow nothing else does, and the turn's end would cut it off
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return fauxAssistantMessage('The kitchen is built.')
    }
  ])
  expect(reviewer).toHaveLength(1)
  expect(reviewer[0]).toContain('<file path="src/game.ts" lines="40">')
  expect(reviewer[0]).toContain('<guide path="custom/work_station/ai.md">\nHold E to chop.\n</guide>')
  expect(calls.filter((call) => call.label === 'Reviewing the code').map((call) => call.tool)).toEqual(['scene_request', 'read_file', 'read_file'])
  expect(turn.steps.filter((step) => step.by === 'reviewer').map((step) => [step.tool, step.thinkMs, step.ok])).toEqual([
    ['scene_request', 0, true], ['read_file', 0, true], ['read_file', 0, true]
  ])
  expect(turn).toMatchObject({ outcome: 'completed', toolCalls: 2, usage: { calls: 4 } })
  expect(turn.review).toMatchObject({
    mode: 'shadow', outcome: 'done', checked: ['refusal_leaves_play_open'], inputs: { files: 1, scene: true, guides: 1, missing: [] },
    findings: [{ id: 'F1', rule: 'refusal_leaves_play_open', severity: 'breaks', path: 'src/game.ts', lines: '5-8', state: 'shadow' }]
  })
  expect(told.some((text) => text.includes('[Code review]') || text.includes('serving window'))).toBe(false)
})

it('counts a review whose request failed in the live turn\'s usage, as a call whose usage is unknown', async () => {
  const { turn } = await reviewedTurn('shadow', (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return fauxAssistantMessage('The kitchen is built.')
    }
  ], { review: fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'overloaded' }) })
  expect(turn.review).toMatchObject({ outcome: 'failed', reason: 'overloaded' })
  expect(turn.usage).toMatchObject({ calls: 4, unreported: 1 })
})

// a second edit of the same finding: a build that ran beside apply_review would land between the two
const SECOND_EDIT = ['EDIT src/game.ts', '<<<<<<< OLD', 'export function serve(dish: string): void {', '=======',
  'export function serve(dish: string): void {', '  // a dish nobody ordered is turned away and the window stays open', '>>>>>>> NEW']
const REVIEWED_TWICE = REVIEWED.replace(/\nEND$/, `\n${SECOND_EDIT.join('\n')}\nEND`)
const FIXED_TWICE = 'export function serve(dish: string): void {\n  // a dish nobody ordered is turned away and the window stays open\n' +
  '  if (windowBusy) return\n  if (!orders.includes(dish)) {\n    return\n  }'
const REVIEW_FIX = 'Review fix: a refused action leaves the game blocked'

it('hands the review to a live turn\'s assistant with the next tool result, and sends the edits it applies before the build it asks for beside it', async () => {
  const { turn, told, calls, store } = await reviewedTurn('on', (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return asks('scene_request', { request: { type: 'check' } })
    },
    fauxAssistantMessage([fauxToolCall('apply_review', { apply: ['F1'] }), fauxToolCall('build', {})], { stopReason: 'toolUse' }),
    fauxAssistantMessage('The review fixed a dish nobody ordered shutting the serving window.')
  ], { review: fauxAssistantMessage(REVIEWED_TWICE) })
  const reported = told.filter((text) => text.includes('[Code review]'))
  expect(reported).toHaveLength(1)
  expect(reported[0]).toMatch(/^\{"selected".*\[Code review\] Notes from a second reader/s)
  expect(reported[0]).toContain('F1 breaks — a refused action leaves the game blocked — src/game.ts:5-8')
  expect(calls.filter((call) => call.label !== 'Reviewing the code').map((call) => [call.tool, call.label])).toEqual([
    ['write_file', undefined], ['build', undefined], ['scene_request', undefined], ['edit_file', REVIEW_FIX], ['edit_file', REVIEW_FIX], ['build', undefined]
  ])
  expect(new TextDecoder().decode(store.get('src/game.ts'))).toContain(FIXED_TWICE)
  expect(turn.steps.filter((step) => step.by === 'apply').map((step) => [step.tool, step.ok])).toEqual([['edit_file', true], ['edit_file', true]])
  expect(turn.review).toMatchObject({
    mode: 'on', outcome: 'done', buildAfterApply: 'clean', linesAfterReview: 0,
    findings: [{ id: 'F1', state: 'applied', kept: true, deliveredMs: expect.any(Number), decidedMs: expect.any(Number) }]
  })
  expect(turn.review).not.toHaveProperty('sentBack')
})

it('waits at the end of a live turn for the review, sends the assistant back once to decide its findings, and sends the edits it applies before the build it asks for beside it', async () => {
  const { turn, told, calls, reply, store } = await reviewedTurn('on', () => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    fauxAssistantMessage('The kitchen is built.'),
    asks('apply_review', {}),
    fauxAssistantMessage([fauxToolCall('apply_review', { apply: ['F1'] }), fauxToolCall('build', {})], { stopReason: 'toolUse' }),
    fauxAssistantMessage('The review fixed a dish nobody ordered shutting the serving window.')
  ], { review: fauxAssistantMessage(REVIEWED_TWICE) })
  expect(told).toContain('A reading of this turn\'s code left findings you have not decided. Call apply_review with no arguments to read them; ' +
    'apply or skip each, build, then reply.')
  expect(told.find((text) => text.startsWith('[Code review]'))).toContain('F1 breaks — a refused action leaves the game blocked — src/game.ts:5-8')
  expect(told.filter((text) => text.includes('[Code review]'))).toHaveLength(1)
  expect(calls.filter((call) => call.label !== 'Reviewing the code').map((call) => [call.tool, call.label])).toEqual([
    ['write_file', undefined], ['build', undefined], ['edit_file', REVIEW_FIX], ['edit_file', REVIEW_FIX], ['build', undefined]
  ])
  expect(new TextDecoder().decode(store.get('src/game.ts'))).toContain(FIXED_TWICE)
  expect(turn.steps.filter((step) => step.by === 'apply').map((step) => [step.tool, step.ok])).toEqual([['edit_file', true], ['edit_file', true]])
  expect(turn.review).toMatchObject({
    mode: 'on', outcome: 'done', buildAfterApply: 'clean', linesAfterReview: 0, sentBack: true,
    findings: [{ id: 'F1', state: 'applied', kept: true, deliveredMs: expect.any(Number), decidedMs: expect.any(Number) }]
  })
  expect(reply).not.toContain('did not fix')
})

it('tells the creator in the reply which break a live turn was shown and ends without deciding', async () => {
  const { turn, reply } = await reviewedTurn('on', (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return asks('scene_request', { request: { type: 'check' } })
    },
    fauxAssistantMessage('The kitchen is built.'),
    fauxAssistantMessage('Still built.')
  ])
  expect(reply).toBe('The kitchen is built.\n\nStill built.\n\nA code review found problems this turn did not fix: a refused action leaves the game blocked (game.ts).')
  expect(turn.review).toMatchObject({ outcome: 'done', findings: [{ id: 'F1', state: 'unanswered' }] })
})

it('tells the creator nothing of a break the assistant fixed by hand as the review wrote it', async () => {
  const { turn, reply, store } = await reviewedTurn('on', (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return asks('scene_request', { request: { type: 'check' } })
    },
    asks('edit_file', { path: 'src/game.ts', old: '    windowBusy = true\n    return', new: '    return' }),
    asks('build', {}),
    fauxAssistantMessage('Fixed the serving window: a dish nobody ordered no longer shuts it.')
  ])
  expect(new TextDecoder().decode(store.get('src/game.ts'))).not.toContain('windowBusy = true')
  expect(reply).toBe('Fixed the serving window: a dish nobody ordered no longer shuts it.')
  expect(turn.review).toMatchObject({ outcome: 'done', findings: [{ id: 'F1', state: 'stale', deliveredMs: expect.any(Number) }] })
})

it('runs the review in shadow when the service is given no mode: recorded, never handed to the assistant', async () => {
  const { turn, told, reply } = await reviewedTurn(undefined, (reviewEnded) => [
    asks('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null }),
    asks('build', {}),
    async () => {
      await Promise.race([reviewEnded, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return asks('scene_request', { request: { type: 'check' } })
    },
    fauxAssistantMessage('The kitchen is built.')
  ])
  expect(turn.review).toMatchObject({ mode: 'shadow', outcome: 'done', findings: [{ id: 'F1', state: 'shadow' }] })
  expect(told.some((text) => text.includes('[Code review]'))).toBe(false)
  expect(reply).toBe('The kitchen is built.')
})
