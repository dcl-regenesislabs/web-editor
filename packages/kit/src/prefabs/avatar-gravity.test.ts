import { expect, it, vi } from 'vitest'
import {
  AvatarLocomotionSettings, AvatarMovement, engine, InputAction, inputSystem, PointerEventType, Raycast, RaycastResult, Transform
} from '@dcl/sdk/ecs'
import { createAvatarGravity } from '../../runtime-modules/avatarGravity'
import { punch } from '../../runtime-modules/juice'

vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('../../runtime-modules/award', () => ({}))
vi.mock('~system/RestrictedActions', () => ({}))

it('keeps the next movement tick when an effect ends', async () => {
  const prop = engine.addEntity()
  Transform.create(prop, { scale: { x: 1, y: 1, z: 1 } })
  punch(prop)
  const move = vi.fn()
  engine.addSystem(move)
  await engine.update(0.2)
  expect(move).toHaveBeenCalledOnce()
  engine.removeSystem(move)
  engine.removeEntity(prop)
})

it('uses the selected gravity when walking off a ledge and releases control on landing or boarding', () => {
  const player = engine.PlayerEntity
  const feet = Transform.createOrReplace(player, { position: { x: 0, y: 1.6, z: 0 } })
  AvatarLocomotionSettings.createOrReplace(player, { jogSpeed: 3, jumpHeight: 1.2 })
  const walk = createAvatarGravity({ jumpSpeed: 2.7 })
  const dt = 1 / 60
  walk.update(dt, 1.62)
  const [[probe]] = [...engine.getEntitiesWith(Raycast)]
  RaycastResult.create(probe, { globalOrigin: undefined, direction: undefined, hits: [], tickNumber: 1 })
  for (let i = 0; i < 60; i++) walk.update(dt, 1.62)
  expect(AvatarMovement.get(player).velocity?.y).toBeCloseTo(-1.62, 2)
  feet.position.y = 0
  expect(walk.update(dt, 1.62)).toBe(false)
  expect(AvatarMovement.has(player)).toBe(false)
  expect(AvatarLocomotionSettings.get(player)).toMatchObject({ jogSpeed: 3, jumpHeight: 0 })
  vi.spyOn(inputSystem, 'getInputCommand').mockReturnValueOnce({
    button: InputAction.IA_JUMP, state: PointerEventType.PET_DOWN, hit: undefined, timestamp: 1, tickNumber: 2
  })
  for (let i = 0; i < 60; i++) {
    walk.update(dt, 0.81)
    feet.position.y += (AvatarMovement.get(player).velocity?.y ?? 0) * dt
  }
  expect(AvatarMovement.get(player).velocity?.y).toBeCloseTo(2.7 - 0.81, 2)
  AvatarMovement.createOrReplace(player, { orientation: 90, velocity: { x: 1, y: 0, z: 0 } })
  walk.stop()
  expect(AvatarMovement.get(player).orientation).toBe(90)
  expect(AvatarLocomotionSettings.get(player)).toMatchObject({ jogSpeed: 3, jumpHeight: 1.2 })
  expect(Raycast.has(probe)).toBe(false)
})
