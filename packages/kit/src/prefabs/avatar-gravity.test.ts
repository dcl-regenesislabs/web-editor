import { expect, it, vi } from 'vitest'
import {
  AvatarLocomotionSettings, AvatarMovement, AvatarMovementInfo, engine, InputAction, InputModifier, inputSystem,
  Physics, PointerEventType, Raycast, RaycastResult, Transform
} from '@dcl/sdk/ecs'
import { createAvatarGravity } from '../../runtime-modules/avatarGravity'
import { punch } from '../../runtime-modules/juice'
import { startShove } from '../../runtime-modules/shove'

type ShoveHit = { attacker: string; x: number; z: number }
const listeners = vi.hoisted(() => new Map<string, (hit: ShoveHit) => void>())
vi.mock('../../runtime-modules/game', () => ({ game: { onBroadcast: listeners.set.bind(listeners) } }))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('../../runtime-modules/timeSync', () => ({ isTimeSyncReady: () => false }))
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

it('restores travel without dropping a movement tick when a shove wears off', async () => {
  const impulse = vi.spyOn(Physics, 'applyImpulseToPlayer').mockImplementation(() => {})
  startShove({ force: 0, stunSeconds: 0.1, rewindMs: 0 })
  const move = vi.fn()
  try {
    listeners.get('kit.shoved')?.({ attacker: 'opponent', x: 0, z: 1 })
    expect(impulse).not.toHaveBeenCalled()
    expect(InputModifier.get(engine.PlayerEntity).mode?.standard?.disableWalk).toBe(true)
    engine.addSystem(move)
    await engine.update(0.12)
    expect(InputModifier.has(engine.PlayerEntity)).toBe(false)
    expect(move).toHaveBeenCalledOnce()
  } finally {
    engine.removeSystem(move)
    impulse.mockRestore()
  }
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
  vi.restoreAllMocks()
  AvatarMovement.deleteFrom(player)
  AvatarLocomotionSettings.deleteFrom(player)
})

it('does not turn a step up a ramp into a jump when ground contact ends', () => {
  const player = engine.PlayerEntity
  const feet = Transform.createOrReplace(player, { position: { x: 0, y: 12, z: 0 } })
  const walk = createAvatarGravity({ jumpSpeed: 3.9 })
  const dt = 1 / 60
  const velocity = { x: 0, y: 2.5, z: 3.4 }
  AvatarMovementInfo.createOrReplace(player, {
    stepTime: dt, previousStepTime: dt, requestedVelocity: velocity, actualVelocity: velocity,
    externalVelocity: undefined, activeInputModifier: undefined, activeAvatarLocomotionSettings: undefined
  })
  walk.update(dt, 3.27)
  const [[probe]] = [...engine.getEntitiesWith(Raycast)]
  const hit = { position: undefined, globalOrigin: undefined, direction: undefined, length: 0.3 }
  const result = RaycastResult.create(probe, { globalOrigin: undefined, direction: undefined, tickNumber: 1, hits: [
    { ...hit, length: 0, normalHit: { x: 1, y: 0, z: 0 } },
    { ...hit, normalHit: { x: 0, y: 0.8, z: -0.6 } }
  ] })
  expect(walk.update(dt, 3.27)).toBe(false)
  feet.position.y += velocity.y * dt
  result.hits = []
  expect(walk.update(dt, 3.27)).toBe(true)
  expect(AvatarMovement.get(player).velocity?.y).toBeCloseTo(-3.27 * dt)
  expect(AvatarMovement.get(player).velocity?.z).toBeCloseTo(velocity.z)
  walk.stop()
  AvatarMovementInfo.deleteFrom(player)
})
