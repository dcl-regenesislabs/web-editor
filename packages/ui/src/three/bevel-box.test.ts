import { BoxGeometry, Vector2, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { it, expect } from 'vitest'
import { bevelBox } from './bevel-box'

it('keeps flat panels and large radii unchanged', () => {
  expect(bevelBox(2, 1, 1, 0)).toBeInstanceOf(BoxGeometry)
  expect(bevelBox(2, 1, 1, 0.4)).toBeInstanceOf(RoundedBoxGeometry)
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
