// Builds the built-in Resource Node's two models: the boulder a player mines (grey stone with gold veins showing
// through) and the gold-ore lump that lands in their hand. Both are low-poly and flat-shaded, in the same hand-made
// style as the terrain's boulders, so a node reads as a real thing to mine and not a placeholder.
//
//   node scripts/generate-resource-node.mjs   writes packages/kit/prefabs/resource-node/models/{rock,ore}.glb
//
// The output is deterministic (a seeded shape): scripts/generate-resource-node.test.mjs regenerates both and checks
// the committed files are byte-identical. The rock stands on its origin, so the node's Transform is its foot; the
// lump is centred on its origin, which is where the hand holds it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mesh, writeGlb } from './generate-leaderboard.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MODELS = path.join(ROOT, 'packages/kit/prefabs/resource-node/models')
export const ROCK_GLB = path.join(MODELS, 'rock.glb')
export const ORE_GLB = path.join(MODELS, 'ore.glb')
const GENERATOR = 'dcl-editor scripts/generate-resource-node.mjs'

/** The rock's size in metres: wide, a little deep, knee-to-waist high. */
export const ROCK_SIZE = { width: 1.3, height: 0.95, depth: 1.1 }
/** The lump's size in metres: a fist of ore. */
export const ORE_SIZE = 0.2

function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// An icosahedron split `detail` times and pushed out to the unit sphere: the triangles of a smooth ball.
function sphere(detail) {
  const p = (1 + Math.sqrt(5)) / 2
  let vertices = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]]
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l) }
  vertices = vertices.map(unit)
  for (let d = 0; d < detail; d++) {
    const cache = new Map()
    const mid = (a, b) => {
      const k = a < b ? `${a},${b}` : `${b},${a}`
      if (!cache.has(k)) {
        vertices.push(unit(vertices[a].map((x, i) => (x + vertices[b][i]) / 2)))
        cache.set(k, vertices.length - 1)
      }
      return cache.get(k)
    }
    faces = faces.flatMap(([a, b, c]) => {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]
    })
  }
  return { vertices, faces }
}

// A lumpy stone: the ball's points pushed in and out by a few seeded waves, then stretched to `size`.
function lumpy(detail, seed, roughness, size) {
  const random = seeded(seed)
  const phases = Array.from({ length: 6 }, () => random() * Math.PI * 2)
  const { vertices, faces } = sphere(detail)
  const points = vertices.map(([x, y, z]) => {
    const shape = 1 + roughness * (Math.sin(3 * x + phases[0]) * Math.cos(4 * y + phases[1]) +
      0.5 * Math.sin(5 * z + phases[2]) * Math.cos(4 * x + phases[3]) +
      0.25 * Math.sin(11 * x + 7 * y + phases[4]) * Math.cos(8 * z + phases[5]))
    return [x * shape * size[0], y * shape * size[1], z * shape * size[2]]
  })
  return { points, faces }
}

function addShape(mesh, { points, faces }, offset = [0, 0, 0]) {
  const at = (i) => points[i].map((v, k) => v + offset[k])
  for (const [a, b, c] of faces) mesh.triangle(at(a), at(b), at(c))
}

// The boulder's points, its foot flattened so it sits on the ground instead of on a point.
function boulder() {
  const half = [ROCK_SIZE.width / 2, ROCK_SIZE.height / 2, ROCK_SIZE.depth / 2]
  const shape = lumpy(2, 7, 0.22, [half[0], half[1] / 0.75, half[2]])
  const floor = -half[1] / 0.75 * 0.5
  shape.points = shape.points.map(([x, y, z]) => [x, Math.max(y, floor) - floor, z])
  return shape
}

// Gold showing through the stone: small nuggets set into the boulder's upper half, each half sunk into it.
function veins(rock) {
  const random = seeded(23)
  const mesh = new Mesh()
  const tops = rock.points.filter(([, y]) => y > ROCK_SIZE.height * 0.25)
  for (let i = 0; i < 14; i++) {
    const [x, y, z] = tops[Math.floor(random() * tops.length)]
    const size = 0.07 + random() * 0.08
    const nugget = lumpy(0, 31 + i, 0.25, [size, size * 0.8, size])
    addShape(mesh, nugget, [x, y, z])
  }
  return mesh
}

const srgbToLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)

function material(name, color, { roughness, metallic = 0, glow = 0 }) {
  const linear = srgbToLinear(hex(color))
  return {
    name,
    pbrMetallicRoughness: { baseColorFactor: [...linear, 1], metallicFactor: metallic, roughnessFactor: roughness },
    emissiveFactor: linear.map((v) => Math.min(1, v * glow))
  }
}

const STONE = material('stone', 0x8a8378, { roughness: 0.95 })
// a little glow so the gold reads in shade and on a phone
const GOLD = material('gold', 0xf2b632, { roughness: 0.35, metallic: 0.7, glow: 0.25 })

export function rockGlb() {
  const shape = boulder()
  const stone = new Mesh()
  addShape(stone, shape)
  return writeGlb([{ name: 'stone', mesh: stone, material: 0 }, { name: 'gold', mesh: veins(shape), material: 1 }], [STONE, GOLD], GENERATOR)
}

// Mostly gold, with chips of the stone it came from still stuck to it.
export function oreGlb() {
  const r = ORE_SIZE / 2
  const gold = new Mesh()
  addShape(gold, lumpy(1, 41, 0.25, [r, r * 0.75, r * 0.85]))
  const stone = new Mesh()
  const random = seeded(43)
  for (let i = 0; i < 3; i++) {
    const a = random() * Math.PI * 2, b = (random() - 0.5) * Math.PI / 3
    const at = [Math.cos(a) * Math.cos(b) * r * 0.75, Math.sin(b) * r * 0.6, Math.sin(a) * Math.cos(b) * r * 0.7]
    const size = r * (0.35 + random() * 0.15)
    addShape(stone, lumpy(0, 47 + i, 0.25, [size, size * 0.8, size]), at)
  }
  return writeGlb([{ name: 'stone', mesh: stone, material: 0 }, { name: 'gold', mesh: gold, material: 1 }], [STONE, GOLD], GENERATOR)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(MODELS, { recursive: true })
  for (const [file, glb] of [[ROCK_GLB, rockGlb()], [ORE_GLB, oreGlb()]]) {
    fs.writeFileSync(file, glb)
    console.log(`resource-node/models/${path.basename(file)}: ${(glb.length / 1024).toFixed(1)} KB`)
  }
}
