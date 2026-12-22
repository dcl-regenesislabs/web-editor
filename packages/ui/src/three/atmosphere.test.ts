import { Box3, FrontSide, Mesh, type MeshStandardMaterial, Group, Raycaster, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { atmosphere } from './atmosphere'

beforeAll(() => {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? { width: 4, height: 4 } : () => ({ addColorStop() {} })), set: () => true })
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return ctx } })
})

const built = (options: object) => {
  const root = new Group()
  atmosphere(root, { size: [64, 96], zenith: '#101030', horizon: '#c05020', ...options })
  root.updateMatrixWorld(true)
  return root
}

it('surrounds the land without leaving it, and stays open to a camera outside', () => {
  const root = built({ mist: 0.5 })
  const { min, max } = new Box3().setFromObject(root)
  expect(max.x).toBeLessThanOrEqual(32)
  expect(max.z).toBeLessThanOrEqual(48)
  expect(min.x).toBeGreaterThanOrEqual(-32)
  root.traverse((node) => { if (node instanceof Mesh) expect((node.material as MeshStandardMaterial).side).toBe(FrontSide) })
  const inside = new Raycaster(new Vector3(3, 2, 5), new Vector3(1, 0.2, 0.3).normalize())
  expect(inside.intersectObject(root).at(-1)?.object.name).toBe('Sky')
  const above = new Raycaster(new Vector3(3, 200, 5), new Vector3(0, -1, 0))
  expect(above.intersectObject(root)).toEqual([])
})

it('leaves the air clear without mist and refuses values it cannot draw', () => {
  expect(built({ mist: 0 }).children.map((c) => c.name)).toEqual(['Sky'])
  expect(() => built({ mist: 2 })).toThrow('mist')
  expect(() => built({ zenith: 'red' })).toThrow('#rrggbb')
})
