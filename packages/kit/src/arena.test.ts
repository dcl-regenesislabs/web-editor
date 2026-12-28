import { expect, it } from 'vitest'
import { collideDisks, createArenaSweep } from '../runtime-modules/pure/arena'
import { createGroupCamera } from '../runtime-modules/pure/groupCamera'
import { createSurfaceMotion } from '../runtime-modules/pure/motion'

const zero = { x: 0, y: 0, z: 0 }
const tune = { drag: 0, friction: 0, maxSpeed: 120 }

it('detects a thin post, ignores the rail above, and reflects the unused travel', () => {
  const sweep = createArenaSweep(0.05, [
    { a: { x: 0, z: 0.4 }, radius: 0.05, bounce: 1, material: 'chime' },
    { a: { x: -1, z: 0.2 }, b: { x: 1, z: 0.2 }, bottom: 1 },
    { a: { x: 0, z: 0.55 }, radius: 0.05 }
  ])
  const sim = createSurfaceMotion({ sweep, tune })
  sim.reset(zero, 0, { ...zero, z: 96 })
  sim.step(1 / 120, {})
  const frame = sim.sample()
  expect(frame.contacts).toHaveLength(1)
  expect(frame.contacts[0].material).toBe('chime')
  expect(frame.contacts[0].time).toBeCloseTo(0.3 / 96)
  expect(frame.position.z).toBeCloseTo(-0.2)
  expect(frame.velocity.z).toBeCloseTo(-96)
})

it('uses the moving face velocity even when it hits a stationary player', () => {
  const sweep = createArenaSweep(0.4, t => [{
    a: { x: 0.45 - t * 12, z: -1 }, b: { x: 0.45 - t * 12, z: 1 },
    velocity: { x: -12, z: 0 }, bounce: 0.5
  }])
  const sim = createSurfaceMotion({ sweep, tune })
  sim.reset(zero)
  sim.step(1 / 120, {})
  expect(sim.body.velocity.x).toBeCloseTo(-18)
  expect(sim.body.position.x).toBeCloseTo(-0.075)
  expect(sim.sample().contacts).toHaveLength(1)
})

it('sweeps the round end of a rail from both sides and allows an exit from overlap', () => {
  const sweep = createArenaSweep(0.5, [{ a: zero, b: { x: 0, z: 3 } }])
  for (const sign of [1, -1]) {
    const hit = sweep({ ...zero, x: sign * 2, z: -0.3 }, { ...zero, z: -0.3 }, 0.1, 0.1)!
    expect(hit.normal.x).toBeCloseTo(sign * 0.8)
    expect(hit.normal.z).toBeCloseTo(-0.6)
    expect(hit.fraction).toBeCloseTo(0.8)
  }
  expect(sweep({ ...zero, x: 0.2 }, { ...zero, x: 0.8 }, 0.1, 0.1)).toBeUndefined()
})

it('strikes both faces at a corner, then launches out without chattering', () => {
  const sweep = createArenaSweep(0.2, [
    { a: { x: -2, z: 0.22 }, b: { x: 2, z: 0.22 }, kick: 12 },
    { a: { x: 0.22, z: -2 }, b: { x: 0.22, z: 2 }, kick: 12 }
  ])
  const sim = createSurfaceMotion({ sweep, tune })
  sim.reset(zero, 0, { ...zero, x: 4, z: 4 })
  for (let i = 0; i < 20; i++) sim.step(1 / 120, { move: zero })
  expect(sim.sample().contacts).toHaveLength(2)
  expect(sim.body.velocity.x).toBeCloseTo(-12)
  expect(sim.body.velocity.z).toBeCloseTo(-12)
})

it('conserves momentum across unequal masses and never rebounds a separating pair', () => {
  const a = createSurfaceMotion(), b = createSurfaceMotion()
  a.reset(zero, 0, { ...zero, x: 5, z: 1 })
  b.reset({ ...zero, x: 0.7 }, 0, { ...zero, x: -1 })
  const heavy = { body: a.body, radius: 0.4, mass: 2 }, light = { body: b.body, radius: 0.4 }
  expect(collideDisks(heavy, light, 1)).toBeCloseTo(6)
  expect(a.body.velocity).toEqual({ x: 1, y: 0, z: 1 })
  expect(b.body.velocity.x).toBeCloseTo(7)
  expect(b.body.position.x - a.body.position.x).toBeCloseTo(0.8)
  expect(collideDisks(heavy, light)).toBe(0)
  expect(2 * a.body.velocity.x + b.body.velocity.x).toBeCloseTo(9)
})

it.each([0.55, 16 / 9, 1600 / 720])('fits a split group at aspect %s during zoom and recovery', aspect => {
  const actors = [{ x: 2, y: 0, z: 0 }]
  const camera = createGroupCamera({ targets: () => actors, aspect: () => aspect, yaw: 38 })
  const frame = createSurfaceMotion().sample()
  const first = camera.update(frame, 0)
  actors[0] = { x: -14, y: 6, z: 12 }
  const view = camera.update(frame, 1 / 60)
  const rad = Math.PI / 180
  const yaw = view.yaw * rad, pitch = view.pitch * rad
  for (const p of [zero, actors[0]]) {
    for (const h of [0, 2]) {
      const x = p.x - view.position.x, y = p.y + h - view.position.y, z = p.z - view.position.z
      const right = x * Math.cos(yaw) - z * Math.sin(yaw)
      const along = x * Math.sin(yaw) + z * Math.cos(yaw)
      const up = y * Math.cos(pitch) + along * Math.sin(pitch)
      const depth = along * Math.cos(pitch) - y * Math.sin(pitch)
      const half = depth * Math.tan(view.fov * rad / 2)
      expect(Math.abs(right)).toBeLessThan(half * aspect)
      expect(Math.abs(up)).toBeLessThan(half)
    }
  }
  actors[0] = { x: 2, y: 0, z: 0 }
  const eased = camera.update(frame, 1 / 60)
  expect(eased.position.y).toBeLessThan(view.position.y)
  expect(eased.position.y).toBeGreaterThan(first.position.y)
  camera.reset()
  expect(camera.update(frame, 0)).toEqual(first)
})
