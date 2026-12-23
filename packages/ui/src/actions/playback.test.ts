import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { flushPendingSave } from '../core/autosave'
import { playBlockingFindings, revealSceneChecks } from '../features/editor/scene-checks'
import { entryMode } from '../features/editor/entry-mode'
import { aiStore } from '../panels/ai-store'
import { playback, uiPause, uiPlay, uiStop } from './playback'

const host = vi.hoisted(() => ({ reload: vi.fn(), hide: vi.fn(), play: vi.fn(), restart: vi.fn(), track: vi.fn() }))
vi.mock('@scene/inspector', () => ({
  pauseScene: async () => { state.frozen = true; return true },
  reloadSnapshot: () => host.reload(), playScene: () => host.play(), stepScene: vi.fn(), saveCompositeDirect: vi.fn(), resetGameView: vi.fn()
}))
vi.mock('../engine/scene-ui', () => ({ autoHideSceneUi: () => host.hide(), releaseAutoHiddenSceneUi: vi.fn() }))
vi.mock('../engine/cmd', () => ({ cmd: {} }))
vi.mock('../engine/bus', () => ({ sendToScene: vi.fn() }))
vi.mock('../core/autosave', () => ({ flushPendingSave: vi.fn(), refreshDerivedScripts: async () => {} }))
vi.mock('../features/editor/scene-health', () => ({ awaitFreshBundle: vi.fn(), flushServerRestart: vi.fn(), noteSceneUpToDate: vi.fn(), sceneNeedsReload: vi.fn(), wireSceneHealth: vi.fn() }))
vi.mock('../features/editor/scene-checks', () => ({ consumePlayOverride: vi.fn(), playBlockingFindings: vi.fn(), revealSceneChecks: vi.fn() }))
vi.mock('../features/editor/entry-mode', () => ({ entryMode: vi.fn(() => false) }))
vi.mock('../panels/ai-store', () => ({ aiStore: { turnRunning: false } }))
vi.mock('../panels/authored-ids', () => ({ refreshAuthoredIds: vi.fn() }))
vi.mock('./selection', () => ({ uiSetCamera: vi.fn() }))
vi.mock('../boot/boot', () => ({ moveToSpawn: vi.fn(), restartScene: (opts: unknown) => { host.restart(opts); state.frozen = true; return Promise.resolve() } }))
vi.mock('../analytics', () => ({ trackCreator: (...args: unknown[]) => host.track(...args) }))

beforeEach(() => { host.play.mockReset(); host.reload.mockReset(); host.hide.mockReset(); host.restart.mockReset(); host.track.mockReset(); state.snapshot = {} })

it('captures runtime HUD entities on Pause before applying edit-mode UI', async () => {
  state.frozen = false
  host.reload.mockImplementation(() => {
    expect(state.frozen).toBe(true)
    state.snapshot = { '600': { UiText: { value: 'Time 0:37' }, 'editor::UiThemeBinding': { value: '{}' } } }
  })
  host.hide.mockImplementation(() => expect(state.snapshot['600'].UiText).toEqual({ value: 'Time 0:37' }))
  await uiPause()
  expect(host.reload).toHaveBeenCalledTimes(1)
})

it('keeps optimistic edits when asked to pause an already frozen scene', async () => {
  state.frozen = true
  await uiPause()
  expect(host.reload).not.toHaveBeenCalled()
})

it('recovers a temporarily missing scene and restores editor controls if the preview is gone', async () => {
  state.frozen = true
  state.scene = { hash: 'bafy' } as typeof state.scene
  vi.mocked(playBlockingFindings).mockReturnValue([])
  vi.mocked(flushPendingSave).mockResolvedValue({ pending: false, ok: true })
  const detached = () => { state.saveStatus = "play failed: no scene matching 'bafy'" }
  host.play.mockReset().mockImplementationOnce(detached).mockImplementationOnce(() => { state.frozen = false })
  await uiPlay()
  expect(host.play).toHaveBeenCalledTimes(2)
  expect(state.frozen).toBe(false)
  expect(state.saveStatus).toBe('')
  expect(host.hide).not.toHaveBeenCalled()
  state.frozen = true
  host.play.mockReset().mockImplementation(detached)
  await uiPlay()
  expect(host.play).toHaveBeenCalledTimes(2)
  expect(host.hide).toHaveBeenCalledOnce()
  expect(playback.by).toBeNull()
  expect(state.saveStatus).toContain('no scene matching')
  host.play.mockReset().mockImplementation(() => { state.frozen = false })
  await uiPlay()
  expect(host.play).toHaveBeenCalledOnce()
  expect(state.saveStatus).toBe('')
  host.play.mockReset()
  state.scene = undefined
  state.saveStatus = ''
})

it('starts Play on a later press when an earlier start hung', async () => {
  vi.useFakeTimers()
  state.frozen = true
  vi.mocked(playBlockingFindings).mockReturnValue([])
  vi.mocked(flushPendingSave).mockReturnValueOnce(new Promise(() => {}))
  void uiPlay()
  await vi.advanceTimersByTimeAsync(60_000)
  void uiPlay()
  await vi.advanceTimersByTimeAsync(0)
  expect(host.play).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})

it('stops a game by restarting it, server included, and ends the session as Pause does', async () => {
  state.frozen = false
  await uiStop()
  expect(host.restart).toHaveBeenCalledWith({ server: true })
  expect(host.track).toHaveBeenCalledWith('play_stopped')
  expect(host.hide).toHaveBeenCalled()
})

it('collapses a second Stop pressed during the first into one restart', async () => {
  state.frozen = false
  await Promise.all([uiStop(), uiStop()])
  expect(host.restart).toHaveBeenCalledTimes(1)
})

describe('a scene check that blocks Play', () => {
  beforeEach(() => {
    state.frozen = true
    host.play.mockReset().mockImplementation(async () => { state.frozen = false })
    vi.mocked(revealSceneChecks).mockReset()
    vi.mocked(flushPendingSave).mockResolvedValue({ pending: false, ok: true })
    vi.mocked(playBlockingFindings).mockReturnValue([{ id: 'b', level: 'blocker', title: 'Nothing picked', detail: 'Pick a prefab' }])
  })
  afterEach(() => {
    vi.mocked(entryMode).mockReturnValue(false)
    aiStore.turnRunning = false
  })

  it('holds Play in the whole editor, where the card says why', async () => {
    await uiPlay()
    expect(host.play).not.toHaveBeenCalled()
    expect(revealSceneChecks).toHaveBeenCalled()
  })

  it('counts who played and whether a turn ran in Simple mode only', async () => {
    vi.mocked(playBlockingFindings).mockReturnValue([])
    aiStore.turnRunning = true
    await uiPlay()
    expect(host.track).toHaveBeenLastCalledWith('play_started', { forced: false })
  })

  it('holds nothing in Simple mode, which has no card to wave it through', async () => {
    vi.mocked(entryMode).mockReturnValue(true)
    aiStore.turnRunning = true
    await uiPlay()
    expect(host.play).toHaveBeenCalledTimes(1)
    expect(revealSceneChecks).not.toHaveBeenCalled()
    expect(playback.by).toBe('creator')
    expect(host.track).toHaveBeenCalledWith('play_started', { forced: true, by: 'creator', during_turn: true })
  })

  it('counts who ended the game in Simple mode', async () => {
    vi.mocked(entryMode).mockReturnValue(true)
    for (const [stop, by] of [[() => uiStop(), 'creator'], [() => uiStop('assistant'), 'assistant'], [() => uiPause(), 'creator']] as const) {
      host.restart.mockImplementation(async () => { state.frozen = true })
      state.frozen = false
      await stop()
      expect(host.track).toHaveBeenLastCalledWith('play_stopped', { by })
    }
  })

  it('knows the assistant\'s Play from the creator\'s', async () => {
    vi.mocked(entryMode).mockReturnValue(true)
    vi.mocked(playBlockingFindings).mockReturnValue([])
    await uiPlay('assistant')
    expect(playback.by).toBe('assistant')
    expect(host.track).toHaveBeenCalledWith('play_started', { forced: false, by: 'assistant', during_turn: false })
  })
})
