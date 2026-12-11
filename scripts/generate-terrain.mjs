// Builds the built-in landscape prefabs: a scene's surroundings (hills, dunes, cliffs or a
// skyline along every edge, with trees, rocks or buildings on them) and a flat middle for
// the game. The assistant places one on a game's first build, picked by the game's
// setting, so a game opens in a place instead of on a bare parcel with an empty horizon.
//
// A scene script cannot build a mesh, so each landscape is made here once and shipped as a
// .glb: the ground from seeded noise, low-poly pieces placed along the edge, water or
// glowing parts where the biome has them, and a coarse invisible "_collider" mesh to walk on.
//
// The colours are textures, not vertex colours: the Godot explorer (mobile) turns vertex
// colours off on every glTF, as the Unity one did, and the landscapes drew white there.
// The ground is a regular grid, so its colours are a texture seen from above with one texel
// per vertex: linear filtering draws the same gradient vertex colours did. Everything else
// takes one colour per triangle from a small palette; all three corners of a triangle sample
// the same texel, so no mip level blends in a neighbour's colour.
//
//   node scripts/generate-terrain.mjs          writes packages/kit/prefabs/landscape-*/
//
// The output is deterministic: scripts/generate-terrain.test.mjs regenerates every
// landscape and checks the committed files are byte-identical.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PREFABS = path.join(ROOT, 'packages/kit/prefabs')

// One 2×2-parcel scene: 32 m square, centred on the prefab's origin.
const SIZE = 32
const HALF = SIZE / 2
const COLLIDER_CELLS = 24
// the middle this far from every edge stays flat at height 0: the game is built there
export const PLAY_EDGE = 6

/**
 * A biome.
 *   shape     hills | dunes | canyon | beach | flat: how the ground rises along the edges
 *   height    the tallest ground in metres
 *   ground    colours: low and high ground, shade for variation, rock on steep slopes,
 *             and for flat ground the edge band (pavement) and the middle (road)
 *   pieces    what stands along the edge: kind, how many, and how far in from the edge
 *   water     a sea along the edges at this height (beach)
 *   glow      the colour of the biome's glowing pieces (lava, crystals)
 * id: the prefab's fixed UUID; placed copies resolve their origin by it, so it never changes.
 */
export const BIOMES = [
  {
    slug: 'landscape-snow', id: '1defc480-22fc-46f5-92f4-961652e3855c', name: 'Snowy Hills',
    seed: 7, shape: 'hills', height: 8,
    ground: { low: [0.9, 0.93, 0.97], high: [0.97, 0.98, 1], shade: [0.78, 0.84, 0.93], rock: [0.55, 0.57, 0.62] },
    pieces: [{ kind: 'snowy pine', count: 55 }],
    description: 'Snowy hills with pine trees all around the edge of the scene, closing the horizon: winter, Christmas, snow and ice games.',
    tags: ['landscape', 'terrain', 'snow', 'winter', 'christmas', 'ice', 'hills', 'pine', 'trees', 'mountains', 'surroundings']
  },
  {
    slug: 'landscape-meadow', id: '469a1572-2340-4693-ac48-ba5b04a56aff', name: 'Green Hills',
    seed: 19, shape: 'hills', height: 7,
    ground: { low: [0.33, 0.56, 0.24], high: [0.55, 0.66, 0.32], shade: [0.25, 0.45, 0.2], rock: [0.5, 0.47, 0.43] },
    pieces: [{ kind: 'pine', count: 40 }, { kind: 'round tree', count: 14, colours: [[0.3, 0.55, 0.22], [0.42, 0.62, 0.25]] }],
    description: 'Green grassy hills with trees all around the edge of the scene, closing the horizon: farm, park, countryside, sports and adventure games. The default when no other setting fits.',
    tags: ['landscape', 'terrain', 'grass', 'meadow', 'countryside', 'park', 'farm', 'hills', 'trees', 'forest', 'nature', 'summer', 'surroundings']
  },
  {
    slug: 'landscape-desert', id: 'eebbff98-af1c-4eda-9e6f-35bb0260518a', name: 'Desert Dunes',
    seed: 23, shape: 'dunes', height: 6,
    ground: { low: [0.89, 0.74, 0.5], high: [0.95, 0.83, 0.6], shade: [0.82, 0.64, 0.42], rock: [0.72, 0.45, 0.3] },
    pieces: [{ kind: 'cactus', count: 22, size: 1.5 }, { kind: 'rock', count: 18, colours: [[0.7, 0.42, 0.28], [0.6, 0.36, 0.25]] }],
    description: 'Sand dunes with cacti and red rocks all around the edge of the scene: desert, western, Egypt, treasure hunt and racing games.',
    tags: ['landscape', 'terrain', 'desert', 'sand', 'dunes', 'cactus', 'western', 'egypt', 'dry', 'hot', 'surroundings']
  },
  {
    slug: 'landscape-beach', id: '47ba92b0-54b4-416e-b0c6-9b144e8b45d3', name: 'Tropical Beach',
    seed: 31, shape: 'beach', height: 1.4, water: 0.35,
    ground: { low: [0.93, 0.85, 0.64], high: [0.96, 0.9, 0.72], shade: [0.86, 0.77, 0.55], rock: [0.6, 0.55, 0.45] },
    pieces: [{ kind: 'palm', count: 26, from: 2.6, to: 5.5 }, { kind: 'rock', count: 8, from: 1.5, to: 5.5, colours: [[0.55, 0.52, 0.48]] }],
    description: 'A sandy beach with palm trees and turquoise sea all around the edge of the scene: tropical, pirates, island, summer and surf games.',
    tags: ['landscape', 'terrain', 'beach', 'tropical', 'island', 'sea', 'ocean', 'palm', 'sand', 'pirates', 'summer', 'surroundings']
  },
  {
    slug: 'landscape-autumn', id: 'c945a997-7fed-4cde-b051-f87cccd2017e', name: 'Autumn Forest',
    seed: 41, shape: 'hills', height: 6.5,
    ground: { low: [0.48, 0.45, 0.22], high: [0.6, 0.5, 0.26], shade: [0.62, 0.34, 0.14], rock: [0.48, 0.42, 0.36] },
    pieces: [{ kind: 'round tree', count: 48, colours: [[0.86, 0.45, 0.12], [0.78, 0.22, 0.12], [0.92, 0.7, 0.2], [0.6, 0.3, 0.1]] }],
    description: 'Rolling hills with orange, red and yellow trees all around the edge of the scene: autumn, harvest, mystery and cosy Halloween games.',
    tags: ['landscape', 'terrain', 'autumn', 'fall', 'forest', 'trees', 'harvest', 'halloween', 'leaves', 'hills', 'surroundings']
  },
  {
    slug: 'landscape-spooky', id: 'b0a10a89-7867-43ea-bfb0-344941381c7f', name: 'Spooky Woods',
    seed: 53, shape: 'hills', height: 6,
    ground: { low: [0.3, 0.3, 0.25], high: [0.4, 0.37, 0.32], shade: [0.24, 0.3, 0.24], rock: [0.4, 0.39, 0.42] },
    pieces: [{ kind: 'dead tree', count: 40, size: 1.5 }, { kind: 'rock', count: 12, colours: [[0.4, 0.4, 0.44]] }],
    description: 'Dark hills with bare, dead trees all around the edge of the scene: zombies, horror, Halloween, graveyard and night games.',
    tags: ['landscape', 'terrain', 'spooky', 'horror', 'halloween', 'zombies', 'dead', 'dark', 'graveyard', 'night', 'woods', 'surroundings']
  },
  {
    slug: 'landscape-volcano', id: 'ed84d995-6efc-429d-b6e6-bd61ad625751', name: 'Volcano',
    seed: 67, shape: 'canyon', height: 10, glow: [1, 0.38, 0.05],
    ground: { low: [0.17, 0.15, 0.15], high: [0.27, 0.23, 0.22], shade: [0.12, 0.1, 0.1], rock: [0.32, 0.27, 0.25] },
    pieces: [{ kind: 'rock', count: 26, colours: [[0.15, 0.13, 0.13], [0.22, 0.18, 0.17]] }, { kind: 'lava', count: 14, from: 3.6, to: 5.6 }],
    description: 'Black volcanic cliffs with glowing lava pools all around the edge of the scene: dragons, fire, boss fights and "the floor is lava" games.',
    tags: ['landscape', 'terrain', 'volcano', 'lava', 'fire', 'dragon', 'boss', 'hell', 'rock', 'dark', 'surroundings']
  },
  {
    slug: 'landscape-canyon', id: '5e7f3a96-4a97-4c65-8c54-22f77e2128d7', name: 'Rocky Canyon',
    seed: 79, shape: 'canyon', height: 12,
    ground: { low: [0.66, 0.5, 0.36], high: [0.78, 0.6, 0.42], shade: [0.58, 0.4, 0.28], rock: [0.62, 0.42, 0.3] },
    pieces: [{ kind: 'rock', count: 34, colours: [[0.6, 0.42, 0.3], [0.7, 0.52, 0.38]] }],
    description: 'Terraced canyon walls and boulders all around the edge of the scene: climbing, mining, parkour and adventure games.',
    tags: ['landscape', 'terrain', 'canyon', 'rocks', 'cliffs', 'mountains', 'mining', 'climbing', 'parkour', 'adventure', 'surroundings']
  },
  {
    slug: 'landscape-alien', id: 'f43c019f-d86d-4590-9557-e79612235f6b', name: 'Alien Planet',
    seed: 97, shape: 'hills', height: 7, glow: [0.35, 0.95, 1],
    ground: { low: [0.36, 0.22, 0.52], high: [0.5, 0.32, 0.66], shade: [0.28, 0.18, 0.44], rock: [0.3, 0.26, 0.4] },
    pieces: [{ kind: 'crystal', count: 24, size: 1.6 }, { kind: 'rock', count: 16, colours: [[0.32, 0.26, 0.45], [0.42, 0.3, 0.5]] }],
    description: 'Purple alien hills with glowing crystals all around the edge of the scene: space, aliens, sci-fi and other-planet games.',
    tags: ['landscape', 'terrain', 'alien', 'planet', 'space', 'sci-fi', 'crystals', 'purple', 'galaxy', 'surroundings']
  },
  {
    slug: 'landscape-city', id: 'f49ed1a9-8770-43e3-aa82-31619ac54a6f', name: 'City Skyline',
    seed: 113, shape: 'flat', height: 18,
    ground: { low: [0.3, 0.3, 0.32], high: [0.3, 0.3, 0.32], shade: [0.27, 0.27, 0.29], rock: [0.3, 0.3, 0.32], edge: [0.62, 0.61, 0.58] },
    pieces: [{ kind: 'building' }],
    description: 'City blocks with tall buildings all around the edge of the scene and a street in the middle: city, street, heist, police and urban games.',
    tags: ['landscape', 'city', 'urban', 'street', 'buildings', 'skyline', 'downtown', 'town', 'heist', 'police', 'surroundings']
  }
]

const PLACE_HINT = 'Place one per scene at the scene\'s centre (x 16, y 0, z 16 in a 2×2 scene); the middle 20 m square stays flat at height 0 for the game. For a bigger scene scale x and z to its width over 32.'

// ── noise ──
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function perlin(seed) {
  const rand = mulberry32(seed)
  const perm = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[perm[i], perm[j]] = [perm[j], perm[i]]
  }
  const p = (i) => perm[i & 255]
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  const grad = (h, x, y) => {
    const g = h & 7
    const u = g < 4 ? x : y
    const v = g < 4 ? y : x
    return ((g & 1) ? -u : u) + ((g & 2) ? -2 * v : 2 * v)
  }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const xf = x - xi, yf = y - yi
    const u = fade(xf), v = fade(yf)
    const aa = p(p(xi) + yi), ab = p(p(xi) + yi + 1), ba = p(p(xi + 1) + yi), bb = p(p(xi + 1) + yi + 1)
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf))
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1))
    return (x1 + v * (x2 - x1)) / 2.2
  }
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a, b, t) => a + (b - a) * t
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
const toLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const byte = (c) => [...toLinear(c).map((v) => Math.round(v * 255)), 255]
// a base colour texture is stored in sRGB
const toSrgbByte = (linear) => Math.round(255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055))
const pow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(4, n)))

// The ground's texture, seen from above: texel (i, j) is grid vertex (i, j), edges repeated
// into the power-of-two padding. Returns the PNG and each vertex's uv.
function groundTexture(ground, colors) {
  const { n } = ground
  const size = pow2(n)
  const png = new PNG({ width: size, height: size })
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.min(n - 1, y) * n + Math.min(n - 1, x)
      png.data.set([0, 1, 2].map((k) => toSrgbByte(colors[v * 4 + k] / 255)).concat(255), (y * size + x) * 4)
    }
  }
  const uvs = new Float32Array(n * n * 2)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) uvs.set([(i + 0.5) / size, (j + 0.5) / size], (j * n + i) * 2)
  return { png: PNG.sync.write(png), uvs }
}

// One colour per triangle (the average of its corners) for every mesh but the ground, from a
// shared palette texture. Returns the PNG and each mesh's uvs.
//
// Every colour fills a whole 4×4 block: on iOS and Android the explorer re-compresses every image in a
// glTF to ETC2, whose 4×4 blocks keep only a couple of base colours, so a palette sharing blocks would come
// back with wrong colours; a block of one colour comes back flat, that colour give or take a few units.
// A triangle's three corners take the same uv, the middle of its block: MeshBuilder gives every triangle
// its own three vertices, so no corner is shared with a neighbour, and a uv that does not change across a
// triangle reads mip 0 with no blending.
const PALETTE_BLOCK = 4

function paletteTexture(meshes) {
  const keys = new Map()
  const perMesh = meshes.map((mesh) => {
    const uvKeys = []
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const corners = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]]
      const rgb = [0, 1, 2].map((k) => toSrgbByte(corners.reduce((sum, v) => sum + mesh.colors[v * 4 + k], 0) / 3 / 255))
      const key = rgb.join(',')
      if (!keys.has(key)) keys.set(key, keys.size)
      uvKeys.push([corners, keys.get(key)])
    }
    return uvKeys
  })
  const perRow = Math.ceil(Math.sqrt(keys.size))
  const size = pow2(perRow * PALETTE_BLOCK)
  const png = new PNG({ width: size, height: size })
  const colours = [...keys.keys()].map((key) => [...key.split(',').map(Number), 255])
  // blocks past the last colour repeat it, so the image stays opaque and is compressed without alpha
  for (let block = 0; block < (size / PALETTE_BLOCK) ** 2; block++) {
    const colour = colours[Math.min(block, colours.length - 1)]
    const bx = (block % (size / PALETTE_BLOCK)) * PALETTE_BLOCK, by = Math.floor(block / (size / PALETTE_BLOCK)) * PALETTE_BLOCK
    for (let y = 0; y < PALETTE_BLOCK; y++) for (let x = 0; x < PALETTE_BLOCK; x++) png.data.set(colour, ((by + y) * size + bx + x) * 4)
  }
  const uvs = meshes.map((mesh, m) => {
    const out = new Float32Array((mesh.positions.length / 3) * 2)
    for (const [corners, index] of perMesh[m]) {
      const blocks = size / PALETTE_BLOCK
      const uv = [((index % blocks) + 0.5) * PALETTE_BLOCK / size, (Math.floor(index / blocks) + 0.5) * PALETTE_BLOCK / size]
      for (const v of corners) out.set(uv, v * 2)
    }
    return out
  })
  return { png: PNG.sync.write(png), uvs, colours: keys.size }
}

/** Metres from (x, z) to the scene's nearest edge. */
const edgeDistance = (x, z) => Math.min(HALF - Math.abs(x), HALF - Math.abs(z))

// ── the sea: the Ocean prefab (packages/kit/prefabs/landscape-ocean) and its Islands ──
// The explorer draws its own ground at height 0 in every parcel and hides whatever is under it, so
// the sea sits on top of that ground: its floor is the explorer's, its surface SEA_LEVEL up. An
// Island stands in it with its flat top ISLAND_TOP up, above the water, for what a game builds on land.
export const SEA_LEVEL = 1.2
export const ISLAND_TOP = 1.5
// the island's model is ISLAND_SIZE across; its shore wobbles around ISLAND_FLAT_R of flat top
const ISLAND_SIZE = 16
const ISLAND_FLAT_R = 4.5
const ISLAND_SHORE_R = 7.2
export const ISLAND = {
  slug: 'island', id: 'ff7fa875-bc22-4ca4-808d-b73272550c14', name: 'Island', seed: 137,
  ground: { low: [0.93, 0.85, 0.64], high: [0.97, 0.91, 0.74], shade: [0.88, 0.79, 0.58], wet: [0.76, 0.66, 0.47], under: [0.62, 0.72, 0.6] },
  palms: 5, rocks: 4
}
const islandRadius = (x, z) => (x ** 4 + z ** 4) ** 0.25

function islandField() {
  const noise = perlin(ISLAND.seed)
  return (x, z) => {
    const r = islandRadius(x, z) + noise(x / 4, z / 4) * 0.9
    // just under the explorer's ground past the beach, so the two never fight over one surface
    return ISLAND_TOP * (1 - smoothstep(ISLAND_FLAT_R, ISLAND_SHORE_R, r)) - 0.15 * smoothstep(ISLAND_SHORE_R, ISLAND_SHORE_R + 0.6, r)
  }
}

function islandColour(h, n) {
  const { low, high, shade, wet, under } = ISLAND.ground
  const sand = mix3(mix3(low, high, n), shade, n * 0.3)
  const shore = mix3(wet, sand, smoothstep(SEA_LEVEL - 0.05, SEA_LEVEL + 0.25, h))
  return toLinear(mix3(under, shore, smoothstep(SEA_LEVEL - 0.6, SEA_LEVEL - 0.05, h)))
}

/** The Island prefab's model: sand rising out of the sea to a flat top, palms on its shore, rocks in the shallows. */
export function islandModel() {
  const field = islandField()
  const ground = grid(field, 40, ISLAND_SIZE)
  const normals = gridNormals(ground)
  const variation = perlin(ISLAND.seed + 1)
  const colors = new Uint8Array((ground.positions.length / 3) * 4)
  for (let v = 0; v < ground.positions.length / 3; v++) {
    const x = ground.positions[v * 3], h = ground.positions[v * 3 + 1], z = ground.positions[v * 3 + 2]
    colors.set([...islandColour(h, (variation(x / 3, z / 3) + 1) / 2).map((value) => Math.round(value * 255)), 255], v * 4)
  }
  const rand = mulberry32(ISLAND.seed * 7 + 3)
  const pieces = new MeshBuilder()
  const ring = (count, from, to, keep) => {
    const out = []
    for (let tries = 0; tries < 2000 && out.length < count; tries++) {
      const a = rand() * Math.PI * 2, r = from + rand() * (to - from)
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      if (!keep(field(x, z)) || out.some((p) => Math.hypot(p.x - x, p.z - z) < 2.6)) continue
      out.push({ x, z })
    }
    return out
  }
  for (const { x, z } of ring(ISLAND.palms, ISLAND_FLAT_R + 0.4, ISLAND_SHORE_R, (h) => h > SEA_LEVEL + 0.15)) {
    palm(pieces, x, field(x, z), z, 0.85 + rand() * 0.3, rand() * Math.PI * 2)
  }
  for (const { x, z } of ring(ISLAND.rocks, ISLAND_SHORE_R - 1.2, ISLAND_SHORE_R + 0.3, (h) => h < SEA_LEVEL)) {
    const colour = [[0.55, 0.52, 0.48], [0.45, 0.47, 0.44]][Math.floor(rand() * 2)]
    pieces.blob(x, field(x, z), z, 0.6, 0.5, 0.5, colour, rand, mix3(colour, [1, 1, 1], 0.12))
  }
  const groundMap = groundTexture(ground, colors)
  const meshes = [
    { name: 'ground', positions: ground.positions, normals, colors, uvs: groundMap.uvs, indices: Uint16Array.from(ground.indices), material: GROUND_MATERIAL },
    { name: 'surroundings', material: 0, positions: Float32Array.from(pieces.positions), normals: Float32Array.from(pieces.normals), colors: Uint8Array.from(pieces.colors), indices: Uint16Array.from(pieces.indices) }
  ]
  const palette = paletteTexture(meshes.slice(1))
  meshes[1].uvs = palette.uvs[0]
  const collider = colliderMesh(field, [], ISLAND_SIZE)
  meshes.push({ name: 'ground_collider', positions: collider.positions, indices: collider.indices })
  const triangles = meshes.filter((m) => m.material !== undefined).reduce((sum, m) => sum + m.indices.length / 3, 0)
  const sea = new MeshBuilder()
  sea.quad([-ISLAND_SIZE, SEA_LEVEL, -ISLAND_SIZE], [-ISLAND_SIZE, SEA_LEVEL, ISLAND_SIZE], [ISLAND_SIZE, SEA_LEVEL, ISLAND_SIZE], [ISLAND_SIZE, SEA_LEVEL, -ISLAND_SIZE], [0.2, 0.6, 0.68])
  const seaMesh = { name: 'sea', material: 1, positions: Float32Array.from(sea.positions), normals: Float32Array.from(sea.normals), colors: Uint8Array.from(sea.colors), indices: Uint16Array.from(sea.indices) }
  return {
    glb: writeGlb(meshes, { glow: [0, 0, 0] }, [palette.png, groundMap.png]),
    wave: shoreRing(field, SEA_LEVEL, ISLAND_SIZE / 2),
    meshes, field, triangles, colliderTriangles: collider.indices.length / 3,
    // the thumbnails draw the sea the scripts make, which no model carries
    thumbnailMeshes: [...meshes, seaMesh]
  }
}

// ── the reef: the Ocean's wall around the scene ──
// Past the scene's edge the explorer draws its own ground and the horizon, which no sea survives. The Ocean
// lines every outer edge of the scene with a reef: one piece per parcel side, REEF_LENGTH long, its back on
// the edge and its front (-z) to the water. A piece stays inside x ±REEF_LENGTH/2 and z -REEF_FOOT..REEF_DEPTH,
// so a corner is covered by its two pieces and nothing reaches into the next parcel.
export const REEF_LENGTH = 16
export const REEF_DEPTH = 3.2
const REEF_FOOT = 2.2
// how far the low rocks at the cliff's foot reach in front of it; the collider's front is there too
const REEF_ROCKS_FRONT = 0.75
export const REEF_VARIANTS = 2
const SANDSTONE = [0.79, 0.65, 0.46]
const SANDSTONE_DARK = [0.64, 0.5, 0.35]
const REEF_GRASS = [0.42, 0.62, 0.3]

/** A faceted rock: a jittered dome of `rings` × `sides` faces, green where a face looks up. */
function boulder(mesh, x, y, z, rx, ry, rz, rand, rings = 3, sides = 7) {
  const at = (ring, side) => {
    const t = (ring / rings) * (Math.PI / 2), a = (side / sides) * Math.PI * 2 + ring * 0.4
    const j = ring === rings ? 1 : 0.85 + rand() * 0.3
    return [x + Math.cos(a) * Math.cos(t) * rx * j, y + Math.sin(t) * ry * (ring === 0 ? 0 : 0.9 + rand() * 0.2), z + Math.sin(a) * Math.cos(t) * rz * j]
  }
  const points = []
  for (let ring = 0; ring < rings; ring++) points.push(Array.from({ length: sides }, (_, side) => at(ring, side)))
  const top = [x, y + ry, z]
  const shade = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const up = n[1] / (Math.hypot(...n) || 1)
    if (up > 0.75) return REEF_GRASS
    return rand() < 0.35 ? SANDSTONE_DARK : SANDSTONE
  }
  const face = (a, b, c) => mesh.triangle(a, b, c, shade(a, b, c))
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const a = points[ring][side], b = points[ring][(side + 1) % sides]
      if (ring === rings - 1) {
        face(a, top, b)
        continue
      }
      const c = points[ring + 1][side], d = points[ring + 1][(side + 1) % sides]
      face(a, c, d)
      face(a, d, b)
    }
  }
}

/** One reef piece: a craggy wall of sandstone boulders on a sandy foot, a palm or two on top. */
export function reefModel(variant) {
  const rand = mulberry32(911 + variant * 131)
  const half = REEF_LENGTH / 2
  const mesh = new MeshBuilder()
  // the sand the water laps at, sloping from the wall's foot down under the surface
  mesh.quad([-half, SEA_LEVEL + 0.35, 0], [half, SEA_LEVEL + 0.35, 0], [half, SEA_LEVEL - 0.5, -REEF_FOOT], [-half, SEA_LEVEL - 0.5, -REEF_FOOT], ISLAND.ground.low)
  const tops = []
  const count = 7
  for (let k = 0; k < count; k++) {
    const rx = 1.9 + rand() * 0.9, rz = 1.2 + rand() * 0.2
    const x = Math.max(-half + rx * 1.15, Math.min(half - rx * 1.15, -half + ((k + 0.5) / count) * REEF_LENGTH + (rand() - 0.5) * 1.2))
    const ry = 6.5 + rand() * 3.5 + (k === 2 + variant * 2 ? 3 : 0)
    boulder(mesh, x, 0, REEF_DEPTH / 2 - 0.1, rx, ry, rz, rand)
    tops.push({ x, y: ry })
  }
  // a lower row of rocks in front, where the cliff meets the sand
  for (let k = 0; k < 5; k++) {
    const rx = 1 + rand() * 0.8
    const x = Math.max(-half + rx * 1.15, Math.min(half - rx * 1.15, -half + ((k + 0.5) / 5) * REEF_LENGTH + (rand() - 0.5) * 2))
    boulder(mesh, x, 0, 0.3, rx, SEA_LEVEL + 1 + rand() * 1.8, 0.9, rand, 2, 6)
  }
  for (const k of variant === 0 ? [1, 5] : [3]) {
    const { x, y } = tops[k]
    // nearer the front and leaning over the water, so the fronds stay off the back
    palm(mesh, x, y - 0.4, 0.9, 0.9 + rand() * 0.2, -Math.PI / 2 + (rand() - 0.5) * 1.2)
  }
  const height = Math.max(...tops.map((t) => t.y))
  const collider = new MeshBuilder()
  collider.box(0, (REEF_DEPTH - REEF_ROCKS_FRONT) / 2, REEF_LENGTH, REEF_DEPTH + REEF_ROCKS_FRONT, 0, height, [1, 1, 1])
  const meshes = [
    { name: 'reef', material: 0, positions: Float32Array.from(mesh.positions), normals: Float32Array.from(mesh.normals), colors: Uint8Array.from(mesh.colors), indices: Uint16Array.from(mesh.indices) },
    { name: 'reef_collider', positions: Float32Array.from(collider.positions), indices: Uint16Array.from(collider.indices) }
  ]
  const palette = paletteTexture(meshes.slice(0, 1))
  meshes[0].uvs = palette.uvs[0]
  // writeGlb's materials name two images; the reef has no ground, so its slot takes the palette again
  return { glb: writeGlb(meshes, {}, [palette.png, palette.png]), meshes, triangles: mesh.triangles, height }
}

/** Height in metres at (x, z), metres from the centre: 0 in the middle, the biome's shape along the edges. */
export function heightField(biome) {
  const noise = perlin(biome.seed)
  const fbm = (x, z, base) => {
    let sum = 0, amp = 1, norm = 0, freq = base / SIZE
    for (let o = 0; o < 4; o++) {
      sum += amp * noise(x * freq + o * 17.3, z * freq - o * 9.1)
      norm += amp
      amp *= 0.5
      freq *= 2
    }
    return Math.min(1, Math.max(0, (sum / norm) * 1.6 + 0.5))
  }
  return (x, z) => {
    const edge = edgeDistance(x, z)
    const t = 1 - smoothstep(0, PLAY_EDGE, edge)
    if (t === 0 || biome.shape === 'flat') return 0
    if (biome.shape === 'beach') {
      // a sandy rise behind the beach that slopes down into the sea at the very edge
      const rise = smoothstep(PLAY_EDGE, 3.5, edge) * smoothstep(0.3, 3, edge)
      return biome.height * rise * (0.6 + 0.6 * fbm(x, z, 2))
    }
    if (biome.shape === 'dunes') return biome.height * t ** 1.3 * (0.45 + 0.8 * fbm(x, z, 1.4))
    if (biome.shape === 'canyon') {
      const h = biome.height * t ** 0.9 * (0.6 + 0.6 * fbm(x, z, 2.6))
      // terraces: ledges and short cliffs, like layered rock
      return lerp(h, Math.round(h / 1.6) * 1.6, 0.65)
    }
    return biome.height * t ** 1.6 * (0.55 + 0.75 * fbm(x, z, 2.2))
  }
}

function groundColour(biome, x, z, h, slope, n) {
  const { low, high, shade, rock, edge } = biome.ground
  if (biome.shape === 'flat') return toLinear(edgeDistance(x, z) < PLAY_EDGE ? mix3(edge, shade, n * 0.25) : mix3(low, shade, n * 0.5))
  let c = mix3(mix3(low, shade, n * 0.6), high, smoothstep(0.3, 1, h / biome.height))
  if (biome.water !== undefined) c = mix3(mix3(low, shade, 0.7), c, smoothstep(biome.water, biome.water + 0.3, h))
  // bare rock only where it is too steep to hold sand, snow or grass
  c = mix3(c, rock, smoothstep(1.4, 2.3, slope) * 0.8)
  return toLinear(c)
}

// ── meshes ──
function grid(field, cells, size = SIZE) {
  const n = cells + 1
  const step = size / cells
  const positions = new Float32Array(n * n * 3)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -size / 2 + i * step, z = -size / 2 + j * step
      positions.set([x, Math.round(field(x, z) * 1000) / 1000, z], (j * n + i) * 3)
    }
  }
  const indices = []
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1
      // counter-clockwise seen from above, so the faces point up
      indices.push(a, c, b, b, c, d)
    }
  }
  return { positions, indices, n, size }
}

function gridNormals({ positions, n, size }) {
  const normals = new Float32Array(positions.length)
  const y = (i, j) => positions[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 3 + 1]
  const step = size / (n - 1)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const dx = (y(i + 1, j) - y(i - 1, j)) / (2 * step)
      const dz = (y(i, j + 1) - y(i, j - 1)) / (2 * step)
      const len = Math.hypot(dx, 1, dz)
      normals.set([-dx / len, 1 / len, -dz / len], (j * n + i) * 3)
    }
  }
  return normals
}

// flat-shaded triangles with a colour per corner, for everything that stands on the ground
class MeshBuilder {
  positions = []
  normals = []
  colors = []
  indices = []

  get triangles() {
    return this.indices.length / 3
  }

  triangle(a, b, c, colour) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]
    const len = Math.hypot(nx, ny, nz) || 1
    const base = this.positions.length / 3
    const corners = Array.isArray(colour[0]) ? colour : [colour, colour, colour]
    for (const [p, col] of [[a, corners[0]], [b, corners[1]], [c, corners[2]]]) {
      this.positions.push(...p)
      this.normals.push(nx / len, ny / len, nz / len)
      this.colors.push(...byte(col))
    }
    this.indices.push(base, base + 1, base + 2)
  }

  quad(a, b, c, d, colour) {
    this.triangle(a, b, c, colour)
    this.triangle(a, c, d, colour)
  }

  /** A box between y0 and y1 on a w×d footprint centred at (x, z), turned by `turn`. */
  box(x, z, w, d, y0, y1, colour, turn = 0, top = colour) {
    const c = Math.cos(turn), s = Math.sin(turn)
    const at = (dx, dz, y) => [x + dx * c - dz * s, y, z + dx * s + dz * c]
    const fp = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
    for (let i = 0; i < 4; i++) {
      const [ax, az] = fp[i], [bx, bz] = fp[(i + 1) % 4]
      this.quad(at(ax, az, y0), at(ax, az, y1), at(bx, bz, y1), at(bx, bz, y0), colour)
    }
    this.quad(at(...fp[0], y1), at(...fp[3], y1), at(...fp[2], y1), at(...fp[1], y1), top)
  }

  /** A cone or a frustum: `sides` faces from radius r0 at y0 to r1 at y1 (r1 0 is a point). */
  cone(x, z, y0, y1, r0, r1, sides, colours, turn = 0) {
    const [bottom, upper] = Array.isArray(colours[0]) ? colours : [colours, colours]
    for (let s = 0; s < sides; s++) {
      const a0 = turn + (s / sides) * Math.PI * 2, a1 = turn + ((s + 1) / sides) * Math.PI * 2
      const p0 = [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0], p1 = [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0]
      if (r1 === 0) {
        this.triangle(p0, [x, y1, z], p1, [bottom, upper, bottom])
        continue
      }
      const q0 = [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1], q1 = [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1]
      this.quad(p0, q0, q1, p1, [bottom, upper, upper])
    }
  }

  /** A round piece from centre a to centre b, which may lean: radius r0 at a, r1 at b. */
  frustum(a, b, r0, r1, sides, colour) {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2
      const at = (c, r, t) => [c[0] + Math.cos(t) * r, c[1], c[2] + Math.sin(t) * r]
      this.quad(at(a, r0, a0), at(b, r1, a0), at(b, r1, a1), at(a, r0, a1), colour)
    }
  }

  /** A rough blob: an octahedron with each corner pulled in or out. */
  blob(x, y, z, rx, ry, rz, colour, rand, top = colour) {
    const j = () => 0.75 + rand() * 0.5
    const px = [x + rx * j(), y, z], nx = [x - rx * j(), y, z], pz = [x, y, z + rz * j()], nz = [x, y, z - rz * j()]
    const up = [x, y + ry * j(), z], down = [x, y - ry * 0.35, z]
    const ring = [px, pz, nx, nz]
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4]
      this.triangle(a, up, b, [colour, top, colour])
      this.triangle(b, down, a, colour)
    }
  }
}

// ── the pieces that stand along the edge ──
const TRUNK = [0.36, 0.25, 0.17]
const DEAD_WOOD = [0.4, 0.36, 0.33]
const NEEDLES = [0.13, 0.33, 0.2]
const NEEDLES_LIGHT = [0.2, 0.45, 0.25]
const SNOW = [0.95, 0.97, 1]
const PALM_TRUNK = [0.55, 0.42, 0.28]
const PALM_LEAF = [0.22, 0.55, 0.22]
const PALM_LEAF_LIGHT = [0.32, 0.64, 0.26]
const PALM_TRUNK_DARK = [0.47, 0.35, 0.23]
const CACTUS = [0.3, 0.52, 0.28]
const CACTUS_LIGHT = [0.42, 0.64, 0.34]

function pine(mesh, x, y, z, s, turn, snowy) {
  mesh.box(x, z, 0.36 * s, 0.36 * s, y - 0.3, y + 0.7 * s, TRUNK, turn)
  const tiers = [[1.3, 0.55, 1.6], [0.98, 1.35, 1.35], [0.66, 2.05, 1.2]]
  tiers.forEach(([radius, base, height], i) => {
    if (!snowy) {
      mesh.cone(x, z, y + base * s, y + (base + height) * s, radius * s, 0, 7, [NEEDLES, NEEDLES_LIGHT], turn)
      return
    }
    // a triangle takes one colour (paletteTexture), so a snowy pine is green with a cap of snow of its own
    if (i < tiers.length - 1) {
      mesh.cone(x, z, y + base * s, y + (base + height) * s, radius * s, 0, 7, NEEDLES, turn)
      return
    }
    const cut = 0.45
    mesh.cone(x, z, y + base * s, y + (base + height * cut) * s, radius * s, radius * (1 - cut) * s, 7, NEEDLES, turn)
    mesh.cone(x, z, y + (base + height * cut) * s, y + (base + height) * s, radius * (1 - cut) * s, 0, 7, SNOW, turn)
  })
}

function roundTree(mesh, x, y, z, s, turn, colour, rand) {
  mesh.box(x, z, 0.3 * s, 0.3 * s, y - 0.3, y + 1.4 * s, TRUNK, turn)
  const light = mix3(colour, [1, 1, 0.85], 0.25), dark = mix3(colour, [0, 0, 0], 0.25)
  const r = (1.1 + rand() * 0.3) * s
  // a rounded crown: narrow at the bottom, widest in the middle, then closing to the top
  mesh.cone(x, z, y + 1.2 * s, y + 2 * s, r * 0.55, r, 7, [dark, colour], turn)
  mesh.cone(x, z, y + 2 * s, y + 2.7 * s, r, r * 0.75, 7, [colour, light], turn)
  mesh.cone(x, z, y + 2.7 * s, y + 3.2 * s, r * 0.75, 0, 7, light, turn)
}

function deadTree(mesh, x, y, z, s, turn, rand) {
  mesh.cone(x, z, y - 0.3, y + 3 * s, 0.22 * s, 0.06 * s, 5, DEAD_WOOD, turn)
  for (let b = 0; b < 3; b++) {
    const a = turn + b * 2.1 + rand() * 0.5, h = y + (1.4 + b * 0.5) * s, len = (0.9 + rand() * 0.6) * s
    const ex = x + Math.cos(a) * len, ez = z + Math.sin(a) * len
    const w = 0.07 * s
    mesh.triangle([x - w, h, z], [ex, h + 0.7 * s, ez], [x + w, h + 0.15 * s, z], DEAD_WOOD)
    mesh.triangle([x, h, z - w], [ex, h + 0.7 * s, ez], [x, h + 0.15 * s, z + w], DEAD_WOOD)
  }
}

function palm(mesh, x, y, z, s, turn) {
  // a trunk that leans and curves, each piece starting where the last one ended, then a crown of drooping
  // fronds (seen from below as much as from above: the material is double-sided)
  const lean = [Math.cos(turn) * 0.25, Math.sin(turn) * 0.25]
  let px = x, pz = z, py = y - 0.2, r = 0.21 * s
  for (let k = 0; k < 4; k++) {
    const nx = px + lean[0] * s * (k + 1) * 0.35, nz = pz + lean[1] * s * (k + 1) * 0.35, ny = py + 1.1 * s
    mesh.frustum([px, py, pz], [nx, ny, nz], r, r * 0.9, 6, k % 2 === 0 ? PALM_TRUNK : PALM_TRUNK_DARK)
    px = nx
    pz = nz
    py = ny
    r *= 0.9
  }
  mesh.blob(px, py - 0.05 * s, pz, 0.3 * s, 0.25 * s, 0.3 * s, PALM_TRUNK_DARK, mulberry32(Math.round(x * 97 + z * 31)))
  for (let l = 0; l < 6; l++) {
    const a = turn + (l / 6) * Math.PI * 2 + (l % 2) * 0.2, len = (1.9 + (l % 3) * 0.2) * s
    const along = (f, up) => [px + Math.cos(a) * len * f, py + up * s, pz + Math.sin(a) * len * f]
    const ox = Math.cos(a + Math.PI / 2) * 0.4 * s, oz = Math.sin(a + Math.PI / 2) * 0.4 * s
    // the spine rises a little, then droops to the tip; the frond is widest under the rise, folded along it
    const crown = [px, py + 0.05 * s, pz], mid = along(0.45, 0.3), tip = along(1, -0.55)
    const left = [mid[0] + ox, mid[1] - 0.06 * s, mid[2] + oz], right = [mid[0] - ox, mid[1] - 0.06 * s, mid[2] - oz]
    mesh.triangle(crown, left, mid, PALM_LEAF)
    mesh.triangle(crown, mid, right, PALM_LEAF)
    mesh.triangle(mid, left, tip, PALM_LEAF_LIGHT)
    mesh.triangle(mid, tip, right, PALM_LEAF_LIGHT)
  }
}

function cactus(mesh, x, y, z, s, turn) {
  mesh.cone(x, z, y - 0.2, y + 2.4 * s, 0.28 * s, 0.24 * s, 6, [CACTUS, CACTUS_LIGHT], turn)
  mesh.cone(x, z, y + 2.4 * s, y + 2.6 * s, 0.24 * s, 0, 6, CACTUS_LIGHT, turn)
  for (const side of [1, -1]) {
    const ax = x + Math.cos(turn) * 0.55 * s * side, az = z + Math.sin(turn) * 0.55 * s * side
    const from = y + (side > 0 ? 0.9 : 1.3) * s
    mesh.box((x + ax) / 2, (z + az) / 2, 0.55 * s, 0.32 * s, from, from + 0.3 * s, CACTUS, turn)
    mesh.cone(ax, az, from, from + 1 * s, 0.17 * s, 0.15 * s, 5, [CACTUS, CACTUS_LIGHT], turn)
  }
}

function crystal(mesh, x, y, z, s, turn, glow) {
  // a cluster of three long six-sided points
  for (let k = 0; k < 3; k++) {
    const a = turn + k * 2.1, cx = x + Math.cos(a) * 0.35 * s, cz = z + Math.sin(a) * 0.35 * s
    const h = (1.6 + k * 0.6) * s, r = (0.28 - k * 0.04) * s
    mesh.cone(cx, cz, y - 0.2, y + h * 0.75, r, r, 6, glow, a)
    mesh.cone(cx, cz, y + h * 0.75, y + h, r, 0, 6, mix3(glow, [1, 1, 1], 0.4), a)
  }
}

function lavaPool(mesh, x, y, z, s, rand, glow) {
  const sides = 7, centre = [x, y + 0.04, z]
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2, r = (0.9 + rand() * 0.7) * s
    return [x + Math.cos(a) * r, y + 0.04, z + Math.sin(a) * r]
  })
  for (let i = 0; i < sides; i++) mesh.triangle(centre, ring[(i + 1) % sides], ring[i], [mix3(glow, [1, 0.9, 0.4], 0.6), glow, glow])
}

/** Where pieces stand: inside their band, apart from each other, never in the flat middle. */
function spots(rand, count, inBand, spacing, taken) {
  const out = []
  for (let tries = 0; tries < 5000 && out.length < count; tries++) {
    const x = (rand() * 2 - 1) * HALF, z = (rand() * 2 - 1) * HALF
    if (!inBand(x, z)) continue
    if (taken.some((s) => Math.hypot(s.x - x, s.z - z) < spacing)) continue
    const spot = { x, z }
    out.push(spot)
    taken.push(spot)
  }
  return out
}

function city(mesh, collider, rand) {
  // one row of buildings along each edge, each a box of floors with a band of windows
  const glass = [[0.55, 0.72, 0.85], [0.95, 0.85, 0.55], [0.4, 0.55, 0.7]]
  const walls = [[0.72, 0.68, 0.62], [0.55, 0.58, 0.62], [0.78, 0.55, 0.45], [0.62, 0.62, 0.66], [0.85, 0.82, 0.74]]
  const corner = HALF - 5.6
  for (let side = 0; side < 4; side++) {
    // the north and south rows run the whole edge, 5 m deep; east and west fit between them
    const end = side % 2 === 0 ? HALF : corner
    let along = -end
    while (along < end - 0.01) {
      const width = Math.min(end - along, 3.6 + rand() * 2.4)
      const depth = side % 2 === 0 ? 5 : 3.6 + rand() * 1.4
      const floors = 2 + Math.floor(rand() * 5)
      const wall = walls[Math.floor(rand() * walls.length)], window = glass[Math.floor(rand() * glass.length)]
      const centreAlong = along + width / 2, inward = HALF - depth / 2 - 0.3
      const [x, z] = [[centreAlong, -inward], [inward, centreAlong], [-centreAlong, inward], [-inward, -centreAlong]][side]
      const [w, d] = side % 2 === 0 ? [width - 0.3, depth] : [depth, width - 0.3]
      const storey = 3
      for (let f = 0; f < floors; f++) {
        const y0 = f * storey
        mesh.box(x, z, w, d, y0, y0 + 1.1, wall)
        mesh.box(x, z, w * 0.98, d * 0.98, y0 + 1.1, y0 + 2.4, window)
        mesh.box(x, z, w, d, y0 + 2.4, y0 + storey, wall)
      }
      collider.push({ x, z, w, d, h: floors * storey })
      along += width
    }
  }
}

// how far each piece reaches out from where it stands, at size 1
const REACH = { pine: 1.3, 'snowy pine': 1.3, 'round tree': 1.5, 'dead tree': 1.6, palm: 2.8, cactus: 0.8, rock: 0.9, crystal: 0.7, lava: 1.6 }

function placePieces(biome, field, mesh, glowMesh, colliderBoxes) {
  const rand = mulberry32(biome.seed * 31 + 5)
  const taken = []
  for (const piece of biome.pieces) {
    if (piece.kind === 'building') {
      city(mesh, colliderBoxes, rand)
      continue
    }
    const from = piece.from ?? 2.05
    const to = piece.to ?? PLAY_EDGE - 1.2
    const inBand = (x, z) => { const edge = edgeDistance(x, z); return edge >= from && edge <= to }
    const spacing = piece.kind === 'rock' || piece.kind === 'lava' ? 1.6 : 2.3
    for (const { x, z } of spots(rand, piece.count, inBand, spacing, taken)) {
      // a piece near the edge is made smaller rather than let its branches leave the scene
      const fits = (edgeDistance(x, z) - 0.05) / REACH[piece.kind]
      const y = field(x, z), s = Math.min((0.8 + rand() * 0.7) * (piece.size ?? 1), fits), turn = rand() * Math.PI * 2
      const colour = piece.colours?.[Math.floor(rand() * piece.colours.length)]
      if (piece.kind === 'pine' || piece.kind === 'snowy pine') pine(mesh, x, y, z, s, turn, piece.kind === 'snowy pine')
      else if (piece.kind === 'round tree') roundTree(mesh, x, y, z, s, turn, colour, rand)
      else if (piece.kind === 'dead tree') deadTree(mesh, x, y, z, s, turn, rand)
      else if (piece.kind === 'palm') palm(mesh, x, y, z, s, turn)
      else if (piece.kind === 'cactus') cactus(mesh, x, y, z, s, turn)
      else if (piece.kind === 'rock') mesh.blob(x, y, z, 0.7 * s, 0.6 * s, 0.6 * s, colour, rand, mix3(colour, [1, 1, 1], 0.12))
      else if (piece.kind === 'crystal') crystal(glowMesh, x, y, z, s, turn, biome.glow)
      else if (piece.kind === 'lava') lavaPool(glowMesh, x, y, z, s, rand, biome.glow)
    }
  }
}

function waterFrame(level, colour, inner = HALF - 3.2) {
  // a sea along every edge: four strips from the scene's edge to where the beach rises
  const mesh = new MeshBuilder()
  const y = level
  const o = [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]]
  const i = [[-inner, -inner], [inner, -inner], [inner, inner], [-inner, inner]]
  for (let k = 0; k < 4; k++) {
    const a = o[k], b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k]
    mesh.quad([a[0], y, a[1]], [d[0], y, d[1]], [c[0], y, c[1]], [b[0], y, b[1]], colour)
  }
  return mesh
}

function colliderMesh(field, boxes, size = SIZE) {
  const ground = grid(field, COLLIDER_CELLS, size)
  const positions = Array.from(ground.positions)
  const indices = [...ground.indices]
  for (const b of boxes) {
    const base = positions.length / 3
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(b.x + (dx * b.w) / 2, 0, b.z + (dz * b.d) / 2, b.x + (dx * b.w) / 2, b.h, b.z + (dz * b.d) / 2)
    }
    for (let k = 0; k < 4; k++) {
      const a = base + k * 2, n = base + ((k + 1) % 4) * 2
      indices.push(a, a + 1, n + 1, a, n + 1, n)
    }
    indices.push(base + 1, base + 7, base + 5, base + 1, base + 5, base + 3)
  }
  return { positions: Float32Array.from(positions), indices: Uint16Array.from(indices) }
}

/** The model of one landscape, and what it costs. */
export function landscapeModel(biome) {
  const field = heightField(biome)
  const ground = grid(field, biome.shape === 'flat' ? 16 : 56)
  const normals = gridNormals(ground)
  const variation = perlin(biome.seed + 1)
  const colors = new Uint8Array((ground.positions.length / 3) * 4)
  for (let v = 0; v < ground.positions.length / 3; v++) {
    const x = ground.positions[v * 3], h = ground.positions[v * 3 + 1], z = ground.positions[v * 3 + 2]
    const c = groundColour(biome, x, z, h, (1 - normals[v * 3 + 1]) * 3, (variation(x / 5, z / 5) + 1) / 2)
    colors.set([...c.map((value) => Math.round(value * 255)), 255], v * 4)
  }
  const pieces = new MeshBuilder()
  const glow = new MeshBuilder()
  const boxes = []
  placePieces(biome, field, pieces, glow, boxes)
  const built = (name, mesh, material) => ({
    name, material,
    positions: Float32Array.from(mesh.positions), normals: Float32Array.from(mesh.normals),
    colors: Uint8Array.from(mesh.colors), indices: Uint16Array.from(mesh.indices)
  })
  const groundMap = groundTexture(ground, colors)
  const meshes = [
    { name: 'ground', positions: ground.positions, normals, colors, uvs: groundMap.uvs, indices: Uint16Array.from(ground.indices), material: GROUND_MATERIAL },
    built('surroundings', pieces, 0)
  ]
  if (biome.water !== undefined) meshes.push(built('water', waterFrame(biome.water, [0.18, 0.62, 0.72]), 1))
  if (glow.triangles > 0) meshes.push(built('glow', glow, 2))
  const palette = paletteTexture(meshes.slice(1))
  meshes.slice(1).forEach((mesh, i) => { mesh.uvs = palette.uvs[i] })
  const collider = colliderMesh(field, boxes)
  meshes.push({ name: 'ground_collider', positions: collider.positions, indices: collider.indices })
  const visible = meshes.filter((m) => m.material !== undefined).reduce((sum, m) => sum + m.indices.length / 3, 0)
  const images = [palette.png, groundMap.png]
  return { glb: writeGlb(meshes, biome, images), meshes, triangles: visible, colliderTriangles: collider.indices.length / 3, field, paletteColours: palette.colours }
}

// ── glTF binary ──
// materials 0–2 take the palette (image 0), the ground its own map (image 1)
export const GROUND_MATERIAL = 3
const LINEAR = 9729
const NEAREST = 9728
const CLAMP = 33071

function writeGlb(meshes, biome, images) {
  const chunks = []
  let offset = 0
  const bufferViews = []
  const accessors = []
  const add = (array, target, type, componentType, count, extra = {}) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    const padded = Math.ceil(bytes.length / 4) * 4
    const view = new Uint8Array(padded)
    view.set(bytes)
    chunks.push(view)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target })
    offset += padded
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra })
    return accessors.length - 1
  }
  const gltfMeshes = []
  const nodes = []
  for (const mesh of meshes) {
    const count = mesh.positions.length / 3
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < mesh.positions.length; i++) {
      min[i % 3] = Math.min(min[i % 3], mesh.positions[i])
      max[i % 3] = Math.max(max[i % 3], mesh.positions[i])
    }
    const attributes = { POSITION: add(mesh.positions, 34962, 'VEC3', 5126, count, { min, max }) }
    if (mesh.normals) attributes.NORMAL = add(mesh.normals, 34962, 'VEC3', 5126, count)
    if (mesh.uvs) attributes.TEXCOORD_0 = add(mesh.uvs, 34962, 'VEC2', 5126, count)
    const indices = add(mesh.indices, 34963, 'SCALAR', 5123, mesh.indices.length)
    gltfMeshes.push({ name: mesh.name, primitives: [{ attributes, indices, mode: 4, ...(mesh.material === undefined ? {} : { material: mesh.material }) }] })
    nodes.push({ name: mesh.name, mesh: gltfMeshes.length - 1 })
  }
  const imageViews = images.map((png) => {
    const padded = new Uint8Array(Math.ceil(png.length / 4) * 4)
    padded.set(png)
    chunks.push(padded)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length })
    offset += padded.length
    return bufferViews.length - 1
  })
  const glow = biome.glow ?? [0, 0, 0]
  const coloured = (texture) => ({ baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: texture }, metallicFactor: 0 })
  const json = {
    asset: { version: '2.0', generator: 'dcl-editor scripts/generate-terrain.mjs' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: gltfMeshes,
    materials: [
      // double-sided: a frond or a branch is one thin sheet of triangles, seen from either side
      { name: 'landscape', doubleSided: true, pbrMetallicRoughness: { ...coloured(0), roughnessFactor: 1 } },
      { name: 'water', pbrMetallicRoughness: { ...coloured(0), roughnessFactor: 0.15 } },
      { name: 'glow', pbrMetallicRoughness: { ...coloured(0), roughnessFactor: 0.6 }, emissiveFactor: toLinear(glow) },
      { name: 'ground', pbrMetallicRoughness: { ...coloured(1), roughnessFactor: 1 } }
    ],
    samplers: [
      { magFilter: NEAREST, minFilter: NEAREST, wrapS: CLAMP, wrapT: CLAMP },
      { magFilter: LINEAR, minFilter: LINEAR, wrapS: CLAMP, wrapT: CLAMP }
    ],
    images: imageViews.map((bufferView) => ({ bufferView, mimeType: 'image/png' })),
    textures: [{ sampler: 0, source: 0 }, { sampler: 1, source: 1 }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }]
  }
  return packGlb(json, chunks, offset)
}

function packGlb(json, chunks, offset) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4
  const total = 12 + 8 + jsonPadded + 8 + offset
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, 0x46546c67, true)
  dv.setUint32(4, 2, true)
  dv.setUint32(8, total, true)
  dv.setUint32(12, jsonPadded, true)
  dv.setUint32(16, 0x4e4f534a, true)
  out.fill(0x20, 20, 20 + jsonPadded)
  out.set(jsonBytes, 20)
  let at = 20 + jsonPadded
  dv.setUint32(at, offset, true)
  dv.setUint32(at + 4, 0x004e4942, true)
  at += 8
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

// ── an island's shore wave: a band around the shoreline the script rolls out and fades ──
// Built at the shore in the island's own frame; the script scales it about the centre from inside the
// island (hidden under the sand) out past the shore. u runs along the shore in metres / 3 so the foam
// texture repeats evenly, v across the band, as the Cozy Fishing rings are mapped.
const RING_SIDES = 96
const RING_INSIDE = 0.5
const RING_OUTSIDE = 1.6
// the script's largest scale, so the band never leaves the scene
export const RING_MAX_SCALE = 1.01

function shoreRing(field, sea, half = HALF) {
  const coast = []
  for (let k = 0; k <= RING_SIDES; k++) {
    const a = ((k % RING_SIDES) / RING_SIDES) * Math.PI * 2
    const dir = [Math.cos(a), Math.sin(a)]
    let r = 8
    while (r < half * 1.42 && field(dir[0] * r, dir[1] * r) > sea) r += 0.05
    coast.push({ dir, r })
  }
  const limit = (half - 0.2) / RING_MAX_SCALE
  const at = (c, r) => {
    const reach = Math.min(r, limit / Math.max(Math.abs(c.dir[0]), Math.abs(c.dir[1])))
    return [c.dir[0] * reach, 0, c.dir[1] * reach]
  }
  const positions = [], normals = [], uvs = [], indices = []
  let along = 0
  coast.forEach((c, k) => {
    if (k > 0) {
      const p = at(coast[k - 1], coast[k - 1].r), q = at(c, c.r)
      along += Math.hypot(q[0] - p[0], q[2] - p[2])
    }
    positions.push(...at(c, c.r - RING_INSIDE), ...at(c, c.r + RING_OUTSIDE))
    normals.push(0, 1, 0, 0, 1, 0)
    uvs.push(along / 3, 0, along / 3, 1)
    if (k > 0) {
      const b = k * 2
      // counter-clockwise seen from above
      indices.push(b - 2, b, b - 1, b - 1, b, b + 1)
    }
  })
  const chunks = []
  let offset = 0
  const bufferViews = [], accessors = []
  const add = (array, target, type, componentType, count, extra = {}) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4)
    padded.set(bytes)
    chunks.push(padded)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target })
    offset += padded.length
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra })
    return accessors.length - 1
  }
  const pos = Float32Array.from(positions)
  const count = pos.length / 3
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)))
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)))
  const attributes = {
    POSITION: add(pos, 34962, 'VEC3', 5126, count, { min, max }),
    NORMAL: add(Float32Array.from(normals), 34962, 'VEC3', 5126, count),
    TEXCOORD_0: add(Float32Array.from(uvs), 34962, 'VEC2', 5126, count)
  }
  const index = add(Uint16Array.from(indices), 34963, 'SCALAR', 5123, indices.length)
  const json = {
    asset: { version: '2.0', generator: 'dcl-editor scripts/generate-terrain.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'wave', mesh: 0 }],
    meshes: [{ name: 'wave', primitives: [{ attributes, indices: index, mode: 4, material: 0 }] }],
    // drawn by the script's own material; this one only keeps it see-through until then
    materials: [{ name: 'wave', alphaMode: 'BLEND', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0], metallicFactor: 0 } }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }]
  }
  return packGlb(json, chunks, offset)
}

// ── the Ocean's sea plane: one parcel of water, 1 m square scaled to 16 m by the script ──
// The Cozy Fishing water repeats its normal map every 25.6 m on a 1 km sea; a scene is seen from closer,
// so here it repeats every 12.8 m, 1.25 times a parcel. The script gives it its material.
export const SEA_TILE_M = 12.8
const PARCEL_M = 16

export function seaPlane() {
  const tiles = PARCEL_M / SEA_TILE_M
  const positions = Float32Array.from([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5])
  const normals = Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])
  const uvs = Float32Array.from([0, 0, tiles, 0, tiles, tiles, 0, tiles])
  const indices = Uint16Array.from([0, 2, 1, 0, 3, 2])
  const chunks = []
  let offset = 0
  const bufferViews = [], accessors = []
  const add = (array, target, type, componentType, count, extra = {}) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4)
    padded.set(bytes)
    chunks.push(padded)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target })
    offset += padded.length
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra })
    return accessors.length - 1
  }
  const attributes = {
    POSITION: add(positions, 34962, 'VEC3', 5126, 4, { min: [-0.5, 0, -0.5], max: [0.5, 0, 0.5] }),
    NORMAL: add(normals, 34962, 'VEC3', 5126, 4),
    TEXCOORD_0: add(uvs, 34962, 'VEC2', 5126, 4)
  }
  const index = add(indices, 34963, 'SCALAR', 5123, 6)
  const json = {
    asset: { version: '2.0', generator: 'dcl-editor scripts/generate-terrain.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'sea', mesh: 0 }],
    meshes: [{ name: 'sea', primitives: [{ attributes, indices: index, mode: 4, material: 0 }] }],
    materials: [{ name: 'sea', alphaMode: 'BLEND', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.18, 0.47, 0.44, 0.5], metallicFactor: 0.8, roughnessFactor: 0.0001 } }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }]
  }
  return packGlb(json, chunks, offset)
}

// ── thumbnail: the model itself, seen from the south and above, lit from the north-west ──
export function thumbnail(model, view = SIZE) {
  const size = 300
  const png = new PNG({ width: size, height: size })
  const depth = new Float32Array(size * size).fill(Infinity)
  for (let py = 0; py < size; py++) {
    const sky = mix3([0.62, 0.78, 0.93], [0.88, 0.93, 0.98], py / size)
    for (let px = 0; px < size; px++) png.data.set([...sky.map((v) => Math.round(v * 255)), 255], (py * size + px) * 4)
  }
  const tilt = (52 * Math.PI) / 180
  const scale = size / (view * 1.25)
  const light = [-0.45, 0.8, 0.4].map((v, _, l) => v / Math.hypot(...l))
  const project = (p) => [
    size / 2 + p[0] * scale,
    size * 0.5 - (p[1] * Math.cos(tilt) - p[2] * Math.sin(tilt)) * scale,
    -p[1] * Math.sin(tilt) - p[2] * Math.cos(tilt)
  ]
  for (const mesh of model.thumbnailMeshes ?? model.meshes) {
    if (mesh.material === undefined) continue
    const pos = (i) => [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]
    const col = (i) => [0, 1, 2].map((k) => (mesh.colors[i * 4 + k] / 255) ** (1 / 2.2))
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [ia, ib, ic] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]]
      const [a, b, c] = [pos(ia), pos(ib), pos(ic)]
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const len = Math.hypot(...n) || 1
      n = n.map((k) => k / len)
      const facing = n[0] * light[0] + n[1] * light[1] + n[2] * light[2]
      const lit = mesh.material === 2 ? 1.15 : 0.45 + 0.65 * Math.abs(facing)
      const colour = [0, 1, 2].map((k) => Math.min(1, ((col(ia)[k] + col(ib)[k] + col(ic)[k]) / 3) * lit))
      const [pa, pb, pc] = [project(a), project(b), project(c)]
      const minX = Math.max(0, Math.floor(Math.min(pa[0], pb[0], pc[0]))), maxX = Math.min(size - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0])))
      const minY = Math.max(0, Math.floor(Math.min(pa[1], pb[1], pc[1]))), maxY = Math.min(size - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1])))
      const area = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (pb[1] - pa[1])
      if (Math.abs(area) < 1e-9) continue
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const x = px + 0.5, y = py + 0.5
          const w0 = ((pb[0] - x) * (pc[1] - y) - (pc[0] - x) * (pb[1] - y)) / area
          const w1 = ((pc[0] - x) * (pa[1] - y) - (pa[0] - x) * (pc[1] - y)) / area
          const w2 = 1 - w0 - w1
          if (w0 < 0 || w1 < 0 || w2 < 0) continue
          const z = w0 * pa[2] + w1 * pb[2] + w2 * pc[2]
          const k = py * size + px
          if (z >= depth[k]) continue
          depth[k] = z
          png.data.set([...colour.map((value) => Math.round(value * 255)), 255], k * 4)
        }
      }
    }
  }
  return PNG.sync.write(png)
}

// ── the prefab's own files ──
export function prefabData(biome) {
  return {
    id: biome.id,
    name: biome.name,
    description: `${biome.description} ${PLACE_HINT}`,
    category: 'custom',
    group: 'Landscape',
    tags: biome.tags,
    version: '1.1.0',
    changelog: [
      { version: '1.1.0', notes: 'Coloured on phones too: the colours are textures now, since the mobile explorer ignores vertex colours and drew the landscape white. Each piece of a tree or rock is one flat colour per face now, without the soft shading from bottom to top it had; snowy pines have a white cap of their own.' },
      { version: '1.0.0', notes: 'Initial release: surroundings along the edge of a 2×2 scene, a flat 20 m middle, and a walkable collider.' }
    ],
    origin: { source: 'builtin' }
  }
}

export function prefabComposite(biome) {
  return {
    version: 1,
    components: [
      { name: 'core-schema::Name', data: { 0: { json: { value: biome.name } } } },
      {
        name: 'core::GltfContainer',
        // nothing visible is collided with; players walk on the coarse ground_collider
        data: { 0: { json: { src: '{assetPath}/landscape.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 3 } } }
      }
    ]
  }
}

const json = (value) => JSON.stringify(value, null, 2) + '\n'

function main() {
  for (const biome of BIOMES) {
    const dir = path.join(PREFABS, biome.slug)
    fs.mkdirSync(dir, { recursive: true })
    const model = landscapeModel(biome)
    fs.writeFileSync(path.join(dir, 'landscape.glb'), model.glb)
    fs.writeFileSync(path.join(dir, 'thumbnail.png'), thumbnail(model))
    fs.writeFileSync(path.join(dir, 'data.json'), json(prefabData(biome)))
    fs.writeFileSync(path.join(dir, 'composite.json'), json(prefabComposite(biome)))
    console.log(`${biome.slug}: ${(model.glb.length / 1024).toFixed(0)} KB, ${model.triangles} triangles + ${model.colliderTriangles} collider`)
  }
  // the Ocean's own files are written by hand; its sea plane and thumbnail are made here
  const ocean = path.join(PREFABS, OCEAN_SLUG)
  fs.writeFileSync(path.join(ocean, 'water/sea_plane.glb'), seaPlane())
  const island = islandModel()
  fs.writeFileSync(path.join(ocean, 'thumbnail.png'), oceanThumbnail(island))
  const dir = path.join(PREFABS, ISLAND.slug)
  fs.mkdirSync(path.join(dir, 'water'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'island.glb'), island.glb)
  fs.writeFileSync(path.join(dir, 'water/wave.glb'), island.wave)
  fs.writeFileSync(path.join(dir, 'thumbnail.png'), thumbnail(island, ISLAND_SIZE))
  console.log(`${ISLAND.slug}: ${(island.glb.length / 1024).toFixed(0)} KB, ${island.triangles} triangles + ${island.colliderTriangles} collider`)
  fs.mkdirSync(path.join(ocean, 'reef'), { recursive: true })
  for (let v = 0; v < REEF_VARIANTS; v++) {
    const reef = reefModel(v)
    fs.writeFileSync(path.join(ocean, `reef/reef_${v + 1}.glb`), reef.glb)
    console.log(`reef ${v + 1}: ${(reef.glb.length / 1024).toFixed(0)} KB, ${reef.triangles} triangles, ${reef.height.toFixed(1)} m high`)
  }
}

export const OCEAN_SLUG = 'landscape-ocean'

// The Ocean's card: open sea across a 2×2 scene with one Island in it.
export function oceanThumbnail(island) {
  const sea = new MeshBuilder()
  sea.quad([-HALF, SEA_LEVEL, -HALF], [-HALF, SEA_LEVEL, HALF], [HALF, SEA_LEVEL, HALF], [HALF, SEA_LEVEL, -HALF], [0.2, 0.6, 0.68])
  const seaMesh = { name: 'sea', material: 1, positions: Float32Array.from(sea.positions), normals: Float32Array.from(sea.normals), colors: Uint8Array.from(sea.colors), indices: Uint16Array.from(sea.indices) }
  return thumbnail({ meshes: [...island.meshes, seaMesh] })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
