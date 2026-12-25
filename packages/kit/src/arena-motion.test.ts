import { expect, it } from 'vitest'
import { createSurfaceMotion } from '../runtime-modules/pure/motion'

const origin = { x: 0, y: 0, z: 0 }
const tune = { friction: 0, drag: 0 }
const dt = 1 / 120

it('uses the rest of the tick after a rebound and reaches the second wall', () => {
  const sim = createSurfaceMotion({
    tune,
    sweep(from, to) {
      const z = to.z > 0.05 ? 0.05 : to.z < -0.07 ? -0.07 : undefined
      if (z === undefined) return
      return { point: { ...to, z }, normal: { ...origin, z: -Math.sign(z) }, bounce: 1,
        fraction: (z - from.z) / (to.z - from.z) }
    }
  })
  sim.reset(origin, 0, { ...origin, z: 24 })
  sim.step(dt, {})
  const frame = sim.sample()
  expect(frame.contacts.map(c => c.normal.z)).toEqual([-1, 1])
  expect(frame.position.z).toBeCloseTo(-0.04, 6)
  expect(frame.velocity.z).toBeCloseTo(24)
})

it('keeps a sideways push sideways and normalizes diagonal input', () => {
  const sim = createSurfaceMotion({ tune })
  sim.reset(origin, 0, { ...origin, x: 8 })
  for (let i = 0; i < 120; i++) sim.step(dt, { move: origin })
  expect(sim.body.position.x).toBeCloseTo(8)
  expect(sim.body.position.z).toBeCloseTo(0)
  sim.reset(origin)
  for (let i = 0; i < 120; i++) sim.step(dt, { move: { x: 1, z: -1 } })
  expect(sim.sample().speed).toBeCloseTo(7)
  expect(sim.body.velocity.z).toBeCloseTo(-sim.body.velocity.x)
})

it('cannot pull a falling player back on top from below the platform', () => {
  const sim = createSurfaceMotion({ surface: x => x > 0 ? { height: 2 } : undefined })
  sim.reset({ ...origin, x: -0.01 }, 90, { ...origin, x: 5 })
  sim.step(dt, {})
  expect(sim.body.grounded).toBe(false)
  expect(sim.body.position.y).toBeLessThan(0)
})

it('allows one late jump off a ledge and buffers an early press just before landing', () => {
  const sim = createSurfaceMotion({
    tune: { ...tune, jumpGrace: 0.08, jumpBuffer: 0.1 },
    surface: (_x,z) => z < 0.2 || z > 1 ? { height: 0 } : undefined
  })
  sim.reset(origin, 0, { ...origin, z: 4 })
  for (let i = 0; i < 10; i++) sim.step(dt, {})
  expect(sim.body.grounded).toBe(false)
  for (let i = 0; i < 18; i++) sim.step(dt, { jump: i === 0 || i === 2 })
  expect(sim.sample().contacts.map(c => c.kind)).toEqual(['jump'])
  sim.reset({ ...origin, y: 0.1 }, 0, { ...origin, y: -2 })
  for (let i = 0; i < 32; i++) sim.step(dt, { jump: i === 0 })
  expect(sim.sample().contacts.map(c => c.kind)).toEqual(['land', 'jump'])
})
