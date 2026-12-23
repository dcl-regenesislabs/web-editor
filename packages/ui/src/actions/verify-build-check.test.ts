import { afterEach, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { renderSpawnables, SPAWNABLES_PATH } from '../prefabs/codegen'
import { arenaPrefab, entityScripts, scriptRow, zombiePrefab } from '../features/editor/scene-check-fixtures'

// the project as the data layer holds it on the web: a write leaves the write tick where it was
const files = vi.hoisted(() => new Map<string, string>())
vi.mock('../engine/datalayer', () => ({
  dataLayerAvailable: () => true, dataLayerListFiles: async () => [...files.keys()],
  dataLayerWriteTick: () => 0, dataLayerReadFile: async (path: string) => files.get(path) ?? '',
  dataLayerReadFileBytes: async () => new Uint8Array(0), dataLayerRealm: () => 'project', dataLayerPathTick: () => 0
}))
vi.mock('../engine/cmd', () => ({ cmd: { reload: async () => {}, setScene: async () => {}, sceneLogs: async () => '' } }))
vi.mock('./playback', () => ({ playback: { by: null } }))
vi.mock('../features/editor/entry-mode', () => ({ entryMode: () => false }))
vi.mock('../engine/hosted', () => ({ hostV1: () => null, previewServerLogReader: () => undefined }))
vi.mock('@scene/inspector', () => ({ pauseScene: async () => true, reloadSnapshot: async () => {}, syncFrozenState: async () => {} }))
vi.mock('../features/editor/scene-health', () => ({ flushServerRestart: () => {}, noteSceneUpToDate: () => {}, sceneNeedsReload: () => false }))
vi.mock('../features/editor/log-roles', () => ({ errorLines: () => [], isServerError: () => false }))
vi.mock('../core/autosave', () => ({ flushPendingSave: async () => ({ pending: false, ok: true }), refreshDerivedScripts: async () => {} }))

import { runFreshBuild } from './verify-build'

afterEach(() => files.clear())

it('checks a script the assistant fixed since the last build, though the fix left the write tick where it was', async () => {
  state.frozen = true
  state.initialBaseline = { '0': {}, '512': { Transform: { position: { x: 8, y: 0, z: 8 } } } }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline }
  const args = { written: ['src/scripts/spin.ts'] }
  files.set('src/scripts/spin.ts', 'export function start(src: string, entity: Entity) {}')
  expect((await runFreshBuild(undefined, args)).check).toMatchObject({ blockers: [{ title: 'spin.ts runs on no entity' }] })
  files.set('src/scripts/spin.ts', 'export function spin(entity: Entity): void {}')
  expect((await runFreshBuild(undefined, args)).check).toMatchObject({ blockers: [] })
})

it('reports a referenced prefab missing from the saved spawn registry as an assistant build blocker', async () => {
  state.frozen = true
  const enemies = scriptRow('custom/enemies/scripts/enemies.ts', { enemy: { type: 'prefab', value: zombiePrefab.data.id } })
  state.initialBaseline = { '0': {}, '512': entityScripts([enemies]) }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline }
  const prefabs = [arenaPrefab, zombiePrefab]
  for (const prefab of prefabs) {
    files.set(prefab.folder + '/data.json', JSON.stringify(prefab.data))
    files.set(prefab.folder + '/composite.json', JSON.stringify(prefab.composite))
  }
  const expected = { title: 'Zombie Basic is missing from the spawn registry' }
  const saveRegistry = (registered: typeof prefabs) => files.set(SPAWNABLES_PATH, renderSpawnables({ prefabs: registered, scripts: {} }).text)
  saveRegistry([arenaPrefab])
  expect((await runFreshBuild()).check).toMatchObject({ blockers: [expected] })
  saveRegistry(prefabs)
  expect((await runFreshBuild()).check).toMatchObject({ blockers: [] })
  files.delete(SPAWNABLES_PATH)
  expect((await runFreshBuild()).check).toMatchObject({ blockers: [expected] })
  files.set(SPAWNABLES_PATH, 'registerSpawnables(loadExternalSnapshots())')
  expect((await runFreshBuild()).check).toMatchObject({ blockers: [] })
})

it('blocks an edited attached entry with competing callable exports and accepts separate shared helpers', async () => {
  state.frozen = true
  const entry = 'src/scripts/Director.ts'
  const helpers = 'src/scripts/counters.ts'
  state.initialBaseline = { '0': {}, '512': entityScripts([scriptRow('./' + entry)]) }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline }
  files.set(entry, 'export function readCount() { return 2 }; export class Director {}')
  files.set(helpers, 'export const count = () => 1; export function limit() { return 3 }')
  expect((await runFreshBuild(undefined, { written: [helpers] })).check).toMatchObject({ blockers: [] })
  const args = { written: [entry, helpers] }
  expect((await runFreshBuild(undefined, args)).check).toMatchObject({ blockers: [
    { detail: expect.stringContaining(entry + ': an attached script must export exactly one class (found readCount, Director)') }
  ] })
  files.set(entry, "export { Director } from './shared'")
  expect((await runFreshBuild(undefined, args)).check).toMatchObject({ blockers: [] })
})
