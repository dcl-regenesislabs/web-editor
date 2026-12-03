import { beforeEach, expect, it, vi } from 'vitest'
import { runRequestText } from './requests'
import { uiPlaceLibraryPrefab, uiPlacePrefab } from '../actions/prefabs'

const { state, store } = vi.hoisted(() => ({
  state: { snapshot: {
    '700': { 'core-schema::Name': { value: 'Moving Platform' } },
    '701': { 'core-schema::Name': { value: 'HUD' } },
    '600': { 'core-schema::Name': { value: 'Sensor' } },
    '37': { 'core-schema::Name': { value: 'Player' } }
  } },
  store: { items: [{ folder: 'custom/trigger_zone', data: { id: 'zone', name: 'Trigger Zone' } }], library: [] as Array<{ ref: string }> }
}))
vi.mock('@scene/state', () => ({ state, isUiEntity: (_: unknown, id: string) => id === '701' }))
vi.mock('../actions/prefabs', () => ({ uiPlaceLibraryPrefab: vi.fn(async () => '600'), uiPlacePrefab: vi.fn(async () => '600') }))
vi.mock('../actions/spawn-spot', () => ({ uiSyncSpawnSpotFromSnapshot: vi.fn() }))
vi.mock('../panels/prefab-store', () => ({ prefabStore: store, refreshLibrary: vi.fn(), refreshPrefabs: vi.fn() }))
vi.mock('../panels/reveal', () => ({ revealInTree: vi.fn() }))
vi.mock('../script/params', () => ({ setScriptParams: vi.fn() }))
vi.mock('../script/attach', () => ({ attachScript: vi.fn() }))
vi.mock('../log', () => ({ log: { error: vi.fn() } }))

beforeEach(() => {
  vi.clearAllMocks()
  store.library = []
})

it.each(['project', 'library'])('resolves a prefab parent before %s placement and keeps local coordinates', async kind => {
  if (kind === 'library') store.library = [{ ref: 'builtin:trigger-zone' }]
  const position = { x: 1, y: 0.5, z: 0 }
  const result = await runRequestText(JSON.stringify([{ type: 'placePrefab', slug: 'trigger-zone', parent: 'Moving Platform', position }]), null)
  expect(result.problems).toEqual([])
  const place = kind === 'library' ? uiPlaceLibraryPrefab : uiPlacePrefab
  expect(place).toHaveBeenCalledWith(kind === 'library' ? 'builtin:trigger-zone' : 'custom/trigger_zone', 'assistant', expect.objectContaining({ parent: 700, position }))
})

it('rejects unknown, reserved and UI parents before placement, while allowing the scene root', async () => {
  for (const parent of ['Missing platform', '37', 'HUD']) {
    const result = await runRequestText(JSON.stringify([{ type: 'placePrefab', slug: 'trigger-zone', parent }]), null)
    expect(result.outcomes).toEqual([])
    expect(result.problems).toEqual([`"trigger-zone" was not placed: no editable parent matches "${parent}"`])
  }
  expect(uiPlacePrefab).not.toHaveBeenCalled()
  expect(uiPlaceLibraryPrefab).not.toHaveBeenCalled()
  const result = await runRequestText(JSON.stringify([{ type: 'placePrefab', slug: 'trigger-zone', parent: '0' }]), null)
  expect(result.problems).toEqual([])
  expect(uiPlacePrefab).toHaveBeenCalledWith('custom/trigger_zone', 'assistant', expect.objectContaining({ parent: undefined }))
})
