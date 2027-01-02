import * as T from 'three'
import { bounded, checkVertices, count, keepUVs, type Point3 } from './model-geometry'
import { MODEL_VERTEX_LIMIT } from './protocol'
import { flipped, mergeParts } from './build-passes'

export type Section = readonly [number, number, number, number, number?]
export function point(p: Point3): T.Vector3 {
  if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw Error('Use finite [x,y,z] points')
  return new T.Vector3(...p)
}

function grid(rows: number, cols: number, sample: (u: number, v: number) => T.Vector3): T.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    index: number[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        v = j / rows
      pos.push(...sample(u, v).toArray())
      uv.push(u, v)
      if (i && j) {
        const d = j * (cols + 1) + i,
          a = d - cols - 2
        index.push(a, a + 1, d, a, d, d - 1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return keepUVs(g)
}

export function shell(sections: Section[], sides = 24, steps = 4, profile = 2): T.BufferGeometry {
  if (!Number.isFinite(profile) || profile < 2) throw Error('Loft profile must be a finite number of at least 2.')
  count(sections.length, 'sections', 2, MODEL_VERTEX_LIMIT)
  count(sides, 'sides', 4, MODEL_VERTEX_LIMIT)
  count(steps, 'steps', 1, 12)
  const rows = (sections.length - 1) * steps
  checkVertices((rows + 1) * (sides + 1) + 2 * sides)
  const centers = sections.map(([x, y, z]) => point([x, y, z]))
  const widths = sections.map(([, , , a, b = a]) => point([a, b, 0]))
  if (widths.some((v) => v.x < 0 || v.y < 0)) throw Error('Section radii must be positive or zero at a tip')
  if (centers.some((p, i) => i && p.distanceToSquared(centers[i - 1]) < 1e-12))
    throw Error('Separate adjacent sections')
  const curve = new T.CatmullRomCurve3(centers)
  const spans = new T.CatmullRomCurve3(widths, false, 'catmullrom', 0.35)
  const tangent = curve.getTangent(0)
  const up = Math.abs(tangent.y) > 0.94 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)
  up.addScaledVector(tangent, -tangent.dot(up)).normalize()
  const frames = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows,
      next = curve.getTangent(t)
    up.applyQuaternion(new T.Quaternion().setFromUnitVectors(tangent, next))
    tangent.copy(next)
    const size = spans.getPoint(t)
    return {
      p: curve.getPoint(t),
      a: up.clone().multiplyScalar(Math.max(0.0001, size.x)),
      b: next.clone().cross(up).multiplyScalar(Math.max(0.0001, size.y))
    }
  })
  const rim = Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * 2 * Math.PI
    const x = Math.cos(angle), y = Math.sin(angle)
    if (profile === 2) return [x, y]
    // Normalize first so both powers cannot underflow near a square corner.
    const max = Math.max(Math.abs(x), Math.abs(y))
    const a = x / max, b = y / max
    const scale = (Math.abs(a) ** profile + Math.abs(b) ** profile) ** (-1 / profile)
    return [a * scale, b * scale]
  })
  const g = grid(rows, sides, (u, v) => {
    const f = frames[Math.round(v * rows)]
    const [a, b] = rim[Math.round(u * sides) % sides]
    return f.p.clone().addScaledVector(f.a, a).addScaledVector(f.b, b)
  })
  const n = g.getAttribute('normal')
  const tex = g.getAttribute('uv')
  const distance = [0]
  for (let j = 1; j <= rows; j++) distance.push(distance[j - 1] + frames[j].p.distanceTo(frames[j - 1].p))
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= sides; i++) tex.setY(j * (sides + 1) + i, distance[j] / distance[rows])
  for (let j = 0; j <= rows; j++) {
    const first = j * (sides + 1),
      last = first + sides
    const normal = new T.Vector3()
      .fromBufferAttribute(n, first)
      .add(new T.Vector3().fromBufferAttribute(n, last))
      .normalize()
    for (const k of [first, last]) n.setXYZ(k, normal.x, normal.y, normal.z)
  }
  const index = g.getIndex()!
  const faces = Array.from(index.array)
  const positions = Array.from(g.getAttribute('position').array),
    normals = Array.from(n.array),
    coords = Array.from(tex.array)
  // Separate planar islands keep the caps inside the first and last painted bands.
  for (const end of [0, 1]) {
    const start = positions.length / 3
    const offset = end * rows * (sides + 1)
    for (let i = 0; i < sides; i++) {
      const k = 3 * (offset + i)
      positions.push(positions[k], positions[k + 1], positions[k + 2])
      normals.push(normals[k], normals[k + 1], normals[k + 2])
      const angle = (i * 2 * Math.PI) / sides
      coords.push(0.5 + 0.48 * Math.cos(angle), end + (end ? -1 : 1) * 0.006 * (1 + Math.sin(angle)))
    }
    for (let i = 1; i < sides - 1; i++) {
      if (end) faces.push(start, start + i, start + i + 1)
      else faces.push(start, start + i + 1, start + i)
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  return g.setIndex(faces)
}

export function gridSurface(geometry: T.BufferGeometry, rows: number, sides: number) {
  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  return (around: number, along: number, offset = 0): Point3 => {
    const u = bounded(around, 'around', 0, 1) * sides
    const v = bounded(along, 'along', 0, 1) * rows
    if (!Number.isFinite(offset)) throw Error('Use a finite surface offset')
    const i = Math.min(sides - 1, Math.floor(u)), j = Math.min(rows - 1, Math.floor(v))
    const x = u - i, y = v - j
    // Follow the diagonal used by grid so a stripe stays on the actual faces.
    const a = j * (sides + 1) + i, b = a + (x >= y ? 1 : sides + 1), c = a + sides + 2
    const sample = (values: typeof positions) => new T.Vector3().fromBufferAttribute(values, a)
      .multiplyScalar(1 - Math.max(x, y))
      .addScaledVector(new T.Vector3().fromBufferAttribute(values, b), Math.abs(x - y))
      .addScaledVector(new T.Vector3().fromBufferAttribute(values, c), Math.min(x, y))
    const p = sample(positions)
    if (offset) p.addScaledVector(sample(normals).normalize(), offset)
    return p.toArray()
  }
}

export function sheet(rows: number, cols: number, sample: (u: number, v: number) => T.Vector3, tileSize?: number, both = true) {
  count(rows, 'rows', 1, MODEL_VERTEX_LIMIT)
  count(cols, 'columns', 1, MODEL_VERTEX_LIMIT)
  checkVertices((rows + 1) * (cols + 1) * (both ? 2 : 1))
  const side = grid(rows, cols, sample)
  if (tileSize) {
    // Use the average length of each strip to keep grain continuous across curved rows.
    const uv = side.getAttribute('uv'), pos = side.getAttribute('position')
    const widths = new Float64Array(cols + 1), heights = new Float64Array(rows + 1)
    const p = new T.Vector3(), q = new T.Vector3()
    for (let i = 0; i < pos.count; i++) {
      const x = i % (cols + 1), y = Math.floor(i / (cols + 1))
      p.fromBufferAttribute(pos, i)
      if (x) widths[x] += p.distanceTo(q.fromBufferAttribute(pos, i - 1)) / (rows + 1)
      if (y) heights[y] += p.distanceTo(q.fromBufferAttribute(pos, i - cols - 1)) / (cols + 1)
    }
    for (const lengths of [widths, heights]) {
      for (let i = 1; i < lengths.length; i++) lengths[i] += lengths[i - 1]
    }
    for (let i = 0; i < pos.count; i++) uv.setXY(i, widths[i % (cols + 1)] / tileSize, heights[Math.floor(i / (cols + 1))] / tileSize)
  }
  return both ? keepUVs(mergeParts([side, flipped(side)])) : side
}

export function canopy(left: Point3[], ridge: Point3[], right: Point3[], tileSize?: number, [rows, cols]: [number, number] = [16, 8]) {
  const rails = [left, ridge, right].map((points) => {
    count(points.length, 'rail points', 2, MODEL_VERTEX_LIMIT)
    return new T.CatmullRomCurve3(points.map(point))
  })
  const sample = (u: number, v: number) => {
    const [a, b, c] = rails.map((curve) => curve.getPoint(v))
    // Interpolate the supplied midline, not a Bezier handle.
    return b
      .multiplyScalar(4 * u * (1 - u))
      .addScaledVector(a, (1 - u) * (1 - 2 * u))
      .addScaledVector(c, u * (2 * u - 1))
  }
  return { geometry: sheet(rows, cols, sample, tileSize), sample }
}
