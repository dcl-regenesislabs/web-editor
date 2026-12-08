import { readFileSync } from 'node:fs'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { browserSceneRequest } from './scene'
import { playChange } from './play-change'
import { state } from '@scene/state'
import { ensureContentMapped, importCatalogFile, loadModelCatalog, modelById, type ModelAsset } from '../assets'
import { inspectModel } from '../model-info'
import { sceneBudget, sceneTextures } from '../scene-budget'
import { buildCodeModel } from './code-model'
import { materialFile } from '../three/materials'
import { dataLayerListFiles, dataLayerReadFileBytes, dataLayerSaveFile, dataLayerSaveFileBytes } from '../engine/datalayer'
import { previewCodeModel } from './model-preview'
import { previewCatalogModels } from './catalog-preview'
import { iconBlockBytes, iconIndexBytes, soundBytes } from './library-bytes'
import { iconFileName, iconPath, loadIconIndex } from './icon-library'
import { createPrefabFrom } from '../actions/prefabs'
import { flushPendingSave } from '../core/autosave'
import { uiSetSpawnedOnly } from '../actions/spawned-only'
import { uiAddEntities, uiAddEntity } from '../actions/entities'
import { worldTransformOf } from '@scene/world-pos'
import { MAX_MODEL_COPIES, MODEL_TARGET_HAS_ATTACHMENTS } from '@dcl-editor/contract'

const { setValue, deleteValue, status } = vi.hoisted(() => {
  const status = new Map<string, string>()
  const setValue = vi.fn(async (key: string) => {
    status.set(key, '✓ set')
  })
  const deleteValue = vi.fn()
  return { setValue, deleteValue, status }
})
vi.mock('@scene/state', () => ({
  state: { snapshot: { '512': {} }, frozen: true, selected: new Set(), editStatus: status, activeEntity: null, schemas: new Map() },
  componentKey: (id: string, name: string) => `${id}:${name}`,
  isUiEntity: () => false, isRuntimeEntity: () => false, provenanceBaseline: () => null
}))
vi.mock('@scene/custom-components', () => ({ entityName: () => 'Box', NAME_COMPONENT: 'core::Name' }))
vi.mock('../engine/cmd', () => ({ cmd: { componentSchema: () => Promise.reject(new Error('no engine')) } }))
vi.mock('@scene/allowed-components', () => ({ isAllowedComponent: () => true }))
vi.mock('../actions/entities', () => ({ uiAddEntity: vi.fn(), uiAddEntities: vi.fn() }))
vi.mock('../actions/components', () => ({ uiSetComponentValue: setValue, uiDeleteComponent: deleteValue }))
vi.mock('../assets', () => ({ importCatalogFile: vi.fn(), loadModelCatalog: vi.fn(async () => []), modelById: vi.fn(() => undefined), ensureContentMapped: vi.fn(async () => true) }))
vi.mock('./catalog-preview', () => ({ previewCatalogModels: vi.fn(async () => undefined) }))
vi.mock('./model-preview', () => ({ previewCodeModel: vi.fn() }))
vi.mock('../engine/datalayer', async (real) => ({ ...(await real<object>()), dataLayerReadFile: vi.fn(), dataLayerListFiles: vi.fn(), dataLayerReadFileBytes: vi.fn(async () => new Uint8Array(0)), dataLayerSaveFile: vi.fn(), dataLayerSaveFileBytes: vi.fn() }))
vi.mock('./library-bytes', () => ({ materialBytes: vi.fn(), soundBytes: vi.fn(), iconIndexBytes: vi.fn(), iconBlockBytes: vi.fn() }))
vi.mock('./icon-png', async (real) => ({ ...(await real<object>()), iconPng: vi.fn(async () => new Uint8Array(0)) }))
vi.mock('../engine/bus', () => ({ sendToScene: vi.fn() }))
vi.mock('./code-model', () => ({ buildCodeModel: vi.fn(async () => { throw new Error('built') }), overBudget: () => [], modelBudgetWarnings: () => [], MODEL_BUDGET: {}, MODEL_LIMITS: {} }))
vi.mock('./requests', () => ({ runRequestText: vi.fn() }))
vi.mock('../actions/prefabs', () => ({ createPrefabFrom: vi.fn(async (_: string[], name: string) => ({ id: 'p-bot', folder: 'custom/bot', name, warnings: [] })) }))
vi.mock('../actions/spawned-only', () => ({ uiSetSpawnedOnly: vi.fn() }))
vi.mock('../core/autosave', () => ({ asAssistant: <T>(work: () => Promise<T>) => work(), flushPendingSave: vi.fn(async () => ({ pending: true, ok: true })) }))
vi.mock('../panels/prefab-store', () => ({ prefabStore: { items: [] }, refreshPrefabs: vi.fn(async () => [{ folder: 'custom/zombie', data: { id: 'p-zombie', name: 'Zombie' } }]) }))
vi.mock('../model-info', async (real) => ({ ...(await real<object>()), inspectModel: vi.fn() }))
vi.mock('../scene-budget', async (real) => {
  const module = await real<{ sceneBudget: typeof sceneBudget }>()
  return { ...module, sceneTextures: vi.fn(), sceneBudget: vi.fn(module.sceneBudget) }
})
vi.mock('./request-format', () => ({ resolveEntityRef: (_: unknown, ref: string) => ref }))
vi.mock('../features/editor/scene-check-context', () => ({
  refreshSceneChecks: async () => [{ id: 'empty-prefab-ref', level: 'blocker', title: 'Nothing picked', detail: 'Pick a prefab', entityId: '512', fix: { label: 'x', action: 'y' } }]
}))

// real catalog entries, only the fields the search reads
const asset = (a: Omit<ModelAsset, 'id' | 'filename' | 'url' | 'collection'>): ModelAsset => ({ id: a.name, filename: '', url: '', collection: '', ...a })
const catalog = [
  asset({ name: 'Basenji Dog Photo Print', category: 'decoration', subcategory: 'picture', tags: ['frame', 'textured', 'picture', 'basenji', 'dog', 'flat', 'low-poly', 'photo'], description: 'A flat picture or photo of a Basenji dog, suitable as wall art or decoration.', width: 0.79, height: 0, depth: 1, triangles: 6 }),
  asset({ name: 'METADOGE Dough Cut', category: 'prop', subcategory: 'cookie-cutter', tags: ['cookie', 'dough', 'baking', 'minigame', 'flat', 'low-poly', 'dog-shaped', 'textured', 'cutout'], description: 'A flat dog-shaped dough cutout with a printed texture, used as a cookie-cutter game piece.', width: 0.79, height: 0, depth: 1, triangles: 6 }),
  asset({ name: 'Block Dog.1', category: 'character', subcategory: 'dog', tags: ['walking', 'blocky', 'pet', 'dog', 'low-poly', 'cute', 'animated', 'textured'], description: 'An animated blocky dog character with standing, idle, drinking, walking, and sitting animations.', width: 1.58, height: 0.47, depth: 0.87, triangles: 126 }),
  asset({ name: 'Doge NPC Anim4', category: 'character', subcategory: 'dog', tags: ['idle', 'NPC', 'wave', 'high-poly', 'dog', 'talk', 'walk', 'animated', 'doge', 'textured'], description: 'An animated Doge NPC character with walk, talk, wave, thinking, and idle animations.', width: 1.42, height: 1.75, depth: 0.8, triangles: 1970 }),
  asset({ name: 'Cemetery Tombstones & Gravestones Set', category: 'decoration', subcategory: 'tombstone', tags: ['textured', 'high-poly', 'large-scale', 'tombs', 'gravestones', 'cemetery', 'halloween', 'spiderweb', 'graveyard'], description: 'A collection of cemetery tombstones and grave markers with spider webs spread across a large area.', width: 76.28, height: 4.12, depth: 74.39, triangles: 117666 }),
  asset({ name: 'Stone 03', category: 'nature', subcategory: 'rock', tags: ['textured', 'stone', 'rock', 'boulder', 'fantasy', 'dark', 'collider'], description: 'Dark rocky boulder with collider, suitable for fantasy landscape decoration.', width: 2.93, height: 1.22, depth: 2.57, triangles: 488 }),
  asset({ name: 'Rock01 Rework', category: 'nature', subcategory: 'rock', tags: ['animated', 'textured', 'low-poly', 'rock', 'stone', 'boulder', 'interactive', 'nature'], description: 'A dark low-poly rock with tap interaction animation, suitable for meadow and nature environments.', width: 1.81, height: 1, depth: 1.79, triangles: 135 })
]

async function found(query: string): Promise<string[]> {
  vi.mocked(loadModelCatalog).mockResolvedValueOnce(catalog)
  const reply = await browserSceneRequest({ type: 'findModels', query }, new AbortController().signal) as { models: { name: string }[] }
  return reply.models.map((m) => m.name)
}

// a copy of the scene the edits write into and remove from, as the editor's own snapshot does, put back when the test
// ends; the fixtures stay as given, so a test can compare against them
function editing(snapshot: typeof state.snapshot): void {
  const previous = state.snapshot
  const set = setValue.getMockImplementation()
  const remove = deleteValue.getMockImplementation()
  state.snapshot = structuredClone(snapshot)
  setValue.mockImplementation(async (key: string, ...args: unknown[]) => {
    const [id, component, json] = args
    if (typeof id !== 'string' || typeof component !== 'string' || typeof json !== 'string') throw new Error('Invalid component write')
    state.snapshot[id][component] = JSON.parse(json)
    status.set(key, '✓ set')
  })
  deleteValue.mockImplementation((id: string, name: string) => { delete state.snapshot[id][name] })
  onTestFinished(() => {
    state.snapshot = previous
    setValue.mockImplementation(set!)
    if (remove === undefined) deleteValue.mockReset()
    else deleteValue.mockImplementation(remove)
    vi.mocked(dataLayerSaveFileBytes).mockClear()
  })
}

// one build's reads: an 8-byte model with no shared materials, and the scene's budget before and after
function buildOnce(budget: Awaited<ReturnType<typeof sceneBudget>>): void {
  vi.mocked(sceneBudget).mockResolvedValueOnce(budget).mockResolvedValueOnce(budget)
  vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: [], library: [], warnings: [] })
  vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [], textures: 0, largestImage: 0,
    sharedImages: [], externalResources: [], textureProblems: [], animations: [] } as unknown as ReturnType<typeof inspectModel>)
  vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
}

describe('assistant scene requests', () => {
  it('writes a oneof the model gave in the SDK form the way the engine reads it', async () => {
    const green = { r: 0.1, g: 0.8, b: 0.2, a: 1 }
    await browserSceneRequest(
      { type: 'setComponent', to: '512', component: 'Material', value: { material: { $case: 'pbr', pbr: { albedoColor: green } } }, expected: null },
      new AbortController().signal
    )
    expect(setValue).toHaveBeenCalledWith('512:Material', '512', 'Material', JSON.stringify({ material: { pbr: { albedoColor: green } } }))
  })

  it('answers check with the editor\'s findings, naming the entity each one is about', async () => {
    expect(await browserSceneRequest({ type: 'check' }, new AbortController().signal)).toEqual({
      visuals: { modelEntities: 0, modelPaths: [], primitiveEntities: 0 }, liveParcels: [],
      budget: expect.objectContaining({ parcels: 1, over: [] }),
      findings: [{ level: 'blocker', title: 'Nothing picked', detail: 'Pick a prefab', entity: 'Box' }]
    })
  })

  it('applies a patch over the current value without an inspect, and keeps the rest', async () => {
    setValue.mockClear()
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0.5, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    await browserSceneRequest(
      { type: 'setComponent', to: '512', component: 'Transform', patch: { position: { y: 3.5 } } },
      new AbortController().signal
    )
    expect(JSON.parse(String((setValue.mock.calls as unknown[][]).at(-1)?.[3]))).toMatchObject({ position: { x: 1, y: 3.5, z: 1 }, scale: { x: 1, y: 1, z: 1 } })
  })

  it('answers a batch with what each request did, not the components it wrote', async () => {
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0.5, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    const answer = await browserSceneRequest(
      { type: 'batch', requests: [{ type: 'setComponent', to: '512', component: 'Transform', patch: { position: { y: 2 } } }] },
      new AbortController().signal
    )
    expect(answer).toEqual({ results: [{ ok: true, result: { id: '512', component: 'Transform' } }] })
  })

  it('answers a batch stopped part way with what ran, instead of dropping it', async () => {
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    const controller = new AbortController()
    const stopping = { type: 'move', to: '512', get by() { controller.abort(new Error('the deadline passed')); return { y: 1 } } }
    const answer = await browserSceneRequest({ type: 'batch', requests: [{ type: 'move', to: '512', by: { y: 1 } }, stopping, { type: 'move', to: '512', by: { y: 1 } }] }, controller.signal) as { results: unknown[]; cutShort: string }
    expect(answer.results).toHaveLength(2)
    expect(answer.cutShort).toBe('Stopped after 2 of 3 requests (the deadline passed): those are in the scene now, the rest never ran. Check with outline before sending the rest.')
  })

  it('moves an entity by an offset in one request', async () => {
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0.5, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    expect(await browserSceneRequest({ type: 'move', to: '512', by: { y: 2 } }, new AbortController().signal)).toEqual({ id: '512', position: { x: 1, y: 2.5, z: 1 } })
    await expect(browserSceneRequest({ type: 'move', to: '512', by: {} }, new AbortController().signal)).rejects.toThrow('move needs')
  })

  it('removes a component through the editor action, but never Transform or the name', async () => {
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0.5, z: 1 } }, MeshRenderer: { mesh: { box: {} } } }
    deleteValue.mockImplementation((id: string, name: string) => { delete state.snapshot[id][name] })
    expect(await browserSceneRequest({ type: 'removeComponent', to: '512', component: 'MeshRenderer' }, new AbortController().signal))
      .toEqual({ id: '512', component: 'MeshRenderer', components: { Transform: { position: { x: 1, y: 0.5, z: 1 } } } })
    expect(deleteValue).toHaveBeenCalledWith('512', 'MeshRenderer')
    expect(await browserSceneRequest({ type: 'removeComponent', to: '512', component: 'Material' }, new AbortController().signal)).toEqual({ id: '512', component: 'Material', removed: false })
    for (const component of ['Transform', 'core::Name']) {
      await expect(browserSceneRequest({ type: 'removeComponent', to: '512', component }, new AbortController().signal)).rejects.toThrow('cannot be removed')
    }
    expect(deleteValue).toHaveBeenCalledTimes(1)
  })

  it('finds the models a request means: whole words, real props before flat pictures', async () => {
    const dog = await found('dog')
    expect(dog.slice(0, 2).sort()).toEqual(['Block Dog.1', 'Doge NPC Anim4'])
    expect(dog.slice(2).sort()).toEqual(['Basenji Dog Photo Print', 'METADOGE Dough Cut'])
    const stones = await found('stones')
    expect(stones.slice(0, 2).sort()).toEqual(['Rock01 Rework', 'Stone 03'])
  })

  it('bounds preview images before sending a batch to the service', async () => {
    vi.mocked(previewCatalogModels).mockResolvedValue({ mimeType: 'image/jpeg', image: 'AAAA', width: 1024, height: 608 })
    try {
      const result = await browserSceneRequest({ type: 'batch', requests: Array.from({ length: 10 }, () => ({ type: 'findModels', query: 'dog' })) }, new AbortController().signal)
      const previews = JSON.stringify(result).match(/AAAA/g)
      expect(previews).toHaveLength(4)
      expect(JSON.stringify(result)).toContain('Preview omitted')
    } finally { vi.mocked(previewCatalogModels).mockResolvedValue(undefined) }
  })

  it('propagates Stop during a saved model preview without another budget inspection', async () => {
    const controller = new AbortController()
    vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: [], library: [], warnings: [] })
    vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [], textures: 0, largestImage: 0, sharedImages: [], externalResources: [], textureProblems: [] } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('models/src/\n'))
    vi.mocked(previewCodeModel).mockImplementationOnce(async () => { controller.abort(new Error('Stopped')); throw controller.signal.reason })
    vi.mocked(sceneBudget).mockClear()
    try {
      await expect(browserSceneRequest({ type: 'buildModel', into: '512', code: 'root' }, controller.signal)).rejects.toThrow('Stopped')
      expect(sceneBudget).toHaveBeenCalledOnce()
    } finally { vi.mocked(dataLayerSaveFileBytes).mockClear() }
  })

  it('saves a model above the scene texture recommendation with a warning, counting existing maps once', async () => {
    const maps = (['stone-blocks', 'red-brick'] as const).flatMap((name) => [materialFile(name, 'color'), materialFile(name, 'normal')])
    vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: [], library: ['stone-blocks', 'red-brick'], warnings: [] })
    vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [{}, {}], textures: 4, largestImage: 512, sharedImages: maps, externalResources: maps } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 8, limit: 10, shared: new Set([`models/${materialFile('stone-blocks', 'color')}`]) })
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('models/src/\n'))
    const result = await browserSceneRequest({ type: 'buildModel', into: '512', name: 'Tower', code: 'root' }, new AbortController().signal)
    expect(result).toMatchObject({ id: '512', warnings: [expect.stringContaining('11 textures (recommended 10)')] })
    expect(dataLayerSaveFileBytes).toHaveBeenCalledWith(expect.stringMatching(/models\/tower-.*\.glb$/), expect.any(Uint8Array))
    vi.mocked(dataLayerSaveFileBytes).mockClear()
  })

  it('builds into a stand-in without a name, the way the prompt shows it', async () => {
    await expect(browserSceneRequest({ type: 'buildModel', into: '512', code: 'root' }, new AbortController().signal)).rejects.toThrow('built')
  })

  it('preserves a placed model\'s size, collision settings and attached trigger when refining its art', async () => {
    const budget = await sceneBudget()
    vi.mocked(sceneBudget).mockResolvedValueOnce(budget).mockResolvedValueOnce(budget)
    const snapshot = state.snapshot
    const set = setValue.getMockImplementation()
    state.snapshot = {
      '5': { Transform: { position: { x: 0, y: 0, z: 0 } } },
      '512': { Transform: { position: { x: 4, y: 1, z: 8 }, scale: { x: 2, y: 3, z: 4 } },
        GltfContainer: { src: 'models/door-old.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 1 },
        MeshCollider: { mesh: { box: {} } } },
      '513': { Transform: { parent: 512, position: { x: 1, y: 1, z: 0 }, scale: { x: 0.5, y: 1, z: 0.5 } } }
    }
    onTestFinished(() => { state.snapshot = snapshot; setValue.mockImplementation(set!) })
    const attached = worldTransformOf(state.snapshot, '513')
    expect(attached).not.toBeNull()
    setValue.mockImplementation(async (key: string, ...args: unknown[]) => {
      const [id, component, json] = args
      if (typeof id !== 'string' || typeof component !== 'string' || typeof json !== 'string') throw new Error('Invalid component write')
      state.snapshot[id][component] = JSON.parse(json)
      status.set(key, '✓ set')
    })
    vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: [], library: [], warnings: [] })
    vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [], textures: 0, largestImage: 0,
      sharedImages: [], externalResources: [], textureProblems: [], animations: [] } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('models/src/\n'))
    await browserSceneRequest({ type: 'buildModel', into: '512', code: 'root' }, new AbortController().signal)
    expect(state.snapshot['512'].GltfContainer).toMatchObject({ visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 1,
      src: expect.stringMatching(/^models\/box-.*\.glb$/) })
    expect(worldTransformOf(state.snapshot, '513')).toEqual(attached)
    expect(state.snapshot['512'].MeshCollider).toEqual({ mesh: { box: {} } })
  })

  it('keeps an empty model slot aligned under a scaled gameplay collider when its first model arrives', async () => {
    const budget = await sceneBudget()
    vi.mocked(sceneBudget).mockResolvedValueOnce(budget).mockResolvedValueOnce(budget)
    const snapshot = state.snapshot
    const set = setValue.getMockImplementation()
    state.snapshot = {
      '5': { Transform: {} },
      '511': { Transform: { position: { x: 5, y: 3, z: 5 }, scale: { x: 8, y: 6, z: 8 } }, MeshCollider: { mesh: { box: {} } } },
      '512': { Transform: { parent: 511, position: { x: 0, y: -0.5, z: 0 }, scale: { x: 0.125, y: 1 / 6, z: 0.125 } } },
      '513': { Transform: { parent: 512, position: { x: 2, y: 6, z: 0 } } }
    }
    onTestFinished(() => { state.snapshot = snapshot; setValue.mockImplementation(set!) })
    const slot = worldTransformOf(state.snapshot, '512')
    const attached = worldTransformOf(state.snapshot, '513')
    expect(slot?.scale).toEqual({ x: 1, y: 1, z: 1 })
    expect(attached?.position).toEqual({ x: 7, y: 6, z: 5 })
    setValue.mockImplementation(async (key: string, ...args: unknown[]) => {
      const [id, component, json] = args
      if (typeof id !== 'string' || typeof component !== 'string' || typeof json !== 'string') throw new Error('Invalid component write')
      state.snapshot[id][component] = JSON.parse(json)
      status.set(key, '✓ set')
    })
    vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: [], library: [], warnings: [] })
    vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [], textures: 0, largestImage: 0,
      sharedImages: [], externalResources: [], textureProblems: [], animations: [] } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('models/src/\n'))
    await browserSceneRequest({ type: 'buildModel', into: '512', code: 'root', collisions: 'none' }, new AbortController().signal)
    expect(worldTransformOf(state.snapshot, '512')).toEqual(slot)
    expect(worldTransformOf(state.snapshot, '513')).toEqual(attached)
    expect(state.snapshot['512'].GltfContainer).toMatchObject({ visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    expect(state.snapshot['511'].MeshCollider).toEqual({ mesh: { box: {} } })
  })

  it('refuses implicit rescaling of a primitive with attached gameplay entities before building or downloading', async () => {
    const snapshot = state.snapshot
    state.snapshot = {
      '512': { Transform: { scale: { x: 2, y: 3, z: 4 } }, MeshRenderer: { mesh: { box: {} } } },
      '513': { Transform: { parent: 512, position: { x: 1, y: 1, z: 0 } } }
    }
    onTestFinished(() => { state.snapshot = snapshot })
    vi.mocked(buildCodeModel).mockClear()
    vi.mocked(importCatalogFile).mockClear()
    for (const type of ['buildModel', 'placeModel']) {
      await expect(browserSceneRequest({ type, into: '512', id: 'Tree', code: 'root' }, new AbortController().signal))
        .rejects.toThrow('separate empty visual entity')
    }
    expect(buildCodeModel).not.toHaveBeenCalled()
    expect(importCatalogFile).not.toHaveBeenCalled()
  })

  // the targets the recorded builds copied a built model onto by hand, as the kit places them, and one that cannot take it
  it('places a built model on its also targets as on into, with the model\'s collisions or their own, and answers the one it refused', async () => {
    const box = { mesh: { box: {} } }
    const paint = { material: { pbr: { albedoColor: { r: 0.96, g: 0.55, b: 0.2, a: 1 } } } }
    const lookRoot = { Transform: { position: { x: 3, y: 1, z: 2 }, scale: { x: 0.3, y: 0.3, z: 0.3 } }, MeshRenderer: box, Material: paint }
    const stationTop = { Transform: { parent: 613, position: { x: 0, y: 0.45, z: 0 }, scale: { x: 1, y: 0.9, z: 0.8 } }, MeshRenderer: box, MeshCollider: box, Material: paint }
    const attached = { Transform: { scale: { x: 2, y: 1, z: 1 } }, MeshRenderer: box }
    const budget = await sceneBudget()
    editing({
      '600': { Transform: { parent: 610 } },
      '601': { Transform: { parent: 611, position: { x: 0, y: 0.1, z: 0 } } },
      '602': lookRoot,
      '603': stationTop,
      '604': attached,
      '605': { Transform: { parent: 604 } }
    })
    buildOnce(budget)
    const result = await browserSceneRequest({ type: 'buildModel', into: '600', code: 'root', collisions: 'model',
      also: ['601', '604', { into: '602', collisions: 'none' }, '603'] }, new AbortController().signal) as { also: unknown }

    const model = state.snapshot['600'].GltfContainer
    expect(model).toEqual({ src: expect.stringMatching(/^models\/box-[0-9a-f]{8}\.glb$/), visibleMeshesCollisionMask: 3, invisibleMeshesCollisionMask: 3 })
    expect(state.snapshot['601']).toEqual({ Transform: { parent: 611, position: { x: 0, y: 0.1, z: 0 } }, GltfContainer: model })
    expect(state.snapshot['602']).toEqual({ Transform: { ...lookRoot.Transform, scale: { x: 1, y: 1, z: 1 } },
      GltfContainer: { ...(model as object), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 } })
    expect(state.snapshot['603']).toEqual({ Transform: { ...stationTop.Transform, scale: { x: 1, y: 1, z: 1 } }, GltfContainer: model })
    expect(state.snapshot['604']).toEqual(attached)
    expect(result.also).toEqual([{ into: '601', id: '601' }, { into: '604', refused: expect.stringContaining(MODEL_TARGET_HAS_ATTACHMENTS) },
      { into: '602', id: '602' }, { into: '603', id: '603' }])
  })

  it('moves the copies of a model\'s earlier build onto its rebuild, those with its collisions to its new ones, and no copies of another file', async () => {
    const earlier = { src: 'models/box-0badc0de.glb', visibleMeshesCollisionMask: 3, invisibleMeshesCollisionMask: 3 }
    const pine = { src: 'models/catalog/pine.glb', visibleMeshesCollisionMask: 3 }
    const budget = await sceneBudget()
    editing({
      '600': { Transform: {}, GltfContainer: earlier },
      '601': { Transform: {}, GltfContainer: { src: earlier.src } },
      '602': { Transform: {}, GltfContainer: pine },
      '603': { Transform: {}, GltfContainer: pine },
      '604': { Transform: {}, GltfContainer: earlier }
    })
    buildOnce(budget)
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('root'))
    const refined = await browserSceneRequest({ type: 'buildModel', into: '600', script: 'models/src/box.js', collisions: 'none' },
      new AbortController().signal) as { also: unknown }
    const { src } = state.snapshot['600'].GltfContainer as { src: string }
    expect(src).not.toBe(earlier.src)
    expect(state.snapshot['600'].GltfContainer).toEqual({ src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    expect(state.snapshot['604'].GltfContainer).toEqual({ src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    expect(state.snapshot['601'].GltfContainer).toEqual({ src })
    expect(refined.also).toEqual([{ into: 'Box', id: '601' }, { into: 'Box', id: '604' }])

    // an unchanged script builds the same file: a change of collisions still reaches the copies that share them
    buildOnce(budget)
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('root'))
    const same = await browserSceneRequest({ type: 'buildModel', into: '600', script: 'models/src/box.js', collisions: 'model' },
      new AbortController().signal) as { also: unknown }
    expect(same.also).toEqual([{ into: 'Box', id: '604' }])
    expect(state.snapshot['600'].GltfContainer).toEqual({ src, visibleMeshesCollisionMask: 3, invisibleMeshesCollisionMask: 3 })
    expect(state.snapshot['604'].GltfContainer).toEqual({ src, visibleMeshesCollisionMask: 3, invisibleMeshesCollisionMask: 3 })
    expect(state.snapshot['601'].GltfContainer).toEqual({ src })

    buildOnce(budget)
    await browserSceneRequest({ type: 'buildModel', into: '602', code: 'root' }, new AbortController().signal)
    expect(state.snapshot['602'].GltfContainer).toMatchObject({ src })
    expect(state.snapshot['603'].GltfContainer).toEqual(pine)
  })

  it('refuses more also targets than one model takes, before building it', async () => {
    editing({ '600': { Transform: {} } })
    const builds = vi.mocked(buildCodeModel).mock.calls.length
    await expect(browserSceneRequest({ type: 'buildModel', into: '600', code: 'root', also: Array.from({ length: MAX_MODEL_COPIES + 1 }, (_, i) => `Copy ${i}`) },
      new AbortController().signal)).rejects.toThrow(`up to ${MAX_MODEL_COPIES}`)
    expect(vi.mocked(buildCodeModel).mock.calls.length).toBe(builds)
  })

  it('rebuilds the saved model script without resending its code', async () => {
    const code = 'root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));'
    const signal = new AbortController().signal
    vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode(code))
    await expect(browserSceneRequest({ type: 'buildModel', name: 'Chair', script: 'models/src/chair.js' }, signal)).rejects.toThrow('built')
    expect(buildCodeModel).toHaveBeenLastCalledWith(code, 'Chair', signal)
    await expect(browserSceneRequest({ type: 'buildModel', name: 'Chair', code, script: 'models/src/chair.js' }, signal)).rejects.toThrow('not both')
    for (const script of ['src/index.ts', 'models/src/../chair.js', 'models/chair.js']) {
      await expect(browserSceneRequest({ type: 'buildModel', name: 'Chair', script }, signal)).rejects.toThrow('saved model script')
    }
  })

  it('keeps the source path and reports exported clips rather than worker claims when rebuilding', async () => {
    vi.mocked(buildCodeModel).mockResolvedValueOnce({ bytes: new Uint8Array(8), clips: ['Phantom'], library: [], warnings: [] })
    vi.mocked(inspectModel).mockReturnValueOnce({ triangles: 100, materials: [], textures: 0, largestImage: 0, sharedImages: [], externalResources: [], textureProblems: [], animations: ['Rest'] } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
    onTestFinished(() => { vi.mocked(dataLayerSaveFileBytes).mockClear() })
    const script = 'models/src/oak-chair.js'
    vi.mocked(dataLayerReadFileBytes)
      .mockResolvedValueOnce(new TextEncoder().encode('root.clear()'))
      .mockResolvedValueOnce(new TextEncoder().encode('models/src/\n'))
    vi.mocked(dataLayerSaveFileBytes).mockClear()
    const result = await browserSceneRequest({ type: 'buildModel', into: '512', name: 'Chair 1', script }, new AbortController().signal)
    expect(result).toMatchObject({ id: '512', script, clips: ['Rest'] })
    expect(vi.mocked(dataLayerSaveFileBytes).mock.calls.map(([path]) => path).filter((path) => path.startsWith('models/src/'))).toEqual([])
  })

  it('finds library sounds by words and kind, and refuses a kind it does not have', async () => {
    const steps = await browserSceneRequest({ type: 'findSounds', query: 'footstep snow', kind: 'effect' }, new AbortController().signal) as { sounds: Array<{ name: string; kind: string }>; total: number }
    expect(steps.sounds[0]?.name).toBe('step-snow')
    expect(steps.sounds.every((s) => s.kind === 'effect')).toBe(true)
    const music = await browserSceneRequest({ type: 'findSounds', kind: 'music' }, new AbortController().signal) as { sounds: unknown[]; total: number }
    expect(music.sounds.length).toBe(music.total)
    await expect(browserSceneRequest({ type: 'findSounds', query: 'x', kind: 'songs' }, new AbortController().signal)).rejects.toThrow('effect, voice, ambience, music')
  })

  it('adds a library sound to its own folder once, never over an unreadable project, and points to findSounds when asked for one it lacks', async () => {
    const mp3 = new Uint8Array([0xff, 0xfb])
    vi.mocked(soundBytes).mockResolvedValue(mp3)
    const path = 'assets/audio/library/fire-loop.mp3'
    vi.mocked(dataLayerListFiles).mockResolvedValueOnce(['assets/audio/fire-loop.mp3']).mockResolvedValueOnce([path]).mockRejectedValueOnce(new Error('offline'))
    const added = await browserSceneRequest({ type: 'addSound', name: 'fire-loop' }, new AbortController().signal)
    expect(added).toMatchObject({ path, loop: true, durationSeconds: expect.any(Number) })
    expect(await browserSceneRequest({ type: 'addSound', name: 'fire-loop' }, new AbortController().signal)).toEqual(added)
    await expect(browserSceneRequest({ type: 'addSound', name: 'fire-loop' }, new AbortController().signal)).rejects.toThrow('offline')
    expect(dataLayerSaveFileBytes).toHaveBeenCalledTimes(1)
    expect(dataLayerSaveFileBytes).toHaveBeenCalledWith(path, mp3)
    await expect(browserSceneRequest({ type: 'addSound', name: 'banjo' }, new AbortController().signal)).rejects.toThrow('findSounds lists them')
  })

  it('says when the running scene cannot play a sound yet, instead of waiting for it', async () => {
    vi.mocked(dataLayerListFiles).mockResolvedValueOnce(['assets/audio/library/coin.mp3'])
    vi.mocked(ensureContentMapped).mockResolvedValueOnce(false)
    await expect(browserSceneRequest({ type: 'addSound', name: 'coin' }, new AbortController().signal))
      .resolves.toMatchObject({ path: 'assets/audio/library/coin.mp3', mapped: false, note: expect.stringContaining('next build') })
  })

  it('places a catalog model that takes the scene past its texture limit, and says so, counting a file the scene has once', async () => {
    vi.mocked(modelById).mockReturnValueOnce(asset({ name: 'Stone 03', category: 'nature', tags: [] }))
    vi.mocked(importCatalogFile).mockResolvedValueOnce('models/catalog/stone-03.glb')
    vi.mocked(inspectModel).mockReturnValueOnce({ materials: ['Stone'], textures: 3, sharedImages: ['materials/T_Rock_D.jpg'] } as unknown as ReturnType<typeof inspectModel>)
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 9, limit: 10, shared: new Set(['models/catalog/materials/T_Rock_D.jpg']) })
    const placed = await browserSceneRequest({ type: 'placeModel', id: 'Stone 03', into: '512' }, new AbortController().signal)
    expect(placed).toMatchObject({ model: 'models/catalog/stone-03.glb', textures: 3, materials: 1, sceneTexturesLeft: -1, warning: expect.stringContaining('11 of its 10 textures') })
  })

  it('places a requested height from the file bounds, including its offset pivot, without trusting catalog size', async () => {
    state.snapshot['512'] = { Transform: { position: { x: 16, y: 0, z: 16 }, rotation: { x: 0, y: 0, z: 0, w: 1 } } }
    vi.mocked(modelById).mockReturnValueOnce(asset({ name: 'Tree', category: 'nature', tags: [], height: 300 }))
    vi.mocked(importCatalogFile).mockResolvedValueOnce('models/tree.glb')
    vi.mocked(inspectModel).mockReturnValueOnce({
      bytes: 1024, bounds: { min: { x: 10, y: 30, z: -20 }, max: { x: 14, y: 40, z: -16 }, size: { x: 4, y: 10, z: 4 } },
      coordinates: 'SDK local metres', triangles: 12, primitives: 1, materials: ['Bark'], textures: 0, largestImage: 0,
      textureProblems: [], sharedImages: [], animations: [], colliderNodes: [], externalResources: [], warnings: []
    })
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 0, limit: 10, shared: new Set() })
    const placed = await browserSceneRequest({ type: 'placeModel', id: 'Tree', into: '512', height: 5 }, new AbortController().signal)
    expect(placed).toMatchObject({ model: 'models/tree.glb', size: { x: 4, y: 10, z: 4 }, triangles: 12, kb: 1 })
    expect(JSON.parse(String((setValue.mock.calls as unknown[][]).at(-1)?.[3]))).toMatchObject({
      position: { x: 10, y: -15, z: 25 }, scale: { x: 0.5, y: 0.5, z: 0.5 }
    })
    await expect(browserSceneRequest({ type: 'placeModel', id: 'Tree', height: 5, scale: { x: 1, y: 1, z: 1 } }, new AbortController().signal)).rejects.toThrow('height or scale')
  })

  it('makes a scene entity a prefab a spawner can point at, kept out of the build and of the creator\'s library', async () => {
    const made = await browserSceneRequest({ type: 'createPrefab', from: '512' }, new AbortController().signal)
    expect(made).toEqual({ entity: '512', prefab: 'p-bot', folder: 'custom/bot', name: 'Box' })
    expect(createPrefabFrom).toHaveBeenCalledWith(['512'], 'Box', { spawnedOnly: true, library: false })
    expect(flushPendingSave).toHaveBeenCalled()
    await browserSceneRequest({ type: 'createPrefab', from: '512', name: 'Bot', spawnedOnly: false }, new AbortController().signal)
    expect(createPrefabFrom).toHaveBeenLastCalledWith(['512'], 'Bot', { spawnedOnly: false, library: false })
    expect(uiSetSpawnedOnly).toHaveBeenLastCalledWith('512', false)
  })

  it('answers the prefab an entity already is instead of making a second one', async () => {
    state.snapshot['513'] = { 'inspector::CustomAsset': { assetId: 'p-zombie' } }
    vi.mocked(createPrefabFrom).mockClear()
    const made = await browserSceneRequest({ type: 'createPrefab', from: '513' }, new AbortController().signal)
    expect(made).toEqual({ entity: '513', prefab: 'p-zombie', folder: 'custom/zombie', name: 'Zombie', reused: true })
    expect(createPrefabFrom).not.toHaveBeenCalled()
    // an instance placed into the game still moves to "When spawned"
    expect(uiSetSpawnedOnly).toHaveBeenLastCalledWith('513', true)
    delete state.snapshot['513']
  })
})

describe('a batch that creates a run of placed entities', () => {
  const box = (name: string, x: number, extra: Record<string, unknown> = {}) => ({
    type: 'createEntity', name, components: { Transform: { position: { x, y: 0.5, z: 4 }, scale: { x: 2, y: 1, z: 1 } }, MeshRenderer: { mesh: { box: {} } }, ...extra }
  })

  it('creates them in one pass with whole Transforms, and sends the one that failed the single way', async () => {
    vi.mocked(uiAddEntities).mockReset().mockImplementation(async (specs) => specs.map((spec, i) => {
      if (spec.name === 'Lost') return null
      const id = String(900 + i)
      // the engine dropped this one's Material
      state.snapshot[id] = Object.fromEntries(Object.entries(spec.components).filter(([name]) => !(spec.name === 'Stove' && name === 'Material')))
      return id
    }))
    vi.mocked(uiAddEntity).mockReset().mockImplementation(async () => {
      state.snapshot['950'] = { Transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
      state.activeEntity = '950'
    })
    const result = await browserSceneRequest({ type: 'batch', requests: [
      box('Counter', 2), box('Stove', 4, { Material: { material: { pbr: { roughness: 1 } } } }), box('Lost', 6), { type: 'outline' }
    ] }, new AbortController().signal) as { ok: number; failed: unknown[]; results: Array<{ ok: boolean; result?: { id: string; failed?: string[] } }> }

    expect(uiAddEntities).toHaveBeenCalledTimes(1)
    const specs = vi.mocked(uiAddEntities).mock.calls[0][0]
    expect(specs.map((spec) => spec.name)).toEqual(['Counter', 'Stove', 'Lost'])
    expect(specs[0].components.Transform).toEqual({ position: { x: 2, y: 0.5, z: 4 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 2, y: 1, z: 1 }, parent: 0 })
    expect(uiAddEntity).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(result)).toContain('Material: The editor could not apply that component.')
    expect(JSON.stringify(result)).toContain('"950"')
  })

  // a recorded run: two walls made in the running scene were answered ok, and were gone after the stop that followed
  it('refuses the run while the scene plays instead of creating it in the instance a stop throws away', async () => {
    vi.mocked(uiAddEntities).mockReset().mockImplementation(async (specs) => specs.map((_, i) => String(970 + i)))
    state.frozen = false
    onTestFinished(() => { state.frozen = true })
    const result = await browserSceneRequest({ type: 'batch', requests: [box('West Wall', 2), box('East Wall', 4)] }, new AbortController().signal)
    expect(result).toEqual({ results: [{ ok: false, error: expect.stringContaining('The scene is playing.') }, { ok: false, error: 'As request 1.' }] })
    expect(uiAddEntities).not.toHaveBeenCalled()
  })

  it('answers a batch cancelled while a play-test stop is still restarting the scene at once, with what ran and none of the run', async () => {
    vi.mocked(uiAddEntities).mockReset().mockImplementation(async (specs) => specs.map((_, i) => String(980 + i)))
    state.snapshot['512'] = { Transform: { position: { x: 1, y: 0, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    let restarted = (): void => {}
    let stop: Promise<void> | null = null
    // the stop begins once the move before the run has been applied
    const west = { ...box('West Wall', 2), get name() { stop ??= playChange(() => new Promise<void>((resolve) => { restarted = resolve })); return 'West Wall' } }
    const cancelled = new AbortController()
    const batch = browserSceneRequest({ type: 'batch', requests: [{ type: 'move', to: '512', by: { y: 1 } }, west, box('East Wall', 4)] }, cancelled.signal)
    const answered = vi.fn()
    batch.then(answered, answered)
    await vi.waitFor(() => expect(stop).not.toBeNull())
    cancelled.abort(new Error('the deadline passed'))
    await vi.waitFor(() => expect(answered).toHaveBeenCalled()).finally(() => restarted())
    await stop
    expect(await batch).toMatchObject({ results: [{ ok: true }], cutShort: expect.stringContaining('Stopped after 1 of 3 requests') })
    expect(uiAddEntities).not.toHaveBeenCalled()
  })

  it('leaves an entity with a parent, or with no position, to the single way', async () => {
    vi.mocked(uiAddEntities).mockReset()
    vi.mocked(uiAddEntity).mockReset().mockImplementation(async () => {
      const id = String(960 + vi.mocked(uiAddEntity).mock.calls.length)
      state.snapshot[id] = { Transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
      state.activeEntity = id
    })
    await browserSceneRequest({ type: 'batch', requests: [
      { ...box('Lid', 2), parent: '512' }, { type: 'createEntity', name: 'Loose' }, box('Alone', 3)
    ] }, new AbortController().signal)

    expect(uiAddEntities).not.toHaveBeenCalled()
    expect(uiAddEntity).toHaveBeenCalledTimes(3)
  })
})

describe('a batch that adds several sounds', () => {
  it('starts them together and answers in the order asked', async () => {
    vi.mocked(dataLayerListFiles).mockResolvedValue([])
    const waiting: Array<() => void> = []
    vi.mocked(soundBytes).mockReset().mockImplementation(() => new Promise((resolve) => {
      waiting.push(() => resolve(new Uint8Array(1)))
    }))
    const answer = browserSceneRequest({ type: 'batch', requests: [{ type: 'addSound', name: 'coin' }, { type: 'addSound', name: 'win' }, { type: 'addSound', name: 'jump' }] }, new AbortController().signal)
    await vi.waitFor(() => expect(waiting).toHaveLength(3))
    for (const release of waiting.reverse()) release()

    expect(JSON.stringify(await answer)).toMatch(/coin.*win.*jump/)
  })
})

describe('a batch that adds several icons', () => {
  // ten icons of one block, so they wait on one read and go on in step; the store saves the PNGs one by one and gives
  // each listing's answer to the newest listing waiting
  async function iconStore(saved: () => void = () => {}): Promise<{ ids: string[]; folder: Map<string, unknown> }> {
    const pack = readFileSync(new URL('../icon-library/icons.pack', import.meta.url))
    vi.mocked(iconIndexBytes).mockResolvedValue(new Uint8Array(readFileSync(new URL('../icon-library/icons.index.json', import.meta.url))))
    vi.mocked(iconBlockBytes).mockImplementation(async (offset, length) => new Uint8Array(pack.subarray(offset, offset + length)))
    const ids = (await loadIconIndex()).icons.filter(([, block]) => block === 0).slice(0, 10).map(([id]) => id)
    // promise turns, not milliseconds: the steps interleave the same way on any machine
    const turns = async (n: number): Promise<void> => {
      for (let i = 0; i < n; i++) await Promise.resolve()
    }
    const folder = new Map<string, unknown>()
    const waiting: Array<() => void> = []
    vi.mocked(dataLayerListFiles).mockImplementation(async () => {
      const files = [...folder.keys()]
      const answered = new Promise<void>((resolve) => { waiting.push(resolve) })
      void turns(400).then(() => waiting.pop()?.())
      await answered
      return files
    })
    let saves = 0
    vi.mocked(dataLayerSaveFileBytes).mockImplementation(async (file, bytes) => {
      await turns(30 * saves++)
      folder.set(file, bytes)
      saved()
    })
    vi.mocked(dataLayerSaveFile).mockImplementation(async (file, text) => { folder.set(file, text) })
    onTestFinished(() => {
      for (const mock of [iconIndexBytes, iconBlockBytes, dataLayerListFiles, dataLayerSaveFileBytes, dataLayerSaveFile]) vi.mocked(mock).mockReset()
    })
    return { ids, folder }
  }
  const credited = (folder: Map<string, unknown>, ids: string[]): string[] =>
    ids.filter((id) => String(folder.get('assets/images/icons/CREDITS.md')).includes(`\`${iconFileName(id)}\``))

  it('answers in the order asked and credits every one in CREDITS.md, though the store answers the newest listing first', async () => {
    const { ids, folder } = await iconStore()
    const answer = await browserSceneRequest({ type: 'batch', requests: ids.map((id) => ({ type: 'addIcon', id })) }, new AbortController().signal) as { results: Array<{ result: { path: string } }> }

    expect(answer.results.map(({ result }) => result.path)).toEqual(ids.map(iconPath))
    expect(credited(folder, ids)).toEqual(ids)
  })

  it('credits every icon it saved when the batch is stopped as the first one lands', async () => {
    const stop = new AbortController()
    const { ids, folder } = await iconStore(() => stop.abort())
    await browserSceneRequest({ type: 'batch', requests: ids.map((id) => ({ type: 'addIcon', id })) }, stop.signal).catch(() => undefined)

    await vi.waitFor(() => {
      const saved = ids.filter((id) => folder.has(iconPath(id)))
      expect(saved.length).toBeGreaterThan(0)
      expect(credited(folder, ids)).toEqual(saved)
    })
  })
})

describe('a batch that edits many entities', () => {
  it('answers a forest of placements and moves briefly, saying what they share once', async () => {
    let next = 700
    vi.mocked(uiAddEntity).mockImplementation(async () => {
      const id = String(next++)
      state.snapshot[id] = { Transform: { position: { x: 8, y: 0, z: 8 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
      state.activeEntity = id
    })
    vi.mocked(loadModelCatalog).mockResolvedValue(catalog)
    vi.mocked(modelById).mockReturnValue(asset({ name: 'Pine Tree 02', category: 'nature', subcategory: 'tree', tags: ['tree'], width: 2.14, height: 6.42, depth: 2.31 }))
    vi.mocked(importCatalogFile).mockResolvedValue('models/catalog/pine-tree-02.glb')
    vi.mocked(inspectModel).mockReturnValue({ materials: ['Bark', 'Leaves'], textures: 2, sharedImages: [], triangles: 320, bytes: 2048 } as unknown as ReturnType<typeof inspectModel>)
    // the first tree leaves more of the texture limit than the rest
    vi.mocked(sceneTextures).mockResolvedValueOnce({ used: 10, limit: 40, shared: new Set() }).mockResolvedValue({ used: 12, limit: 40, shared: new Set() })
    for (let i = 0; i < 10; i++) state.snapshot[String(600 + i)] = { Transform: { position: { x: i * 1.1, y: 0.3, z: 4.7 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 } }
    const requests = [
      ...Array.from({ length: 40 }, (_, i) => ({
        type: 'placeModel', id: 'Pine Tree 02', name: `Pine ${i + 1}`, position: { x: 2 + (i % 8) * 1.7, y: 0, z: 2 + Math.floor(i / 8) * 2.9 },
        rotation: { x: 0, y: Math.sin(i), z: 0, w: Math.cos(i) }, scale: { x: 1, y: 0.8 + (i % 5) * 0.1, z: 1 }
      })),
      ...Array.from({ length: 10 }, (_, i) => ({ type: 'move', to: String(600 + i), by: { x: 0.1, y: 0, z: -0.3 } }))
    ]
    const answer = await browserSceneRequest({ type: 'batch', requests }, new AbortController().signal) as { results: unknown[]; same: unknown }
    // 7,141 chars when every result repeated the model, its size and its texture cost; a move keeps the position it
    // ended at, since it was sent as an offset
    expect(JSON.stringify(answer).length).toBeLessThan(2600)
    expect(answer.results).toHaveLength(50)
    expect(answer.same).toEqual({ placeModel: { model: 'models/catalog/pine-tree-02.glb', size: { x: 2.1, y: 6.4, z: 2.3 }, bounds: null, textures: 2, materials: 2, triangles: 320, kb: 2, sceneTexturesLeft: 26 } })
    expect(answer.results[0]).toEqual({ ok: true, result: { id: '700', sceneTexturesLeft: 28 } })
    expect(answer.results[1]).toEqual({ ok: true, result: { id: '701' } })
    expect(answer.results[45]).toMatchObject({ ok: true, result: { id: '605', position: { z: 4.4 } } })
    vi.mocked(sceneTextures).mockReset()
  })
})
