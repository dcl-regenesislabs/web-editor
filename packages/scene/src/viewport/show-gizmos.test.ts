import { engine, VisibilityComponent } from '@dcl/sdk/ecs'
import { beforeAll, expect, it, vi } from 'vitest'
import { TRIGGER_AREA } from '../allowed-components'
import { NAME_COMPONENT } from '../custom-components'
import { type Snapshot, type SpawnPointSpec, state } from '../state'
import { gizmoDebugReport, setupGizmo } from './gizmo'
import { setupSeatMarkers } from './seat-marker'
import { setupSpawnAreas } from './spawn-area'
import { setupTriggerVolumes } from './trigger-volume'

// the shape and material helpers come with the engine's runtime; what is visible does not depend on them
vi.mock('@dcl/sdk/ecs', async (real) => {
  const none = (): void => {}
  const shapes = { setBox: none, setSphere: none, setCylinder: none, setPlane: none }
  return {
    ...(await real<object>()),
    MeshRenderer: shapes,
    MeshCollider: shapes,
    Material: { setPbrMaterial: none, setBasicMaterial: none }
  }
})

const Transform = { position: { x: 4, y: 0, z: 8 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 }
const origin = { '5': { Transform: { ...Transform, position: { x: 0, y: 0, z: 0 } } } }

async function markers(): Promise<number> {
  await engine.update(0.2)
  return [...engine.getEntitiesWith(VisibilityComponent)].filter(([, v]) => v.visible === true).length
}

beforeAll(() => {
  setupGizmo()
  setupSeatMarkers()
  setupSpawnAreas()
  setupTriggerVolumes()
  state.status = 'ready'
  state.frozen = true
})

it.each<[string, Snapshot, SpawnPointSpec[]]>([
  ['the spawn point', {}, [{ name: 'Start', default: true, position: { x: 8, y: 0, z: 8 } }]],
  ['a trigger zone', { '512': { Transform, [TRIGGER_AREA]: { mesh: 0 } } }, []],
  ['a seat', { '512': { Transform, [NAME_COMPONENT]: { value: 'Sit Spot' } } }, []]
])('marks %s over a stopped scene, unless the page turned the gizmos off', async (_, snapshot, spawnPoints) => {
  state.snapshot = { ...origin, ...snapshot }
  state.spawnPoints = spawnPoints
  state.showGizmos = false
  expect(await markers()).toBe(0)
  state.showGizmos = true
  expect(await markers()).toBeGreaterThan(0)
})

it('has no handles on what is selected while the gizmos are off, and has them once they are back', async () => {
  const handles = () => (gizmoDebugReport() as { gizmoRoot: unknown }).gizmoRoot
  state.snapshot = { ...origin, '512': { Transform } }
  state.selected = new Set(['512'])
  state.activeEntity = '512'
  state.activeAction = 'translate'
  state.showGizmos = false
  await markers()
  expect(handles()).toBeNull()
  state.showGizmos = true
  await markers()
  expect(handles()).not.toBeNull()
  // with the handles up already, as when the creator goes back to Simple
  state.showGizmos = false
  await markers()
  expect(handles()).toBeNull()
})
