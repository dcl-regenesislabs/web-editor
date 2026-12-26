import { BoxGeometry, Vector2, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { it, expect } from 'vitest'
import { bevelBox } from './bevel-box'

it('rejects malformed procedural dimensions before exporting a broken model', () => {
  const span = new Vector3(0, 8, 0)
  expect(() => Reflect.apply(bevelBox, null, [0.72, span.length, 1.18, 0.045])).toThrow(/size.*length\(\)/)
  expect(() => bevelBox(1, 1, NaN, 0)).toThrow(/size/)
  expect(() => bevelBox(1, 1, 1, Infinity)).toThrow(/bevel/)
})

it('keeps flat panels and large radii unchanged', () => {
  expect(bevelBox(2, 1, 1, 0)).toBeInstanceOf(BoxGeometry)
  expect(bevelBox(2, 1, 1, 0.4)).toBeInstanceOf(RoundedBoxGeometry)
})

it('keeps stone at one tile per metre on different sized blocks', () => {
  for (const width of [0.5, 2]) for (const r of [0, 0.02, 0.09]) {
    const box = bevelBox(width, 0.4, 0.3, r, 'stone')
    const p = box.getAttribute('position'), uv = box.getAttribute('uv')
    let edges = 0
    for (let i = 1; i < p.count; i++) {
      const dx = Math.abs(p.getX(i) - p.getX(i - 1))
      if (dx < width / 2 || p.getY(i) !== p.getY(i - 1) || p.getZ(i) !== p.getZ(i - 1)) continue
      expect(Math.hypot(uv.getX(i) - uv.getX(i - 1), uv.getY(i) - uv.getY(i - 1))).toBeCloseTo(dx, 4)
      edges++
    }
    expect(edges).toBeGreaterThan(2)
  }
})

it('seals the chamfers with outward triangles and uniform texture density', () => {
  const box = bevelBox(4, 1, 2, 0.016)
  box.computeBoundingBox()
  expect(box.boundingBox?.getSize(new Vector3()).toArray()).toEqual([4, 1, 2])
  const pos = box.getAttribute('position'),
    normal = box.getAttribute('normal'),
    uv = box.getAttribute('uv')
  const edges = new Map<string, number>()
  expect(pos.count).toBe(96)
  const index = box.getIndex()!
  expect(index.count).toBe(44 * 3)
  for (let i = 0; i < index.count; i += 3) {
    const ids = [0, 1, 2].map((k) => index.getX(i + k))
    const points = ids.map((j) => new Vector3().fromBufferAttribute(pos, j))
    const coords = ids.map((j) => new Vector2(uv.getX(j), uv.getY(j)))
    const [a, b, c] = points
    const face = b.clone().sub(a).cross(c.clone().sub(a))
    expect(face.dot(a)).toBeGreaterThan(0)
    ids.forEach((id, k) => {
      const next = (k + 1) % 3
      expect(face.dot(new Vector3().fromBufferAttribute(normal, id))).toBeGreaterThan(0)
      expect(coords[k].distanceTo(coords[next]) * 4).toBeCloseTo(points[k].distanceTo(points[next]), 5)
      const key = [points[k].toArray().join(','), points[next].toArray().join(',')].sort().join('/')
      edges.set(key, (edges.get(key) ?? 0) + 1)
    })
  }
  expect([...edges.values()].every((n) => n === 2)).toBe(true)
})

it('isolates geometry edits between parts', () => {
  const first = bevelBox(4, 1, 2, 0.016),
    other = bevelBox(4, 1, 2, 0.016)
  first.rotateX(1)
  first.index!.setX(0, 90)
  expect(other.index!.getX(0)).toBe(0)
  expect(other.getAttribute('normal').getY(8)).toBe(-1)
})

it('keeps texel density on narrow sharp trim without changing full-face artwork', () => {
  const strip = bevelBox(0.004, 0.001, 0.6, 0, 'surface')
  const position = strip.getAttribute('position')
  const uv = strip.getAttribute('uv')
  for (let i = 0; i < position.count; i += 4) {
    const a = new Vector3().fromBufferAttribute(position, i)
    const u = new Vector2(uv.getX(i), uv.getY(i))
    for (const j of [i + 1, i + 2]) {
      const length = a.distanceTo(new Vector3().fromBufferAttribute(position, j))
      expect(u.distanceTo(new Vector2(uv.getX(j), uv.getY(j))) * 0.6).toBeCloseTo(length, 6)
    }
  }
  const print = bevelBox(0.004, 0.001, 0.6, 0)
  expect(Array.from(print.getAttribute('uv').array)).toEqual(Array.from(new BoxGeometry().getAttribute('uv').array))
})
