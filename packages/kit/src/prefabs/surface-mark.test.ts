import { expect, it, vi } from 'vitest'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import type { Entity } from '@dcl/sdk/ecs'
import { surfaceMark } from '../../runtime-modules/surfaceMark'

const host = vi.hoisted(() => ({
  server: false, addEntity: vi.fn(() => 500), removeEntity: vi.fn(),
  create: vi.fn(), plane: vi.fn(), material: vi.fn()
}))

vi.mock('@dcl/sdk/network', () => ({ isServer: () => host.server }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: host,
  Material: { setPbrMaterial: host.material, Texture: { Common: (value: unknown) => value } },
  MaterialTransparencyMode: { MTM_ALPHA_TEST: 1 },
  MeshRenderer: { setPlane: host.plane },
  Transform: { create: host.create, has: () => true }
}))

it('keeps the same icon on a moving item and its destination without adding input or a system', () => {
  const src = 'assets/images/icons/tabler-star-filled.png'
  const parent = 600 as Entity
  const at = Vector3.create(0, 1.3, -0.25)
  const rotation = Quaternion.fromEulerDegrees(0, 90, 0)
  const sign = surfaceMark(parent, src, at, 1.2, rotation)
  expect(host.create).toHaveBeenCalledWith(500, { parent, position: at, scale: Vector3.create(1.2, 1.2, 1), rotation })
  expect(host.plane).toHaveBeenCalledWith(500)
  expect(host.material).toHaveBeenCalledWith(500, expect.objectContaining({ texture: { src }, emissiveTexture: { src }, alphaTest: 0.5 }))
  host.addEntity.mockReturnValueOnce(501)
  const item = surfaceMark(601 as Entity, src, Vector3.Zero(), 0.25)
  expect(host.material).toHaveBeenCalledWith(501, expect.objectContaining({ texture: { src } }))
  item?.remove()
  item?.remove()
  expect(host.removeEntity).toHaveBeenCalledTimes(1)
  expect(host.removeEntity).toHaveBeenCalledWith(501)
  sign?.remove()
})

it('leaves server state alone and rejects invalid marks before creating entities', () => {
  host.addEntity.mockClear()
  const parent = 601 as Entity
  expect(() => surfaceMark(parent, 'path', Vector3.Zero(), NaN)).toThrow()
  expect(() => surfaceMark(parent, ' ', Vector3.Zero(), 1)).toThrow()
  host.server = true
  expect(surfaceMark(parent, 'path', Vector3.Zero(), 1)).toBeNull()
  host.server = false
  expect(host.addEntity).not.toHaveBeenCalled()
})
