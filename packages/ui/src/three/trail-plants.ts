import * as T from 'three'
import type { DistrictPlan } from '@dcl-editor/contract'
import { bounded, count, seededRandom } from './model-geometry'

export function grassTuft(radius: number, height: number, blades = 24, seed = 1) {
  bounded(radius, 'radius', 0.01, 10)
  bounded(height, 'height', 0.01, 10)
  count(blades, 'blades', 3, 256)
  const rng = seededRandom(seed)
  const vertices: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  for (let i = 0; i < blades; i++) {
    const a = 2.4 * i + rng() * 0.48
    const s = Math.sin(a),
      c = Math.cos(a)
    const spread = Math.sqrt(rng())
    const base = spread * radius * 0.62
    const h = height * (0.67 + 0.33 * rng()) * (1 - 0.35 * spread)
    const w = Math.min(h * 0.12, radius * 0.14) * (0.6 + 0.4 * rng())
    const lean = (0.1 + 0.26 * spread) * radius
    for (const t of [0, 0.58, 1]) {
      for (const side of t === 1 ? [0] : [-1, 1]) {
        const width = w * side * (1 - 0.63 * t)
        const r = base + lean * t * t
        vertices.push(c * r - s * width, t * h, s * r + c * width)
        uv.push(0.5 + side * 0.45 * (1 - 0.63 * t), t)
      }
    }
    const j = 5 * i
    for (const [a, b, c] of [
      [0, 2, 1],
      [2, 3, 1],
      [2, 4, 3]
    ])
      faces.push(j + a, j + b, j + c)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  return geometry
}

function segment(a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    length = Math.hypot(dx, dz)
  const ux = dx / length,
    uz = dz / length
  return {
    length,
    at(d: number, offset: number) {
      return { x: a.x + ux * d + uz * offset, z: a.z + uz * d - ux * offset }
    },
    distance(x: number, z: number) {
      const t = T.MathUtils.clamp((x - a.x) * ux + (z - a.z) * uz, 0, length)
      return Math.hypot(x - a.x - t * ux, z - a.z - t * uz)
    }
  }
}

export function plantingSites(plan: DistrictPlan, grass = false) {
  const { route, pond, lots, spec } = plan
  const { width, depth, border, seed, density } = spec
  const rng = seededRandom(seed ^ (grass ? 13873 : 739))
  const focal = route[route.length - 1]
  const paths = route.slice(1).map((p, i) => segment(route[i], p))
  const total = paths.reduce((sum, p) => sum + p.length, 0) - focal.radius
  const natural = border === 'flowers' || border === 'ferns'
  const limit = grass ? 280 : border === 'ferns' ? 88 : natural ? 155 : 105
  const count = Math.round(limit * density)
  const ring = Math.round(
    count * T.MathUtils.clamp((Math.PI * focal.radius) / (total + Math.PI * focal.radius), 0.32, 0.64)
  )
  const edge = plan.pathWidth / 2 + (spec.setting === 'city' ? 2.8 : 0.75)
  const sites: { x: number; z: number; size: number }[] = []
  for (const surround of [true, false]) {
    const target = surround ? ring : count - ring
    let placed = 0
    for (let i = 0; placed < target && i < target * 7; i++) {
      const size = grass ? 0.55 + 0.85 * rng() : (natural ? 0.77 : 1) * (0.7 + 0.78 * rng())
      const r = size * (grass ? 0.32 : natural ? 0.82 : 1.05)
      let x, z
      if (surround) {
        const a = Math.floor(i / 4) * 2.4 + rng() * 0.45
        const d = focal.radius + r + 0.12 + rng() ** 2 * 2.6
        x = focal.x + Math.sin(a) * d
        z = focal.z + Math.cos(a) * d
      } else {
        let along = ((Math.floor(i / 4) * 0.618034 + rng() * 0.065) % 1) * total
        const sign = i % 4 < 2 ? 1 : -1
        const across = sign * (edge + (grass ? -0.03 : r) + rng() ** 2 * (grass ? 1.75 : 3.4))
        let part = paths[0]
        for (const p of paths) {
          part = p
          if (along <= p.length) break
          along -= p.length
        }
        const point = part.at(along, across)
        x = point.x
        z = point.z
      }
      if (Math.min(x, width - x, z, depth - z) < r) continue
      if (route.some((a) => Math.hypot(a.x - x, a.z - z) < a.radius + r)) continue
      if (paths.some((p) => p.distance(x, z) < edge + (grass ? -0.04 : r))) continue
      if (pond && Math.hypot(x - pond.x, z - pond.z) < pond.radius + r) continue
      if (
        lots.some(
          (l) =>
            Math.abs(x - l.x) < (l.yaw ? l.depth : l.width) / 2 + 1 + r &&
            Math.abs(z - l.z) < (l.yaw ? l.width : l.depth) / 2 + 1 + r
        )
      )
        continue
      if (sites.some((p) => Math.hypot(x - p.x, z - p.z) < (p.size + size) * (grass ? 0.1 : 0.25))) continue
      sites.push({ x, z, size })
      placed++
    }
  }
  return sites
}
