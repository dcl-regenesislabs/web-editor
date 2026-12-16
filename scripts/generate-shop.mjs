// Builds the built-in Shop's model: a shop stand, the Sell Point's sibling. The same wooden counter with a gold coin
// on its front for "money here", under a blue striped awning instead of a red one, with a shelf of goods behind it
// and two crates on the counter, so a player tells the place to buy from the place to sell at.
//
//   node scripts/generate-shop.mjs   writes packages/kit/prefabs/shop/models/shop.glb
//
// The output is deterministic: scripts/generate-shop.test.mjs regenerates it and checks the committed file is
// byte-identical. The stand stands on its origin; the customer side faces -z.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mesh, writeGlb } from './generate-leaderboard.mjs'
import { AWNING_TOP, COUNTER, COUNTER_TOP, box, cylinder, facingFront, hexahedron, material } from './generate-sell-point.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const SHOP_GLB = path.join(ROOT, 'packages/kit/prefabs/shop/models/shop.glb')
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(SHOP_GLB), { recursive: true })
  const glb = shopGlb()
  fs.writeFileSync(SHOP_GLB, glb)
  console.log(`shop/models/shop.glb: ${(glb.length / 1024).toFixed(1)} KB`)
}
