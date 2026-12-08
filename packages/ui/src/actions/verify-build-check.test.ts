import { expect, it, vi } from 'vitest'
import { state } from '@scene/state'

// the project as the data layer holds it on the web: a write leaves the write tick where it was
const files = vi.hoisted(() => new Map<string, string>())
vi.mock('../engine/datalayer', () => ({
  dataLayerAvailable: () => true, dataLayerListFiles: async () => [...files.keys()],
  dataLayerWriteTick: () => 0, dataLayerReadFile: async (path: string) => files.get(path) ?? '',
  dataLayerReadFileBytes: async () => new Uint8Array(0), dataLayerRealm: () => 'project', dataLayerPathTick: () => 0
}))
vi.mock('../engine/cmd', () => ({ cmd: { reload: async () => {}, setScene: async () => {}, sceneLogs: async () => '' } }))
vi.mock('../engine/hosted', () => ({ hostV1: () => null, previewServerLogReader: () => undefined }))
vi.mock('@scene/inspector', () => ({ pauseScene: async () => true, reloadSnapshot: async () => {}, syncFrozenState: async () => {} }))
vi.mock('../features/editor/scene-health', () => ({ flushServerRestart: () => {}, noteSceneUpToDate: () => {}, sceneNeedsReload: () => false }))
vi.mock('../features/editor/log-roles', () => ({ errorLines: () => [], isServerError: () => false }))
vi.mock('../core/autosave', () => ({ flushPendingSave: async () => ({ pending: false, ok: true }) }))

import { runFreshBuild } from './verify-build'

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
