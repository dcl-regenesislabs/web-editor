import { beforeEach, describe, expect, it, vi } from 'vitest'

const { files, tick } = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), tick: { n: 0 } }))
vi.mock('./engine/datalayer', () => ({
  dataLayerReadFileBytes: async (path: string) => {
    const bytes = files.get(path)
    if (bytes === undefined) throw new Error('no such file')
    return bytes
  },
  dataLayerRealm: () => 'project',
  dataLayerPathTick: () => tick.n
}))
import { state } from '@scene/state'
import { sceneBudget, sceneModels, sceneTextures, setPublishedSize } from './scene-budget'
import { sceneBudgetCheck } from './features/editor/scene-check-budget'
import { context } from './features/editor/scene-check-fixtures'

const model = (count: number, extra: Record<string, unknown> = {}): Uint8Array => new TextEncoder().encode(JSON.stringify({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [0, 0, 0], max: [1, 1, 1], count }], ...extra
}))
const texture = (src: string) => ({ tex: { texture: { src } } })

describe('scene budget over the project files', () => {
  beforeEach(() => {
    files.clear()
    tick.n++
    state.snapshot = { '512': { GltfContainer: { src: 'models/tree.glb' } }, '513': { GltfContainer: { src: 'models/broken.glb' } } }
  })

  it('reports a model it cannot read as missing instead of failing, and counts it once it is fixed', async () => {
    files.set('models/tree.glb', model(30))
    files.set('models/broken.glb', new TextEncoder().encode('not a model'))
    expect((await sceneBudget()).used.triangles).toBe(10)
    expect((await sceneModels()).find((m) => m.src === 'models/broken.glb')?.warnings[0]).toMatch(/missing or not a readable model/)
    files.set('models/broken.glb', model(60))
    tick.n++
    expect((await sceneBudget()).used.triangles).toBe(30)
  })

  it('counts a replaced file again after a write', async () => {
    files.set('models/tree.glb', model(30))
    files.set('models/broken.glb', model(3))
    expect((await sceneBudget()).used.triangles).toBe(11)
    files.set('models/tree.glb', model(300))
    tick.n++
    expect((await sceneBudget()).used.triangles).toBe(101)
  })

  it('recommends model reuse when identical materials in separate exports exceed the budget', async () => {
    const bytes = model(30, { materials: [{ name: 'teal', pbrMetallicRoughness: { baseColorFactor: [0, 0.5, 0.5, 1] } }] })
    state.snapshot = Object.fromEntries(Array.from({ length: 21 }, (_, i) => {
      const src = `models/radio-${i}.gltf`
      files.set(src, bytes)
      return [String(512 + i), { GltfContainer: { src } }]
    }))
    const separate = await sceneBudget()
    expect(separate.used.materials).toBe(21)
    const warning = sceneBudgetCheck(context({ budget: separate }))[0]
    expect(warning.detail).toMatch(/reuse existing model files/i)
    expect(warning.detail).not.toMatch(/same MeshStandardMaterial|phones stutter/)

    state.snapshot = Object.fromEntries(Object.keys(state.snapshot).map(id => [id, { GltfContainer: { src: 'models/radio-0.gltf' } }]))
    const reused = await sceneBudget()
    expect(reused.used.materials).toBe(1)
    expect(reused.used.triangles).toBe(separate.used.triangles)
    expect(reused.used.bodies).toBe(separate.used.bodies)
    expect(reused.over).not.toContain('materials')
  })

  it('counts a Material\'s image files with the models\' shared ones, each file once, and no video texture', async () => {
    files.set('models/tree.glb', model(3, { images: [{ uri: 'materials/T_Bark_D.jpg' }] }))
    state.snapshot = {
      '512': { GltfContainer: { src: 'models/tree.glb' } },
      '513': { Material: { material: { pbr: { texture: texture('models/materials/T_Bark_D.jpg'), bumpTexture: texture('assets/images/bump.png') } } } },
      '514': { Material: { material: { unlit: { texture: texture('assets/images/bump.png'), alphaTexture: { tex: { videoTexture: { videoPlayerEntity: 512 } } } } } } }
    }
    expect((await sceneBudget()).used.textures).toBe(2)
    expect((await sceneTextures()).used).toBe(2)
  })

  it('holds the files the host counts for a deployment to 200 a parcel', async () => {
    setPublishedSize(async () => ({ bytes: 0, files: 201 }))
    const budget = await sceneBudget()
    setPublishedSize(null)
    expect([budget.used.files, budget.limits.files, budget.over]).toEqual([201, 200, ['files']])
  })
})
