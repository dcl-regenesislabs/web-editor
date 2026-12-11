import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { Sea } from '../../prefabs/sea/scripts/sea'

const host = vi.hoisted(() => {
  type Store = Map<number, Record<string, unknown>>
  const store = (values: Store = new Map()) => ({
    values,
    getOrNull: (entity: number) => values.get(entity) ?? null,
    create: (entity: number, value: Record<string, unknown> = {}) => void values.set(entity, value),
    createOrReplace: (entity: number, value: Record<string, unknown> = {}) => void values.set(entity, value),
    deleteFrom: (entity: number) => void values.delete(entity)
  })
  let next = 600
  return { store, transforms: new Map() as Store, input: store(), locomotion: store(), force: store(), addEntity: () => next++ }
})

vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1, CameraEntity: 2, addEntity: host.addEntity },
  Transform: host.store(host.transforms),
  InputModifier: { ...host.input, Mode: { Standard: (value: unknown) => ({ $case: 'standard', standard: value }) } },
  AvatarLocomotionSettings: host.locomotion,
  PhysicsCombinedForce: host.force,
  PhysicsCombinedImpulse: host.store(),
  AvatarMovement: host.store(),
  MeshRenderer: { setPlane: () => {} },
  Material: { setPbrMaterial: () => {}, Texture: { Common: (value: unknown) => value } },
  Tween: { setTextureMoveContinuous: () => {} },
  inputSystem: { isPressed: () => false },
  InputAction: {},
  MaterialTransparencyMode: {},
  TextureWrapMode: {}
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => true }))

const SEA = 512 as Entity
const LEVEL = { x: 0, y: 0, z: 0, w: 1 }

function stand(y: number): void {
  host.transforms.set(1, { position: { x: 8, y, z: 8 }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
}

it('gives a phone swimmer back the game\'s own movement settings when they leave the water', () => {
  host.transforms.set(SEA, { position: { x: 8, y: 5, z: 8 }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
  const gameSpeed = { walkSpeed: 6, jogSpeed: 9, runSpeed: 14 }
  host.locomotion.createOrReplace(1, gameSpeed)
  const sea = new Sea('', SEA)
  sea.start()

  stand(3.5)
  sea.update(1 / 30)
  stand(3.49)
  sea.update(1 / 30)
  expect(host.locomotion.getOrNull(1)).toEqual({ walkSpeed: 3, jogSpeed: 3, runSpeed: 3 })
  expect(host.input.getOrNull(1)).not.toBeNull()
  expect(host.force.getOrNull(1)).not.toBeNull()

  stand(4.6)
  sea.update(1 / 30)
  expect(host.locomotion.getOrNull(1)).toEqual(gameSpeed)
  expect(host.input.getOrNull(1)).toBeNull()
  expect(host.force.getOrNull(1)).toBeNull()
})

it('hands the game\'s settings back only once the last of two overlapping seas lets a phone swimmer go', () => {
  host.transforms.set(SEA, { position: { x: 8, y: 5, z: 8 }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
  host.transforms.set(SEA + 1, { position: { x: 12, y: 5, z: 8 }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
  const gameSpeed = { walkSpeed: 6, jogSpeed: 9, runSpeed: 14 }
  host.locomotion.createOrReplace(1, gameSpeed)
  const lake = new Sea('', SEA, 16, 16)
  const bay = new Sea('', (SEA + 1) as Entity, 16, 16)
  for (const sea of [lake, bay]) sea.start()
  const frame = (y: number) => {
    stand(y)
    for (const sea of [lake, bay]) sea.update(1 / 30)
  }

  frame(3.5)
  frame(3.49)
  expect(host.locomotion.getOrNull(1)).toEqual({ walkSpeed: 3, jogSpeed: 3, runSpeed: 3 })

  frame(4.6)
  expect(host.locomotion.getOrNull(1)).toEqual(gameSpeed)
  expect(host.input.getOrNull(1)).toBeNull()
  expect(host.force.getOrNull(1)).toBeNull()
})

it('draws water a creator can see from values typed in empty, zero or out of range', () => {
  const at = 700 as Entity
  host.transforms.set(at, { position: { x: 8, y: 5, z: 8 }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
  new Sea('', at, 0, Number.NaN, -2, '#2d7771', Number.NaN, Number.NaN).start()
  const planes = [...host.transforms.values()].filter((t) => t.parent === at)
  expect(planes).toHaveLength(4)
  for (const plane of planes) {
    const scale = plane.scale as { x: number; y: number }
    const y = (plane.position as { y: number }).y
    expect([scale.x, scale.y]).toEqual([1, 64])
    expect(Number.isFinite(y) && y <= 0).toBe(true)
  }
})
