import { describe, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { encodeGlb } from '../../three/encode-glb'
import { CUSTOM_ASSET_COMPONENT, INERT_COMPONENT } from '../../prefabs/format'
import { runSceneChecks } from './scene-checks'
import { collectSceneCheckContext, invalidateSceneCheckCache, isCheckedScript } from './scene-check-context'

describe('which files the scene checks read', () => {
  it('reads a .tsx script — the Announcer is one, and every rule was blind to it', () => {
    expect(isCheckedScript('custom/announcer/scripts/announcer.tsx')).toBe(true)
    expect(isCheckedScript('src/scripts/hud.tsx')).toBe(true)
  })

  it('reads a .ts script', () => {
    expect(isCheckedScript('src/scripts/race.ts')).toBe(true)
    expect(isCheckedScript('custom/tower/scripts/madness-race.ts')).toBe(true)
  })

  it('leaves the carried runtime modules and everything that is not a script', () => {
    expect(isCheckedScript('custom/announcer/scripts/runtime/game.ts')).toBe(false)
    expect(isCheckedScript('src/scripts/runtime/pure/gameCore.tsx')).toBe(false)
    expect(isCheckedScript('src/scene.json')).toBe(false)
    expect(isCheckedScript('node_modules/@dcl/sdk/index.ts')).toBe(false)
  })
})

const projectFiles = vi.hoisted(() => new Map<string, string>())
const fileReads = vi.hoisted(() => vi.fn(async (_path: string) => new Uint8Array(0)))
const fileTicks = vi.hoisted(() => new Map<string, number>())
vi.mock('../../engine/datalayer', () => ({
  dataLayerAvailable: () => true, dataLayerListFiles: async () => [...projectFiles.keys()],
  dataLayerWriteTick: () => 0, dataLayerReadFile: async (path: string) => projectFiles.get(path) ?? '',
  dataLayerReadFileBytes: fileReads, dataLayerRealm: () => 'project', dataLayerPathTick: (path: string) => fileTicks.get(path) ?? 0
}))

it('keeps the engine world origin when filtering code-spawned entities for bounds checks', async () => {
  state.initialBaseline = {
    '0': {}, '512': { Transform: { position: { x: 24, y: 0, z: 8 } } }
  }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline,
    '5': { Transform: { position: { x: -32, y: 0, z: 16 } } },
    '600': { Transform: { position: { x: 100, y: 0, z: 100 } } }
  }
  state.scene = { hash: 'test', title: 'Offset parcel', parcels: [{ x: 2, y: -1 }],
    isPortable: false, isBroken: false, isBlocked: false, isSuper: false, sdkVersion: '7' }
  const context = await collectSceneCheckContext()
  expect(context?.snapshot['600']).toBeUndefined()
  expect(context?.snapshot['5']).toBeDefined()
  expect(runSceneChecks(context!).filter(f => f.id === 'outside-scene-bounds').map(f => f.entityId)).toEqual(['512'])
})

it('hands the rules the parcel budget, so an over-budget scene is a finding like any other', async () => {
  const colours = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(512 + i), {
    Material: { material: { pbr: { albedoColor: { r: i / 21, g: 0, b: 0, a: 1 } } } }
  }]))
  state.initialBaseline = { '0': {}, ...colours }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline }
  state.scene = { hash: 'test', title: 'One parcel', parcels: [{ x: 0, y: 0 }],
    isPortable: false, isBroken: false, isBlocked: false, isSuper: false, sdkVersion: '7' }
  const context = await collectSceneCheckContext()
  expect(context?.budget).toMatchObject({ parcels: 1, over: ['materials'] })
  expect(runSceneChecks(context!).filter((f) => f.id === 'scene-over-budget').map((f) => f.title))
    .toEqual([`21 materials (${context!.budget!.limits.materials} recommended)`])
})

it('hands the rules scene.json\'s title, and the spawn points it gives one position, where a hazard can be over them', async () => {
  projectFiles.set('scene.json', JSON.stringify({ display: { title: 'My Scene' }, spawnPoints: [
    { name: 'spawn1', default: true, position: { x: 8, y: 1, z: 8 }, cameraTarget: { x: 8, y: 1, z: 16 } },
    { name: 'crowd', position: { x: [1, 5], y: 0, z: [1, 5] } }
  ] }))
  invalidateSceneCheckCache()
  state.initialBaseline = { '0': {} }
  state.savedBaseline = null
  state.snapshot = { ...state.initialBaseline }
  const context = await collectSceneCheckContext()
  projectFiles.clear()
  expect(context?.spawnPoints).toEqual([{ x: 8, y: 1, z: 8 }])
  expect(context?.title).toBe('My Scene')
})


it('checks a saved spawn body against its collider and reuses measurements until that GLB changes', async () => {
  const actor = 'custom/actor'
  const src = actor + '/body.glb'
  const composite = JSON.stringify({ version: 1, components: [
    { name: 'core::Transform', data: { '0': { json: {} }, '1': { json: { parent: 0, scale: { y: 0.0135 } } }, '2': { json: { parent: 0, scale: { y: 2.4 } } } } },
    { name: 'core::GltfContainer', data: { '1': { json: { src: '{assetPath}/body.glb' } } } },
    { name: 'core::MeshCollider', data: { '2': { json: { mesh: { box: {} } } } } }
  ] })
  for (const folder of [actor, 'custom/unused']) {
    projectFiles.set(folder + '/data.json', JSON.stringify({ id: folder, name: folder, category: 'custom', tags: [] }))
    projectFiles.set(folder + '/composite.json', composite)
  }
  state.initialBaseline = { '512': { [CUSTOM_ASSET_COMPONENT]: { assetId: actor }, [INERT_COMPONENT]: {} } }
  state.savedBaseline = null
  state.snapshot = state.initialBaseline
  const glb = (height: number) => encodeGlb({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ count: 3, min: [0, 0, 0], max: [1, height, 1] }]
  }, new Uint8Array())
  invalidateSceneCheckCache()
  fileReads.mockClear().mockResolvedValue(glb(1.78))
  const warnings = async () => runSceneChecks((await collectSceneCheckContext())!).filter(f => f.id === 'spawn-prefab-body-height')
  expect(await warnings()).toMatchObject([{ level: 'warning', folder: actor, detail: expect.stringContaining('0.024 m') }])
  await warnings()
  expect(fileReads.mock.calls).toEqual([[src]])
  fileTicks.set(src, 1)
  fileReads.mockResolvedValue(glb(150))
  expect(await warnings()).toEqual([])
  expect(fileReads.mock.calls).toEqual([[src], [src]])
})
