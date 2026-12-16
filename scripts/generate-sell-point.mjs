// Builds the built-in Sell Point's model: a market stall. A wooden counter with a gold coin on its front, a stack of
// coins on top, four posts and a striped awning, low-poly and flat-shaded like the Resource Node's rock, so the
// buyer reads as a place to sell from and not a placeholder box.
//
//   node scripts/generate-sell-point.mjs   writes packages/kit/prefabs/sell-point/models/stall.glb
//
// The output is deterministic: scripts/generate-sell-point.test.mjs regenerates it and checks the committed file is
// byte-identical. The stall stands on its origin; the customer side faces -z, and what a player sells sits on the
// counter's middle at COUNTER_TOP, the height the Sell Point puts it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mesh, writeGlb } from './generate-leaderboard.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const STALL_GLB = path.join(ROOT, 'packages/kit/prefabs/sell-point/models/stall.glb')
const GENERATOR = 'dcl-editor scripts/generate-sell-point.mjs'

/** The counter in metres: as wide as a market table, waist high. */
export const COUNTER = { width: 1.6, height: 0.96, depth: 0.7 }
/** Where the counter's top surface is: a sold item is drawn sitting on it. */
export const COUNTER_TOP = 1.04
/** The awning's highest point, at the back. */
export const AWNING_TOP = 2.3
export const STALL_PARTS = ['wood', 'counter-top', 'awning-red', 'awning-cream', 'gold']

/** Six faces through eight corners, corner(ix, iy, iz) with each index 0 or 1; any sheared box keeps its winding. */
export function hexahedron(mesh, corner) {
  const c = (x, y, z) => corner(x, y, z)
  mesh.quad(c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0))
  mesh.quad(c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1))
  mesh.quad(c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1))
  mesh.quad(c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0))
  mesh.quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1))
  mesh.quad(c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0))
}

export function box(mesh, min, max) {
  hexahedron(mesh, (x, y, z) => [x ? max[0] : min[0], y ? max[1] : min[1], z ? max[2] : min[2]])
}

/** A coin or a disc: a cylinder along y from 0 to `height`, turned by `turn`, then moved to `at`. */
export function cylinder(mesh, at, radius, height, turn = (p) => p, segments = 20) {
  const place = (p) => turn(p).map((v, i) => v + at[i])
  const ring = (y) => Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * radius, y, Math.sin(a) * radius]
  })
  const bottom = ring(0), top = ring(height)
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments
    mesh.quad(place(bottom[i]), place(top[i]), place(top[j]), place(bottom[j]))
    mesh.triangle(place([0, height, 0]), place(top[j]), place(top[i]))
    mesh.triangle(place([0, 0, 0]), place(bottom[i]), place(bottom[j]))
  }
}

// a quarter turn about x: the cylinder's y axis comes to point at -z, out of the counter's front
export const facingFront = ([x, y, z]) => [x, z, -y]

function stall() {
  const parts = Object.fromEntries(STALL_PARTS.map((name) => [name, new Mesh()]))
  const w = COUNTER.width / 2, d = COUNTER.depth / 2

  box(parts.wood, [-w, 0, -d], [w, COUNTER.height, d])
  box(parts['counter-top'], [-w - 0.06, COUNTER.height, -d - 0.06], [w + 0.06, COUNTER_TOP, d + 0.06])
  // planks across the front, a hand's depth proud of it
  for (const y of [0.3, 0.62]) box(parts['counter-top'], [-w + 0.04, y, -d - 0.02], [w - 0.04, y + 0.05, -d])

  const post = 0.05
  const front = -d - 0.02, back = d - 0.02
  const frontTop = AWNING_TOP - 0.38
  for (const x of [-w + 0.02, w - 0.02 - 2 * post]) {
    box(parts.wood, [x, COUNTER_TOP, front], [x + 2 * post, frontTop, front + 2 * post])
    box(parts.wood, [x, COUNTER_TOP, back], [x + 2 * post, AWNING_TOP, back + 2 * post])
  }

  // the awning slopes from the back posts down over the customer, in stripes, with a short valance at its front edge
  const stripes = 8
  const left = -w - 0.12, span = 2 * (w + 0.12)
  const rearZ = back + 0.18, foreZ = front - 0.32
  const slope = (z) => frontTop + ((z - foreZ) / (rearZ - foreZ)) * (AWNING_TOP + 0.04 - frontTop)
  for (let i = 0; i < stripes; i++) {
    const mesh = i % 2 === 0 ? parts['awning-red'] : parts['awning-cream']
    const x0 = left + (i / stripes) * span, x1 = left + ((i + 1) / stripes) * span
    hexahedron(mesh, (x, y, z) => {
      const at = z ? rearZ : foreZ
      return [x ? x1 : x0, slope(at) + (y ? 0.04 : 0), at]
    })
    box(mesh, [x0, frontTop - 0.2, foreZ - 0.02], [x1, slope(foreZ), foreZ + 0.02])
  }

  // a gold coin on the front for "money here", and a small stack of them on the counter's right end
  cylinder(parts.gold, [0, COUNTER.height * 0.47, -d], 0.17, 0.03, facingFront, 28)
  cylinder(parts.gold, [0, COUNTER.height * 0.47, -d - 0.03], 0.12, 0.015, facingFront, 28)
  for (let i = 0; i < 4; i++) cylinder(parts.gold, [w - 0.22 + (i % 2) * 0.012, COUNTER_TOP + i * 0.026, 0.12], 0.075, 0.022)
  cylinder(parts.gold, [w - 0.4, COUNTER_TOP, 0.18], 0.075, 0.022)
  return parts
}

export const srgbToLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)

export function material(name, color, { roughness, metallic = 0, glow = 0 }) {
  const linear = srgbToLinear(hex(color))
  return {
    name,
    pbrMetallicRoughness: { baseColorFactor: [...linear, 1], metallicFactor: metallic, roughnessFactor: roughness },
    emissiveFactor: linear.map((v) => Math.min(1, v * glow))
  }
}

const MATERIALS = [
  material('wood', 0x7a4b2a, { roughness: 0.9 }),
  material('counter-top', 0xb07a44, { roughness: 0.8 }),
  material('awning-red', 0xe0364f, { roughness: 0.85 }),
  material('awning-cream', 0xf4ecd8, { roughness: 0.85 }),
  // the same gold as the Resource Node's ore, a little glow so it reads in shade and on a phone
  material('gold', 0xf2b632, { roughness: 0.35, metallic: 0.7, glow: 0.25 })
]

export function stallGlb() {
  const parts = stall()
  return writeGlb(STALL_PARTS.map((name, material) => ({ name, mesh: parts[name], material })), MATERIALS, GENERATOR)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(STALL_GLB), { recursive: true })
  const glb = stallGlb()
  fs.writeFileSync(STALL_GLB, glb)
  console.log(`sell-point/models/stall.glb: ${(glb.length / 1024).toFixed(1)} KB`)
}
