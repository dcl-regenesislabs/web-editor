// Makes the sea prefab's ripple colour map (bright crests; phones draw no normal maps, so the colour carries the
// ripples there) and its thumbnail. The normal map is fishing-islands' PoolBake_normal. Run: node scripts/generate-sea.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'packages/kit/prefabs/sea')

// Waves with whole-number frequencies repeat exactly across the tile, so the texture has no seams.
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const waves = Array.from({ length: 22 }, (_, k) => {
  const f = 2 + Math.floor(rand() * (3 + k * 0.6))
  const angle = rand() * Math.PI * 2
  return { fx: Math.round(Math.cos(angle) * f), fz: Math.round(Math.sin(angle) * f), amp: 1 / (1 + k * 0.35), phase: rand() * Math.PI * 2 }
}).filter((w) => w.fx !== 0 || w.fz !== 0)
const warp = Array.from({ length: 4 }, () => ({ fx: 1 + Math.floor(rand() * 3), fz: 1 + Math.floor(rand() * 3), phase: rand() * Math.PI * 2 }))

function height(u, v) {
  // a little domain warp, periodic too, so crests bend instead of running straight
  let du = 0, dv = 0
  for (const w of warp) {
    du += Math.sin(2 * Math.PI * (w.fx * u + w.fz * v) + w.phase) * 0.012
    dv += Math.cos(2 * Math.PI * (w.fz * u - w.fx * v) + w.phase) * 0.012
  }
  let h = 0
  for (const w of waves) h += w.amp * Math.sin(2 * Math.PI * (w.fx * (u + du) + w.fz * (v + dv)) + w.phase)
  return h
}

function field(size) {
  const h = new Float32Array(size * size)
  let lo = Infinity, hi = -Infinity
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = height(x / size, y / size)
    h[y * size + x] = value
    lo = Math.min(lo, value); hi = Math.max(hi, value)
  }
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) / (hi - lo)
  return h
}

function colourMap(size) {
  const h = field(size), png = new PNG({ width: size, height: size })
  for (let i = 0; i < h.length; i++) {
    // mostly mid-tone, lifting to white along the crests
    const crest = Math.max(0, (h[i] - 0.68) / 0.32)
    const v = 0.78 + 0.22 * crest * crest
    png.data.set([v * 255, v * 255, v * 255, 255].map(Math.round), i * 4)
  }
  return PNG.sync.write(png)
}

function thumbnail(size) {
  const h = field(size), png = new PNG({ width: size, height: size })
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const depth = y / size, crest = Math.max(0, (h[y * size + x] - 0.7) / 0.3)
    const r = 0.1 + 0.2 * (1 - depth) + 0.6 * crest, g = 0.45 + 0.25 * (1 - depth) + 0.45 * crest, b = 0.55 + 0.2 * (1 - depth) + 0.3 * crest
    png.data.set([r, g, b].map((c) => Math.round(Math.min(1, c) * 255)).concat(255), (y * size + x) * 4)
  }
  return PNG.sync.write(png)
}

fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true })
fs.writeFileSync(path.join(OUT, 'textures/ripple_colour.png'), colourMap(256))
fs.writeFileSync(path.join(OUT, 'thumbnail.png'), thumbnail(256))
console.log('wrote', OUT)
