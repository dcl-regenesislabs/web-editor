import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { AssistantServerMessage, BrowserToolName } from '../../../contract/src/assistant.ts'
import type { UsageBalance } from './usage.ts'
import { createConnection, parsePrompt, TURN_PICTURE_CHARS } from './connection.ts'
import type { TurnRecord } from './session-log.ts'
import { ProviderLimited, ProviderRateLimited, ToolRefused } from './types.ts'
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
  const client = setup({ usage: { reserve: async () => true, exhausted: () => checked.promise, balance: async () => balance, record: async () => balance } })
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
    memory, usage: { reserve: async () => true, balance: vi.fn(), exhausted: async () => false, record: () => { recording.resolve(); return recorded.promise } }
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
    message: "The assistant's accounts have all reached their usage limit. Try again after Thu, 29 Oct 2026 03:00:00 GMT."
  } }))
  // the page is never told which provider runs the assistant
  expect(JSON.stringify(events)).not.toMatch(/claude|codex|anthropic|openai/i)
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'limited', ok: false } }))
  connection.receive({ kind: 'prompt', turnId: 'later', projectId: 'scene', params })
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'later', ok: true } }))
  expect([create.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 0])
})

it('says a rate limit is temporary instead of blaming the sign-in, and keeps the conversation', async () => {
  const events: AssistantServerMessage[] = []
  const prompt = vi.fn(async () => {})
  const dispose = vi.fn()
  const create = vi.fn(async () => ({ prompt, abort: async () => {}, dispose, snapshot: () => [], takeUsage: () => ({ cost: 0 }) }))
  const connection = createConnection({
    factory: { providers: async () => [], create }, logger: { error: vi.fn(), info: vi.fn() },
    allowTurn: () => true, send: (event) => events.push(event)
  })
  cleanup.push(() => connection.close())
  prompt.mockRejectedValueOnce(new ProviderRateLimited())
  connection.receive({ kind: 'prompt', turnId: 'busy', projectId: 'scene', params })
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: {
    kind: 'error', turnId: 'busy', resumable: true,
    message: 'The provider is rate-limiting this account right now. Your work is kept: try again in a few minutes.'
  } }))
  expect(JSON.stringify(events)).not.toMatch(/claude|codex|anthropic|openai/i)
  connection.receive({ kind: 'prompt', turnId: 'later', projectId: 'scene', params })
  await vi.waitFor(() => expect(events).toContainEqual({ kind: 'event', event: { kind: 'done', turnId: 'later', ok: true } }))
  expect([create.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 0])
})

/** Reads until a call fails, then replies: what an assistant told to close its turn does. */
function reader(reads: number, got: Array<number | string>, tool: BrowserToolName = 'read_file', options?: BrowserCallOptions) {
  return {
    providers: async () => [],
    create: async (_params: unknown, call: BrowserCall, emit: (event: { text: string }) => void) => ({
      prompt: async () => {
        try {
          for (let read = 0; read < reads; read++) got.push((await call(tool, { path: 'src/a.ts' }, undefined, options)).length)
        } catch (error) {
          got.push(error instanceof Error ? error.message : String(error))
          emit({ text: REPLY })
        }
      },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  }
}

/** Asks for the tools `ask` names whatever they answer, and replies: where `ask` does, or else after it. */
function asker(told: string[], ask: (call: BrowserCall, tell: (error: Error) => void, reply: () => void) => Promise<unknown>) {
  return {
    providers: async () => [],
    create: async (_params: unknown, call: BrowserCall, emit: (event: { text: string }) => void) => ({
      prompt: async () => {
        let replied = false
        const reply = () => {
          if (!replied) emit({ text: REPLY })
          replied = true
        }
        await ask(call, (error) => { told.push(error.message) }, reply)
        reply()
      },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  }
}

type Client = ReturnType<typeof setup>
const calls = (client: Client) => client.events.filter((event) => event.kind === 'call')
const ended = (client: Client) => client.events.some((event) => event.kind === 'event' && event.event.kind === 'done')
const errors = (client: Client) => client.events.flatMap((event) => event.kind === 'event' && event.event.kind === 'error' ? [event.event] : [])
const texts = (client: Client) => client.events.flatMap((event) => event.kind === 'event' && event.event.kind === 'text' ? [event.event.text] : [])
const outcome = (client: Client) => ({
  reply: texts(client), errors: errors(client),
  ok: client.events.flatMap((event) => event.kind === 'event' && event.event.kind === 'done' ? [event.event.ok] : [])
})
const REPLY = 'Built the kitchen. The round end is untested.'
const PAUSED = { kind: 'error', turnId: 'one', message: 'The turn read as much as one turn can hold.', resumable: true }
const REPLIED = { reply: [REPLY], errors: [], ok: [true] }
// what a call is answered once its turn is closing
const CLOSING = expect.stringMatching(/Call no more tools.*closing reply/)
const NOT_RUN = expect.stringMatching(/did not run.*Call no more tools.*closing reply/)
// one answer that passes the reading limit by itself, at the fixed cost of its pictures
const OVER = JSON.stringify({ passed: true, states: Array.from({ length: Math.ceil(2_000_000 / TURN_PICTURE_CHARS) }, () => ({ view: { mimeType: 'image/jpeg', image: 'A' } })) })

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
  return {
    sessions: { record }, turn: () => record.mock.calls[0][0],
    steps: () => record.mock.calls[0][0].steps.map(({ tool, chars, counted }) => ({ tool, chars, counted }))
  }
}

it('ends the turn with the assistant\'s reply when its tool results pass 2,000,000 characters in total', async () => {
  const got: Array<number | string> = []
  const log = recorded()
  const client = setup({ factory: reader(5, got), sessions: log.sessions })
  client.send('one')
  await answer(client, [600_000, 600_000, 600_000, 200_000, 1].map((size) => 'x'.repeat(size)))
  expect(got).toEqual([600_000, 600_000, 600_000, 200_000, CLOSING])
  expect(outcome(client)).toEqual(REPLIED)
  expect(log.turn()).toMatchObject({ outcome: 'completed', limit: 'reading' })
})

it('does not charge the code review\'s reads to the assistant\'s reading limit, pictures included', async () => {
  const got: Array<number | string> = []
  const log = recorded()
  const client = setup({ factory: reader(1, got, 'mobile_check', { writerOnly: true, by: 'reviewer' }), sessions: log.sessions })
  client.send('one')
  await answer(client, [OVER])
  expect(got).toEqual([OVER.length])
  expect(log.turn().limit).toBeUndefined()
})

it.each([
  { whose: 'it asks for next', notes: 3, ask: async (call: BrowserCall, tell: (error: Error) => void) => {
    await call('mobile_check', {}).catch(tell)
    for (let ask = 0; ask < 2; ask++) await call('read_file', { path: 'src/a.ts' }).catch(tell)
  } },
  { whose: 'asked together with the one that reached the limit', notes: 6, ask: (call: BrowserCall, tell: (error: Error) => void) =>
    Promise.all(Array.from({ length: 6 }, () => call('mobile_check', {}).catch(tell))) },
  { whose: 'of a model writer, also after the reply', notes: 1, ask: async (call: BrowserCall, tell: (error: Error) => void, reply: () => void) => {
    await call('mobile_check', {}).catch(tell)
    for (let build = 0; build < 5; build++) await call('scene_request', {}, undefined, { writerOnly: true }).catch(() => {})
    reply()
    for (let build = 0; build < 2; build++) await call('scene_request', {}, undefined, { writerOnly: true }).catch(() => {})
  } }
])('refuses the calls $whose once the turn is closing, without sending them to the browser', async ({ ask, notes }) => {
  const told: string[] = []
  const client = setup({ factory: asker(told, ask) })
  client.send('one')
  await answer(client, [OVER])
  expect({ told, sent: calls(client).map((call) => call.tool) }).toEqual({ told: [CLOSING, ...Array.from({ length: notes - 1 }, () => NOT_RUN)], sent: ['mobile_check'] })
  expect(outcome(client)).toEqual(REPLIED)
})

it('does not take the assistant for told to stop by what a model writer was answered', async () => {
  const client = setup({ factory: {
    providers: async () => [],
    create: async (_params, call, emit) => ({
      prompt: async (_next, close) => {
        // the fourth build's answer passes the limit, the fifth is refused
        for (let build = 0; build < 5; build++) await call('scene_request', {}, undefined, { writerOnly: true }).catch(() => {})
        // the assistant's next messages and how many tools each asks for: the first is refused before it could know
        for (const [message, tools] of [5, 1, 1, 1].entries()) {
          for (let tool = 0; tool < tools; tool++) expect(() => close?.admit('edit_file', message + 1)).toThrow(ToolRefused)
        }
        emit({ text: REPLY })
      },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  await answer(client, Array.from({ length: 4 }, () => 'x'.repeat(600_000)), false)
  expect({ sent: calls(client).length, ...outcome(client) }).toEqual({ sent: 4, ...REPLIED })
})

it('pauses a closing turn whose reply fails, keeping the conversation for Continue', async () => {
  const dispose = vi.fn()
  const prompt = vi.fn(async (call: BrowserCall): Promise<void> => {
    await call('mobile_check', {}).catch(() => {})
    throw new Error('The model did not complete this turn.')
  })
  const create = vi.fn(async (_params: unknown, call: BrowserCall) => ({
    prompt: () => prompt(call), abort: async () => {}, dispose, snapshot: () => [], takeUsage: () => ({ cost: 0 })
  }))
  const client = setup({ factory: { providers: async () => [], create } })
  client.send('one')
  await answer(client, [OVER])
  expect(outcome(client)).toEqual({ reply: [], errors: [PAUSED], ok: [false] })
  prompt.mockImplementationOnce(async () => {})
  client.send('two')
  await client.done('two')
  expect([create.mock.calls.length, dispose.mock.calls.length]).toEqual([1, 0])
})

it('pauses a closing turn whose assistant wrote nothing after its last tool', async () => {
  const log = recorded()
  const client = setup({ sessions: log.sessions, factory: {
    providers: async () => [],
    create: async (_params, call, emit) => ({
      prompt: async () => {
        emit({ text: 'Checking the phone layout.' })
        await call('mobile_check', {}).catch(() => {})
      },
      abort: async () => {}, dispose() {}, snapshot: () => [], takeUsage: () => ({ cost: 0 })
    })
  } })
  client.send('one')
  await answer(client, [OVER])
  expect(outcome(client)).toEqual({ reply: ['Checking the phone layout.'], errors: [PAUSED], ok: [false] })
  expect(log.turn()).toMatchObject({ outcome: 'failed', limit: 'reading' })
})

it('stops taking tool calls shortly before the time limit, so the turn ends with a reply instead of being cut', async () => {
  vi.useFakeTimers()
  const told: string[] = []
  const got: string[] = []
  const log = recorded()
  const client = setup({ turnTimeoutMs: 1000, sessions: log.sessions, factory: asker(told, async (call, tell) => {
    got.push(await call('build', {}))
    await call('playtest', { action: 'start' }).catch(tell)
  }) })
  client.send('one')
  await vi.advanceTimersByTimeAsync(990)
  // the build was in the browser when the turn began closing: it finishes as usual
  client.connection.receive({ kind: 'result', turnId: 'one', callId: calls(client)[0].callId, ok: true, text: 'built' })
  await vi.advanceTimersByTimeAsync(1000)
  expect({ got, told, sent: calls(client).map((call) => call.tool) }).toEqual({ got: ['built'], told: [expect.stringMatching(/did not run.*time limit.*closing reply/)], sent: ['build'] })
  expect(outcome(client)).toEqual(REPLIED)
  expect(log.turn()).toMatchObject({ outcome: 'completed', limit: 'time' })
})

it('takes tool calls until 5 minutes before the 60-minute limit, and none after', async () => {
  vi.useFakeTimers()
  const told: string[] = []
  const got: string[] = []
  const asks = [deferred<void>(), deferred<void>()]
  const client = setup({ factory: asker(told, async (call, tell) => {
    await asks[0].promise
    got.push(await call('read_file', { path: 'src/a.ts' }))
    await asks[1].promise
    await call('read_file', { path: 'src/a.ts' }).catch(tell)
  }) })
  client.send('one')
  await vi.advanceTimersByTimeAsync(55 * 60_000 - 1000)
  asks[0].resolve()
  await vi.advanceTimersByTimeAsync(0)
  client.connection.receive({ kind: 'result', turnId: 'one', callId: calls(client)[0]?.callId, ok: true, text: 'read' })
  await vi.advanceTimersByTimeAsync(2000)
  asks[1].resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect({ got, told, sent: calls(client).length }).toEqual({ got: ['read'], told: [expect.stringMatching(/did not run.*time limit.*closing reply/)], sent: 1 })
  expect(outcome(client)).toEqual(REPLIED)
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

it('closes a turn whose pictures pass the limit at their fixed cost', async () => {
  const got: Array<number | string> = []
  const client = setup({ factory: reader(2, got, 'mobile_check') })
  client.send('one')
  await answer(client, [OVER, '{}'])
  expect({ got, sent: calls(client).length }).toEqual({ got: [CLOSING], sent: 1 })
})

it('counts the excess of a picture larger than the editor sends, so pictures cannot carry unbounded data', async () => {
  const got: Array<number | string> = []
  const client = setup({ factory: reader(5, got, 'view') })
  const picture = JSON.stringify({ mimeType: 'image/jpeg', image: 'A'.repeat(599_000), width: 1280, height: 720 })
  client.send('one')
  await answer(client, Array.from({ length: 5 }, () => picture))
  expect(got).toEqual([...Array.from({ length: 4 }, () => picture.length), CLOSING])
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

// dropped, the call waited out its timeout: 15 minutes for a phone check
it('answers a single tool result over 600,000 characters as a failure of its call, with the size', async () => {
  const got: Array<number | string> = []
  const client = setup({ factory: reader(1, got) })
  client.send('one')
  await vi.waitFor(() => expect(client.events.some((event) => event.kind === 'call')).toBe(true))
  const call = client.events.find((event) => event.kind === 'call')
  client.connection.receive({ kind: 'result', turnId: 'one', callId: call?.callId, ok: true, text: 'x'.repeat(600_001) })
  await client.done('one')
  expect(got).toEqual([expect.stringMatching(/ran.*600,001 characters.*600,000/)])
})

it('trims a conversation once it holds more than its share of memory', async () => {
  const picture = 'x'.repeat(5 * 1024 * 1024)
  const restored: unknown[] = []
  const client = setup({ factory: {
    providers: async () => [],
    create: async (_params, _call, _event, restore) => {
      restored.push(restore)
      return { prompt: async () => {}, abort: async () => {}, dispose() {}, takeUsage: () => ({ cost: 0 }),
        snapshot: () => [{ type: 'image', data: picture, mimeType: 'image/png' }, { type: 'image', data: picture, mimeType: 'image/png' }] }
    }
  } })
  const text = 'x'.repeat(11 * 1024 * 1024)
  for (let i = 0; i < 7; i++) {
    client.connection.receive({ kind: 'prompt', turnId: `turn-${i}`, projectId: 'scene', params: { ...params, text } })
    await client.done(`turn-${i}`)
  }
  expect(restored).toHaveLength(2)
  expect(JSON.stringify(restored[1]).length).toBeLessThan(8 * 1024 * 1024)
})
