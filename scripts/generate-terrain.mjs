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
  const size = pow2(Math.ceil(Math.sqrt(keys.size)))
  const png = new PNG({ width: size, height: size })
  for (const [key, index] of keys) png.data.set([...key.split(',').map(Number), 255], index * 4)
  const uvs = meshes.map((mesh, m) => {
    const out = new Float32Array((mesh.positions.length / 3) * 2)
    for (const [corners, index] of perMesh[m]) {
      const uv = [((index % size) + 0.5) / size, (Math.floor(index / size) + 0.5) / size]
      for (const v of corners) out.set(uv, v * 2)
    }
    return out
  })
  return { png: PNG.sync.write(png), uvs, colours: keys.size }
}

/** Metres from (x, z) to the scene's nearest edge. */
const edgeDistance = (x, z) => Math.min(HALF - Math.abs(x), HALF - Math.abs(z))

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
function grid(field, cells) {
  const n = cells + 1
  const step = SIZE / cells
  const positions = new Float32Array(n * n * 3)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -HALF + i * step, z = -HALF + j * step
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
  return { positions, indices, n }
}

function gridNormals({ positions, n }) {
  const normals = new Float32Array(positions.length)
  const y = (i, j) => positions[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 3 + 1]
  const step = SIZE / (n - 1)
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
const CACTUS = [0.3, 0.52, 0.28]
const CACTUS_LIGHT = [0.42, 0.64, 0.34]

function pine(mesh, x, y, z, s, turn, snowy) {
  mesh.box(x, z, 0.36 * s, 0.36 * s, y - 0.3, y + 0.7 * s, TRUNK, turn)
  for (const [radius, base, height] of [[1.3, 0.55, 1.6], [0.98, 1.35, 1.35], [0.66, 2.05, 1.2]]) {
    mesh.cone(x, z, y + base * s, y + (base + height) * s, radius * s, 0, 7, [NEEDLES, snowy ? SNOW : NEEDLES_LIGHT], turn)
  }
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
  // a trunk that leans and curves, then a crown of drooping leaves
  const lean = [Math.cos(turn) * 0.25, Math.sin(turn) * 0.25]
  let px = x, pz = z, py = y - 0.2
  for (let k = 0; k < 4; k++) {
    const nx = px + lean[0] * s * (k + 1) * 0.35, nz = pz + lean[1] * s * (k + 1) * 0.35, ny = py + 1.1 * s
    mesh.cone(px, pz, py, ny, 0.2 * s, 0.17 * s, 5, PALM_TRUNK, turn)
    px = nx
    pz = nz
    py = ny
  }
  for (let l = 0; l < 6; l++) {
    const a = turn + (l / 6) * Math.PI * 2, len = 2 * s
    const mid = [px + Math.cos(a) * len * 0.55, py + 0.35 * s, pz + Math.sin(a) * len * 0.55]
    const tip = [px + Math.cos(a) * len, py - 0.55 * s, pz + Math.sin(a) * len]
    const side = [Math.cos(a + Math.PI / 2) * 0.35 * s, Math.sin(a + Math.PI / 2) * 0.35 * s]
    const crown = [px, py, pz]
    mesh.triangle(crown, [mid[0] + side[0], mid[1], mid[2] + side[1]], mid, PALM_LEAF)
    mesh.triangle(crown, mid, [mid[0] - side[0], mid[1], mid[2] - side[1]], PALM_LEAF)
    mesh.triangle([mid[0] + side[0], mid[1], mid[2] + side[1]], tip, mid, PALM_LEAF)
    mesh.triangle(mid, tip, [mid[0] - side[0], mid[1], mid[2] - side[1]], PALM_LEAF)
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

/** Where pieces stand: inside their band from the edge, apart from each other, never in the flat middle. */
function spots(rand, count, from, to, spacing, taken) {
  const out = []
  for (let tries = 0; tries < 5000 && out.length < count; tries++) {
    const x = (rand() * 2 - 1) * HALF, z = (rand() * 2 - 1) * HALF
    const edge = edgeDistance(x, z)
    if (edge < from || edge > to) continue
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
    const spacing = piece.kind === 'rock' || piece.kind === 'lava' ? 1.6 : 2.3
    for (const { x, z } of spots(rand, piece.count, from, to, spacing, taken)) {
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

function waterFrame(level, colour) {
  // a sea along every edge: four strips from the scene's edge to where the beach rises
  const mesh = new MeshBuilder()
  const inner = HALF - 3.2, y = level
  const o = [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]]
  const i = [[-inner, -inner], [inner, -inner], [inner, inner], [-inner, inner]]
  for (let k = 0; k < 4; k++) {
    const a = o[k], b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k]
    mesh.quad([a[0], y, a[1]], [d[0], y, d[1]], [c[0], y, c[1]], [b[0], y, b[1]], colour)
  }
  return mesh
}

function colliderMesh(field, boxes) {
  const ground = grid(field, COLLIDER_CELLS)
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
const GROUND_MATERIAL = 3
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
      { name: 'landscape', pbrMetallicRoughness: { ...coloured(0), roughnessFactor: 1 } },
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

// ── thumbnail: the model itself, seen from the south and above, lit from the north-west ──
export function thumbnail(model) {
  const size = 300
  const png = new PNG({ width: size, height: size })
  const depth = new Float32Array(size * size).fill(Infinity)
  for (let py = 0; py < size; py++) {
    const sky = mix3([0.62, 0.78, 0.93], [0.88, 0.93, 0.98], py / size)
    for (let px = 0; px < size; px++) png.data.set([...sky.map((v) => Math.round(v * 255)), 255], (py * size + px) * 4)
  }
  const tilt = (52 * Math.PI) / 180
  const scale = size / (SIZE * 1.25)
  const light = [-0.45, 0.8, 0.4].map((v, _, l) => v / Math.hypot(...l))
  const project = (p) => [
    size / 2 + p[0] * scale,
    size * 0.5 - (p[1] * Math.cos(tilt) - p[2] * Math.sin(tilt)) * scale,
    -p[1] * Math.sin(tilt) - p[2] * Math.cos(tilt)
  ]
  for (const mesh of model.meshes) {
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
      { version: '1.1.0', notes: 'Coloured on phones too: the colours are textures now, since the mobile explorer ignores vertex colours and drew the landscape white.' },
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
