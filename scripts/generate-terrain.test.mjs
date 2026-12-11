// The landscape prefabs are generated files: these check the committed ones are what the
// generator makes today, and that each stays inside what a 2×2 scene can carry and keeps
// its middle flat for the game.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { PNG } from 'pngjs'
import {
  BIOMES, GROUND_MATERIAL, ISLAND, ISLAND_TOP, OCEAN_SLUG, PREFABS, REEF_DEPTH, REEF_LENGTH, REEF_VARIANTS, SEA_LEVEL,
  islandModel, landscapeModel, oceanThumbnail, prefabComposite, prefabData, reefModel, seaPlane, thumbnail
} from './generate-terrain.mjs'
import * as sea from '../packages/kit/prefabs/landscape-ocean/scripts/pure/sea'

const { driftMin, reefPieces, seaTiles } = sea

function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(dv.getUint32(0, true)).toBe(0x46546c67)
  const jsonLength = dv.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)).trim())
}

// the binary chunk's bytes for a buffer view
function viewBytes(bytes, gltf, index) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const bin = 20 + dv.getUint32(12, true) + 8
  const view = gltf.bufferViews[index]
  return bytes.subarray(bin + view.byteOffset, bin + view.byteOffset + view.byteLength)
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

  // the mobile explorer re-compresses every glTF image to ETC2, which keeps a 4×4 block of one colour flat
  it('reads each piece\'s colour from the middle of a 4×4 palette block of that one opaque colour', () => {
    const palette = PNG.sync.read(Buffer.from(viewBytes(model.glb, gltf, gltf.images[0].bufferView)))
    const texel = (x, y) => Array.from(palette.data.subarray((y * palette.width + x) * 4, (y * palette.width + x) * 4 + 4))
    for (let by = 0; by < palette.height; by += 4) {
      for (let bx = 0; bx < palette.width; bx += 4) {
        const first = texel(bx, by)
        expect(first[3]).toBe(255)
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(texel(bx + x, by + y)).toEqual(first)
      }
    }
    for (const mesh of model.meshes.filter((m) => m.material !== undefined && m.material !== GROUND_MATERIAL)) {
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => [mesh.uvs[mesh.indices[t + k] * 2], mesh.uvs[mesh.indices[t + k] * 2 + 1]])
        // one uv per triangle: no blending with a neighbour's texel, and mip 0
        expect(b).toEqual(a)
        expect(c).toEqual(a)
        for (const [value, side] of [[a[0], palette.width], [a[1], palette.height]]) expect((value * side - 2) % 4).toBeCloseTo(0, 4)
      }
    }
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
    // the Ocean is a landscape too, written by hand rather than generated
    expect(named).toEqual([...BIOMES.map((b) => b.slug), OCEAN_SLUG].sort())
  })
})


// The explorer draws its ground at height 0 and hides what is under it, so the sea stands on it: the
// Ocean's surface and the Island's top are above 0, and both scripts agree with the generator on them.
describe('the Ocean and its Islands', () => {
  const read = (...parts) => fs.readFileSync(path.join(PREFABS, ...parts))
  const island = islandModel()

  it('are committed exactly as the generator makes them (run node scripts/generate-terrain.mjs)', () => {
    expect(Buffer.compare(read(OCEAN_SLUG, 'water/sea_plane.glb'), Buffer.from(seaPlane()))).toBe(0)
    expect(Buffer.compare(read(OCEAN_SLUG, 'thumbnail.png'), oceanThumbnail(island))).toBe(0)
    expect(Buffer.compare(read(ISLAND.slug, 'island.glb'), Buffer.from(island.glb))).toBe(0)
    expect(Buffer.compare(read(ISLAND.slug, 'water/wave.glb'), Buffer.from(island.wave))).toBe(0)
    expect(Buffer.compare(read(ISLAND.slug, 'thumbnail.png'), thumbnail(island, 16))).toBe(0)
  })

  it('stand on the explorer\'s ground: a flat top above the water, a shore that goes under it', () => {
    expect(SEA_LEVEL).toBeGreaterThan(0)
    for (const [x, z] of [[0, 0], [3.5, 0], [0, -3.5], [2.5, 2.5]]) expect(island.field(x, z)).toBeCloseTo(ISLAND_TOP, 5)
    expect(ISLAND_TOP).toBeGreaterThan(SEA_LEVEL)
    for (const [x, z] of [[7.9, 0], [0, 7.9], [-7.5, -7.5]]) expect(island.field(x, z)).toBeLessThan(SEA_LEVEL)
    const gltf = readGlb(island.glb)
    expect(gltf.nodes.at(-1).name).toBe('ground_collider')
    for (const mesh of gltf.meshes) expect(mesh.primitives[0].attributes.COLOR_0, mesh.name).toBeUndefined()
    expect(island.triangles + island.colliderTriangles).toBeLessThanOrEqual(TRIANGLE_BUDGET / 2)
  })

  it('share one sea level and one widest foam scale with the scripts', () => {
    const ocean = read(OCEAN_SLUG, 'scripts/ocean.ts').toString()
    const foam = read(ISLAND.slug, 'scripts/island.ts').toString()
    expect(ocean).toContain(`const SEA_LEVEL = ${SEA_LEVEL}`)
    expect(foam).toContain(`const SEA_LEVEL = ${SEA_LEVEL}`)
    expect(foam).toContain('const WAVE_SHORE_SCALE = 1.01')
    // the foam stays above the surface at the top of its bob
    const bob = Number(/const BOB_M = ([\d.]+)/.exec(ocean)[1]), lift = Number(/const FOAM_LIFT_M = ([\d.]+)/.exec(foam)[1])
    expect(lift).toBeGreaterThan(bob)
  })

  it('ship every file their scripts load', () => {
    expect(fs.existsSync(path.join(PREFABS, OCEAN_SLUG, 'water/water.png'))).toBe(true)
    expect(fs.existsSync(path.join(PREFABS, OCEAN_SLUG, 'water/PoolBake_normal.png'))).toBe(true)
    expect(fs.existsSync(path.join(PREFABS, ISLAND.slug, 'water/wave_island_rim.png'))).toBe(true)
  })
})

describe('the Ocean\'s water', () => {
  it('covers every parcel of the scene, from its base parcel', () => {
    const sea = seaTiles(JSON.stringify({ scene: { base: '10,-3', parcels: ['10,-3', '11,-3', '12,-3', '10,-2', '11,-2', '12,-2'] } }))
    expect(sea.tiles).toHaveLength(6)
    expect(sea.tiles[0]).toEqual({ x: 8, z: 8 })
    expect(sea.tiles.at(-1)).toEqual({ x: 40, z: 24 })
    expect(sea.centre).toEqual({ x: 24, z: 16 })
    expect(sea.span).toBe(48)
  })

  it('fills a 2×2 scene when scene.json cannot be read', () => {
    expect(seaTiles('not json').tiles).toEqual([{ x: 8, z: 8 }, { x: 24, z: 8 }, { x: 8, z: 24 }, { x: 24, z: 24 }])
  })

  it('never drifts far enough to open a wide gap at the scene\'s edge', () => {
    for (const span of [32, 64, 160]) expect(span * (1 - driftMin(span)) / 2).toBeLessThanOrEqual(0.96)
  })
})

describe('the Ocean\'s reef', () => {
  const read = (...parts) => fs.readFileSync(path.join(PREFABS, ...parts))
  it('ships the pieces the generator makes, each inside its parcel side and light enough to line a big scene', () => {
    expect(sea.REEF_DEPTH).toBe(REEF_DEPTH)
    expect(sea.REEF_VARIANTS).toBe(REEF_VARIANTS)
    for (let v = 0; v < REEF_VARIANTS; v++) {
      const reef = reefModel(v)
      expect(Buffer.compare(read(OCEAN_SLUG, `reef/reef_${v + 1}.glb`), Buffer.from(reef.glb))).toBe(0)
      const visible = reef.meshes.find((m) => m.material !== undefined)
      for (let i = 0; i < visible.positions.length; i += 3) {
        expect(Math.abs(visible.positions[i])).toBeLessThanOrEqual(REEF_LENGTH / 2 + 1e-4)
        expect(visible.positions[i + 2]).toBeLessThanOrEqual(REEF_DEPTH + 1e-4)
        expect(visible.positions[i + 1]).toBeGreaterThanOrEqual(0)
      }
      expect(reef.height).toBeGreaterThan(8)
      expect(reef.triangles).toBeLessThanOrEqual(800)
      expect(readGlb(reef.glb).nodes.at(-1).name).toBe('reef_collider')
    }
  })

  it('lines the outline of the scene, its backs to the edge', () => {
    const square = reefPieces(JSON.stringify({ scene: { base: '0,0', parcels: ['0,0', '1,0', '0,1', '1,1'] } }))
    expect(square).toHaveLength(8)
    for (const piece of square) {
      const yaw = (piece.yaw * Math.PI) / 180
      const back = { x: piece.x + Math.sin(yaw) * REEF_DEPTH, z: piece.z + Math.cos(yaw) * REEF_DEPTH }
      expect(Math.min(back.x, back.z, 32 - back.x, 32 - back.z)).toBeCloseTo(0.2, 5)
    }
    const six = Array.from({ length: 36 }, (_, i) => `${i % 6},${Math.floor(i / 6)}`)
    expect(reefPieces(JSON.stringify({ scene: { base: '0,0', parcels: six } }))).toHaveLength(24)
    // an L: the inner corner is an edge too, the shared sides are not
    expect(reefPieces(JSON.stringify({ scene: { base: '0,0', parcels: ['0,0', '1,0', '0,1'] } }))).toHaveLength(8)
  })
})
