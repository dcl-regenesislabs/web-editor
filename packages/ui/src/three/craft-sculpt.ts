import * as T from 'three'
import { bounded, count, keepUVs, type Point3 } from './model-geometry'
import { point } from './craft-surfaces'

type Volume = readonly [number, number, number, number, number, number, number?, 'cut'?]

function field(parts: Volume[], blend: number) {
  count(parts.length, 'volumes', 1, 48)
  const bounds = new T.Box3()
  const shapes = parts.map(([x, y, z, w, h, d, r, op], i) => {
    const c = point([x, y, z]),
      size = point([w, h, d])
    const small = Math.min(w, h, d)
    if (small <= 0 || (op && (op !== 'cut' || !i))) throw Error('Use positive half sizes and start with a solid')
    if (!op) bounds.union(new T.Box3(c.clone().sub(size), c.clone().add(size)))
    const bevel = r === undefined ? undefined : bounded(r, 'corner', 0, small)
    return { x, y, z, w, h, d, small, bevel, cut: op === 'cut' }
  })
  const span = bounds.getSize(new T.Vector3())
  const diameter = Math.max(span.x, span.y, span.z)
  bounded(diameter, 'diameter', 0.0001, 2000)
  const k = bounded(blend, 'blend', 0, diameter)
  function sample(x: number, y: number, z: number) {
    let dist = Infinity
    for (const s of shapes) {
      const a = Math.abs(x - s.x),
        b = Math.abs(y - s.y),
        c = Math.abs(z - s.z)
      let d: number
      if (s.bevel === undefined) {
        d = (Math.sqrt((a / s.w) ** 2 + (b / s.h) ** 2 + (c / s.d) ** 2) - 1) * s.small
      } else {
        const u = a - s.w + s.bevel,
          v = b - s.h + s.bevel,
          w = c - s.d + s.bevel
        d =
          Math.sqrt(Math.max(0, u) ** 2 + Math.max(0, v) ** 2 + Math.max(0, w) ** 2) +
          Math.min(0, Math.max(u, v, w)) -
          s.bevel
      }
      const current = s.cut ? -dist : dist
      const h = k ? Math.max(0, k - Math.abs(current - d)) / k : 0
      dist = (s.cut ? -1 : 1) * (Math.min(current, d) - k * h * h * 0.25)
    }
    return dist
  }
  return { bounds, diameter, sample }
}

const edges = Array.from({ length: 8 }, (_, i) => [1, 2, 4].filter((b) => !(i & b)).map((b) => [i, i + b])).flat()

// One vertex per intersected cell. Each crossing grid edge joins the four adjacent cells.
export function sculptGeometry(parts: Volume[], blend = 0, detail = 36, subdivide = false) {
  const { bounds, diameter, sample } = field(parts, blend)
  const step = diameter / count(detail, 'detail', 12, 72)
  bounds.expandByScalar(step * 2 + blend)
  const size = bounds.getSize(new T.Vector3())
  const [nx, ny, nz] = size.toArray().map((n) => Math.ceil(n / step) + 1)
  if (nx * ny * nz > 850000) throw Error('Reduce the blend radius or sampling detail')
  const strides = [1, nx, nx * ny]
  const values = new Float32Array(nx * ny * nz)
  const cells = new Int32Array(values.length).fill(-1)
  const pos: number[] = [],
    faces: number[] = []
  const offsets = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
  const origin = bounds.min
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        const v = sample(origin.x + x * step, origin.y + y * step, origin.z + z * step)
        values[i] = v
        if (v <= 0 && (!x || !y || !z || x === nx - 1 || y === ny - 1 || z === nz - 1))
          throw Error('Blend extends beyond bounds. Use a smaller blend.')
      }
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const i = x + y * nx + z * nx * ny
        const inside = values[i] < 0
        if (!offsets.some((o) => values[i + o] < 0 !== inside)) continue
        let a = 0,
          b = 0,
          c = 0,
          n = 0
        for (const [j, l] of edges) {
          const p = values[i + offsets[j]],
            q = values[i + offsets[l]]
          if (p < 0 === q < 0) continue
          const t = T.MathUtils.clamp(p / (p - q), 0.001, 0.999)
          a += (j & 1) + (l - j === 1 ? t : 0)
          b += ((j >> 1) & 1) + (l - j === 2 ? t : 0)
          c += (j >> 2) + (l - j === 4 ? t : 0)
          n++
        }
        const id = (cells[i] = pos.length / 3)
        pos.push(origin.x + (x + a / n) * step, origin.y + (y + b / n) * step, origin.z + (z + c / n) * step)
        for (let axis = 0; axis < 3; axis++) {
          if (values[i + strides[axis]] < 0 === inside) continue
          const u = strides[(axis + 1) % 3],
            v = strides[(axis + 2) % 3]
          const j = cells[i - u],
            l = cells[i - u - v],
            m = cells[i - v]
          if (j < 0 || l < 0 || m < 0) throw Error('Incomplete sculpt surface')
          if (inside) faces.push(id, j, l, id, l, m)
          else faces.push(id, m, l, id, l, j)
        }
      }
  if (!faces.length) throw Error('Empty sculpt. Check the cuts and thickness.')
  const vertices: T.Vector3[] = []
  for (let i = 0; i < pos.length; i += 3) vertices.push(new T.Vector3().fromArray(pos, i))
  const smooth = subdivide ? split(vertices, faces) : faces
  const g = new T.BufferGeometry().setFromPoints(vertices).setIndex(smooth)
  g.computeVertexNormals()
  return projectUV(g, diameter)
}

// Loop subdivision on the closed mesh, before any texture seams are introduced.
function split(points: T.Vector3[], triangles: number[]) {
  const neighbors = points.map(() => new Set<number>())
  const mid = new Map<number, number>()
  const next: T.Vector3[] = []
  const count = points.length
  const edge = (a: number, b: number, c: number) => {
    neighbors[a].add(b)
    neighbors[b].add(a)
    const key = Math.min(a, b) * count + Math.max(a, b)
    let id = mid.get(key)
    if (id === undefined) {
      id = next.length
      mid.set(key, id)
      next.push(
        points[a]
          .clone()
          .add(points[b])
          .multiplyScalar(3 / 8)
      )
    }
    next[id].addScaledVector(points[c], 1 / 8)
    return id + count
  }
  const result: number[] = []
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2]
    const x = edge(a, b, c),
      y = edge(b, c, a),
      z = edge(c, a, b)
    result.push(a, x, z, x, b, y, z, y, c, x, y, z)
  }
  const moved = points.map((p, i) => {
    const n = neighbors[i].size,
      beta = n === 3 ? 3 / 16 : 3 / (8 * n)
    const q = p.clone().multiplyScalar(1 - n * beta)
    for (const j of neighbors[i]) q.addScaledVector(points[j], beta)
    return q
  })
  for (let i = 0; i < count; i++) points[i] = moved[i]
  for (const p of next) points.push(p)
  return result
}

// Choose projection per face and share vertices only inside one chart. For tiling finishes.
export function projectUV(g: T.BufferGeometry, scale: number) {
  bounded(scale, 'tile size', 0.00001, 10000)
  const src = g.getAttribute('position'),
    norm = g.getAttribute('normal')
  const pos: number[] = [],
    normal: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const used = new Map<number, number>()
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const index = g.index
  const at = (i: number) => (index ? index.getX(i) : i)
  for (let i = 0; i < (index?.count ?? src.count); i += 3) {
    a.fromBufferAttribute(src, at(i))
    b.fromBufferAttribute(src, at(i + 1))
    c.fromBufferAttribute(src, at(i + 2))
    const n = b.sub(a).cross(c.sub(a))
    const abs = n.toArray().map(Math.abs)
    const axis = abs.indexOf(Math.max(...abs)),
      sign = n.getComponent(axis) < 0 ? -1 : 1
    for (let j = 0; j < 3; j++) {
      const id = at(i + j),
        key = id * 6 + axis * 2 + (sign > 0 ? 1 : 0)
      let out = used.get(key)
      if (out === undefined) {
        out = pos.length / 3
        used.set(key, out)
        const p = a.fromBufferAttribute(src, id)
        pos.push(p.x, p.y, p.z)
        normal.push(norm.getX(id), norm.getY(id), norm.getZ(id))
        uv.push((sign * p.getComponent((axis + 1) % 3)) / scale + 0.5, p.getComponent((axis + 2) % 3) / scale + 0.5)
      }
      indices.push(out)
    }
  }
  const out = new T.BufferGeometry().setIndex(indices)
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return keepUVs(out)
}
