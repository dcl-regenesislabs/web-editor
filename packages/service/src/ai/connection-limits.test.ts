import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { AssistantServerMessage, BrowserToolName } from '../../../contract/src/assistant.ts'
import type { UsageBalance } from './usage.ts'
import { createConnection, parsePrompt, TURN_PICTURE_CHARS } from './connection.ts'
import type { TurnRecord } from './session-log.ts'
import { ProviderLimited } from './types.ts'
import type { BrowserCall, BrowserCallOptions } from './types.ts'
import { createUsageMeter } from './usage.ts'

const params = { provider: 'claude' as const, text: 'Build a game' }
const wallet = `0x${'a'.repeat(40)}`
const balance = { dailyPercent: 100, weeklyPercent: 10, dailyResetAt: '2026-10-08T00:00:00.000Z', weeklyResetAt: '2026-10-12T00:00:00.000Z' }
const cleanup: Array<() => Promise<unknown>> = []
afterEach(async () => {
  vi.useRealTimers()
  for (const close of cleanup.splice(0).reverse()) await close()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

async function meter(now = Date.now) {
  const dir = await mkdtemp(join(tmpdir(), 'assistant-limits-'))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  return createUsageMeter(dir, { daily: 10, weekly: 100 }, now).forWallet(wallet)
}

function setup(options: Partial<Parameters<typeof createConnection>[0]> = {}) {
  const events: AssistantServerMessage[] = []
  const prompt = vi.fn(async () => {})
  const connection = createConnection({
    factory: {
      providers: async () => [],
      create: async () => ({ prompt, abort: async () => {}, dispose() {}, snapshot: () => ['completed'], takeUsage: () => ({ cost: 10 }) })
    },
    logger: { error: vi.fn(), info: vi.fn() }, allowTurn: () => true, send: (event) => events.push(event), ...options
  })
  cleanup.push(() => connection.close())
  const send = (turnId: string) => connection.receive({ kind: 'prompt', turnId, projectId: 'scene', params })
  const done = (turnId: string) => vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId, ok: true } }))
  return { connection, events, prompt, send, done }
}

it('accepts scene context and prompts above the former character caps', () => {
  for (const input of [{ ...params, context: 'x'.repeat(128_001) }, { ...params, text: 'x'.repeat(32_001) }]) {
    expect(parsePrompt(input)).toEqual(input)
  }
})

it('checks the shared wallet balance before a second tab spends another turn', async () => {
  const usage = await meter()
  const first = setup({ usage })
  const second = setup({ usage })
  first.send('one')
  await first.done('one')
  second.send('two')
  await vi.waitFor(() => expect(second.events).toContainEqual({ kind: 'failure', message: expect.stringContaining('allowance') }))
  expect(second.prompt).not.toHaveBeenCalled()
})

it('accepts a turn on the same connection after the daily allowance resets', async () => {
  let now = Date.parse('2026-10-07T23:59:00Z')
  const usage = await meter(() => now)
  const client = setup({ usage })
  client.send('one')
  await client.done('one')
  now = Date.parse('2026-10-08T00:01:00Z')
  client.send('two')
  await client.done('two')
  expect(client.prompt).toHaveBeenCalledTimes(2)
})

it('reserves the connection while checking an already exhausted allowance', async () => {
  const checked = deferred<boolean>()
  const client = setup({ usage: { exhausted: () => checked.promise, balance: async () => balance, record: async () => balance } })
  client.send('one')
  client.send('two')
  checked.resolve(true)
  await vi.waitFor(() => expect(client.events).toContainEqual({ kind: 'failure', message: expect.stringContaining('allowance') }))
  expect(client.prompt).not.toHaveBeenCalled()
})

it('saves completed memory even if the socket closes during the usage write', async () => {
  const recording = deferred<void>()
  const recorded = deferred<UsageBalance>()
  const memory = { load: async () => null, save: vi.fn(async () => {}), forget: async () => {} }
  const client = setup({
    memory, usage: { balance: vi.fn(), exhausted: async () => false, record: () => { recording.resolve(); return recorded.promise } }
  })
  client.connection.receive({ kind: 'prompt', turnId: 'one', projectId: 'scene', params,
    memory: { id: 'b'.repeat(32), key: Buffer.alloc(32, 7).toString('base64url') } })
  await recording.promise
  const closing = client.connection.close()
  recorded.resolve({ dailyPercent: 10, weeklyPercent: 1, dailyResetAt: '', weeklyResetAt: '' })
  await closing
  expect(memory.save).toHaveBeenCalledWith(expect.anything(), ['completed'])
})

it('starts each browser action timeout when that action is dispatched', async () => {
  vi.useFakeTimers()
  const client = setup({ toolTimeoutMs: 50, factory: {
    providers: async () => [],
    create: async (_params, call) => ({
      prompt: async () => { await Promise.all([call('read_file', { path: 'src/a.ts' }), call('read_file', { path: 'src/b.ts' })]) },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  await vi.advanceTimersByTimeAsync(40)
  const calls = () => client.events.filter((event) => event.kind === 'call')
  expect(calls()).toHaveLength(1)
  client.connection.receive({ kind: 'result', turnId: 'one', callId: calls()[0].callId, ok: true, text: 'a' })
  await vi.advanceTimersByTimeAsync(40)
  expect(calls()).toHaveLength(2)
  client.connection.receive({ kind: 'result', turnId: 'one', callId: calls()[1].callId, ok: true, text: 'b' })
  await vi.advanceTimersByTimeAsync(0)
  expect(client.events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'one', ok: true } })
})

it.each(['build', 'scene_request'] as const)('allows a slow %s to complete after one minute', async (tool) => {
  vi.useFakeTimers()
  const client = setup({ factory: {
    providers: async () => [],
    create: async (_params, call) => ({
      prompt: async () => { await call(tool, {}) }, abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  await vi.advanceTimersByTimeAsync(61_000)
  expect(client.events.some((event) => event.kind === 'event' && event.event.kind === 'error')).toBe(false)
  const call = client.events.find((event) => event.kind === 'call')
  client.connection.receive({ kind: 'result', turnId: 'one', callId: call?.callId, ok: true, text: 'built' })
  await vi.advanceTimersByTimeAsync(0)
  expect(client.events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'one', ok: true } })
})

it('searches the catalog alongside a scene edit while keeping imports ordered', async () => {
  const client = setup({ factory: {
    providers: async () => [],
    create: async (_params, call) => ({
      prompt: async () => { await Promise.all([
        call('scene_request', { request: { type: 'batch', requests: [] } }),
        call('scene_request', { request: { type: 'findModels', query: 'obstacle' } }),
        call('scene_request', { request: { type: 'placeModel', id: 'spinner', into: 'Spinner' } })
      ]) },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  const calls = () => client.events.filter((event) => event.kind === 'call')
  await vi.waitFor(() => expect(calls()).toHaveLength(2))
  const type = (call: { args: Record<string, unknown> }) => (call.args.request as { type: string }).type
  const edit = calls().find(call => type(call) === 'batch')!
  const search = calls().find(call => type(call) === 'findModels')!
  client.connection.receive({ kind: 'result', turnId: 'one', callId: edit.callId, ok: true, text: '{}' })
  await vi.waitFor(() => expect(calls()).toHaveLength(3))
  const imported = calls().find(call => type(call) === 'placeModel')!
  client.connection.receive({ kind: 'result', turnId: 'one', callId: imported.callId, ok: true, text: '{}' })
  client.connection.receive({ kind: 'result', turnId: 'one', callId: search.callId, ok: true, text: '{}' })
  await client.done('one')
})

it('tells the creator when every Claude account is at its limit, and keeps the conversation for later', async () => {
  const events: AssistantServerMessage[] = []
  const prompt = vi.fn(async () => {})
  const dispose = vi.fn()
  const create = vi.fn(async () => ({ prompt, abort: async () => {}, dispose, snapshot: () => [], takeUsage: () => ({ cost: 0 }) }))
  const connection = createConnection({
    factory: { providers: async () => [], create }, logger: { error: vi.fn(), info: vi.fn() },
    allowTurn: () => true, send: (event) => events.push(event)
  })
  cleanup.push(() => connection.close())
  prompt.mockRejectedValueOnce(new ProviderLimited('2026-10-29T03:00:00.000Z'))
  connection.receive({ kind: 'prompt', turnId: 'limited', projectId: 'scene', params })
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: {
    kind: 'error', turnId: 'limited', resumable: true,
    message: "The assistant's Claude accounts have all reached their usage limit. Try again after Thu, 29 Oct 2026 03:00:00 GMT."
  } }))
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'limited', ok: false } }))
  connection.receive({ kind: 'prompt', turnId: 'later', projectId: 'scene', params })
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'later', ok: true } }))
  expect([create.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 0])
})

function reader(reads: number, got: number[], tool: BrowserToolName = 'read_file', options?: BrowserCallOptions) {
  return {
    providers: async () => [],
    create: async (_params: unknown, call: BrowserCall) => ({
      prompt: async () => { for (let read = 0; read < reads; read++) got.push((await call(tool, { path: 'src/a.ts' }, undefined, options)).length) },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  }
}

type Client = ReturnType<typeof setup>
const calls = (client: Client) => client.events.filter((event) => event.kind === 'call')
const ended = (client: Client) => client.events.some((event) => event.kind === 'event' && event.event.kind === 'done')
const errors = (client: Client) => client.events.flatMap((event) => event.kind === 'event' && event.event.kind === 'error' ? [event.event] : [])
const PAUSED = { kind: 'error', turnId: 'one', message: 'The turn read as much as one turn can hold.', resumable: true }

/** Answers each call of the turn in order, until the turn ends. */
async function answer(client: Client, texts: string[], ok = true) {
  for (const [index, text] of texts.entries()) {
    await vi.waitFor(() => expect(ended(client) || calls(client).length > index).toBe(true), { interval: 5 })
    if (ended(client)) return
    client.connection.receive({ kind: 'result', turnId: 'one', callId: calls(client)[index].callId, ok, text })
  }
  await vi.waitFor(() => expect(ended(client)).toBe(true))
}

function recorded() {
  const record = vi.fn(async (_turn: TurnRecord) => {})
  return { sessions: { record }, steps: () => record.mock.calls[0][0].steps.map(({ tool, chars, counted }) => ({ tool, chars, counted })) }
}

it('pauses the turn when its tool results pass 2,000,000 characters in total', async () => {
  const got: number[] = []
  const client = setup({ factory: reader(5, got) })
  client.send('one')
  await answer(client, [600_000, 600_000, 600_000, 200_000, 1].map((size) => 'x'.repeat(size)))
  expect({ got, errors: errors(client) }).toEqual({ got: [600_000, 600_000, 600_000, 200_000], errors: [PAUSED] })
})

it('counts a picture a small fixed amount, so a turn that looks at the game many times is not paused', async () => {
  const got: number[] = []
  const log = recorded()
  const client = setup({ factory: reader(25, got, 'playtest'), sessions: log.sessions })
  const played = JSON.stringify({ ok: true, view: { mimeType: 'image/jpeg', image: 'A'.repeat(100_000), width: 1280, height: 720 } })
  client.send('one')
  await answer(client, Array.from({ length: 25 }, () => played))
  expect({ read: got.length, errors: errors(client) }).toEqual({ read: 25, errors: [] })
  expect(log.steps()[0]).toEqual({ tool: 'playtest', chars: played.length, counted: TURN_PICTURE_CHARS + JSON.stringify({ ok: true }).length })
})

it('pauses a turn whose pictures pass the limit at their fixed cost', async () => {
  const got: number[] = []
  const client = setup({ factory: reader(2, got, 'mobile_check') })
  const states = Array.from({ length: Math.ceil(2_000_000 / TURN_PICTURE_CHARS) }, () => ({ view: { mimeType: 'image/jpeg', image: 'A' } }))
  client.send('one')
  await answer(client, [JSON.stringify({ passed: true, states }), '{}'])
  expect({ got, errors: errors(client) }).toEqual({ got: [], errors: [PAUSED] })
})

it('counts the excess of a picture larger than the editor sends, so pictures cannot carry unbounded data', async () => {
  const got: number[] = []
  const client = setup({ factory: reader(5, got, 'view') })
  client.send('one')
  await answer(client, Array.from({ length: 5 }, () => JSON.stringify({ mimeType: 'image/jpeg', image: 'A'.repeat(599_000), width: 1280, height: 720 })))
  expect({ read: got.length, errors: errors(client) }).toEqual({ read: 4, errors: [PAUSED] })
})

it('counts a picture tool\'s answer that is not its JSON at its full size, and still hands it to the caller', async () => {
  const got: number[] = []
  const log = recorded()
  const client = setup({ factory: reader(1, got, 'view'), sessions: log.sessions })
  client.send('one')
  await answer(client, ['The camera is not ready.'])
  expect({ got, steps: log.steps() }).toEqual({ got: [24], steps: [{ tool: 'view', chars: 24, counted: 24 }] })
})

it('counts of a build only a model writer reads its preview picture, and still logs it', async () => {
  const got: number[] = []
  const log = recorded()
  const client = setup({ factory: reader(4, got, 'scene_request', { writerOnly: true }), sessions: log.sessions })
  const built = JSON.stringify({ stats: { triangles: 900, materials: 2 }, kb: 40, log: 'x'.repeat(540_000),
    preview: { mimeType: 'image/jpeg', image: 'A'.repeat(40_000), width: 768, height: 256 } })
  client.send('one')
  await answer(client, Array.from({ length: 4 }, () => built))
  expect({ read: got.length, errors: errors(client) }).toEqual({ read: 4, errors: [] })
  expect(log.steps()).toEqual(Array.from({ length: 4 }, () => ({ tool: 'scene_request', chars: built.length, counted: TURN_PICTURE_CHARS })))
})

it('counts in full a failed result a model writer got, since its text goes on to the assistant', async () => {
  const log = recorded()
  const client = setup({ sessions: log.sessions, factory: {
    providers: async () => [],
    create: async (_params, call) => ({
      prompt: async () => { for (let build = 0; build < 4; build++) await call('scene_request', {}, undefined, { writerOnly: true }).catch(() => {}) },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  await answer(client, Array.from({ length: 4 }, () => 'x'.repeat(600_000)), false)
  expect({ counted: log.steps().map((step) => step.counted), errors: errors(client) }).toEqual({ counted: [600_000, 600_000, 600_000, 600_000], errors: [PAUSED] })
})

it('ignores a single tool result over 600,000 characters and leaves its call waiting', async () => {
  const got: number[] = []
  const client = setup({ factory: reader(1, got) })
  client.send('one')
  await vi.waitFor(() => expect(client.events.some((event) => event.kind === 'call')).toBe(true))
  const call = client.events.find((event) => event.kind === 'call')
  for (const size of [600_001, 600_000]) {
    client.connection.receive({ kind: 'result', turnId: 'one', callId: call?.callId, ok: true, text: 'x'.repeat(size) })
  }
  await client.done('one')
  expect(got).toEqual([600_000])
})
