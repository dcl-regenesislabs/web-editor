// Builds the built-in Shop's models: the shop stand, and what its default items look like in a hand.
// - shop.glb: the Sell Point's sibling. The same wooden counter with a gold coin on its front for "money here", under
//   a blue striped awning instead of a red one, with a shelf of goods behind it and two crates on the counter, so a
//   player tells the place to buy from the place to sell at. It stands on its origin; the customer side faces -z.
// - torch.glb and pickaxe.glb: held items, centred on their grip. Carry holds a look in the curled fingers with no
//   turn of its own: the axis through the fist is z, and with the arm hanging -y points up. So the handle runs
//   through the fist and is tilted up from +z towards -y (HELD_TILT), the flame or the head on top, where a player
//   behind the avatar sees it.
//
//   node scripts/generate-shop.mjs   writes packages/kit/prefabs/shop/models/{shop,torch,pickaxe}.glb
//
// The output is deterministic: scripts/generate-shop.test.mjs regenerates them and checks the committed files are
// byte-identical.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mesh, writeGlb } from './generate-leaderboard.mjs'
import { AWNING_TOP, COUNTER, COUNTER_TOP, box, cylinder, facingFront, hexahedron, material } from './generate-sell-point.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MODELS = path.join(ROOT, 'packages/kit/prefabs/shop/models')
export const SHOP_GLB = path.join(MODELS, 'shop.glb')
export const TORCH_GLB = path.join(MODELS, 'torch.glb')
export const PICKAXE_GLB = path.join(MODELS, 'pickaxe.glb')
const GENERATOR = 'dcl-editor scripts/generate-shop.mjs'

/** The shelf of goods behind the counter: its top board, and how far it stands behind the counter's back. */
export const SHELF = { top: 1.86, gap: 0.2, depth: 0.32 }
export const SHOP_PARTS = ['wood', 'counter-top', 'awning-blue', 'awning-cream', 'gold', 'goods-red', 'goods-green', 'goods-purple']

function shop() {
  const parts = Object.fromEntries(SHOP_PARTS.map((name) => [name, new Mesh()]))
  const w = COUNTER.width / 2, d = COUNTER.depth / 2

  box(parts.wood, [-w, 0, -d], [w, COUNTER.height, d])
  box(parts['counter-top'], [-w - 0.06, COUNTER.height, -d - 0.06], [w + 0.06, COUNTER_TOP, d + 0.06])
  for (const y of [0.3, 0.62]) box(parts['counter-top'], [-w + 0.04, y, -d - 0.02], [w - 0.04, y + 0.05, -d])

  const post = 0.05
  const front = -d - 0.02
  const frontTop = AWNING_TOP - 0.38
  // the shelf: two side boards, three shelves, and the back posts that hold the awning
  const shelfFront = d + SHELF.gap, shelfBack = shelfFront + SHELF.depth
  for (const x of [-w + 0.02, w - 0.02 - 2 * post]) {
    box(parts.wood, [x, COUNTER_TOP, front], [x + 2 * post, frontTop, front + 2 * post])
    box(parts.wood, [x, 0, shelfFront], [x + 2 * post, AWNING_TOP, shelfBack])
  }
  const shelves = [0.5, 1.18, SHELF.top]
  for (const y of shelves) box(parts['counter-top'], [-w + 0.02, y - 0.04, shelfFront], [w - 0.02, y, shelfBack])
  box(parts.wood, [-w + 0.02, 0, shelfBack - 0.02], [w - 0.02, SHELF.top, shelfBack])

  // goods on the two lower shelves: jars and boxes in three colours
  const goods = ['goods-red', 'goods-green', 'goods-purple']
  const mid = (shelfFront + shelfBack) / 2
  shelves.slice(0, 2).forEach((y, row) => {
    for (let i = 0; i < 5; i++) {
      const x = -w + 0.2 + i * ((2 * w - 0.4) / 4)
      const mesh = parts[goods[(i + row) % goods.length]]
      if ((i + row) % 2 === 0) cylinder(mesh, [x, y, mid], 0.09, 0.24, (p) => p, 12)
      else box(mesh, [x - 0.1, y, mid - 0.1], [x + 0.1, y + 0.2, mid + 0.1])
    }
  })

  // the awning slopes from the shelf's top down over the customer, in stripes, with a short valance at its front edge
  const stripes = 8
  const left = -w - 0.12, span = 2 * (w + 0.12)
  const rearZ = shelfBack + 0.06, foreZ = front - 0.32
  const slope = (z) => frontTop + ((z - foreZ) / (rearZ - foreZ)) * (AWNING_TOP + 0.04 - frontTop)
  for (let i = 0; i < stripes; i++) {
    const mesh = i % 2 === 0 ? parts['awning-blue'] : parts['awning-cream']
    const x0 = left + (i / stripes) * span, x1 = left + ((i + 1) / stripes) * span
    hexahedron(mesh, (x, y, z) => {
      const at = z ? rearZ : foreZ
      return [x ? x1 : x0, slope(at) + (y ? 0.04 : 0), at]
    })
    box(mesh, [x0, frontTop - 0.2, foreZ - 0.02], [x1, slope(foreZ), foreZ + 0.02])
  }

  // the gold coin on the front, and two crates on the counter's ends, clear of the middle
  cylinder(parts.gold, [0, COUNTER.height * 0.47, -d], 0.17, 0.03, facingFront, 28)
  cylinder(parts.gold, [0, COUNTER.height * 0.47, -d - 0.03], 0.12, 0.015, facingFront, 28)
  box(parts.wood, [-w + 0.08, COUNTER_TOP, -0.12], [-w + 0.36, COUNTER_TOP + 0.22, 0.16])
  box(parts['goods-green'], [w - 0.34, COUNTER_TOP, -0.08], [w - 0.1, COUNTER_TOP + 0.16, 0.16])
  return parts
}

const MATERIALS = [
  material('wood', 0x7a4b2a, { roughness: 0.9 }),
  material('counter-top', 0xb07a44, { roughness: 0.8 }),
  material('awning-blue', 0x2f6fd6, { roughness: 0.85 }),
  material('awning-cream', 0xf4ecd8, { roughness: 0.85 }),
  material('gold', 0xf2b632, { roughness: 0.35, metallic: 0.7, glow: 0.25 }),
  material('goods-red', 0xd9483b, { roughness: 0.6 }),
  material('goods-green', 0x3fae5a, { roughness: 0.6 }),
  material('goods-purple', 0x8e5bd6, { roughness: 0.6 })
]

export function shopGlb() {
  const parts = shop()
  return writeGlb(SHOP_PARTS.map((name, material) => ({ name, mesh: parts[name], material })), MATERIALS, GENERATOR)
}

// a quarter turn about x: the cylinder's y axis comes to point along +z, the axis through a fist
const alongGrip = ([x, y, z]) => [x, -z, y]

/** Degrees a held item's handle is tilted up out of the fist: the torch nearly upright, the pickaxe less. */
export const HELD_TILT = { torch: 82, pickaxe: 60 }

// a turn about x taking +z towards -y, applied after the shape's own turn and to where it is placed
function tilted(degrees) {
  const a = (degrees * Math.PI) / 180
  const rot = ([x, y, z]) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
  return { rot, turn: (inner) => (p) => rot(inner(p)), at: (p) => rot(p) }
}

/** A cone along y from a ring of `radius` at 0 to a point at `height`, turned by `turn`, then moved to `at`. */
function cone(mesh, at, radius, height, turn, segments = 10) {
  const place = (p) => turn(p).map((v, i) => v + at[i])
  const ring = Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * radius, 0, Math.sin(a) * radius]
  })
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments
    mesh.triangle(place(ring[i]), place([0, height, 0]), place(ring[j]))
    mesh.triangle(place([0, 0, 0]), place(ring[j]), place(ring[i]))
  }
}

/** The torch, metres along the grip: the handle runs from HANDLE_START to the head, and the flame tops it. */
export const TORCH = { handleStart: -0.16, head: 0.24, flameTop: 0.54 }
export const TORCH_PARTS = ['handle', 'wrap', 'flame', 'flame-core']

function torch() {
  const parts = Object.fromEntries(TORCH_PARTS.map((name) => [name, new Mesh()]))
  const tilt = tilted(HELD_TILT.torch)
  const along = (z) => tilt.at([0, 0, z])
  const up = tilt.turn(alongGrip)
  cylinder(parts.handle, along(TORCH.handleStart), 0.022, TORCH.head - TORCH.handleStart, up, 10)
  cylinder(parts.wrap, along(TORCH.head - 0.02), 0.04, 0.08, up, 10)
  // a teardrop of flame: a short cone down into the wrap and a tall one up to the tip, meeting at its widest ring
  const widest = TORCH.head + 0.12
  const flip = (p) => up([p[0], -p[1], -p[2]])
  cone(parts.flame, along(widest), 0.07, TORCH.flameTop - widest, up, 10)
  cone(parts.flame, along(widest), 0.07, 0.08, flip, 10)
  cone(parts['flame-core'], along(widest + 0.01), 0.045, (TORCH.flameTop - widest) * 0.75, up, 8)
  cone(parts['flame-core'], along(widest + 0.01), 0.045, 0.06, flip, 8)
  return parts
}

const TORCH_MATERIALS = [
  material('handle', 0x7a4b2a, { roughness: 0.9 }),
  material('wrap', 0x5a3a22, { roughness: 1 }),
  material('flame', 0xff7a1a, { roughness: 1, glow: 1 }),
  material('flame-core', 0xffe066, { roughness: 1, glow: 1 })
]

export function torchGlb() {
  const parts = torch()
  return writeGlb(TORCH_PARTS.map((name, material) => ({ name, mesh: parts[name], material })), TORCH_MATERIALS, GENERATOR)
}

/** The pickaxe, metres along the grip: the handle, and the head across it at the top. */
export const PICKAXE = { handleStart: -0.14, head: 0.42 }
export const PICKAXE_PARTS = ['handle', 'head']

function pickaxe() {
  const parts = Object.fromEntries(PICKAXE_PARTS.map((name) => [name, new Mesh()]))
  const tilt = tilted(HELD_TILT.pickaxe)
  cylinder(parts.handle, tilt.at([0, 0, PICKAXE.handleStart]), 0.02, PICKAXE.head + 0.03 - PICKAXE.handleStart, tilt.turn(alongGrip), 10)
  // the head: a thick middle round the handle and two blades tapering out along y, curving a little towards the grip
  hexahedron(parts.head, (x, y, z) => tilt.rot([x ? 0.03 : -0.03, y ? 0.04 : -0.04, PICKAXE.head + (z ? 0.035 : -0.035)]))
  for (const side of [-1, 1]) {
    hexahedron(parts.head, (x, y, z) => {
      const out = y ? 0.21 : 0.04
      const half = y ? 0.006 : 0.025
      const drop = y ? -0.05 : 0
      // the far blade is mirrored in y, so it is mirrored in x as well: two mirrors keep the faces' winding
      const across = (x ? half : -half) * side
      return tilt.rot([across, side * out, PICKAXE.head + drop + (z ? half : -half)])
    })
  }
  return parts
}

const PICKAXE_MATERIALS = [
  material('handle', 0x7a4b2a, { roughness: 0.9 }),
  material('head', 0xb8c0c8, { roughness: 0.45, metallic: 0.3 })
]

export function pickaxeGlb() {
  const parts = pickaxe()
  return writeGlb(PICKAXE_PARTS.map((name, material) => ({ name, mesh: parts[name], material })), PICKAXE_MATERIALS, GENERATOR)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(MODELS, { recursive: true })
  for (const [file, glb] of [[SHOP_GLB, shopGlb()], [TORCH_GLB, torchGlb()], [PICKAXE_GLB, pickaxeGlb()]]) {
    fs.writeFileSync(file, glb)
    console.log(`shop/models/${path.basename(file)}: ${(glb.length / 1024).toFixed(1)} KB`)
  }
}
