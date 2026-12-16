import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Each corner has three points, one on each inset face. Share topology, never mutable buffers.
function topology() {
  const signs: number[] = [],
    normals: number[] = [],
    indices: number[] = []
  const directions = Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1))
  const point = (corner: number, axis: number) => {
    const sign = directions[corner]
    const normal = new Vector3().setComponent(axis, sign.getComponent(axis))
    signs.push(...sign.toArray())
    normals.push(...normal.toArray())
    return sign.clone().add(normal)
  }
  function panel(...vertices: Vector3[]) {
    const offset = signs.length / 3 - vertices.length
    const [a, b, c] = vertices
    const forward = b.clone().sub(a).cross(c.clone().sub(a)).dot(a) > 0
    for (let i = 1; i < vertices.length - 1; i++) {
      indices.push(offset, offset + (forward ? i : i + 1), offset + (forward ? i + 1 : i))
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3
    for (const corner of [0, 1 << axis]) {
      panel(
        point(corner, axis),
        point(corner | (1 << u), axis),
        point(corner | (1 << u) | (1 << v), axis),
        point(corner | (1 << v), axis)
      )
    }
    for (const start of [0, 1 << u, 1 << v, (1 << u) | (1 << v)]) {
      const end = start | (1 << axis)
      panel(point(start, u), point(end, u), point(end, v), point(start, v))
    }
  }
  for (let i = 0; i < 8; i++) panel(point(i, 0), point(i, 1), point(i, 2))
  return { signs, normals, indices }
}

const { signs, normals, indices } = topology()
export function bevelBox(w: number, h: number, d: number, r: number, tiled = false) {
  if (!(r > 0)) {
    const box = new BoxGeometry(w, h, d)
    if (!tiled) return box
    const uv = box.getAttribute('uv')
    const longest = Math.max(w, h, d)
    if (!(longest > 0)) return box
    // BoxGeometry emits the two X faces, then Y, then Z, four UVs per face.
    for (let i = 0; i < uv.count; i++) {
      const u = i < 8 ? d : w
      const v = i >= 8 && i < 16 ? d : h
      uv.setXY(i, uv.getX(i) * u / longest, uv.getY(i) * v / longest)
    }
    return box
  }
  if (r > Math.min(w, h, d) * 0.24) return new RoundedBoxGeometry(w, h, d, 1, r)
  const inside = [w / 2 - r, h / 2 - r, d / 2 - r]
  const positions = signs.map((s, i) => s * inside[i % 3] + normals[i] * r)
  const uv: number[] = []
  const scale = 1 / Math.max(w, h, d)
  const edge = Math.SQRT2 * r
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < 6; i++) {
      const x = (i < 2 ? inside[(axis + 1) % 3] : inside[axis]) * 2 * scale
      const y = (i < 2 ? inside[(axis + 2) % 3] * 2 : edge) * scale
      uv.push(0, 0, x, 0, x, y, 0, y)
    }
  }
  for (let i = 0; i < 8; i++) uv.push(0, 0, edge * scale, 0, (edge * scale) / 2, (Math.sqrt(3) * edge * scale) / 2)
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setAttribute('uv', new Float32BufferAttribute(uv, 2))
    .setIndex(indices)
}
