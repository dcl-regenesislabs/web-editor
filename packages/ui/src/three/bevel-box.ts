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
export function bevelBox(w: number, h: number, d: number, r: number, tiled?: 'wood' | 'stone' | 'surface') {
  if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(d)) {
    const hint = [w, h, d].some(n => typeof n === 'function') ? ' For a Vector3, call length().' : ''
    throw Error('craft.box size needs finite [width, height, depth].' + hint)
  }
  if (!Number.isFinite(r)) throw Error('craft.box bevel must be a finite number.')
  const timber = tiled === 'wood'
  const scale = timber || tiled === 'stone' ? 1 : 1 / (Math.max(w, h, d) || 1)
  const shortest = Math.min(w, h, d)
  if (!(r > 0) || r > shortest * 0.24) {
    const box = r > 0 ? new RoundedBoxGeometry(w, h, d, 1, r) : new BoxGeometry(w, h, d)
    if (!tiled || (r > 0 && tiled === 'surface')) return box
    const uv = box.getAttribute('uv')
    // RoundedBoxGeometry assigns each side its flat span and two eighth-circle arcs.
    const inset = r > 0 ? Math.min(r, shortest / 2) * (2 - Math.PI / 2) : 0
    for (let i = 0; i < uv.count; i++) {
      const axis = Math.floor(3 * i / uv.count)
      const width = (axis === 0 ? d : w) - inset
      const height = (axis === 1 ? d : h) - inset
      const u = uv.getX(i) * width * scale, v = uv.getY(i) * height * scale
      if (timber && width > height) uv.setXY(i, -v, u)
      else uv.setXY(i, u, v)
    }
    return box
  }
  const inside = [w / 2 - r, h / 2 - r, d / 2 - r]
  const positions = signs.map((s, i) => s * inside[i % 3] + normals[i] * r)
  const uv: number[] = []
  const edge = Math.SQRT2 * r
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < 6; i++) {
      const x = (i < 2 ? inside[(axis + 1) % 3] : inside[axis]) * 2 * scale
      const y = (i < 2 ? inside[(axis + 2) % 3] * 2 : edge) * scale
      if (timber && x > y) uv.push(0, 0, 0, x, -y, x, -y, 0)
      else uv.push(0, 0, x, 0, x, y, 0, y)
    }
  }
  for (let i = 0; i < 8; i++) uv.push(0, 0, edge * scale, 0, (edge * scale) / 2, (Math.sqrt(3) * edge * scale) / 2)
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setAttribute('uv', new Float32BufferAttribute(uv, 2))
    .setIndex(indices)
}
