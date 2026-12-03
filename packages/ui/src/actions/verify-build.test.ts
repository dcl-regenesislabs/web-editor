import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrefabSnapshot } from '../prefabs/format'
import type { SceneCheckContext } from '../features/editor/scene-checks'
import { context, entityScripts, scriptRow, transform } from '../features/editor/scene-check-fixtures'

const { state, cmd, pauseScene, reloadSnapshot } = vi.hoisted(() => ({
  state: { scene: { hash: 'b64-scene' } as { hash: string } | null, frozen: true, snapshot: {} as Record<string, Record<string, unknown>> },
  cmd: { reload: vi.fn(async (_hash: string) => {}), setScene: vi.fn(async () => {}), sceneLogs: vi.fn(async () => '') },
  pauseScene: vi.fn(async () => true),
  reloadSnapshot: vi.fn(async () => {})
}))
vi.mock('@scene/state', () => ({ state }))
vi.mock('../engine/cmd', () => ({ cmd }))
vi.mock('../engine/hosted', () => ({ hostV1: () => null }))
vi.mock('@scene/inspector', () => ({ pauseScene, reloadSnapshot, syncFrozenState: async () => {} }))
vi.mock('../features/editor/log-roles', () => ({ errorLines: () => [], isServerError: () => false }))
const dirty = vi.hoisted(() => ({ value: true }))
vi.mock('../features/editor/scene-health', () => ({ flushServerRestart: () => {}, noteSceneUpToDate: () => {}, sceneNeedsReload: () => dirty.value }))
vi.mock('../core/autosave', () => ({ flushPendingSave: async () => ({ pending: false, ok: true }) }))
vi.mock('../log', () => ({ log: { warn: () => {}, debug: () => {}, error: () => {} } }))
const project = vi.hoisted(() => ({ context: null as SceneCheckContext | null }))
vi.mock('../features/editor/scene-check-context', () => ({ invalidateSceneCheckCache: () => {}, collectSceneCheckContext: async () => project.context }))

import { modelBuildsArg, runFreshBuild } from './verify-build'

// the engine answers /set_scene with this until the reloaded instance has spawned
const NOT_YET = "no scene matching 'b64-scene'"

describe('running a fresh build', () => {
  beforeEach(() => {
    dirty.value = true
    vi.useFakeTimers()
    state.frozen = true
    cmd.reload.mockClear()
    cmd.setScene.mockReset()
    pauseScene.mockReset()
    pauseScene.mockResolvedValue(true)
    reloadSnapshot.mockClear()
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
    expect(result).toMatchObject({ reloaded: false, reason: expect.stringContaining('Stop the playtest') })
    expect(cmd.reload).not.toHaveBeenCalled()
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

  it('reads the model builds the service sent, and takes nothing malformed in their place', () => {
    expect(modelBuildsArg({ modelBuilds: { started: true, building: ['Stove', 3, 'Counter'] } })).toEqual({ started: true, building: ['Stove', 'Counter'] })
    expect(modelBuildsArg({})).toBeUndefined()
    expect(modelBuildsArg({ modelBuilds: { started: 'yes', building: [] } })).toBeUndefined()
    expect(modelBuildsArg({ modelBuilds: { started: true, building: 'Stove' } })).toBeUndefined()
  })

  it('answers the scene check on what it built, waiting for a stand-in whose model is still being built', async () => {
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
    project.context = context({ snapshot, scripts: { 'src/scripts/spin.ts': 'export function start(src: string, entity: Entity) {}' } })

    expect((await runFreshBuild(undefined, { started: true, building: [] })).check).toEqual({
      blockers: [expect.objectContaining({ title: 'spin.ts runs on no entity' })],
      warnings: [expect.objectContaining({ title: 'Work Station "Board 2" is still a box', entity: 'Board 2' })]
    })
    expect((await runFreshBuild(undefined, { started: true, building: ['Board 2'] })).check).toMatchObject({ warnings: [] })
    project.context = null
    expect((await runFreshBuild()).check).toEqual({ notRun: 'The project files could not be read.' })
    state.frozen = false
    expect((await runFreshBuild()).check).toEqual({ notRun: expect.stringContaining('Run playtest stop, then build again.') })
  })
})
