// Builds the built-in Daily Reward's model: a treasure chest on a low stone plinth. A wooden box with a rounded lid,
// gold bands over both and a gold lock on its front, so it reads as "something to open" from across a scene and on a
// phone. It stands on its origin; the front, with the lock, faces -z.
//
//   node scripts/generate-daily-reward.mjs   writes packages/kit/prefabs/daily-reward/models/chest.glb
//
// The output is deterministic: scripts/generate-daily-reward.test.mjs regenerates it and checks the committed file is
// byte-identical.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Mesh, writeGlb } from './generate-leaderboard.mjs'
import { box, cylinder, facingFront, hexahedron, material } from './generate-sell-point.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CHEST_GLB = path.join(ROOT, 'packages/kit/prefabs/daily-reward/models/chest.glb')
const GENERATOR = 'dcl-editor scripts/generate-daily-reward.mjs'

export const PLINTH = { width: 1.2, depth: 0.85, height: 0.18 }
export const CHEST = { width: 0.95, depth: 0.6, height: 0.48 }
/** The lid is half a cylinder over the box, so the chest's top is the box's height plus half its depth. */
export const CHEST_TOP = PLINTH.height + CHEST.height + CHEST.depth / 2
export const CHEST_PARTS = ['stone', 'wood', 'wood-dark', 'gold']

const LID_STEPS = 10

// a curved shell around the x axis through (y0, z 0): radius r0..r1, angle a0..a1 from the front (-z) over the top
function arc(mesh, x0, x1, y0, r0, r1, a0, a1) {
  hexahedron(mesh, (x, y, z) => {
    const r = y ? r1 : r0, a = z ? a1 : a0
    return [x ? x1 : x0, y0 + r * Math.sin(a), -r * Math.cos(a)]
  })
}

function chest() {
  const parts = Object.fromEntries(CHEST_PARTS.map((name) => [name, new Mesh()]))
  const p = { w: PLINTH.width / 2, d: PLINTH.depth / 2 }
  box(parts.stone, [-p.w, 0, -p.d], [p.w, PLINTH.height, p.d])

  const w = CHEST.width / 2, d = CHEST.depth / 2
  const base = PLINTH.height, top = base + CHEST.height
  box(parts.wood, [-w, base, -d], [w, top, d])
  // darker planks across the front and back, proud of the box
  for (const y of [base + 0.15, base + 0.31]) {
    box(parts['wood-dark'], [-w + 0.03, y, -d - 0.012], [w - 0.03, y + 0.025, -d])
    box(parts['wood-dark'], [-w + 0.03, y, d], [w - 0.03, y + 0.025, d + 0.012])
  }

  // the lid: half a cylinder of planks, with a gold band near each end and gold trim along its front edge
  for (let i = 0; i < LID_STEPS; i++) {
    const a0 = (i / LID_STEPS) * Math.PI, a1 = ((i + 1) / LID_STEPS) * Math.PI
    arc(parts.wood, -w, w, top, d - 0.05, d, a0, a1)
    arc(parts.wood, -w, -w + 0.02, top, 0, d - 0.05, a0, a1)
    arc(parts.wood, w - 0.02, w, top, 0, d - 0.05, a0, a1)
    for (const x of [-w + 0.1, w - 0.18]) arc(parts.gold, x, x + 0.08, top, d, d + 0.018, a0, a1)
  }
  box(parts.gold, [-w - 0.01, top - 0.03, -d - 0.015], [w + 0.01, top + 0.012, -d + 0.02])

  // the bands carried down the box, its corners, and the lock
  for (const x of [-w + 0.1, w - 0.18]) {
    box(parts.gold, [x, base, -d - 0.018], [x + 0.08, top, -d])
    box(parts.gold, [x, base, d], [x + 0.08, top, d + 0.018])
  }
  for (const x of [-w - 0.012, w - 0.05]) for (const z of [-d - 0.012, d - 0.05]) box(parts.gold, [x, base, z], [x + 0.062, base + 0.06, z + 0.062])
  box(parts.gold, [-0.085, top - 0.17, -d - 0.03], [0.085, top + 0.02, -d])
  cylinder(parts['wood-dark'], [0, top - 0.085, -d - 0.03], 0.025, 0.012, facingFront, 16)
  return parts
}

const MATERIALS = [
  material('stone', 0x8a8580, { roughness: 0.95 }),
  material('wood', 0x8b5a2b, { roughness: 0.85 }),
  material('wood-dark', 0x4f2f17, { roughness: 0.9 }),
  // the Sell Point's and the Shop's gold, a little glow so it reads in shade and on a phone
  material('gold', 0xf2b632, { roughness: 0.35, metallic: 0.7, glow: 0.25 })
]

export function chestGlb() {
  const parts = chest()
  return writeGlb(CHEST_PARTS.map((name, material) => ({ name, mesh: parts[name], material })), MATERIALS, GENERATOR)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(CHEST_GLB), { recursive: true })
  const glb = chestGlb()
  fs.writeFileSync(CHEST_GLB, glb)
  console.log(`daily-reward/models/chest.glb: ${(glb.length / 1024).toFixed(1)} KB`)
}
