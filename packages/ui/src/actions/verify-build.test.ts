import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrefabSnapshot } from '../prefabs/format'
import type { SceneCheckContext } from '../features/editor/scene-checks'
import { context, entityScripts, scriptRow, transform } from '../features/editor/scene-check-fixtures'

const { state, cmd, pauseScene, reloadSnapshot, autoHideSceneUi, cancelAutoHideSceneUi, resetSceneUi } = vi.hoisted(() => ({
  autoHideSceneUi: vi.fn(),
  cancelAutoHideSceneUi: vi.fn(),
  resetSceneUi: vi.fn(),
  state: { scene: { hash: 'b64-scene' } as { hash: string } | null, frozen: true, snapshot: {} as Record<string, Record<string, unknown>> },
  cmd: { reload: vi.fn(async (_hash: string) => {}), setScene: vi.fn(async () => {}), sceneLogs: vi.fn(async () => '') },
  pauseScene: vi.fn(async () => true),
  reloadSnapshot: vi.fn(async () => {})
}))
vi.mock('@scene/state', () => ({ state }))
vi.mock('../engine/cmd', () => ({ cmd }))
const server = vi.hoisted(() => ({
  enabled: false, restartedAt: 0,
  logs: [] as { seq: number; msg: string }[]
}))
vi.mock('../engine/scene-ui', () => ({ autoHideSceneUi, cancelAutoHideSceneUi, resetSceneUi }))
vi.mock('../engine/hosted', () => ({
  hostV1: () => null,
  previewServerLogReader: () => server.enabled ? (after: number) => server.logs.filter(l => l.seq > after) : undefined
}))
vi.mock('@scene/inspector', () => ({ pauseScene, reloadSnapshot, syncFrozenState: async () => {}, resetGameView: () => {} }))
vi.mock('../features/editor/log-roles', () => ({ errorLines: () => [], isServerError: () => true }))
const dirty = vi.hoisted(() => ({ value: true }))
vi.mock('../features/editor/scene-health', () => ({ flushServerRestart: () => server.restartedAt ||= Date.now(), noteSceneUpToDate: () => {}, sceneNeedsReload: () => dirty.value }))
vi.mock('../core/autosave', () => ({ flushPendingSave: async () => ({ pending: false, ok: true }), refreshDerivedScripts: async () => {} }))
vi.mock('../log', () => ({ log: { warn: () => {}, debug: () => {}, error: () => {} } }))
const project = vi.hoisted(() => ({ context: null as SceneCheckContext | null }))
vi.mock('../features/editor/scene-check-context', () => ({ invalidateSceneCheckCache: () => {}, collectSceneCheckContext: async () => project.context }))

import { runFreshBuild } from './verify-build'

// the engine answers /set_scene with this until the reloaded instance has spawned
const NOT_YET = "no scene matching 'b64-scene'"

describe('running a fresh build', () => {
  beforeEach(() => {
    dirty.value = true
    server.enabled = false
    server.restartedAt = 0
    server.logs = []
    vi.useFakeTimers()
    state.frozen = true
    cmd.reload.mockClear()
    cmd.setScene.mockReset()
    pauseScene.mockReset()
    pauseScene.mockResolvedValue(true)
    reloadSnapshot.mockClear()
    autoHideSceneUi.mockClear()
    cancelAutoHideSceneUi.mockClear()
    resetSceneUi.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for a scene that takes seconds to spawn, then pins and pauses it', async () => {
    const spawnsAt = Date.now() + 5_000
    cmd.setScene.mockImplementation(async () => {
      if (Date.now() < spawnsAt) throw NOT_YET
    })
    const run = runFreshBuild()
    await vi.advanceTimersByTimeAsync(20_000)
    await expect(run).resolves.toMatchObject({ reloaded: true })
    expect(pauseScene).toHaveBeenCalled()
    expect(reloadSnapshot).toHaveBeenCalled()
  })

  it('hides the UI the new instance drew, once it is paused', async () => {
    const run = runFreshBuild()
    await vi.advanceTimersByTimeAsync(5_000)
    await run
    expect(cancelAutoHideSceneUi.mock.invocationCallOrder[0]).toBeLessThan(cmd.reload.mock.invocationCallOrder[0])
    expect(resetSceneUi).toHaveBeenCalledTimes(1)
    expect(autoHideSceneUi).toHaveBeenCalledTimes(1)
    expect(autoHideSceneUi.mock.invocationCallOrder[0]).toBeGreaterThan(reloadSnapshot.mock.invocationCallOrder[0])
    pauseScene.mockResolvedValue(false)
    const stuck = runFreshBuild()
    await vi.advanceTimersByTimeAsync(10_000)
    await stuck
    expect(autoHideSceneUi).toHaveBeenCalledTimes(1)
  })

  it('watches client and server startup together and preserves late errors', async () => {
    server.enabled = true
    server.logs.push({ seq: 8, msg: 'old' })
    const started = Date.now()
    const check = runFreshBuild()
    setTimeout(() => server.logs.push({ seq: 9, msg: 'startup failed' }), 2990)
    await vi.runAllTimersAsync()
    expect((await check).serverErrors).toEqual(['startup failed'])
    expect(Date.now() - started).toBe(3000)
  })

  it('does not restart the startup timer for an unchanged, settled preview', async () => {
    dirty.value = false
    server.enabled = true
    const started = Date.now()
    server.restartedAt = started - 5000
    const check = runFreshBuild()
    await vi.runAllTimersAsync()
    expect((await check).reloaded).toBe(false)
    expect(Date.now()).toBe(started)
  })

  it('waits out the remaining server startup on an unchanged client', async () => {
    dirty.value = false
    server.enabled = true
    const started = Date.now()
    server.restartedAt = started - 2100
    const check = runFreshBuild()
    setTimeout(() => server.logs.push({ seq: 1, msg: 'late failure' }), 890)
    await vi.runAllTimersAsync()
    expect((await check).serverErrors).toEqual(['late failure'])
    expect(Date.now() - started).toBe(900)
  })

  it('allows a full watch window after a second server restart during reload', async () => {
    server.enabled = true
    const started = Date.now()
    const check = runFreshBuild()
    setTimeout(() => { server.restartedAt = Date.now() }, 2100)
    setTimeout(() => server.logs.push({ seq: 1, msg: 'second build failed' }), 5080)
    await vi.runAllTimersAsync()
    expect((await check).serverErrors).toEqual(['second build failed'])
    expect(Date.now() - started).toBe(5100)
  })

  it('says why when the scene never comes back', async () => {
    cmd.setScene.mockRejectedValue(NOT_YET)
    const run = runFreshBuild()
    await vi.advanceTimersByTimeAsync(30_000)
    const result = await run
    expect(result.reloaded).toBe(false)
    expect(result.reason).toContain('did not come back')
    expect(result.reason).toContain(NOT_YET)
  })

  it('says the build was not loaded while the scene is playing', async () => {
    state.frozen = false
    const result = await runFreshBuild()
    expect(result).toMatchObject({ reloaded: false, reason: expect.stringContaining('Retry the build once.') })
    expect(cmd.reload).not.toHaveBeenCalled()
  })

  it('stops Play for scene checks even without a new bundle', async () => {
    dirty.value = false
    state.frozen = false
    const stopPlay = vi.fn(async () => { state.frozen = true })
    await expect(runFreshBuild(stopPlay)).resolves.toMatchObject({ reloaded: false, stoppedPlay: true, check: { notRun: 'The project files could not be read.' } })
    expect(stopPlay).toHaveBeenCalledOnce()
  })

  it('stops Play when it can, then loads the build', async () => {
    state.frozen = false
    const stopPlay = vi.fn(async () => {
      state.frozen = true
    })
    const run = runFreshBuild(stopPlay)
    await vi.advanceTimersByTimeAsync(20_000)
    await expect(run).resolves.toMatchObject({ reloaded: true, stoppedPlay: true })
    expect(stopPlay).toHaveBeenCalledTimes(1)
    expect(cmd.reload).toHaveBeenCalled()
  })
  it('reports the fresh bundle that the playtest stop actually loaded', async () => {
    state.frozen = false
    const stopPlay = async () => {
      await cmd.reload('b64-scene')
      state.frozen = true
      dirty.value = false
    }
    const run = runFreshBuild(stopPlay)
    await vi.advanceTimersByTimeAsync(20_000)
    await expect(run).resolves.toMatchObject({ reloaded: true, stoppedPlay: true })
    expect(cmd.reload).toHaveBeenCalledTimes(1)
  })

  // a kit stand-in still a box, and a start() script no entity runs
  function boardAndSpin(over: Partial<SceneCheckContext> = {}): void {
    dirty.value = false
    const snapshot: PrefabSnapshot = {
      '512': {
        'core-schema::Name': { value: 'Board 2' }, Transform: transform({ x: 3, y: 0, z: 3 }),
        ...entityScripts([scriptRow('custom/work_station/scripts/work-station.ts')]),
        MeshRenderer: { mesh: { $case: 'box', box: { uvs: [] } } },
        Material: { material: { $case: 'pbr', pbr: { albedoColor: { r: 0.55, g: 0.4, b: 0.27, a: 1 } } } }
      }
    }
    state.snapshot = snapshot
    project.context = context({ snapshot, scripts: { 'src/scripts/spin.ts': 'export function start(src: string, entity: Entity) {}' }, ...over })
  }
  const spin = expect.objectContaining({ title: 'spin.ts runs on no entity' })

  it('leaves out the scene title, which the assistant may not change and the card names to the creator', async () => {
    boardAndSpin({ title: 'My Scene' })
    expect((await runFreshBuild(undefined, { written: ['src/scripts/spin.ts'] })).check).toEqual({ blockers: [spin], warnings: [] })
  })

  it('takes nothing malformed in place of what the service sent with the build', async () => {
    boardAndSpin()
    expect((await runFreshBuild(undefined, { modelBuilds: { started: true, building: [3, 'Board 2'] }, written: [3, 'src/scripts/spin.ts'] })).check)
      .toEqual({ blockers: [spin], warnings: [] })
    // read as the card reads the project: no model ordered, no script held to running
    expect((await runFreshBuild(undefined, { modelBuilds: { started: 'yes', building: [] }, written: 'src/scripts/spin.ts' })).check)
      .toEqual({ blockers: [], warnings: [spin] })
  })

  it('answers the scene check on what it built, waiting for a stand-in whose model is still being built, and blocking only on a script the service wrote', async () => {
    boardAndSpin()
    expect((await runFreshBuild(undefined, { modelBuilds: { started: true, building: [] }, written: ['src/scripts/spin.ts'] })).check).toEqual({
      blockers: [spin],
      warnings: [expect.objectContaining({ title: 'Work Station "Board 2" is still a box', entity: 'Board 2' })]
    })
    expect((await runFreshBuild(undefined, { modelBuilds: { started: true, building: ['Board 2'] } })).check).toEqual({ blockers: [], warnings: [spin] })
    project.context = null
    expect((await runFreshBuild()).check).toEqual({ notRun: 'The project files could not be read.' })
    state.frozen = false
    // marked, so the service keeps the verdict of the build before it
    expect((await runFreshBuild()).check).toEqual({ notRun: expect.stringContaining('Retry the build once'), playing: true })
  })
})
