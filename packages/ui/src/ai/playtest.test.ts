// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { EDITOR_TOOL_DESCRIPTIONS } from '@dcl-editor/contract'
import { NAME_COMPONENT } from '@scene/custom-components'
import { leavePhone, playtest } from './playtest'
import { playChangeSettled } from './play-change'
import { setViewportCovered } from '../engine/viewport-activity'

const mock = vi.hoisted(() => ({
  project: vi.fn(),
  files: vi.fn(async () => ['src/index.ts', 'src/scripts/runtime/game.ts']),
  generation: 0,
  viewportActive: true,
  state: { frozen: false, scene: { hash: 'test' }, saveStatus: '', snapshot: {} as Record<string, Record<string, unknown>> },
  capture: vi.fn(async (request: Record<string, unknown>) => ({ mimeType: 'image/jpeg', image: request.target === 'editor' ? 'editor-image' : 'phone-image', width: 2, height: 2, framed: request.target === 'editor' ? null : 'mobile preview' })),
  play: vi.fn(async () => {}), restart: vi.fn(async () => {}),
  command: vi.fn(async (_command: string, _args?: string[]) => '(1, 2, 3)'),
  snapshot: vi.fn(async (): Promise<Record<string, Record<string, unknown>>> => ({ '2': { Transform: { rotation: { x: 0, y: 0, z: 0, w: 1 } } }, '512': { UiText: { value: '3 / 5' } } })),
  serverLogs: [] as Array<{ seq: number; level: 'log' | 'error' | 'system'; msg: string }>,
  // what game.ts would answer the next probe with; null is a scene without the game module
  game: null as Record<string, unknown> | null,
  answers: [] as string[],
  // how long the scene takes to see the probe; the web editor measured 3–6 s
  lateMs: 0,
  probe: vi.fn(async (_entity: string, _name: string, value: { seq: number }) => {
    if (mock.game === null) return
    const line = `[2.0] Log: [studio] game-probe ${value.seq} ${JSON.stringify(mock.game)}`
    if (mock.lateMs === 0) mock.answers.push(line)
    else setTimeout(() => mock.answers.push(line), mock.lateMs)
  })
}))
vi.mock('@scene/state', () => ({ state: mock.state }))
vi.mock('@scene/inspector', () => ({ syncFrozenState: async () => {}, writeCustomComponent: mock.probe }))
vi.mock('../actions/playback', () => ({ uiPlay: mock.play, playbackGeneration: () => mock.generation }))
vi.mock('../boot/boot', () => ({ restartScene: mock.restart }))
vi.mock('../engine/datalayer', () => ({ dataLayerListFiles: mock.files }))
vi.mock('../engine/console', () => ({ consoleCommand: mock.command }))
vi.mock('../engine/bus', () => ({ sceneRpc: mock.project }))
vi.mock('../engine/cmd', () => ({ cmd: {
  crdtSnapshot: () => mock.snapshot(), sceneLogs: async () => mock.answers.join('\n')
} }))
vi.mock('../engine/hosted', () => ({
  hostV1: () => ({ previewServerLogs: () => mock.serverLogs }),
  previewServerLogReader: () => () => mock.serverLogs,
  getHost: () => ({ setViewportActive: (active: boolean) => { mock.viewportActive = active } })
}))
vi.mock('./view', () => ({ captureView: mock.capture, viewRequest: (args: Record<string, unknown>) => args }))

function answer(state: Record<string, unknown>, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { state, omitted: {}, now: 10_000, life: 'running', requests: [], ...extra }
}

beforeEach(async () => {
  setViewportCovered(false)
  mock.play.mockImplementation(async () => {
    mock.generation++
    mock.state.frozen = false
  })
  mock.state.frozen = true // stopped: edit mode, so the stop below reads no game
  mock.state.saveStatus = ''
  mock.serverLogs = []
  mock.game = answer({ round: { id: 'w-1', number: 1, seed: 5, phase: 0 }, score: 0 })
  mock.answers = []
  mock.lateMs = 0
  document.body.innerHTML = '<canvas tabindex="0"></canvas>'
  await playtest({ action: 'stop' }, new AbortController().signal) // a fresh run: no state remembered
  mock.state.frozen = false
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('assistant playtesting', () => {
  it.each(['scene has no thread handle', 'failed to send snapshot request to scene'])('keeps runtime errors when %s', async reason => {
    mock.snapshot.mockRejectedValueOnce(new Error(reason))
    mock.answers.push('[0.5] Error: player lookup failed')
    mock.serverLogs = [{ seq: 1, level: 'error', msg: 'server failed' }]
    await expect(playtest({ action: 'status' }, new AbortController().signal))
      .rejects.toThrow(/Play verification failed.*scene worker[\s\S]*player lookup failed[\s\S]*server failed/)
    expect(mock.snapshot).toHaveBeenCalledTimes(1)
    expect(mock.restart).not.toHaveBeenCalled()
  })

  it('preserves unrelated snapshot errors', async () => {
    mock.snapshot.mockRejectedValueOnce(new Error('missing camera'))
    await expect(playtest({ action: 'status' }, new AbortController().signal)).rejects.toThrow(/^missing camera$/)
  })

  it('spots an invisible child that can take input meant for its parent from the existing Play snapshot', async () => {
    mock.state.snapshot = { '610': { [NAME_COMPONENT]: { value: 'Parcel' } }, '611': { [NAME_COMPONENT]: { value: 'Shell' } } }
    onTestFinished(() => { mock.state.snapshot = {} })
    const events = { pointerEvents: [{ eventType: 1 }] }
    const check = async (collisionMask?: number, y = 0.6, pointerEvents?: typeof events) => {
      mock.snapshot.mockResolvedValueOnce({
        '610': { Transform: {}, PointerEvents: events, GltfContainer: { src: 'parcel.glb' } },
        '611': { MeshCollider: { mesh: { box: {} }, collisionMask }, PointerEvents: pointerEvents,
          Transform: { parent: 610, position: { x: 0, y, z: 0 }, scale: { x: 1.4, y: 1.2, z: 1.2 } } }
      })
      return playtest({ action: 'status' }, new AbortController().signal)
    }
    expect(await check()).toMatchObject({ pointerWarnings: [expect.stringMatching(/Shell.*Parcel/)] })
    expect(mock.snapshot).toHaveBeenCalledTimes(1)
    expect(await check(1)).toHaveProperty('pointerWarnings')
    expect(await check(2)).not.toHaveProperty('pointerWarnings')
    expect(await check(3, 0.6, events)).not.toHaveProperty('pointerWarnings')
    expect(await check(3, 2)).not.toHaveProperty('pointerWarnings')
  })

  it('shows short work during a longer key hold and idle after release', async () => {
    vi.useFakeTimers()
    const original = mock.capture.getMockImplementation()!
    onTestFinished(() => { mock.capture.mockReset().mockImplementation(original) })
    let held = false, working = false
    const released: number[] = []
    const started = Date.now()
    const target = document.querySelector('canvas')!
    target.addEventListener('keydown', () => { held = working = true; setTimeout(() => { working = false }, 1200) })
    target.addEventListener('keyup', () => { held = false; released.push(Date.now() - started) })
    mock.capture.mockImplementation(async () => ({ mimeType: 'image/jpeg', image: held && working ? 'working' : 'idle', width: 2, height: 2, framed: null }))
    const pending = playtest({ action: 'input', keys: ['F'], durationMs: 5000, view: true }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({ frames: [
      { duringInput: true, view: { image: 'working' } },
      { duringInput: true, view: { image: 'working' } },
      { duringInput: false, view: { image: 'idle' } }
    ] })
    expect(released).toEqual([5000])
  })

  it.each(['F', 'W'])('releases %s before a slow capture finishes and marks that frame outside the hold', async (key) => {
    vi.useFakeTimers()
    const original = mock.capture.getMockImplementation()!
    onTestFinished(() => { mock.capture.mockReset().mockImplementation(original) })
    let held = false
    const target = document.querySelector('canvas')!
    target.addEventListener('keydown', () => { held = true })
    target.addEventListener('keyup', () => { held = false })
    mock.capture.mockImplementationOnce(async () => {
      await new Promise(resolve => setTimeout(resolve, 1800))
      expect(held).toBe(false)
      return { mimeType: 'image/jpeg', image: 'late-frame', width: 2, height: 2, framed: null }
    })
    const pending = playtest({ action: 'input', keys: [key], durationMs: 1000, view: true }, new AbortController().signal)
    await vi.runAllTimersAsync()
    const result = await pending
    if (key === 'W') {
      expect(result).toHaveProperty('motion.durationMs')
      expect((result as { motion: { durationMs: number } }).motion.durationMs).toBeLessThan(1500)
    }
    expect(result).toMatchObject({ frames: [
      { duringInput: false, view: { image: 'late-frame' } },
      { duringInput: true }, { duringInput: false }
    ] })
  })

  it('cancels pending captures and releases input without replaying the press', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const events: string[] = []
    const target = document.querySelector('canvas')!
    target.addEventListener('keydown', () => { events.push('down'); setTimeout(() => controller.abort(new Error('cancelled')), 400) })
    target.addEventListener('keyup', () => events.push('up'))
    const pending = playtest({ action: 'input', keys: ['F'], durationMs: 5000, view: true }, controller.signal)
    const checked = expect(pending).rejects.toThrow('cancelled')
    await vi.runAllTimersAsync()
    await checked
    expect(events).toEqual(['down', 'up'])
    expect(mock.capture).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('activates the covered desktop for input and restores the preview policy (cancel: %s)', async (cancel) => {
    vi.useFakeTimers()
    setViewportCovered(true)
    const controller = new AbortController(), activeDuringInput: boolean[] = []
    document.querySelector('canvas')!.addEventListener('keydown', () => {
      activeDuringInput.push(mock.viewportActive)
      if (cancel) controller.abort(new Error('cancelled'))
    })
    const pending = playtest({ action: 'input', keys: ['F'], durationMs: 100 }, controller.signal)
    const checked = cancel ? expect(pending).rejects.toThrow('cancelled') : expect(pending).resolves.toMatchObject({ playing: true })
    await vi.runAllTimersAsync()
    await checked
    expect(activeDuringInput).toEqual([true])
    expect(mock.viewportActive).toBe(false)
  })

  it('releases movement, jump and sprint together when a turn is cancelled', async () => {
    const controller = new AbortController()
    const released: string[] = []
    const canvas = document.querySelector('canvas')!
    canvas.addEventListener('keydown', () => controller.abort())
    canvas.addEventListener('keyup', (event) => released.push(event.code))
    await expect(playtest({ action: 'input', keys: ['W', 'A', 'Space', 'Shift'], durationMs: 5000 }, controller.signal)).rejects.toThrow()
    expect(released).toEqual(['KeyW', 'KeyA', 'Space', 'ShiftLeft'])
    expect(mock.command.mock.calls).toEqual([['player_position']])
  })

  it('holds a movement combination and lets the game answer a numbered action', async () => {
    vi.useFakeTimers()
    const canvas = document.querySelector('canvas')!
    const held = new Set<string>()
    let jumping = false
    canvas.addEventListener('keydown', (event) => {
      held.add(event.code)
      if (held.has('KeyW') && held.has('Space')) jumping = true
      if (event.code === 'Digit1') mock.game = answer({ selected: 1 })
    })
    canvas.addEventListener('keyup', (event) => held.delete(event.code))
    mock.game = answer({ selected: 0 })
    const pending = playtest({ action: 'steps', steps: [
      { action: 'input', keys: ['W', 'Space'], durationMs: 100 },
      { action: 'input', keys: ['1'], durationMs: 0 }
    ] }, new AbortController().signal)
    const checked = expect(pending).resolves.toMatchObject({ ok: true, game: { changed: { selected: { before: 0, after: 1 } } } })
    await vi.runAllTimersAsync()
    await checked
    expect(jumping).toBe(true)
    expect(held.size).toBe(0)
  })

  it('refuses a blocked Play and never sends player input in edit mode', async () => {
    mock.state.frozen = true
    mock.play.mockImplementationOnce(async () => {})
    mock.state.saveStatus = 'Missing checkpoint'
    await expect(playtest({ action: 'start' }, new AbortController().signal)).rejects.toThrow('Missing checkpoint')
    await expect(playtest({ action: 'input', keys: ['E'] }, new AbortController().signal)).rejects.toThrow('Start playtesting')
    expect(mock.command).not.toHaveBeenCalled()
  })

  it('says where a blocked walk stopped instead of failing silently', async () => {
    mock.command.mockImplementation(async (command: string) => {
      if (command === 'walk_player_to') throw 'walk failed or timed out'
      return '(4, 1, 3)'
    })
    try {
      await expect(playtest({ action: 'walk', to: { x: 5, y: 1, z: 3 } }, new AbortController().signal)).rejects.toThrow('The player is at (4, 1, 3)')
    } finally {
      mock.command.mockImplementation(async () => '(1, 2, 3)')
    }
  })

  it('reports observed player position and HUD without changing game state', async () => {
    expect(await playtest({ action: 'status' }, new AbortController().signal)).toEqual({
      playing: true, platform: 'desktop', position: { x: 1, y: 2, z: 3 }, hud: ['3 / 5'],
      camera: { rotation: { x: 0, y: 0, z: 0, w: 1 }, forward: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 } },
      game: { life: 'running', now: 10_000, round: { id: 'w-1', number: 1, phase: 0 }, state: { score: 0 }, requests: [] },
      errors: [], serverErrors: []
    })
    expect(mock.command).toHaveBeenCalledTimes(1)
    expect(mock.command).toHaveBeenCalledWith('player_position')
  })

  it('reports camera-relative directions and refuses to invent them for a vertical camera', async () => {
    const original = mock.snapshot.getMockImplementation()!
    onTestFinished(() => { mock.snapshot.mockImplementation(original) })
    mock.snapshot.mockResolvedValueOnce({ '2': { Transform: { rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } } } })
    const result = await playtest({ action: 'status' }, new AbortController().signal) as { camera: { forward: { x: number; z: number }; right: { x: number; z: number } } }
    expect(result.camera.forward.x).toBeCloseTo(1)
    expect(result.camera.forward.z).toBeCloseTo(0)
    expect(result.camera.right.x).toBeCloseTo(0)
    expect(result.camera.right.z).toBeCloseTo(-1)
    mock.snapshot.mockResolvedValueOnce({ '2': { Transform: { rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 } } } })
    expect(await playtest({ action: 'status' }, new AbortController().signal)).toMatchObject({ camera: { forward: null, right: null } })
    mock.snapshot.mockResolvedValueOnce({})
    expect(await playtest({ action: 'status' }, new AbortController().signal)).toMatchObject({ camera: null })
  })

  it('shows a jump arc even when the player lands at the starting height, and distinguishes a blocked input', async () => {
    vi.useFakeTimers()
    const original = mock.command.getMockImplementation()!
    onTestFinished(() => { mock.command.mockImplementation(original) })
    let started: number | null = null
    document.querySelector('canvas')!.addEventListener('keydown', () => { started ??= Date.now() })
    mock.command.mockImplementation(async () => {
      const ms = started === null ? 0 : Math.min(400, Date.now() - started)
      return `(${ms / 100}, ${ms <= 200 ? ms / 100 : (400 - ms) / 100}, 0)`
    })
    const jump = playtest({ action: 'input', keys: ['W', 'Space'], durationMs: 400 }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await jump).toMatchObject({ motion: {
      from: { x: 0, y: 0, z: 0 }, to: { x: 4, y: 0, z: 0 }, delta: { x: 4, y: 0, z: 0 }, minY: 0, maxY: 2
    } })
    mock.command.mockImplementation(async () => '(4, 0, 0)')
    const blocked = playtest({ action: 'steps', steps: [{ action: 'input', keys: ['W'], durationMs: 300 }] }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await blocked).toMatchObject({ steps: [{ ok: true, motion: { delta: { x: 0, y: 0, z: 0 }, minY: 0, maxY: 0 } }] })
  })

  it('reports missing motion observations without inventing a stationary player', async () => {
    vi.useFakeTimers()
    const original = mock.command.getMockImplementation()!
    onTestFinished(() => { mock.command.mockImplementation(original) })
    mock.command.mockImplementation(async () => 'unavailable')
    const pending = playtest({ action: 'input', keys: ['W'], durationMs: 0 }, new AbortController().signal)
    await vi.runAllTimersAsync()
    const result = await pending as { motion: Record<string, unknown> }
    expect(result.motion).toMatchObject({ samples: 0, unavailable: expect.any(String) })
    expect(result.motion).not.toHaveProperty('delta')
  })

  it('leaves a never-stored key out of the server errors and keeps real ones', async () => {
    const missing = (path: string) =>
      `ERROR Error in http://localhost:5173/preview/p2783cc72b315a4007247c83beeba2b69/${path} endpoint {"response":{"ok":false,"status":404,"statusText":"","headers":{},"body":"{\\"message\\":\\"not found\\"}"}}`
    mock.serverLogs = [
      { seq: 1, level: 'error', msg: missing('values/serverState%3Agame.saved') },
      { seq: 2, level: 'error', msg: missing('players/0x4b6596de0587b6cf28867f07a39e31cbfa526caa/values/game') },
      { seq: 3, level: 'error', msg: 'ERROR Error in http://localhost:5173/preview/p2783cc72b315a4007247c83beeba2b69/values/score endpoint {"response":{"ok":false,"status":500}}' }
    ]
    const { serverErrors } = (await playtest({ action: 'status' }, new AbortController().signal)) as { serverErrors: string[] }
    expect(serverErrors).toEqual([mock.serverLogs[2].msg])
  })

  it('bounds durations and rejects arbitrary keys and nonfinite targets', async () => {
    for (const request of [
      { action: 'input', keys: ['Meta'] }, { action: 'input', keys: ['W', 'A', 'Space', 'Shift', 'E'] }, { action: 'input', keys: ['E'], durationMs: Infinity },
      { action: 'wait', durationMs: -1 }, { action: 'walk', to: { x: NaN, y: 0, z: 0 } },
      { action: 'click', x: -1, y: 0.5 }
    ]) await expect(playtest(request, new AbortController().signal)).rejects.toThrow()
    expect(mock.command).not.toHaveBeenCalled()
  })

  it('plays as on a phone until stopped, and a turn never leaves the creator on one', async () => {
    vi.useFakeTimers()
    const run = async (request: Record<string, unknown>) => {
      const pending = playtest(request, new AbortController().signal)
      await vi.runAllTimersAsync()
      return pending
    }
    expect(await run({ action: 'start', platform: 'mobile' })).toMatchObject({ playing: true, platform: 'mobile' })
    expect(mock.command).toHaveBeenCalledWith('mobile_ui', ['on'])
    await run({ action: 'start', platform: 'mobile' })
    expect(mock.command.mock.calls.filter(([command]) => command === 'mobile_ui')).toHaveLength(1)
    expect(await run({ action: 'stop' })).toMatchObject({ platform: 'desktop' })
    expect(mock.command).toHaveBeenLastCalledWith('player_position')
    expect(mock.command.mock.calls.filter(([command]) => command === 'mobile_ui').map(([, args]) => args)).toEqual([['on'], ['off']])

    await run({ action: 'start', platform: 'mobile' })
    mock.restart.mockClear()
    await leavePhone()
    expect(mock.command).toHaveBeenCalledWith('mobile_ui', ['off'])
    expect(mock.restart).toHaveBeenCalledTimes(1)
    await leavePhone()
    expect(mock.restart).toHaveBeenCalledTimes(1)
    await expect(playtest({ action: 'start', platform: 'tablet' }, new AbortController().signal)).rejects.toThrow('desktop or mobile')
  })

  it('resets the preview round after playing, but leaves camera-only checks and the next run alone', async () => {
    vi.useFakeTimers()
    const run = async (request: Record<string, unknown>) => {
      const pending = playtest(request, new AbortController().signal)
      await vi.runAllTimersAsync()
      await pending
    }
    mock.state.frozen = true
    await run({ action: 'start' })
    await run({ action: 'steps', steps: [{ action: 'input', keys: ['E'] }, { action: 'stop' }] })
    expect(mock.restart).toHaveBeenLastCalledWith({ server: true })

    mock.restart.mockClear()
    mock.state.frozen = true
    await run({ action: 'start' })
    await run({ action: 'wait', durationMs: 100 })
    await run({ action: 'stop' })
    expect(mock.restart).not.toHaveBeenCalledWith({ server: true })

    mock.state.frozen = true
    await run({ action: 'start' })
    await run({ action: 'input', keys: ['W'] })
    await run({ action: 'start', platform: 'mobile' })
    expect(mock.restart).not.toHaveBeenCalledWith({ server: true })
    await leavePhone()
    expect(mock.restart).toHaveBeenLastCalledWith({ server: true })
  })

  it.each(['already playing', 'manual replay'])('protects the creator’s round on the same scene (%s)', async scenario => {
    vi.useFakeTimers()
    mock.state.frozen = scenario === 'manual replay'
    const signal = new AbortController().signal
    const play = playtest({ action: 'start' }, signal)
    await vi.runAllTimersAsync()
    await play
    const action = playtest({ action: 'input', keys: ['W'], durationMs: 100 }, signal)
    await vi.runAllTimersAsync()
    await action
    if (scenario === 'manual replay') mock.generation += 2
    await playtest({ action: 'stop' }, signal)
    expect(mock.restart).not.toHaveBeenCalledWith({ server: true })
  })

  it('holds scene edits from the moment a stop begins until the scene has restarted', async () => {
    let restarted = (): void => {}
    mock.restart.mockImplementationOnce(() => new Promise<void>((resolve) => { restarted = resolve }))
    const stop = playtest({ action: 'stop' }, new AbortController().signal)
    const released = vi.fn()
    void playChangeSettled(new AbortController().signal).then(released)
    await vi.waitFor(() => expect(mock.restart).toHaveBeenCalled())
    expect(released).not.toHaveBeenCalled()
    restarted()
    await stop
    await vi.waitFor(() => expect(released).toHaveBeenCalled())
  })

  it('presses as soon as the awaited text is on the HUD, and says when it never came', async () => {
    vi.useFakeTimers()
    const hud = mock.snapshot.getMockImplementation()!
    onTestFinished(() => { mock.snapshot.mockImplementation(hud) })
    let polls = 0
    mock.snapshot.mockImplementation(async () => ({ '512': { UiText: { value: ++polls < 3 ? 'Esperando…' : '¡PICA!' } } }))
    const pressed: number[] = []
    document.querySelector('canvas')!.addEventListener('keydown', () => pressed.push(polls))
    const pending = playtest({ action: 'input', keys: ['E'], durationMs: 100, waitFor: 'PICA' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    await pending
    expect(pressed).toEqual([3])

    mock.snapshot.mockImplementation(async () => ({}))
    const never = playtest({ action: 'input', keys: ['E'], waitFor: 'PICA' }, new AbortController().signal)
    const failed = expect(never).rejects.toThrow('did not appear')
    await vi.runAllTimersAsync()
    await failed
    expect(pressed).toEqual([3])
  })
})

describe('the game state a playtest result carries', () => {
  it('shows what an F press changed, and the request the server refused', async () => {
    document.querySelector('canvas')!.addEventListener('keydown', () => {
      mock.game = answer(
        { round: { id: 'w-1', number: 1, seed: 5, phase: 0 }, score: 0, boards: { left: { item: 'tomato', chopped: 1 }, right: { item: null } } },
        { now: 10_400, requests: [{ name: 'chop', at: 9_000, reply: '{"ok":true}' }, { name: 'chop', at: 10_300, refused: 'too far' }] }
      )
    })
    mock.game = answer({ round: { id: 'w-1', number: 1, seed: 5, phase: 0 }, score: 0, boards: { left: { item: 'tomato', chopped: 0 }, right: { item: null } } }, {
      requests: [{ name: 'chop', at: 9_000, reply: '{"ok":true}' }]
    })
    const result = (await playtest({ action: 'input', keys: ['F'], durationMs: 50 }, new AbortController().signal)) as { game: Record<string, unknown> }
    expect(result.game).toMatchObject({
      since: 'before this input',
      changed: { 'boards.left.chopped': { before: 0, after: 1 } },
      requests: [
        { name: 'chop', secondsAgo: 1.4, reply: '{"ok":true}' },
        { name: 'chop', secondsAgo: 0.1, refused: 'too far', new: true }
      ]
    })
    expect(mock.probe).toHaveBeenCalledTimes(2)

    // a status right after compares with that result: nothing moved since
    expect(((await playtest({ action: 'status' }, new AbortController().signal)) as { game: Record<string, unknown> }).game).toMatchObject({
      since: 'the previous playtest result', changed: {}
    })
  })

  it('reads no game state in edit mode, and says so when the scene never answers', async () => {
    mock.state.frozen = true
    expect(await playtest({ action: 'status' }, new AbortController().signal)).not.toHaveProperty('game')
    expect(mock.probe).not.toHaveBeenCalled()

    mock.state.frozen = false
    mock.game = null
    vi.useFakeTimers()
    const pending = playtest({ action: 'status' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({ game: expect.stringContaining('did not answer the probe') })
    // after one silent answer it only glances, so a scene without a game stays quick to test
    const started = Date.now()
    const again = playtest({ action: 'wait', durationMs: 0 }, new AbortController().signal)
    await vi.runAllTimersAsync()
    await again
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('does not spend eight seconds probing a project without the game runtime', async () => {
    mock.files.mockResolvedValueOnce(['src/index.ts', 'src/scripts/Weather.ts'])
    mock.game = null
    vi.useFakeTimers()
    const start = Date.now()
    const pending = playtest({ action: 'start' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({ playing: true })
    expect(Date.now() - start).toBeLessThan(2500)
  })

  it('waits seconds for a game that answers late, and keeps waiting once it has answered', async () => {
    vi.useFakeTimers()
    mock.game = answer({ score: 1 })
    mock.lateMs = 5000
    const first = playtest({ action: 'status' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await first).toMatchObject({ game: { state: { score: 1 } } })

    // a later probe it misses says it was late, and the one after still waits in full
    mock.game = null
    const missed = playtest({ action: 'status' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await missed).toMatchObject({ game: expect.stringContaining('answered earlier in this run') })
    mock.game = answer({ score: 1 })
    const again = playtest({ action: 'status' }, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await again).toMatchObject({ game: { state: { score: 1 } } })
  })
})

describe('a playtest run as steps', () => {
  type Run = { ok: boolean; failedStep?: number; error?: string; skipped?: number; steps: Array<Record<string, unknown>>; game: unknown; view?: unknown }
  const run = async (request: Record<string, unknown>): Promise<Run> => {
    if (!vi.isFakeTimers()) vi.useFakeTimers()
    const pending = playtest({ action: 'steps', ...request }, new AbortController().signal)
    await vi.runAllTimersAsync()
    return (await pending) as Run
  }
  const kitchen = (held: string | null, score: number, requests: unknown[] = [], now = 10_000) =>
    answer({ round: { id: 'w-1', number: 1, seed: 5, phase: 0 }, held, score }, { now, requests })
  afterEach(() => { mock.command.mockImplementation(async () => '(1, 2, 3)') })

  it('runs each action in order and reports what every step changed, even what the whole run hides', async () => {
    const hud = mock.snapshot.getMockImplementation()!
    onTestFinished(() => { mock.snapshot.mockImplementation(hud) })
    mock.game = kitchen(null, 0)
    const take = { name: 'carry.take', at: 10_100, reply: '{"ok":true}' }
    document.querySelector('canvas')!.addEventListener('keydown', (event) => {
      if (event.code === 'KeyE') mock.game = kitchen('tomato', 0, [take], 10_200)
      else {
        mock.game = kitchen(null, 10, [take, { name: 'serve', at: 10_300, reply: '{"ok":true}' }], 10_400)
        mock.snapshot.mockImplementation(async () => ({ '512': { UiText: { value: '10 / 5' } } }))
      }
    })
    const result = await run({ steps: [{ action: 'input', keys: ['E'] }, { action: 'wait', durationMs: 100 }, { action: 'input', keys: ['F'] }] })
    expect(result.ok).toBe(true)
    expect(result.steps.map((step) => [step.action, step.ok])).toEqual([['input', true], ['wait', true], ['input', true]])
    expect(result.steps[0]).toMatchObject({ changed: { held: { before: null, after: 'tomato' } }, requests: [{ name: 'carry.take', reply: '{"ok":true}' }], hudChangedAfterMs: null })
    expect(result.steps[1].changed).toEqual({})
    expect(result.steps[2]).toMatchObject({ changed: { held: { before: 'tomato', after: null }, score: { before: 0, after: 10 } }, requests: [{ name: 'serve' }] })
    expect(result.steps[2].hudChangedAfterMs).toEqual(expect.any(Number))
    // across the run the held item came and went: only the steps show it
    expect(result.game).toMatchObject({
      since: 'before the first step', changed: { score: { before: 0, after: 10 } },
      requests: [{ name: 'carry.take', new: true }, { name: 'serve', new: true }]
    })
    expect((result.game as { changed: Record<string, unknown> }).changed).not.toHaveProperty('held')
    expect(mock.probe).toHaveBeenCalledTimes(4)
    expect(result).not.toHaveProperty('view')
  })

  it('stops at the first step that fails and says which, with the rest skipped', async () => {
    const pressed: string[] = []
    document.querySelector('canvas')!.addEventListener('keydown', (event) => pressed.push(event.code))
    mock.command.mockImplementation(async (command: string) => {
      if (command === 'walk_player_to') throw 'walk failed or timed out'
      return '(4, 1, 3)'
    })
    const result = await run({ steps: [{ action: 'walk', to: { x: 9, y: 1, z: 3 } }, { action: 'input', keys: ['E'] }, { action: 'wait' }] })
    expect(result).toMatchObject({ ok: false, failedStep: 1, skipped: 2, error: expect.stringContaining('The player is at (4, 1, 3)') })
    expect(result.steps).toHaveLength(1)
    expect(result.steps[0]).toMatchObject({ ok: false, changed: {} })
    expect(pressed).toEqual([])
  })

  it('checks the whole chain before playing any of it', async () => {
    const bad = [
      { steps: [] },
      { steps: Array.from({ length: 21 }, () => ({ action: 'wait' })) },
      { steps: [{ action: 'wait' }, { action: 'start' }] },
      { steps: [{ action: 'stop' }, { action: 'wait' }] },
      { steps: [{ action: 'waitFor', path: 'score' }] },
      { steps: [{ action: 'waitFor', path: 'score', equals: 1, exists: true }] },
      { steps: [{ action: 'walk', entity: 'Nowhere' }] },
      { steps: [{ action: 'status' }] }
    ]
    for (const request of bad) await expect(playtest({ action: 'steps', ...request }, new AbortController().signal)).rejects.toThrow()
    await expect(playtest({ action: 'steps', steps: [{ action: 'wait' }, { action: 'wait' }, { action: 'input', keys: ['Meta'] }] }, new AbortController().signal)).rejects.toThrow(/^Step 3: /)
    mock.state.frozen = true
    await expect(playtest({ action: 'steps', steps: [{ action: 'wait' }] }, new AbortController().signal)).rejects.toThrow('make start the first step')
    expect(mock.command).not.toHaveBeenCalled()
    expect(mock.probe).not.toHaveBeenCalled()
  })

  it('waits for a game.state condition instead of a fixed sleep, and fails clearly when it never holds', async () => {
    vi.useFakeTimers()
    mock.game = kitchen(null, 0)
    setTimeout(() => { mock.game = kitchen(null, 5) }, 2000)
    const done = await run({ steps: [{ action: 'waitFor', path: 'game.state.score', equals: 5 }] })
    expect(done.ok).toBe(true)
    expect(done.steps[0]).toMatchObject({ ok: true, path: 'game.state.score', value: 5, changedFromBaseline: true, changed: { score: { before: 0, after: 5 } } })
    expect(done.steps[0].waitedMs).toBeGreaterThanOrEqual(1900)

    const late = await run({ steps: [{ action: 'waitFor', path: 'score', changes: true, timeoutMs: 1000 }, { action: 'wait' }] })
    expect(late).toMatchObject({ ok: false, failedStep: 1, skipped: 1, error: 'game.state.score did not change within 1 s: it is 5.' })
  })

  it('distinguishes a valid starting condition from changed progress without extra probes', async () => {
    mock.game = kitchen(null, 0)
    const result = await run({ steps: [
      { action: 'waitFor', path: 'score', equals: 0 },
      { action: 'waitFor', path: 'score', exists: true }
    ] })
    expect(result.steps).toMatchObject([
      { ok: true, changedFromBaseline: false },
      { ok: true, changedFromBaseline: false }
    ])
    expect(mock.probe).toHaveBeenCalledTimes(3)
  })

  it.each([true, false])('rechecks a return to the pre-input value on the existing wait (held %s)', async held => {
    vi.useFakeTimers()
    mock.game = kitchen(null, 0)
    let presses = 0
    document.querySelector('canvas')!.addEventListener('keydown', () => {
      presses++
      mock.game = kitchen(null, presses === 1 ? 5 : 0)
      if (!held && presses === 2) setTimeout(() => { mock.game = kitchen(null, 5) }, 1500)
    })
    const press = { action: 'input', keys: ['E'], durationMs: 0 }
    const result = await run({ steps: [
      { ...press, observe: false }, { action: 'waitFor', path: 'score', equals: 5 },
      press, { action: 'waitFor', path: 'game.state.score', equals: 0 },
      { action: 'wait', durationMs: 2000 }
    ] })
    expect(result.steps[3]).toMatchObject({ changedFromBaseline: true, returnedToBeforeStep: 1 })
    expect(result.steps[4]).toMatchObject({ stillAtBaseline: held })
    expect(mock.probe).toHaveBeenCalledTimes(5)
  })

  it.each([true, false])('reports the earned field separately when the reset checks an unchanged score (held %s)', async held => {
    vi.useFakeTimers()
    mock.game = kitchen(null, 0)
    let presses = 0
    document.querySelector('canvas')!.addEventListener('keydown', () => {
      mock.game = kitchen(++presses === 1 ? 'ticket' : null, 0)
      if (!held && presses === 2) setTimeout(() => { mock.game = kitchen('ticket', 0) }, 1500)
    })
    const press = { action: 'input', keys: ['E'], durationMs: 0 }
    const result = await run({ steps: [
      { ...press, observe: false }, { action: 'waitFor', path: 'game.state.held', changes: true },
      press, { action: 'waitFor', path: 'score', equals: 0 }, { action: 'wait', durationMs: 2000 }
    ] })
    expect(result.steps[3]).toMatchObject({ changedFromBaseline: false, otherReturn: { path: 'held', returnedToBeforeStep: 1 } })
    expect(result.steps[4]).toMatchObject({ otherReturn: { path: 'held', stillAtBaseline: held } })
    expect(result.steps[4]).not.toHaveProperty('stillAtBaseline')
    expect(mock.probe).toHaveBeenCalledTimes(5)
  })

  it('does not infer a reset from a field omitted by the engine', async () => {
    mock.game = answer({}, { omitted: { inventory: 18000 } })
    const result = await run({ steps: [{ action: 'waitFor', path: 'inventory.0', exists: false }] })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('omitted') })
  })

  it('aims after walking using the current hierarchy and still requires earned progress', async () => {
    mock.state.snapshot = { '650': { [NAME_COMPONENT]: { value: 'Station' } } }
    onTestFinished(() => { mock.state.snapshot = {} })
    mock.snapshot.mockResolvedValueOnce({
      '5': { Transform: { position: { x: -16, y: 0, z: 0 } } },
      '649': { Transform: { position: { x: 3, y: 0, z: 4 } } },
      '650': { Transform: { parent: 649, position: { x: 1, y: 1, z: 2 } } }
    })
    mock.project.mockResolvedValueOnce({
      position: { x: 21, y: 3.5, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
      player: null, width: 100, height: 200, fov: Math.PI / 2
    })
    const canvas = document.querySelector('canvas')!
    canvas.getBoundingClientRect = () => new DOMRect(5, 10, 100, 200)
    const press = vi.fn()
    canvas.addEventListener('pointerdown', press)
    const result = await run({ steps: [
      { action: 'walk', to: { x: 18, y: 0, z: 5 } },
      { action: 'click', entity: 'station' },
      { action: 'waitFor', path: 'score', changes: true, timeoutMs: 250 }
    ] })
    expect(mock.project).toHaveBeenCalledWith('playCamera')
    expect(press).toHaveBeenCalledTimes(1)
    expect(press).toHaveBeenCalledWith(expect.objectContaining({ clientX: expect.closeTo(35), clientY: expect.closeTo(160) }))
    expect(result.steps[1]).toMatchObject({ aimedAt: { entity: 'station', x: expect.closeTo(0.3), y: expect.closeTo(0.75) } })
    expect(result).toMatchObject({ ok: false, failedStep: 3, view: { image: 'editor-image' } })
  })

  it('aims at a child control surface on a named prop without guessing between actions', async () => {
    mock.state.snapshot = { '650': { [NAME_COMPONENT]: { value: 'Console' } } }
    onTestFinished(() => { mock.state.snapshot = {} })
    const events = { pointerEvents: [{ eventType: 1, eventInfo: { button: 0 } }] }
    const box = {
      Transform: { parent: 650, position: { x: 1, y: 1, z: 0 }, scale: { x: 1.4, y: 1.6, z: 1.4 } },
      MeshCollider: { mesh: { box: {} }, collisionMask: 1 }, PointerEvents: events
    }
    const click = async (other: Record<string, unknown>, onRoot = false) => {
      mock.snapshot.mockResolvedValueOnce({
        '5': { Transform: {} },
        '650': { Transform: { position: { x: 0, y: 0, z: 5 } }, PointerEvents: onRoot ? events : undefined },
        '651': box, '652': other
      })
      mock.project.mockResolvedValueOnce({
        position: { x: 0, y: 2, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
        player: null, width: 100, height: 100, fov: Math.PI / 2
      })
      return run({ steps: [{ action: 'click', entity: 'Console' }] })
    }
    const press = vi.fn()
    document.querySelector('canvas')!.addEventListener('pointerdown', press)
    const keyboard = { ...box, PointerEvents: { pointerEvents: [{ eventType: 1, eventInfo: { button: 1 } }] } }
    expect((await click(keyboard)).steps[0]).toMatchObject({ aimedAt: { x: expect.closeTo(0.6), y: expect.closeTo(0.6) } })
    expect(await click(box)).toMatchObject({ ok: false, error: expect.stringContaining('multiple interactive children') })
    expect((await click(box, true)).steps[0]).toMatchObject({ aimedAt: { x: expect.closeTo(0.5), y: expect.closeTo(0.7) } })
    expect(press).toHaveBeenCalledTimes(2)
  })

  it('clicks a measured HUD button by its current label, without guessing screen coordinates', async () => {
    const pressed = vi.fn()
    document.querySelector('canvas')!.addEventListener('pointerdown', pressed)
    mock.snapshot.mockResolvedValueOnce({
      '0': { UiCanvasInformation: { width: 1440, height: 763 } },
      '582': { UiTransform: { elementId: 'restart' }, PointerEvents: {}, UiLayoutFeedback: { visible: true, rect: { x: 664, y: 17, width: 114, height: 56 } } },
      '581': { UiTransform: { elementId: 'restart-label', parent: 582 }, UiText: { value: 'Restart' }, UiLayoutFeedback: { visible: true, rect: {} } }
    })
    const result = await run({ steps: [{ action: 'click', button: 'Restart' }] })
    expect(result.steps[0]).toMatchObject({ ok: true, aimedAt: { button: 'Restart', elementId: 'restart', x: 721 / 1440, y: 45 / 763 } })
    expect(pressed).toHaveBeenCalledTimes(1)
    const missing = await run({ steps: [{ action: 'click', button: 'Restart' }] })
    expect(missing.ok).toBe(false)
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it('avoids the player on a wide box and never presses for an ambiguous or offscreen target', async () => {
    const target = { [NAME_COMPONENT]: { value: 'Counter' } }
    mock.state.snapshot = { '651': target, '652': target }
    onTestFinished(() => { mock.state.snapshot = {} })
    const press = vi.fn()
    document.querySelector('canvas')!.addEventListener('pointerdown', press)
    const steps = [{ action: 'click', entity: 'Counter' }]
    expect(await run({ steps })).toMatchObject({ ok: false, error: expect.stringContaining('Found 2') })
    delete mock.state.snapshot['652']
    const camera = {
      position: { x: 0, y: 2, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 },
      player: { x: 0, y: 0, z: 4 }, width: 100, height: 100, fov: Math.PI / 2
    }
    for (const [z, width] of [[-6, 4], [6, 4], [6, 1]]) {
      mock.project.mockResolvedValueOnce(camera)
      mock.snapshot.mockResolvedValueOnce({
        '5': { Transform: {} },
        '651': { MeshCollider: { mesh: { box: {} } }, Transform: { position: { x: 0, y: 1, z }, scale: { x: width, y: 1, z: 1 } } }
      })
      const result = await run({ steps })
      if (z < 0) {
        expect(result).toMatchObject({ ok: false, view: { image: 'editor-image' } })
        expect(press).not.toHaveBeenCalled()
      } else {
        expect(result.steps[0]).toMatchObject({ aimedAt: { x: expect.closeTo(width === 4 ? 0.4 : 0.475) } })
        expect(press).toHaveBeenCalledTimes(1)
        press.mockClear()
      }
    }
  })

  it('shows the camera after an unacknowledged click without replaying the action', async () => {
    mock.game = kitchen(null, 0)
    const pressed = vi.fn()
    document.querySelector('canvas')!.addEventListener('pointerdown', pressed)
    const steps = [
      { action: 'click', x: 0.5, y: 0.45 },
      { action: 'waitFor', path: 'score', changes: true, timeoutMs: 250 }
    ]
    const failed = await run({ steps })
    expect(failed).toMatchObject({ ok: false, failedStep: 2, view: { image: 'editor-image' } })
    expect(pressed).toHaveBeenCalledTimes(1)
    expect((await run({ steps, view: false })).view).toBeUndefined()
    document.querySelector('canvas')!.addEventListener('pointerdown', () => { mock.game = kitchen(null, 1) })
    const passed = await run({ steps })
    expect(passed.ok).toBe(true)
    expect(passed.view).toBeUndefined()
  })

  it('checks an immediate state change against the state before the observed input', async () => {
    mock.game = kitchen(null, 0)
    document.querySelector('canvas')!.addEventListener('keydown', () => { mock.game = kitchen(null, 5) })
    const result = await run({ steps: [
      { action: 'input', keys: ['E'], durationMs: 0 },
      { action: 'waitFor', path: 'score', changes: true, timeoutMs: 0 }
    ] })
    expect(result).toMatchObject({ ok: true })
    expect(result.steps[1]).toMatchObject({ ok: true, before: 0, value: 5 })
    expect(result.steps[0]).toMatchObject({ changed: { score: { before: 0, after: 5 } } })
  })

  it.each([
    ['immediate', 0], ['delayed', 2200], ['unsuccessful', null]
  ] as const)('verifies an %s delivery with the example supplied to the assistant', async (_kind, delay) => {
    const example = EDITOR_TOOL_DESCRIPTIONS.playtest.split('\n').find((line) => line.startsWith('{"action":"steps"'))
    if (example === undefined) throw new Error('Missing playtest example')
    mock.game = answer({ kitchen: { served: 0 } })
    const serve = () => { mock.game = answer({ kitchen: { served: 1 } }) }
    document.querySelector('canvas')!.addEventListener('keydown', () => {
      if (delay === 0) serve()
      else if (delay !== null) setTimeout(serve, delay)
    })
    const result = await run(JSON.parse(example))
    if (delay === null) {
      expect(result).toMatchObject({ ok: false, failedStep: 2, steps: [{ ok: true }, { ok: false, changed: {} }] })
    } else {
      expect(result).toMatchObject({ ok: true, steps: [{ ok: true }, {
        ok: true, changed: { 'kitchen.served': { before: 0, after: 1 } }
      }] })
    }
  })

  it('counts reaching a checkpoint during the walk without waiting for a second checkpoint', async () => {
    mock.game = answer({ camp: 0 })
    mock.command.mockImplementation(async (command: string) => {
      if (command === 'walk_player_to') mock.game = answer({ camp: 1 })
      return '(4, 1, 3)'
    })
    const steps = [
      { action: 'walk', to: { x: 4, y: 1, z: 3 } },
      { action: 'waitFor', path: 'camp', changes: true, timeoutMs: 0 },
      { action: 'waitFor', path: 'camp', equals: 1, timeoutMs: 0 }
    ]
    expect(await run({ steps })).toMatchObject({ ok: true, steps: [
      { ok: true, changed: { camp: { before: 0, after: 1 } } },
      { ok: true, before: 0, value: 1, changedFromBaseline: true },
      { ok: true, value: 1, changedFromBaseline: false }
    ] })
    expect(await run({ steps })).toMatchObject({ ok: false, failedStep: 2 })
  })

  it('identifies one added item on the full map before the probe shortens it', async () => {
    const canvas = document.querySelector('canvas')!
    const held = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [index, 'old']))
    for (const [after, added] of [[{ ...held, me: 'green' }, 'green'], [{ ...held, me: 'green', other: 'red' }, undefined],
      [{ ...held, me: 'green', 29: 'red' }, undefined]] as const) {
      mock.game = answer({ held })
      canvas.addEventListener('keydown', () => { mock.game = answer({ held: after }) }, { once: true })
      const result = await run({ steps: [{ action: 'input', keys: ['F'] }, { action: 'waitFor', path: 'held', changes: true }] })
      expect(result.ok).toBe(true)
      expect(result.steps[1].addedEntry).toBe(added)
    }
  })

  it('counts a change an observed press already made when the next step waits for that change', async () => {
    mock.game = answer({ kitchen: { served: 0 } })
    const canvas = document.querySelector('canvas')!
    const serve = () => { mock.game = answer({ kitchen: { served: 1 } }) }
    canvas.addEventListener('keydown', serve)
    const steps = [{ action: 'input', keys: ['F'] }, { action: 'waitFor', path: 'kitchen.served', changes: true, timeoutMs: 4000 }]
    const served = await run({ steps })
    expect(served).toMatchObject({ ok: true, steps: [
      { ok: true, changed: { 'kitchen.served': { before: 0, after: 1 } } },
      { ok: true, before: 0, value: 1, changedFromBaseline: true }
    ] })

    canvas.removeEventListener('keydown', serve)
    const nothing = await run({ steps })
    expect(nothing).toMatchObject({ ok: false, failedStep: 2, error: 'game.state.kitchen.served did not change within 4 s: it is 1.' })
  })

  it('shortens a wait or a hold that is too long, with a note, instead of refusing the chain', async () => {
    const result = await run({ steps: [{ action: 'wait', durationMs: 12_000 }, { action: 'wait', durationMs: 90_000 }, { action: 'input', keys: ['E'], durationMs: 9000 }] })
    expect(result.ok).toBe(true)
    expect(result.steps[0]).not.toHaveProperty('note')
    expect(result.steps[0].ms).toBeGreaterThanOrEqual(12_000)
    expect(result.steps[1]).toMatchObject({ ok: true, note: expect.stringContaining('60000') })
    expect(result.steps[1].ms).toBeLessThan(62_000)
    expect(result.steps[2]).toMatchObject({ ok: true, note: expect.stringContaining('5000') })
    expect(result.steps[2].ms).toBeLessThan(7000)
  })

  it('says there is no game state rather than reporting nothing', async () => {
    mock.game = null
    const result = await run({ steps: [{ action: 'wait', durationMs: 0 }, { action: 'waitFor', path: 'score', exists: true }] })
    expect(result).toMatchObject({ ok: false, failedStep: 2, error: expect.stringContaining('did not answer the probe') })
    expect(result.game).toEqual(expect.stringContaining('did not answer the probe'))
    expect(result.steps[0]).not.toHaveProperty('changed')
  })

  it('walks to an entity by name and reports how close it got', async () => {
    mock.state.snapshot = {
      '5': { Transform: { position: { x: -16, y: 0, z: 0 } } },
      '600': { [NAME_COMPONENT]: { value: 'Tomato Crate' }, Transform: { position: { x: -6, y: 0.5, z: 8 } } }
    }
    onTestFinished(() => { mock.state.snapshot = {} })
    let at = '(1, 0, 8)'
    mock.command.mockImplementation(async (command: string, args?: string[]) => {
      if (command === 'walk_player_to' && args !== undefined) at = `(${args[0]}, ${args[1]}, ${args[2]})`
      return at
    })
    const walked = await run({ steps: [{ action: 'walk', entity: 'tomato crate' }], view: true })
    expect(mock.command).toHaveBeenCalledWith('walk_player_to', ['9.1', '0', '8', '10'])
    expect(walked).toMatchObject({ ok: true, steps: [{ ok: true, entity: 'tomato crate', distance: 0.9 }], view: { mimeType: 'image/jpeg', image: 'editor-image', framed: null } })

    at = '(1, 12, 8)'
    await run({ steps: [{ action: 'walk', entity: 'Tomato Crate' }] })
    expect(mock.command).toHaveBeenCalledWith('walk_player_to', ['9.1', '0.5', '8', '10'])

    at = '(1, 0, 8)'
    mock.command.mockImplementation(async (command: string) => {
      if (command === 'walk_player_to') throw 'walk failed or timed out'
      return at
    })
    const blocked = await run({ steps: [{ action: 'walk', entity: 'Tomato Crate', within: 2 }] })
    expect(blocked).toMatchObject({ ok: false, error: expect.stringContaining('stopped 9 m from it') })
  })
})

describe('a playtest of a scene where many things move', () => {
  // twenty movers wander every step, one loses health, some start chasing, the score and the timer tick
  const movers = (t: number) => Array.from({ length: 20 }, (_, i) => ({
    id: `zombie-${i + 1}`, kind: i % 3 === 0 ? 'runner' : 'walker',
    pos: { x: Math.round((4 + i * 0.6 + Math.sin(t + i) * 2) * 1000) / 1000, y: 0, z: Math.round((6 + Math.cos(t * 0.7 + i) * 3) * 1000) / 1000 },
    hp: Math.max(0, 100 - (i === 3 ? t * 20 : 0)), mode: t > 4 && i % 4 === 0 ? 'chase' : 'wander'
  }))
  const moving = () => {
    let t = 0
    const world = () => answer({
      round: { id: 'w-1', number: 1, seed: 5, phase: 1 }, score: Math.floor(t / 3) * 10, held: t % 4 === 1 ? 'sword' : null,
      timeLeft: 120 - t * 1.5, movers: movers(t), wave: 1 + Math.floor(t / 5)
    }, { now: 10_000 + t * 400 })
    mock.game = world()
    const real = mock.probe.getMockImplementation()!
    mock.probe.mockImplementation(async (entity, name, value) => { t++; mock.game = world(); return real(entity, name, value) })
    onTestFinished(() => { mock.probe.mockImplementation(real) })
  }
  const play = async (request: Record<string, unknown>) => {
    vi.useFakeTimers()
    const pending = playtest(request, new AbortController().signal)
    await vi.runAllTimersAsync()
    return (await pending) as { steps: Array<{ changed: Record<string, Record<string, unknown>> }>; game: Record<string, unknown> }
  }
  const steps = [{ action: 'walk', to: { x: 8, y: 0, z: 8 } }, ...Array.from({ length: 15 }, (_, i) => i % 2 === 0 ? { action: 'input', keys: ['E'] } : { action: 'wait', durationMs: 500 })]

  it('reports the movers as one entry per field and keeps every single change in view', async () => {
    moving()
    const result = await play({ action: 'steps', steps })
    // 19,421 chars when every moved coordinate was its own entry
    expect(JSON.stringify(result).length).toBeLessThan(8000)
    for (const step of result.steps) expect(Object.keys(step.changed).length).toBeLessThanOrEqual(12)
    expect(result.steps[0].changed).toMatchObject({
      held: { before: 'sword', after: null }, 'movers.3.hp': { before: 80, after: 60 },
      'movers.*.pos.x': { paths: 20, example: expect.stringMatching(/^movers\.\d+\.pos\.x$/) }
    })
    expect(result.steps[3].changed['movers.*.mode']).toEqual({ paths: 5, example: 'movers.0.mode', before: 'wander', after: 'chase' })
    expect(result.game.changed).toMatchObject({ score: { before: 0, after: 50 }, wave: { before: 1, after: 4 } })
  })

  it('reads one value in full when asked by path', async () => {
    moving()
    const single = await play({ action: 'wait', durationMs: 500 })
    // 2,496 chars before
    expect(JSON.stringify(single).length).toBeLessThan(2000)
    expect((single.game.state as { movers: unknown[] }).movers).toHaveLength(13)
    const read = await play({ action: 'status', path: 'movers' })
    expect(read.game.read).toMatchObject({ path: 'movers', value: expect.any(Array) })
    expect(((read.game.read as { value: unknown[] }).value)).toHaveLength(20)
    expect((await play({ action: 'status', path: 'game.state.movers.15.pos' })).game.read).toEqual({ path: 'game.state.movers.15.pos', value: expect.objectContaining({ y: 0 }) })
    expect((await play({ action: 'status', path: 'boss' })).game.read).toEqual({ path: 'boss', exists: false })
    await expect(playtest({ action: 'status', path: '' }, new AbortController().signal)).rejects.toThrow('path is a game.state path')
  })
})
