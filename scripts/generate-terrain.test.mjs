// The landscape prefabs are generated files: these check the committed ones are what the
// generator makes today, and that each stays inside what a 2×2 scene can carry and keeps
// its middle flat for the game.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { BIOMES, PREFABS, landscapeModel, prefabComposite, prefabData, thumbnail } from './generate-terrain.mjs'

function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(dv.getUint32(0, true)).toBe(0x46546c67)
  const jsonLength = dv.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)).trim())
}

// a 2×2 scene allows 40,000 triangles; the landscape may take a quarter of them
const TRIANGLE_BUDGET = 10_000

describe.each(BIOMES)('$slug', (biome) => {
  const dir = path.join(PREFABS, biome.slug)
  const model = landscapeModel(biome)
  const gltf = readGlb(model.glb)

  it('is committed exactly as the generator makes it (run node scripts/generate-terrain.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(path.join(dir, 'landscape.glb')), Buffer.from(model.glb))).toBe(0)
    expect(Buffer.compare(fs.readFileSync(path.join(dir, 'thumbnail.png')), thumbnail(model))).toBe(0)
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'))).toEqual(prefabData(biome))
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'composite.json'), 'utf8'))).toEqual(prefabComposite(biome))
  })

  it('fills the 32 m square without dipping below the ground, inside the triangle budget', () => {
    const ground = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION]
    expect([ground.min[0], ground.max[0], ground.min[2], ground.max[2]]).toEqual([-16, 16, -16, 16])
    expect(ground.min[1]).toBeGreaterThanOrEqual(0)
    // every piece stays inside the scene, branches and roofs too: past its edge is out of bounds
    for (const mesh of gltf.meshes) {
      const bounds = gltf.accessors[mesh.primitives[0].attributes.POSITION]
      for (const axis of [0, 2]) expect(Math.max(Math.abs(bounds.min[axis]), Math.abs(bounds.max[axis])), mesh.name).toBeLessThanOrEqual(16)
    }
    expect(model.triangles + model.colliderTriangles).toBeLessThanOrEqual(TRIANGLE_BUDGET)
  })

  // the mobile explorer turns vertex colours off on every glTF, so a colour carried only there draws white
  it('is walked on through an invisible collider, and coloured by textures rather than vertex colours', () => {
    const names = gltf.nodes.map((node) => node.name)
    expect(names[0]).toBe('ground')
    expect(names.at(-1)).toBe('ground_collider')
    expect(gltf.meshes.at(-1).primitives[0].material).toBeUndefined()
    for (const mesh of gltf.meshes) expect(mesh.primitives[0].attributes.COLOR_0, mesh.name).toBeUndefined()
    expect(gltf.images).toHaveLength(2)
    for (const mesh of gltf.meshes.slice(0, -1)) {
      expect(mesh.primitives[0].attributes.TEXCOORD_0, mesh.name).toBeDefined()
      expect(gltf.materials[mesh.primitives[0].material].pbrMetallicRoughness.baseColorTexture, mesh.name).toBeDefined()
    }
    const container = prefabComposite(biome).components.find((c) => c.name === 'core::GltfContainer').data[0].json
    expect(container).toMatchObject({ visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 3 })
  })

  // the game is built on the middle: a 20 m square at height 0
  it('keeps the middle flat at ground level, and the ground rises along the edges', () => {
    for (const [x, z] of [[0, 0], [9.9, 9.9], [-9.9, 4], [3, -9.9]]) expect(model.field(x, z)).toBe(0)
    if (biome.shape === 'flat') return
    // a beach rises behind the sand and falls into the sea at the very edge
    const at = biome.shape === 'beach' ? 12.5 : 15.5
    expect(model.field(at, 0)).toBeGreaterThan(0.5)
    expect(model.field(-at, -at)).toBeGreaterThan(0.5)
  })
})

// the core prompt tells the assistant which landscape fits which setting; it must name exactly these
describe('the assistant prompt', () => {
  it('routes every setting to a landscape that exists, and to no other', () => {
    const prompt = fs.readFileSync(path.join(PREFABS, '../../contract/src/assistant-prompt.ts'), 'utf8')
    const named = [...new Set([...prompt.matchAll(/"(landscape-[a-z]+)"/g)].map((m) => m[1]))].sort()
    expect(named).toEqual(BIOMES.map((b) => b.slug).sort())
  })
})
