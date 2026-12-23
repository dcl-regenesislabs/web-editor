import { expect, it } from 'vitest'
import { createSurfaceMotion, type MotionInput, type MotionOptions } from '../runtime-modules/pure/motion'
import { createFollowCamera } from '../runtime-modules/pure/follow'
import { makeCourse } from '../runtime-modules/pure/course'
import { courseSurface } from '../runtime-modules/pure/courseSurface'

const origin = { x: 0, y: 0, z: 0 }
const up = { x: 0, y: 1, z: 0 }
function run(config: MotionOptions, input: MotionInput, steps = 120) {
  const sim = createSurfaceMotion(config)
  sim.reset(origin, 0, { ...origin, z: 8 })
  for (let i = 0; i < steps; i++) sim.step(1 / 120, input)
  return sim.sample()
}

it('keeps a banked downhill run on the same profile as the model and makes braking and tuck matter', () => {
  const track = makeCourse([[0, 12, 0, 9], [0, 6, 28, 9], [7, 0, 55, -4]])
  const road = courseSurface(track, 10)
  for (const distance of [1, 11, 25, 37, 50]) {
    for (const lane of [-3, 0, 2.2]) {
      const p = track.at(distance, lane)
      const { right, distance: s } = road.locate(p.x, p.z)
      expect(right).toBeCloseTo(lane, 2)
      expect(s).toBeCloseTo(distance, 2)
      expect(road.surface(p.x, p.z).height).toBeCloseTo(p.y, 2)
    }
  }
  const hill = courseSurface(makeCourse([[0, 0, 0], [0, -15, 45]]), 10)
  const normal = run(hill, {})
  expect(normal.grounded).toBe(true)
  expect(normal.speed).toBeGreaterThan(8)
  expect(normal.position.y).toBeCloseTo(-normal.position.z / 3)
  expect(run(hill, { tuck: true }).speed).toBeGreaterThan(normal.speed)
  expect(run(hill, { brake: 1 }).speed).toBeLessThan(1)
})

it('carries momentum across ice and loses grip while skidding, then regains control', () => {
  const turn = { turn: 0.5 }
  const ice = run({ surface: () => ({ height: 0, grip: 0.08, material: 'ice' }) }, turn)
  const carve = run({}, turn)
  expect(ice.position.x).toBeLessThan(carve.position.x * 0.3)
  expect(Math.abs(ice.slip)).toBeGreaterThan(Math.abs(carve.slip))
  const sim = createSurfaceMotion()
  sim.reset(origin, 0, { ...origin, z: 10 })
  for (let i = 0; i < 60; i++) sim.step(1 / 120, { ...turn, slide: true })
  const skid = sim.sample()
  expect(skid.contacts.map(e => e.kind)).toEqual(['slide'])
  for (let i = 0; i < 120; i++) sim.step(1 / 120, {})
  const settled = sim.sample()
  expect(settled.sliding).toBe(false)
  expect(Math.abs(settled.slip)).toBeLessThan(Math.abs(skid.slip) * 0.1)
})

it('surfs a travelling height field with a custom current, without a track or a separate mover', () => {
  const wave = (x: number, _z: number, t: number) => ({
    height: Math.sin(x * 0.2 + t), dx: 0.2 * Math.cos(x * 0.2 + t), rise: Math.cos(x * 0.2 + t), grip: 0.05, material: 'water'
  })
  const result = run({ surface: wave, force: () => ({ x: 4, y: 0, z: 0 }) }, { drive: 1 }, 360)
  expect(result.position.x).toBeGreaterThan(1)
  expect(result.grounded).toBe(true)
  expect(result.position.y).toBeCloseTo(wave(result.position.x, 0, result.time).height, 5)
  expect(result.material).toBe('water')
  expect(result.contacts).toEqual([])
})

it('tracks a moving lane, cuts back smoothly and brakes without a second steering loop', () => {
  const sim = createSurfaceMotion({ tune: { turnRate: 0 } })
  sim.reset(origin)
  const drive = (side: number, ticks: number, brake = 0) => {
    for (let i = 0; i < ticks; i++) sim.step(1 / 120, { target: { x: side, z: 7 }, turn: side, brake })
    return sim.sample()
  }
  const right = drive(3, 120)
  expect(right.velocity.z).toBeCloseTo(7, 1)
  expect(right.lean).toBeGreaterThan(0.9)
  expect(right.heading).toBe(0)
  expect(drive(-3, 1).velocity.x).toBeGreaterThan(0)
  expect(drive(-3, 120).velocity.x).toBeCloseTo(-3, 1)
  expect(drive(0, 120, 1).speed).toBeLessThan(0.05)
})

it('starts in contact with falling water, without inventing a landing or losing a first-tick jump', () => {
  const sim = createSurfaceMotion({ surface: (_x, _z, t) => ({ height: -t, rise: -1 }) })
  sim.reset(origin)
  expect(sim.sample()).toMatchObject({ grounded: true, velocity: { y: -1 }, contacts: [] })
  sim.step(1 / 120, { jump: true })
  expect(sim.sample().contacts.map(e => e.kind)).toEqual(['jump'])
})

it('lands once for a held jump, reports impact strength and consumes each event once', () => {
  const jump = (jumpSpeed: number) => run({ tune: { jumpSpeed } }, { jump: true }, 300).contacts
  const hard = jump(7)
  expect(hard.map(e => e.kind)).toEqual(['jump', 'land'])
  expect(hard[1].strength).toBeGreaterThan(jump(3)[1].strength)
  expect(hard[1]).toMatchObject({ normal: up, point: { y: 0 } })
  const sim = createSurfaceMotion({ surface: (_x, z) => z < 1 ? { height: 0 } : z > 3 ? { height: -1, material: 'sand' } : undefined })
  sim.reset(origin, 0, { ...origin, z: 8 })
  for (let i = 0; i < 30; i++) sim.step(1 / 120, {})
  expect(sim.sample().grounded).toBe(false)
  for (let i = 0; i < 100; i++) sim.step(1 / 120, {})
  expect(sim.sample().contacts).toMatchObject([{ kind: 'land', material: 'sand' }])
  expect(sim.sample().contacts).toEqual([])
})

it('resolves a swept rail strike once and preserves travel along the wall', () => {
  const sim = createSurfaceMotion(courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 6))
  sim.reset({ ...origin, x: 2.99 }, 0, { x: 8, y: 0, z: 7 })
  sim.step(1 / 120, {})
  const bounced = sim.sample()
  expect(bounced.position.x).toBeCloseTo(3)
  expect(bounced.velocity.x).toBeLessThan(0)
  expect(bounced.velocity.z).toBeGreaterThan(6)
  expect(bounced.contacts).toMatchObject([{ kind: 'impact', material: 'rail', normal: { x: -1 } }])
})

it('keeps looking ahead when backwards drift crosses the angle wrap and bounds hard cuts during play', () => {
  const sample = run({}, {})
  const follow = createFollowCamera()
  const flat = () => ({ height: 0 })
  const backwards = { ...sample, speed: 8, velocity: { x: 0.001, y: 0, z: -8 } }
  const first = follow.update(backwards, 1 / 60, flat)
  backwards.velocity.x = -0.001
  const next = follow.update(backwards, 1 / 60, flat)
  expect(Math.abs(next.yaw - first.yaw)).toBeLessThan(0.1)
  const turned = follow.update({ ...sample, heading: 175 }, 1 / 60, flat)
  expect(Math.abs(turned.yaw - next.yaw)).toBeLessThan(3)
})

it('eases into a lower side view from the same tuck and restores it after release', () => {
  const sim = createSurfaceMotion({ tune: { turnRate: 0 } })
  sim.reset(origin)
  const follow = createFollowCamera({ offset: f => ({ up: f.tuck ? -0.65 : 0, side: f.lean * 0.25 }) })
  function tick(tuck: boolean) {
    sim.step(1 / 120, { tuck, turn: tuck ? 1 : 0 })
    return follow.update(sim.sample(), 1 / 120, sim.surface)
  }
  const start = tick(false)
  const first = tick(true)
  expect(first.position.y).toBeLessThan(start.position.y)
  expect(first.position.y).toBeGreaterThan(start.position.y - 0.1)
  for (let i = 0; i < 120; i++) tick(true)
  const low = tick(true)
  expect(low.position.y).toBeCloseTo(start.position.y - 0.65)
  expect(low.position.x).toBeCloseTo(0.25)
  for (let i = 0; i < 120; i++) tick(false)
  expect(tick(false).position.y).toBeCloseTo(start.position.y)
})

it('eases into the camera move without a one-frame kick or a frame-rate dependent delay', () => {
  const frame = run({}, {})
  const ground = () => ({ height: 0 })
  for (const hz of [30, 60, 120]) {
    const camera = createFollowCamera({ lag: 0.1, offset: f => ({ up: f.tuck ? -1 : 0 }) })
    const rest = camera.update(frame, 1 / hz, ground)
    const low = { ...frame, tuck: true }
    const first = camera.update(low, 1 / hz, ground)
    expect(rest.position.y - first.position.y).toBeLessThan(6 / hz)
    let at = first
    for (let i = 1; i < hz / 2; i++) {
      at = camera.update(low, 1 / hz, ground)
      if (i + 1 === hz / 10) expect(rest.position.y - at.position.y).toBeCloseTo(0.632, 2)
    }
    expect(rest.position.y - at.position.y).toBeCloseTo(1, 3)
    camera.reset()
    expect(camera.update(frame, 1 / hz, ground)).toEqual(rest)
  }
})

it('tracks a ridge that moves across a camera probe without popping forward a full interval', () => {
  const sim = createSurfaceMotion()
  sim.reset(origin)
  const frame = sim.sample()
  const camera = createFollowCamera({ distance: 4 })
  const arm = (edge: number) => {
    const view = camera.update(frame, 1 / 60, (_x, z) => ({ height: z < frame.position.z - edge ? 4 : 0 }))
    return frame.position.z - view.position.z
  }
  const far = arm(2.01)
  const near = arm(1.99)
  expect(far).toBeLessThanOrEqual(2.01)
  expect(near).toBeLessThanOrEqual(1.99)
  expect(far - near).toBeGreaterThan(0)
  expect(far - near).toBeLessThan(0.04)
  expect(near).toBeGreaterThan(1.97)
})

it('damps heading through north, clears an obstruction immediately, eases out and resets on cuts', () => {
  const frame = run({}, {})
  let clearance = 1
  const camera = createFollowCamera({ clear: () => clearance })
  const follow = (heading: number) => camera.update({ ...frame, heading }, 1 / 60, () => ({ height: 0 }))
  const start = follow(359)
  clearance = 0.25
  const near = follow(1)
  expect(Math.abs(near.yaw - start.yaw)).toBeLessThan(1)
  expect(frame.position.z - near.position.z).toBeLessThan(2)
  clearance = 1
  const next = follow(1)
  expect(next.position.z).toBeGreaterThan(start.position.z + 2)
  camera.reset()
  const reset = follow(1)
  expect(reset.position.z).toBeCloseTo(start.position.z)
  const hill = camera.update(frame, 1 / 60, (_x, z) => ({ height: z < frame.position.z - 2 ? 4 : 0 }))
  expect(hill.position.y).toBeGreaterThan(1)
  expect(hill.position.z).toBeGreaterThan(frame.position.z - 2)
})
