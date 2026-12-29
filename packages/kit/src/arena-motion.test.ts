import { expect, it } from 'vitest'
import { createArenaSweep } from '../runtime-modules/pure/arena'
import { createSurfaceMotion } from '../runtime-modules/pure/motion'

const origin = { x: 0, y: 0, z: 0 }
const tune = { friction: 0, drag: 0 }
const dt = 1 / 120

it('rides a reversing deck, steers relative to it and keeps its speed on takeoff', () => {
  const sim = createSurfaceMotion({
    surface: (_x, _z, t) => ({ height: 0, carry: { x: 4 * Math.cos(t * Math.PI), z: 0 } }),
    tune: { ...tune, response: 20 }
  })
  sim.reset(origin)
  for (let i = 0; i < 120; i++) {
    sim.step(dt, { target: { x: 0, z: 1 } })
    expect(sim.body.position.x).toBeCloseTo(4 * Math.sin(sim.body.time * Math.PI) / Math.PI, 1)
  }
  expect(sim.body.position.z).toBeCloseTo(.95, 2)
  expect(sim.body.velocity.x).toBeCloseTo(-4)
  sim.step(dt, { jump: true })
  for (let i = 0; i < 30; i++) sim.step(dt, {})
  expect(sim.body.grounded).toBe(false)
  expect(sim.body.velocity.x).toBeCloseTo(-4)
  expect(sim.sample().contacts.map(c => c.kind)).toEqual(['jump'])
})

it('carries the player and released equipment past a glancing hit with different slide distances', () => {
  const options = {
    sweep: createArenaSweep(.25, [{ a: { x: 1, z: -2 }, b: { x: 1, z: 12 } }]),
    tune: { turnRadius: 2, grip: 50 }
  }
  const player = createSurfaceMotion(options), loose = createSurfaceMotion(options)
  player.reset(origin, 90, { x: 4, y: 0, z: 8 })
  loose.reset(player.body.position, 90, player.body.velocity)
  for (let i = 0; i < 300; i++) {
    player.step(dt, { coast: 8 })
    loose.step(dt, { coast: 4 })
  }
  const a = player.sample(), b = loose.sample()
  for (const f of [a, b]) {
    expect(f.contacts.map(c => c.kind)).toEqual(['impact'])
    expect(f.position.x).toBeCloseTo(.75)
    expect(f.speed).toBe(0)
  }
  expect(a.position.z).toBeGreaterThan(3)
  expect(b.position.z).toBeGreaterThan(a.position.z + 3)
})

it('combines a cooperative push with deck motion exactly once, including after a reset', () => {
  const sim = createSurfaceMotion({ surface: x => x < 2 ? { height: 0, carry: { x: 3, z: 0 } } : undefined, tune })
  for (let round = 0; round < 2; round++) {
    sim.reset(origin)
    sim.impulse({ x: 2, y: 0, z: 1 })
    for (let i = 0; i < 60; i++) sim.step(dt, { move: origin })
    expect(sim.body.position.x).toBeCloseTo(2.5)
    expect(sim.body.position.z).toBeCloseTo(.5)
    expect(sim.body.grounded).toBe(false)
  }
})

it('boards the deck on countdown release without sliding or losing the first push', () => {
  const sim = createSurfaceMotion({ surface: () => ({ height: 0, carry: { x: 4, z: 0 } }), tune })
  sim.reset(origin)
  sim.hold(origin)
  expect(sim.sample().speed).toBe(0)
  sim.impulse({ x: 1, y: 0, z: 0 })
  sim.step(dt, { move: origin })
  expect(sim.body.velocity.x).toBeCloseTo(5)
})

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

it('blocks a ledge in both the predicted frame and the physics step', () => {
  const sim = createSurfaceMotion({ surface: (_x, z) => ({ height: z < 1 ? 0 : 4 }) })
  sim.reset({ ...origin, z: .99 }, 0, { ...origin, z: 2 })
  expect(sim.sample(.006).position.y).toBe(0)
  sim.step(dt, {})
  expect(sim.body.position.z).toBeLessThan(1)
  expect(sim.body.position.y).toBe(0)
  expect(sim.body.grounded).toBe(true)
})

it('follows a continuous height-only slope on a rising platform', () => {
  const sim = createSurfaceMotion({ surface: (_x, z, t) => ({ height: 2 * z + 3 * t, rise: 3 }), tune })
  sim.reset(origin, 0, { ...origin, z: 6 })
  expect(sim.sample(dt / 2).position.y).toBeCloseTo(15 * dt / 2)
  sim.step(dt, {})
  expect(sim.body.position.y).toBeCloseTo(15 * dt)
  expect(sim.body.grounded).toBe(true)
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
