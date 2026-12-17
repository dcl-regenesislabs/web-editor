import { expect, it, vi } from 'vitest'
import { trapMotion } from '../runtime-modules/trapMotion'
import { jetRow, trapAt, type Trap } from '../runtime-modules/pure/trap'

const scene = vi.hoisted(() => new Map<number, { name: string; position?: unknown; rotation?: unknown; scale?: unknown }>())
const fx = vi.hoisted(() => ({ create: vi.fn(), remove: vi.fn(), transform: vi.fn() }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: {
    addEntity: () => 100 + fx.create.mock.calls.length,
    removeEntity: fx.remove,
    getComponentOrNull: () => ({}),
    getEntitiesWith: () => Array.from(scene, ([id, item]) => [id, { value: item.name }])
  },
  ParticleSystem: { create: fx.create, Shape: { Box: (box: unknown) => box } },
  PBParticleSystem_BlendMode: { PSB_ALPHA: 0, PSB_ADD: 1 },
  Transform: {
    create: fx.transform,
    has: (id: number) => scene.has(id),
    getOrNull: (id: number) => scene.get(id),
    getMutable: (id: number) => scene.get(id)
  }
}))

it('shows a low warning and an active spray on the contact clock even before the model arrives', () => {
  vi.clearAllMocks()
  const jet: Trap = { name: 'Vent', origin: { x: 2, y: 1, z: 3 }, kind: 'jet', height: 3, warningMs: 500, activeMs: 800,
    periodMs: 2000, startsAt: 1000, radius: 1 }
  let now = 1000
  const state = { traps: [jet] as Trap[] }
  const tick = trapMotion({ state, now: () => now })
  tick()
  expect(fx.transform).toHaveBeenCalledWith(100, expect.objectContaining({ position: jet.origin }))
  expect(fx.create.mock.calls[0][1].initialVelocitySpeed.end * fx.create.mock.calls[0][1].lifetime).toBeCloseTo(0.5)
  now = 1499
  tick()
  expect(fx.create).toHaveBeenCalledTimes(1)
  now = 1500
  tick()
  expect(fx.remove).toHaveBeenCalledWith(100)
  expect(fx.create.mock.calls[1][1].initialVelocitySpeed.end * fx.create.mock.calls[1][1].lifetime).toBeCloseTo(3)
  now = 2300
  tick()
  expect(fx.remove).toHaveBeenCalledWith(101)
  now = 3500
  state.traps = [{ ...jet, spray: 'none' }]
  tick()
  expect(fx.create).toHaveBeenCalledTimes(2)
  state.traps = [{ ...jet, spray: 'steam' }]
  tick()
  expect(fx.create.mock.calls[2][1].blendMode).toBe(0)
  state.traps = []
  tick()
  expect(fx.remove).toHaveBeenCalledWith(102)
})

it('keeps embedded steam clear of similarly named roots when mixed with moving models', () => {
  vi.clearAllMocks()
  const row = jetRow('Gate', [[1, 0, 1], [2, 0, 1]], 0, { spray: 'steam' })
  const ball: Trap = { name: 'Arm', origin: { x: 4, y: 7, z: 5 }, kind: 'swing', length: 5,
    arcDegrees: 90, startsAt: 0, periodMs: 2500, radius: 1 }
  scene.set(22, { name: 'Gate vent 1' })
  scene.set(23, { name: 'Arm' })
  const state = { traps: [...row, ball] }
  const tick = trapMotion({ state, now: () => 700 })
  tick()
  expect(fx.create).toHaveBeenCalledTimes(2)
  expect(scene.get(22)?.position).toBeUndefined()
  expect(scene.get(23)?.position).toEqual(ball.origin)
  state.traps = [ball]
  tick()
  expect(fx.remove).toHaveBeenCalledTimes(2)
  expect(scene.get(23)?.position).toEqual(ball.origin)
})

it('drives named roots from the authoritative list across late loads, reordering and teardown', () => {
  const bell: Trap = { name: 'Bell', origin: { x: 3, y: 7, z: 4 }, kind: 'swing', length: 6, arcDegrees: 60,
    startsAt: 1000, periodMs: 3000, radius: 1 }
  const jet: Trap = { ...bell, name: 'Jet', kind: 'jet', height: 4, warningMs: 500, activeMs: 800 }
  let now = 1000
  const state = { traps: [jet, bell] as Trap[] }
  const tick = trapMotion({ state, now: () => now })
  scene.set(8, { name: 'Bell' })
  tick()
  expect(scene.get(8)?.position).toEqual(bell.origin)
  expect(scene.get(8)?.position).not.toBe(bell.origin)
  scene.set(6, { name: 'Jet' })
  now = 1750
  tick()
  expect(scene.get(8)?.rotation).toEqual(trapAt(bell, now)?.rotation)
  expect(scene.get(6)?.scale).toEqual({ x: 1, y: 1, z: 1 })
  now = 2500
  state.traps = [bell, jet]
  tick()
  expect(scene.get(8)?.scale).toEqual({ x: 1, y: 1, z: 1 })
  expect(scene.get(6)?.scale).toEqual({ x: 0, y: 0, z: 0 })
  state.traps = []
  tick()
  expect(scene.get(8)?.scale).toEqual({ x: 0, y: 0, z: 0 })
})
