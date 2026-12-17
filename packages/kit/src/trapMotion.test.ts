import { expect, it, vi } from 'vitest'
import { trapMotion } from '../runtime-modules/trapMotion'
import { trapAt, type Trap } from '../runtime-modules/pure/trap'

const scene = vi.hoisted(() => new Map<number, { name: string; position?: unknown; rotation?: unknown; scale?: unknown }>())
vi.mock('@dcl/sdk/ecs', () => ({
  engine: {
    getComponentOrNull: () => ({}),
    getEntitiesWith: () => Array.from(scene, ([id, item]) => [id, { value: item.name }])
  },
  Transform: {
    has: (id: number) => scene.has(id),
    getOrNull: (id: number) => scene.get(id),
    getMutable: (id: number) => scene.get(id)
  }
}))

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
