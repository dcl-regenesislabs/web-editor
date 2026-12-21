import { beforeEach, expect, it, vi } from 'vitest'
import { flushPendingSave } from '../core/autosave'
import { setScriptParams } from '../script/params'
import { attachScript, scriptItems } from '../script/attach'
import { dataLayerReadFile } from '../engine/datalayer'
import { refreshLibrary, refreshPrefabs } from '../panels/prefab-store'
import { runRequestText } from './requests'
import { uiPlaceLibraryPrefab, uiPlacePrefab } from '../actions/prefabs'

const { state, store } = vi.hoisted(() => ({
  state: { snapshot: {
    '700': { 'core-schema::Name': { value: 'Moving Platform' } },
    '701': { 'core-schema::Name': { value: 'HUD' } },
    '600': { 'core-schema::Name': { value: 'Sensor' }, 'inspector::CustomAsset': { assetId: 'flow' } },
    '37': { 'core-schema::Name': { value: 'Player' } }
  } },
  store: { items: [{ folder: 'custom/trigger_zone', data: { id: 'zone', name: 'Trigger Zone' } }], library: [] as Array<{ ref: string }> }
}))
vi.mock('@scene/state', () => ({ state, isUiEntity: (_: unknown, id: string) => id === '701' }))
vi.mock('../actions/prefabs', () => ({ uiPlaceLibraryPrefab: vi.fn(async () => '600'), uiPlacePrefab: vi.fn(async () => '600') }))
vi.mock('../actions/spawn-spot', () => ({ uiSyncSpawnSpotFromSnapshot: vi.fn() }))
vi.mock('../panels/prefab-store', () => ({ prefabStore: store, refreshLibrary: vi.fn(), refreshPrefabs: vi.fn() }))
vi.mock('../panels/reveal', () => ({ revealInTree: vi.fn() }))
vi.mock('../core/autosave', () => ({ flushPendingSave: vi.fn() }))
vi.mock('../script/params', () => ({ setScriptParams: vi.fn() }))
vi.mock('../script/attach', () => ({ attachScript: vi.fn(), scriptItems: vi.fn(() => []) }))
vi.mock('../engine/datalayer', () => ({ dataLayerReadFile: vi.fn() }))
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

it('returns an actionable attachment failure and leaves the next valid entry in the batch usable', async () => {
  const path = 'src/scripts/Director.ts'
  const alias = 'src/scripts/Hud.ts'
  vi.mocked(dataLayerReadFile).mockResolvedValueOnce('export const score = () => 0; export class Director {}')
    .mockResolvedValueOnce("export { Hud as default } from './ui'")
  vi.mocked(attachScript).mockResolvedValue(true)
  const attach = (script: string) => ({ type: 'attachScript', script, to: 'Sensor' })
  const result = await runRequestText(JSON.stringify([attach(path), attach(alias)]), null)
  expect(result.problems).toEqual([expect.stringContaining(path + ': an attached script must export exactly one class (found score, Director)')])
  expect(result.attached).toEqual([alias])
  expect(result.outcomes).toEqual([{ tool: 'Attached', detail: 'Hud.ts to Sensor' }])
  expect(attachScript).toHaveBeenCalledTimes(1)
})

it('leaves an unreadable entry unattached and reports the requested path', async () => {
  const path = 'src/scripts/Missing.ts'
  vi.mocked(dataLayerReadFile).mockRejectedValueOnce(new Error('File not found'))
  const result = await runRequestText(JSON.stringify([{ type: 'attachScript', script: path, to: 'Sensor' }]), null)
  expect(result).toEqual({ attached: [], outcomes: [], problems: [path + ': could not read the script. File not found'] })
  expect(attachScript).not.toHaveBeenCalled()
})


it('identifies the station surface for replacement without adding overlapping geometry', async () => {
  const place = () => runRequestText(JSON.stringify([{ type: 'placePrefab', slug: 'builtin:work-station' }]), null, {})
  store.library = [{ ref: 'builtin:work-station' }]
  const surface = { Transform: { parent: 600 }, MeshRenderer: { mesh: { box: {} } } }
  try {
    Object.assign(state.snapshot, { 601: surface })
    expect(await place()).toMatchObject({ rootId: '600', visualId: '601' })
    Object.assign(state.snapshot, { 602: surface })
    expect((await place()).visualId).toBeUndefined()
  } finally {
    Reflect.deleteProperty(state.snapshot, '601')
    Reflect.deleteProperty(state.snapshot, '602')
  }
})

it('describes the installed copy only once across aliases in a placement run without reading files', async () => {
  const group = {}
  const place = (slug: string) => runRequestText(JSON.stringify([{ type: 'placePrefab', slug }]), null, group)
  store.library = [{ ref: 'builtin:game-flow' }]
  const copy = { folder: 'custom/game_flow_2', hasGuide: true, data: { id: 'flow', name: 'Game Flow' } }
  store.items.push(copy)
  const options = ['3D text', '2D UI']
  const layout = JSON.stringify({ params: {
    display: { type: 'enum', options, value: options[0] }, title: { type: 'string', value: 'private' }
  } })
  vi.mocked(scriptItems).mockReturnValueOnce([{ path: copy.folder + '/scripts/game-flow.ts', priority: 0, layout }])
  try {
    const first = await place('builtin:game-flow')
    expect(first.guide).toBe('custom/game_flow_2/ai.md')
    expect(first.paramOptions).toEqual({ display: options })
    const again = await place('game-flow')
    expect(again.guide).toBeUndefined()
    expect(again.paramOptions).toBeUndefined()
    expect(scriptItems).toHaveBeenCalledTimes(1)
    expect((await place('trigger-zone')).guide).toBeUndefined()
    expect(dataLayerReadFile).not.toHaveBeenCalled()
  } finally {
    store.items.pop()
  }
})

it('reads the catalog once across a run while keeping new local copies available', async () => {
  const group = {}
  const place = (slug: string) => runRequestText(JSON.stringify([{ type: 'placePrefab', slug }]), null, group)
  store.library = [{ ref: 'builtin:light' }]
  await place('light')
  store.items.push({ folder: 'custom/brass_light', data: { id: 'new', name: 'Brass Light' } })
  try {
    expect((await place('missing')).problems).toHaveLength(1)
    expect((await place('custom/brass_light')).problems).toEqual([])
    for (let i = 0; i < 30; i++) await place('light')
    expect(uiPlaceLibraryPrefab).toHaveBeenCalledTimes(31)
    expect(uiPlacePrefab).toHaveBeenCalledTimes(1)
    expect(refreshPrefabs).toHaveBeenCalledTimes(1)
    expect(refreshLibrary).toHaveBeenCalledTimes(1)
  } finally {
    store.items.pop()
  }
})

it('binds children to the new root even when the editor renamed it and skips children of a failed parent', async () => {
  const group = {}
  const place = (slug: string, name: string, parent?: string) =>
    runRequestText(JSON.stringify([{ type: 'placePrefab', slug, name, parent }]), null, group)
  expect((await place('missing', 'Moving Platform')).rootId).toBeUndefined()
  expect((await place('trigger-zone', 'Child', 'Moving Platform')).problems).toHaveLength(1)
  expect(uiPlacePrefab).not.toHaveBeenCalled()
  expect((await place('trigger-zone', 'Moving Platform')).rootId).toBe('600')
  await place('trigger-zone', 'Child', 'Moving Platform')
  expect(uiPlacePrefab).toHaveBeenLastCalledWith('custom/trigger_zone', 'assistant', expect.objectContaining({ parent: 600 }))
})

it.each([true, false])('saves a single scripted placement after applying its parameters (ok=%s)', async ok => {
  const calls: string[] = []
  store.library = [{ ref: 'builtin:work-station' }]
  vi.mocked(uiPlaceLibraryPrefab).mockImplementationOnce(async (_, __, placement) => {
    placement?.deferScriptSave?.()
    return '600'
  })
  vi.mocked(setScriptParams).mockImplementationOnce(async () => {
    calls.push('params')
    return ['mode', 'turns']
  })
  vi.mocked(flushPendingSave).mockImplementationOnce(async () => {
    calls.push('save')
    return { pending: true, ok }
  })
  const params = { mode: 'hold to work', turns: 'Clay > Tile' }
  const result = await runRequestText(JSON.stringify([{ type: 'placePrefab', slug: 'builtin:work-station', params }]), null)
  expect(calls).toEqual(['params', 'save'])
  expect(result.problems).toEqual(ok ? [] : [expect.stringContaining('save failed')])
})
