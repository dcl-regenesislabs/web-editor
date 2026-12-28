import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AiEvent, AssistantClientMessage, AssistantMemoryRef, PhonePreviewState } from '@dcl-editor/contract'
import { ASSISTANT_PROTOCOL, ASSISTANT_TICKET_PREFIX } from '@dcl-editor/contract'
import { setConsoleTransport } from '@ui/engine/console'
import { createBrowserAssistant } from './client'

const { trackCreator, viewport } = vi.hoisted(() => ({ trackCreator: vi.fn(), viewport: vi.fn() }))
vi.mock('@ui/analytics', () => ({ trackCreator }))
vi.mock('@ui/engine/hosted', () => ({ getHost: () => ({ setViewportActive: viewport }) }))

class Socket {
  static OPEN = 1
  static instances: Socket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: AssistantClientMessage[] = []
  constructor(readonly url: URL, readonly protocols: string[]) {
    Socket.instances.push(this)
    queueMicrotask(() => {
      this.readyState = Socket.OPEN
      this.onopen?.()
      this.receive({ kind: 'ready', providers: [] })
    })
  }
  send(raw: string) { this.sent.push(JSON.parse(raw) as AssistantClientMessage) }
  receive(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) }) }
  close() { this.readyState = 3; this.onclose?.() }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((finish) => { resolve = finish })
  return { promise, resolve }
}

function setup(fetch = async () => new Response(JSON.stringify({ token: 'test-ticket' }))) {
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('location', new URL('http://editor.test'))
  let projectId = 'first'
  let wallet = 'wallet'
  const scene = vi.fn(async (_request: unknown, _signal: AbortSignal): Promise<unknown> => ({ id: '512' }))
  const assets = vi.fn(async () => ({ results: [{ ref: 'builtin:game-flow' }] }))
  const mobilePreview = vi.fn((): PhonePreviewState => ({ mode: 'closed', ready: false, url: null }))
  const guestLandSide = vi.fn(async (): Promise<number | null> => null)
  const guestSceneBytes = vi.fn(async (): Promise<number | null> => null)
  const kept = new Map<string, AssistantMemoryRef>()
  const read = vi.fn(async (id: string, wallet: string) => kept.get(`${id}@${wallet}`) ?? null)
  const assistant = createBrowserAssistant({
    service: 'http://service.test', fetch, wallet: () => wallet, mobilePreview, guestLandSide, guestSceneBytes,
    memory: {
      read,
      write: async (id, wallet, ref) => { if (ref === null) kept.delete(`${id}@${wallet}`); else kept.set(`${id}@${wallet}`, ref) }
    },
    project: () => ({ id: projectId, tools: {
      files: () => new Map(), write: async () => {}, scene, assets, build: async () => ({ ok: true }), view: async () => ({})
    } })
  })
  const events: AiEvent[] = []
  assistant.shell.onAiEvent((event) => events.push(event))
  return { assistant, events, scene, assets, kept, read, mobilePreview, guestLandSide, guestSceneBytes, switchProject() { projectId = 'second' }, switchWallet() { wallet = 'other' } }
}

const send = vi.fn(async (_line: string) => '')
const enable = '/session_graphics run_in_background true'
const pause = '/session_graphics run_in_background false'
beforeEach(() => setConsoleTransport(send))
afterEach(() => {
  setConsoleTransport(null)
  send.mockClear()
  Socket.instances = []
  viewport.mockClear()
  vi.unstubAllGlobals()
})

it('reports game world support and fresh mobile availability without the launch URL', async () => {
  const { assistant, mobilePreview, events } = setup()
  const params = { provider: 'claude' as const, text: 'Fix the HUD', context: 'Selected: Score' }
  try {
    await assistant.shell.aiSend(params)
    const socket = Socket.instances[0]
    expect(socket.sent.find((message) => message.kind === 'prompt')).toMatchObject({ supportsGameWorld: true })
    expect(socket.sent.find((message) => message.kind === 'prompt')?.params.context)
      .toBe('Selected: Score\n\n[Mobile preview] {"mode":"closed","ready":false}')
    await assistant.reset()
    mobilePreview.mockReturnValue({ mode: 'tab', ready: true, url: 'http://editor.test/godot/?previewSession=private-session' })
    const { turnId } = await assistant.shell.aiSend(params)
    const next = Socket.instances[1]
    expect(next.sent.find((message) => message.kind === 'prompt')?.params.context)
      .toBe('Selected: Score\n\n[Mobile preview] {"mode":"tab","ready":true}')
    next.receive({ kind: 'call', turnId, callId: 'mobile-shot', tool: 'view', args: { target: 'mobile' }, label: 'Checking mobile UI' })
    await vi.waitFor(() => expect(events).toContainEqual({
      kind: 'tool', turnId, tool: 'View', detail: 'Mobile preview', label: 'Checking mobile UI'
    }))
  } finally { assistant.dispose() }
})

it('tells the assistant the land a guest can publish, with the turn that may design a game for it', async () => {
  const { assistant, guestLandSide } = setup()
  guestLandSide.mockResolvedValue(10)
  try {
    await assistant.shell.aiSend({ provider: 'claude' as const, text: 'Make a racing game' })
    const prompt = Socket.instances[0].sent.find((message) => message.kind === 'prompt')
    expect(prompt?.params.text).toBe('Make a racing game')
    expect(prompt?.params.context).toContain('[Land] This creator is a guest')
    expect(prompt?.params.context).toContain('10×10 parcels (160 × 160 m). Design within that.')
  } finally { assistant.dispose() }
})

it('tells it how large that shared world lets the scene be, where the service says', async () => {
  const { assistant, guestLandSide, guestSceneBytes } = setup()
  guestLandSide.mockResolvedValue(10)
  guestSceneBytes.mockResolvedValue(50 * 1024 * 1024)
  try {
    await assistant.shell.aiSend({ provider: 'claude' as const, text: 'Make a racing game' })
    const prompt = Socket.instances[0].sent.find((message) => message.kind === 'prompt')
    expect(prompt?.params.context).toContain("10×10 parcels (160 × 160 m) and 50 MB with the build's own code, which deploySize leaves out. Design within that.")
  } finally { assistant.dispose() }
})

// The service's error code names a turn that ends on its own; a Stop is the
// creator's, whatever the service said before it.
it('reports a Stop after a service error as stopped, and an unstopped one by its code', async () => {
  const { assistant } = setup()
  const failed = () => trackCreator.mock.calls.filter(([action]) => action === 'prompt_failed').map(([, props]) => (props as { error: string }).error)
  trackCreator.mockClear()
  try {
    const first = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    Socket.instances[0].receive({ kind: 'event', event: { kind: 'error', turnId: first.turnId, message: 'Hit a limit', resumable: true } })
    await assistant.shell.aiStop()
    // the service keeps a stopped conversation: a Stop is not a new chat
    expect(Socket.instances[0].sent.filter((message) => message.kind !== 'prompt')).toEqual([{ kind: 'stop', turnId: first.turnId }])
    const second = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    const ws = Socket.instances[1]
    ws.receive({ kind: 'event', event: { kind: 'error', turnId: second.turnId, message: 'Hit a limit', resumable: true } })
    ws.receive({ kind: 'event', event: { kind: 'done', turnId: second.turnId, ok: false } })
    expect(failed()).toEqual(['stopped', 'limit'])
  } finally { assistant.dispose() }
})

it('dispatches asset tools through the signed assistant connection', async () => {
  const { assistant, assets } = setup()
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Find a round controller' })
    const ws = Socket.instances[0]
    ws.receive({ kind: 'call', turnId, callId: 'assets-1', tool: 'asset_request', args: { action: 'search_prefabs', query: 'round' } })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ kind: 'result', callId: 'assets-1', ok: true })))
    expect(assets).toHaveBeenCalledWith({ action: 'search_prefabs', query: 'round' }, expect.any(AbortSignal))
  } finally { assistant.dispose() }
})

it('answers a result too large to send with its size and that the call ran, so it is not repeated blind', async () => {
  const { assistant, scene } = setup()
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'List the scene' })
    const ws = Socket.instances[0]
    scene.mockResolvedValueOnce({ entities: 'x'.repeat(500_001) })
    ws.receive({ kind: 'call', turnId, callId: 'big-1', tool: 'scene_request', args: { request: { type: 'inspect' } } })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ kind: 'result', callId: 'big-1', ok: false })))
    const refusal = ws.sent.find((message) => message.kind === 'result' && message.callId === 'big-1')
    expect(refusal).toMatchObject({ text: expect.stringMatching(/scene_request ran.*500,0\d\d characters.*500,000/) })
  } finally { assistant.dispose() }
})

it('runs each tool call once and refuses requests after the browser project changes', async () => {
  const { assistant, scene, switchProject } = setup()
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    const ws = Socket.instances[0]
    expect(ws.protocols).toEqual([ASSISTANT_PROTOCOL, ASSISTANT_TICKET_PREFIX + 'test-ticket'])
    expect(ws.url.search).toBe('')
    const call = { kind: 'call', turnId, callId: 'call-1', tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } }
    ws.receive({ ...call, turnId: 'another-turn' })
    ws.receive(call)
    ws.receive(call)
    await vi.waitFor(() => expect(ws.sent.some((message) => message.kind === 'result' && message.ok)).toBe(true))
    expect(scene).toHaveBeenCalledTimes(1)
    switchProject()
    ws.receive({ ...call, callId: 'call-2' })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ kind: 'result', callId: 'call-2', ok: false })))
    expect(scene).toHaveBeenCalledTimes(1)
  } finally { assistant.dispose() }
})

it('requests background frames only while tools need the scene', async () => {
  const { assistant, scene } = setup()
  const edit = deferred<void>()
  scene.mockImplementationOnce(async () => { await edit.promise; return { id: '512' } })
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    const ws = Socket.instances[0]
    ws.receive({ kind: 'call', turnId, callId: 'files', tool: 'list_files', args: {} })
    ws.receive({ kind: 'call', turnId, callId: 'source', tool: 'write_file', args: { path: 'src/index.ts', content: '', revision: null } })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ callId: 'source', ok: true })))
    expect(viewport).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    ws.receive({ kind: 'call', turnId, callId: 'scene', tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } })
    await vi.waitFor(() => expect(scene).toHaveBeenCalledOnce())
    expect(send.mock.calls).toEqual([[enable]])
    edit.resolve()
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ callId: 'scene' })))
    expect(send.mock.calls).toEqual([[enable], [pause]])
    send.mockClear()
    ws.receive({ kind: 'call', turnId, callId: 'build', tool: 'build', args: {} })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ callId: 'build' })))
    expect(send.mock.calls).toEqual([[enable], [pause]])
    send.mockClear()
    ws.receive({ kind: 'call', turnId, callId: 'script', tool: 'write_file', args: { path: 'src/scripts/Door.ts', content: '', revision: null } })
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ callId: 'script', ok: true })))
    expect(send.mock.calls).toEqual([[enable], [pause]])
  } finally { edit.resolve(); assistant.dispose() }
})

it('gives up on a scene request the editor never finishes, says why, and runs the next call', async () => {
  const { assistant, scene } = setup()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  scene.mockImplementationOnce(() => new Promise(() => {}))
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    vi.useFakeTimers()
    const ws = Socket.instances[0]
    const call = { kind: 'call', turnId, tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } }
    ws.receive({ ...call, callId: 'stuck' })
    ws.receive({ ...call, callId: 'next' })
    await vi.advanceTimersByTimeAsync(239_000)
    expect(ws.sent.some((message) => message.kind === 'result')).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    // it is told to stop and given a moment to answer with what it did; this one never answers
    expect(ws.sent.some((message) => message.kind === 'result')).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(ws.sent).toContainEqual(expect.objectContaining({
      kind: 'result', callId: 'stuck', ok: false,
      text: expect.stringMatching(/^The scene request did not answer within 240 s; .+\. A batch may have applied part of its requests: check with outline what landed before sending any of it again\.$/)
    }))
    expect(scene.mock.calls[0][1].aborted).toBe(true)
    expect(send).toHaveBeenLastCalledWith(pause)
    expect(warn).toHaveBeenCalledWith('[assistant] gave up on a tool call', 'scene_request', 'after 240 s:', expect.any(String))
    expect(ws.sent).toContainEqual(expect.objectContaining({ kind: 'result', callId: 'next', ok: true }))
  } finally { vi.useRealTimers(); warn.mockRestore(); assistant.dispose() }
})

it('sends how the window drew with the result of a call that took a while, and nothing with a quick one', async () => {
  const { assistant, scene } = setup()
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => false }))
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => setTimeout(draw, 1000))
  vi.stubGlobal('cancelAnimationFrame', (request: ReturnType<typeof setTimeout>) => clearTimeout(request))
  scene.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve({ id: '512' }), 3500)))
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const ws = Socket.instances[0]
    const call = { kind: 'call', turnId, tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } }
    ws.receive({ ...call, callId: 'covered' })
    ws.receive({ ...call, callId: 'quick' })
    await vi.advanceTimersByTimeAsync(3500)
    const results = ws.sent.filter((message) => message.kind === 'result')
    expect(results).toMatchObject([{ callId: 'covered', ok: true }, { callId: 'quick', ok: true }])
    expect(results[0].window).toEqual({ visibility: 'visible', focus: 'unfocused', ms: 3500, frames: 3, maxGapMs: 1000 })
    expect(results[1]).not.toHaveProperty('window')
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers(); assistant.dispose() }
})

it('cancels queued tools, drains an in-flight action, and ignores messages from the old connection', async () => {
  const { assistant, scene, events } = setup()
  const action = deferred<void>()
  scene.mockImplementation(async () => { await action.promise; return { id: '512' } })
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    const old = Socket.instances[0]
    const call = { kind: 'call', turnId, callId: 'call-1', tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } }
    old.receive(call)
    old.receive({ ...call, callId: 'call-2' })
    await vi.waitFor(() => expect(scene).toHaveBeenCalledTimes(1))
    let drained = false
    const reset = assistant.reset().then(() => { drained = true })
    expect(scene.mock.calls[0][1].aborted).toBe(true)
    expect(send).toHaveBeenLastCalledWith(pause)
    await Promise.resolve()
    expect(drained).toBe(false)
    action.resolve()
    await reset
    expect(scene).toHaveBeenCalledTimes(1)
    expect(old.sent.some((message) => message.kind === 'result')).toBe(false)
    const next = await assistant.shell.aiSend({ provider: 'claude', text: 'Try again' })
    old.receive({ kind: 'failure', message: 'Old connection failure' })
    expect(events.some((event) => event.kind === 'done' && event.turnId === next.turnId)).toBe(false)
  } finally { action.resolve(); assistant.dispose() }
})

it('does not open a socket when a pending signed connection request is cancelled', async () => {
  const ticket = deferred<Response>()
  const { assistant, events } = setup(() => ticket.promise)
  const sending = assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
  await assistant.reset()
  ticket.resolve(new Response(JSON.stringify({ token: 'late-ticket' })))
  const { turnId } = await sending
  expect(Socket.instances).toHaveLength(0)
  expect(events).toContainEqual({ kind: 'done', turnId, ok: false })
  assistant.dispose()
})

it('sends the same kept chat after a reconnect, and a new chat forgets it and its key', async () => {
  const { assistant, kept } = setup()
  const memoryOf = (socket: Socket) => socket.sent.find((message) => message.kind === 'prompt')?.memory
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
    await vi.waitFor(() => expect(memoryOf(Socket.instances[0])).toBeDefined())
    const first = memoryOf(Socket.instances[0])!
    expect(first.id).toMatch(/^[a-f0-9]{32}$/)
    expect(first.key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    Socket.instances[0].receive({ kind: 'event', event: { kind: 'done', turnId, ok: true } })
    await assistant.reset()

    await assistant.shell.aiSend({ provider: 'claude', text: 'Make it red' })
    await vi.waitFor(() => expect(memoryOf(Socket.instances[1])).toEqual(first))

    await assistant.shell.aiForget()
    expect(Socket.instances[1].sent).toContainEqual({ kind: 'forget', id: first.id })
    expect(kept.size).toBe(0)
  } finally { assistant.dispose() }
})

it('cancels a turn immediately while New chat reads the key, then forgets before disconnecting', async () => {
  const { assistant, events, scene, read } = setup()
  const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a door' })
  const socket = Socket.instances[0]
  const ref = socket.sent.find((message) => message.kind === 'prompt')?.memory ?? null
  const reading = deferred<AssistantMemoryRef | null>()
  read.mockReturnValueOnce(reading.promise)
  const forgetting = assistant.shell.aiForget()
  try {
    expect(events).toContainEqual({ kind: 'done', turnId, ok: false })
    expect(socket.readyState).toBe(Socket.OPEN)
    socket.receive({ kind: 'call', turnId, callId: 'late-call', tool: 'scene_request', args: { request: { type: 'createEntity', name: 'Door' } } })
    reading.resolve(ref)
    await forgetting

    expect(scene).not.toHaveBeenCalled()
    expect(socket.sent.slice(1)).toEqual([{ kind: 'stop', turnId }, { kind: 'forget', id: ref?.id }, { kind: 'reset' }])
    expect(socket.readyState).toBe(3)
  } finally { reading.resolve(ref); await forgetting; assistant.dispose() }
})

it('searches during scene edits, orders imports, and discards a cancelled search result', async () => {
  const { assistant, scene } = setup()
  const edit = deferred<void>()
  const catalog = deferred<{ models: [] }>()
  scene.mockImplementationOnce(async () => { await edit.promise; return { id: '512' } })
  scene.mockImplementationOnce(() => catalog.promise)
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Build a tower' })
    const ws = Socket.instances[0]
    ws.receive({ kind: 'call', turnId, callId: 'edit', tool: 'scene_request', args: { request: { type: 'batch', requests: [] } } })
    ws.receive({ kind: 'call', turnId, callId: 'search', tool: 'scene_request', args: { request: { type: 'findModels', query: 'obstacle' } } })
    ws.receive({ kind: 'call', turnId, callId: 'import', tool: 'scene_request', args: { request: { type: 'placeModel', id: 'spinner', into: 'Spinner' } } })
    await vi.waitFor(() => expect(scene).toHaveBeenCalledTimes(2))
    expect(ws.sent.filter(m => m.kind === 'result')).toHaveLength(0)
    edit.resolve()
    await vi.waitFor(() => expect(ws.sent).toContainEqual(expect.objectContaining({ kind: 'result', callId: 'import', ok: true })))
    expect(scene).toHaveBeenCalledTimes(3)
    await assistant.reset()
    const next = await assistant.shell.aiSend({ provider: 'claude', text: 'Another scene' })
    catalog.resolve({ models: [] })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(ws.sent).not.toContainEqual(expect.objectContaining({ kind: 'result', callId: 'search' }))
    expect(Socket.instances[1].sent).toContainEqual(expect.objectContaining({ kind: 'prompt', turnId: next.turnId }))
  } finally { edit.resolve(); catalog.resolve({ models: [] }); assistant.dispose() }
})

it('identifies an individual prefab placement in the assistant timeline', async () => {
  const { assistant, events } = setup()
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude', text: 'Make a treasure hunt' })
    Socket.instances[0].receive({
      kind: 'call', turnId, callId: 'compose', tool: 'scene_request',
      args: { request: { type: 'placePrefab', slug: 'beacon-tower' } }, label: 'Building the island'
    })
    await vi.waitFor(() => expect(events).toContainEqual({
      kind: 'tool', turnId, tool: 'Prefab', detail: 'beacon-tower', label: 'Building the island'
    }))
  } finally { assistant.dispose() }
})

it('opens a new connection for a turn sent by another account', async () => {
  const { assistant, switchWallet } = setup()
  try {
    const { turnId } = await assistant.shell.aiSend({ provider: 'claude' as const, text: 'Hello' })
    Socket.instances[0].receive({ kind: 'event', event: { kind: 'done', turnId, ok: true } })
    switchWallet()
    await assistant.shell.aiSend({ provider: 'claude' as const, text: 'Mine' })
    expect(Socket.instances[0].sent.filter((message) => message.kind === 'prompt')).toHaveLength(1)
    expect(Socket.instances[1].sent.filter((message) => message.kind === 'prompt')).toHaveLength(1)
  } finally { assistant.dispose() }
})
