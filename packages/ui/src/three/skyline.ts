import * as T from 'three'
import { DEFAULT_SEA_LEVEL, type DistrictSpec } from '@dcl-editor/contract'
import { seededRandom } from './model-geometry'

type Perimeter = { left: number; right: number; near: number; far: number }

export function skyline(spec: DistrictSpec, edge: Perimeter, heightAt: (x: number, z: number) => number) {
  const { width, depth, seed } = spec
  const { skyline: shape, rock, ground, sky } = spec.custom!
  const city = shape === 'city'
  const margins = [edge.near, width - edge.right, depth - edge.far, edge.left]
  const tide = spec.map?.edge === 'sea' ? DEFAULT_SEA_LEVEL : 0
  const random = seededRandom(seed ^ 0x52373)
  const corners = [
    [0, 0, edge.left, edge.near], [width, 0, edge.right, edge.near],
    [width, depth, edge.right, edge.far], [0, depth, edge.left, edge.far]
  ]
  const ring = new T.Group()
  ring.name = 'Skyline'
  for (const far of [true, false]) {
    const vertices: number[] = []
    const indices: number[] = []
    const phase = random() * Math.PI * 2
    const size = Math.min(1, Math.min(width, depth) / 40) * (far ? 1 : .57)
    const scale = size * (city ? 10 : shape === 'coast' ? 4.2 : 7.5)
    const spacing = city ? 2.4 : 1.15
    const xSteps = Math.ceil(width / spacing), zSteps = Math.ceil(depth / spacing)
    const count = 2 * (xSteps + zSteps)
    const peaks = Math.max(3, Math.round((width + depth) / 15))
    const vertex = (x: number, y: number, z: number) => vertices.push(x, y, z) / 3 - 1
    const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d)
    let step = 0
    for (const [side, from] of corners.entries()) {
      const to = corners[(side + 1) % 4]
      const steps = side % 2 ? zSteps : xSteps
      const clear = margins[side] < .05
      for (let i = 0; i < steps; i++, step++) {
        const t = i / steps
        const at = (n: number) => from[n] + (to[n] - from[n]) * t
        const x = at(0), z = at(1)
        const dx = at(2) - x, dz = at(3) - z
        const base = Math.max(tide, heightAt(x, z))
        const angle = step * Math.PI * 2 / count
        const wave = .5 + .32 * Math.sin(phase + peaks * angle) + .18 * Math.cos(3 * phase + (peaks - 2) * angle)
        const height = scale * ((far ? .12 : .035) + .74 * wave * wave + random() * (city ? .36 : .2))
        const outer = far ? .015 : .455
        const inner = outer + .20 + (far ? .23 : .33) * random()
        const u = x + dx * inner, v = z + dz * inner
        const floor = Math.max(0, Math.max(tide, heightAt(u, v)) - .22)
        const top = Math.max(base, floor) + height
        if (city) {
          if (clear) continue
          const next = (n: number) => from[n] + (to[n] - from[n]) * (i + 1) / steps
          const a = next(0), b = next(1)
          const ex = next(2) - a, ez = next(3) - b
          const p = a + ex * inner, q = b + ez * inner
          const foot = Math.max(0, Math.min(floor, heightAt(p, q)) - .2)
          const l = vertex(u, foot, v), r = vertex(p, foot, q)
          const tl = vertex(u, top, v), tr = vertex(p, top, q)
          const bl = vertex(x + dx * outer, top, z + dz * outer)
          const br = vertex(a + ex * outer, top, b + ez * outer)
          quad(l, r, tr, tl)
          quad(tl, tr, br, bl)
          quad(l, tl, bl, vertex(x + dx * outer, foot, z + dz * outer))
          quad(r, vertex(a + ex * outer, foot, b + ez * outer), br, tr)
        } else {
          const middle = outer + .19
          const start = vertex(u, floor, v)
          vertex(x + dx * middle, base + height * (.32 + .38 * random()), z + dz * middle)
          vertex(x + dx * outer, top, z + dz * outer)
          if (clear) continue
          const next = (start + 3) % (3 * count)
          quad(start, next, next + 1, start + 1)
          quad(start + 1, next + 1, next + 2, start + 2)
        }
      }
    }
    if (!indices.length) continue
    const geometry = new T.BufferGeometry().setIndex(indices)
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geometry.computeVertexNormals()
    const color = new T.Color(rock ?? ground).lerp(new T.Color(sky.mistColor ?? sky.horizon), far ? .48 : .04)
    const material = new T.MeshStandardMaterial({ color, roughness: 1, emissive: color.clone().multiplyScalar(far ? .32 : .04) })
    ring.add(new T.Mesh(geometry, material))
  }
  return ring
}
