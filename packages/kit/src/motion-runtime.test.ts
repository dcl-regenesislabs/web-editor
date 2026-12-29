import { expect, it } from 'vitest'
import { createSurfaceMotion, flightHeight, landingTime, type MotionInput, type MotionOptions } from '../runtime-modules/pure/motion'
import { createFollowCamera } from '../runtime-modules/pure/follow'
import { makeCourse } from '../runtime-modules/pure/course'
import { courseSurface } from '../runtime-modules/pure/courseSurface'

const origin = { x: 0, y: 0, z: 0 }
const up = { x: 0, y: 1, z: 0 }

it('keeps both participants in view during separation and eases back when the target leaves', () => {
  const sim = createSurfaceMotion()
  sim.reset(origin)
  const frame = sim.sample()
  let focus: typeof origin | undefined
  const camera = createFollowCamera({ focus: () => focus })
  const view = () => camera.update(frame, 1 / 60, sim.surface)
  const start = view()
  focus = { x: 6, y: 2, z: 0 }
  const first = view()
  expect(first.position.x).toBeGreaterThan(0)
  expect(first.position.x).toBeLessThan(.25)
  for (let i = 0; i < 75; i++) view()
  const wide = view()
  expect(wide.position.x).toBeCloseTo(3)
  expect(wide.position.y).toBeCloseTo(start.position.y + 1)
  expect(wide.position.z).toBeLessThan(start.position.z - 3)
  focus = undefined
  expect(view().position.x).toBeGreaterThan(2.75)
  for (let i = 0; i < 90; i++) view()
  expect(view().pitch).toBeCloseTo(start.pitch)
})

it('keeps the energy of a free swing without drag, even after several passes', () => {
  const sim = createSurfaceMotion({ surface: () => undefined, tune: { gravity: 18, drag: 0 } })
  const tether = { anchor: { x: 0, y: 15, z: 0 }, length: 10 }
  sim.reset({ x: 0, y: 5, z: 0 }, 0, { x: 6, y: 0, z: 8 })
  let drift = 0
  for (let i = 0; i < 1200; i++) {
    sim.step(1 / 120, { tether })
    const { position: p, velocity: v } = sim.body
    const energy = 0.5 * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 18 * (p.y - 5)
    drift = Math.max(drift, Math.abs(energy - 50))
  }
  expect(drift).toBeLessThan(0.01)
})

it('takes up slack on approach and swings through a new anchor without a speed boost', () => {
  const sim = createSurfaceMotion({ surface: () => undefined, tune: { drag: 0, gravity: 0 } })
  const tether = { anchor: { x: 0, y: 4, z: 2 } }
  sim.reset(origin, 0, { x: 0, y: 0, z: 8 })
  for (let i = 0; i < 30; i++) sim.step(1 / 120, { tether })
  expect(sim.body.position.z).toBeCloseTo(2, 8)
  expect(sim.body.velocity.y).toBeCloseTo(0, 8)
  for (let i = 0; i < 30; i++) sim.step(1 / 120, { tether })
  const { position: p, velocity: v } = sim.sample()
  expect(Math.hypot(p.y - 4, p.z - 2)).toBeCloseTo(4, 8)
  expect(v.y).toBeCloseTo(8 * Math.sin(0.5), 3)
  expect(Math.hypot(v.y, v.z)).toBeCloseTo(8, 6)
  sim.step(1 / 120, { tether: { anchor: { x: 0, y: 7, z: 10 } } })
  expect(sim.body.velocity).toEqual(v)
})

it('lets a slack line shorten, catches the descent and carries the release velocity to the next anchor', () => {
  const sim = createSurfaceMotion({ surface: () => undefined, tune: { drag: 0, gravity: 10 } })
  const { body } = sim
  const tether = { anchor: { x: 0, y: 10, z: 0 }, length: 5 }
  sim.reset({ x: -3, y: 6, z: 0 }, 0, { x: 3, y: 1, z: 4 })
  sim.step(0.01, { tether })
  expect(body.position).toEqual({ x: -2.97, y: 6.0095, z: 0.04 })
  for (let i = 0; i < 70; i++) sim.step(0.01, { tether })
  const { x, y, z } = body.position
  const v = { ...body.velocity }
  expect(Math.hypot(x, y - 10, z)).toBeCloseTo(5, 7)
  expect(x * v.x + (y - 10) * v.y + z * v.z).toBeCloseTo(0, 6)
  sim.step(0.05, {})
  expect(body.position.y).toBeCloseTo(y + v.y * .05 - .0125, 7)
  expect(body.position.z).toBeCloseTo(z + v.z * 0.05, 7)
  const second = { anchor: { x: body.position.x, y: body.position.y + 4, z: body.position.z }, length: 4 }
  sim.step(0.01, { tether: second })
  expect(body.velocity.z).toBeGreaterThan(0)
  expect(body.position.y).toBeGreaterThanOrEqual(second.anchor.y - second.length)
})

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
      expect(road.surface(p.x, p.z)?.height).toBeCloseTo(p.y, 2)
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

it('matches the slope under each wheel while a bend changes its banking', () => {
  const track = makeCourse([[0, 15, 0], [10, 10, 26, 9], [12, 4, 55, -8], [2, 0, 82]])
  const { surface } = courseSurface(track, 12)
  for (const right of [-5, 5]) {
    const at = track.at(42, right)
    const a = track.at(41.9, right), b = track.at(42.1, right)
    const floor = surface(at.x, at.z)!
    expect(floor.dx * (b.x - a.x) + floor.dz * (b.z - a.z)).toBeCloseTo(b.y - a.y, 4)
  }
})

it('stays in contact beside a rail instead of repeatedly landing on a continuous bend', () => {
  const track = makeCourse([[0, 18, 0], [11, 12, 27, 4], [35, 6, 53, 3], [43, 2, 79, -6], [31, 0, 101, -5]])
  const road = courseSurface(track, 10.64)
  const sim = createSurfaceMotion({ ...road, tune: { turnRadius: 12, drag: 0, friction: 0 } })
  const start = track.at(35, -5)
  sim.reset(start, start.heading - 10, { x: 7, y: 0, z: 13 })
  let airborne = 0
  for (let i = 0; i < 350; i++) {
    sim.step(1 / 120, {})
    if (!sim.body.grounded) airborne++
  }
  expect(airborne).toBe(0)
  expect(sim.sample().contacts.filter(c => c.kind === 'land')).toHaveLength(0)
})

it('realigns the wheels after a glancing hit instead of pushing against the rail', () => {
  const road = courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 8)
  const sim = createSurfaceMotion({ ...road, tune: { turnRadius: 8 } })
  sim.reset({ ...origin, x: 3.2 }, 30, { x: 6, y: 0, z: 10.4 })
  for (let i = 0; i < 120; i++) sim.step(1 / 120, {})
  const recovered = sim.sample()
  expect(recovered.contacts.filter(c => c.kind === 'impact')).toHaveLength(1)
  expect(recovered.position.x).toBeLessThan(3.4)
  expect(Math.abs(recovered.heading)).toBeLessThan(5)
  expect(recovered.sliding).toBe(false)
  expect(recovered.velocity.z).toBeGreaterThan(7)
})

it('keeps powered steering independent of the direction a rail pushes the wheels', () => {
  const road = courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 8)
  const sim = createSurfaceMotion({ ...road, tune: { turnRadius: 8 } })
  sim.reset({ ...origin, x: 3.2 }, 30, { x: 6, y: 0, z: 10.4 })
  for (let i = 0; i < 120; i++) sim.step(1 / 120, { drive: 1 })
  expect(sim.body.heading).toBeCloseTo(30)
  expect(sim.body.position.x).toBeLessThanOrEqual(3.401)
  for (let i = 0; i < 120; i++) sim.step(1 / 120, { drive: 1, turn: -1 })
  expect(sim.body.position.x).toBeLessThan(3)
})

it('lets a blocked driver steer away from a wall without a reverse control', () => {
  const road = courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 10)
  const sim = createSurfaceMotion({ ...road, tune: { turnRadius: 6.8, wallFriction: 0.5 } })
  sim.reset({ ...origin, x: 4.2, z: 25 }, 90)
  for (let i = 0; i < 120; i++) sim.step(1 / 120, { drive: 1 })
  for (let i = 0; i < 240; i++) sim.step(1 / 120, { drive: 1, turn: -1 })
  expect(sim.body.position.x).toBeLessThan(4)
  expect(sim.body.velocity.x).toBeLessThan(0)
})

it('steers rolling equipment by distance, with no pivot at rest or in midair', () => {
  const sim = createSurfaceMotion({ tune: { turnRadius: 8, drag: 0, friction: 0 } })
  for (const speed of [0, 2, 4, -2]) {
    sim.reset(origin, 0, { ...origin, z: speed })
    sim.body.lean = 1
    for (let i = 0; i < 120; i++) sim.step(1 / 120, { turn: 1 })
    expect(sim.sample().heading).toBeCloseTo(speed / 8 * 180 / Math.PI, 4)
  }
  sim.reset(origin)
  for (let i = 0; i < 60; i++) sim.step(1 / 120, { slide: true, turn: -1 })
  expect(sim.sample()).toMatchObject({ sliding: false, contacts: [], heading: 0 })
  sim.reset(origin, 0, { ...origin, z: 10 })
  sim.step(1 / 120, { jump: true })
  for (let i = 0; i < 45; i++) sim.step(1 / 120, { turn: 1, slide: true })
  expect(sim.sample()).toMatchObject({ grounded: false, heading: 0, sliding: false })
})

it('tunes the slide separately from steering and lets the rider countersteer', () => {
  const sim = createSurfaceMotion({ tune: { turnRadius: 10, slideAngle: 25 } })
  sim.reset(origin, 0, { ...origin, z: 16 })
  for (const turn of [1, -1]) {
    for (let i = 0; i < 100; i++) sim.step(1 / 120, { turn, slide: true })
    const frame = sim.sample()
    expect(frame.heading - frame.travelHeading!).toBeCloseTo(turn * 25, 0)
    expect(frame.slip * turn).toBeLessThan(0)
  }
  expect(() => createSurfaceMotion({ tune: { slideAngle: 90 } })).toThrow(/angle/)
})

it('holds a controlled slide, scrubs speed and regains traction without swinging the camera', () => {
  const config = { tune: { turnRadius: 8, drag: 0, friction: 0 } }
  const sim = createSurfaceMotion(config)
  sim.reset(origin, 0, { ...origin, z: 16 })
  const camera = createFollowCamera({ lag: 0 })
  let peak = 0
  for (let i = 0; i < 210; i++) {
    sim.step(1 / 120, { turn: 1, slide: true })
    const { heading, velocity } = sim.body
    const travel = Math.atan2(velocity.x, velocity.z) * 180 / Math.PI
    peak = Math.max(peak, Math.abs(heading - travel))
  }
  const skid = sim.sample()
  expect(peak).toBeGreaterThan(25)
  expect(peak).toBeLessThan(55)
  expect(skid.sliding).toBe(true)
  expect(skid.contacts.map(c => c.kind)).toEqual(['slide'])
  expect(skid.speed).toBeLessThan(13)
  const view = camera.update(skid, 1 / 60, sim.surface)
  expect(view.yaw).toBeCloseTo(Math.atan2(skid.velocity.x, skid.velocity.z) * 180 / Math.PI, 1)
  for (let i = 0; i < 100; i++) sim.step(1 / 120, {})
  const grip = sim.sample()
  expect(grip.sliding).toBe(false)
  expect(Math.abs(grip.slip)).toBeLessThan(0.05)
  expect(grip.contacts).toEqual([])
  expect(grip.velocity.z).toBeGreaterThan(0)
  sim.reset(origin)
  expect(sim.sample()).toMatchObject({ heading: 0, slip: 0, contacts: [] })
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

it.each([30, 60, 120])('catches a ledge just below the apex of a swinging release at %i Hz', hz => {
  const sim = createSurfaceMotion({
    surface: (_x, z) => z >= 2.05 ? { height: 0.66 } : undefined,
    tune: { gravity: 12, drag: 0 }
  })
  sim.reset(origin, 0, { x: 0, y: 4, z: 6 })
  // y = 4t - 6t² crosses the ledge at .3 s going up and 11/30 s coming down.
  const descent = 11 / 30
  expect(landingTime(0, 4, 12, .66)).toBeCloseTo(descent, 8)
  expect(flightHeight(0, 4, 12, descent)).toBeCloseTo(.66, 8)
  for (let i = 0; i < hz / 2; i++) sim.step(1 / hz, {})
  const frame = sim.sample()
  expect(frame.grounded).toBe(true)
  expect(frame.position.y).toBe(0.66)
  expect(frame.contacts.map(event => event.kind)).toEqual(['land'])
  expect(frame.contacts[0].time).toBeCloseTo(descent, 8)
})

it('only predicts reachable landings, including coasting in zero gravity', () => {
  expect(landingTime(0, 4, 12, 0.67)).toBeUndefined()
  expect(landingTime(0, -4, 12, 0.1)).toBeUndefined()
  expect(landingTime(3, -2, 0, 1)).toBe(1)
  expect(landingTime(3, 0, 0, 1)).toBeUndefined()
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

it.each([8, 18])('reports the closing speed on a %i m/s rail strike and preserves travel along the wall', speed => {
  const sim = createSurfaceMotion(courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 6, 'road', 0))
  sim.reset({ ...origin, x: 2.99 }, 0, { x: speed, y: 0, z: 7 })
  sim.step(1 / 120, {})
  const bounced = sim.sample()
  expect(bounced.position.x).toBeCloseTo(3)
  expect(bounced.velocity.x).toBeLessThan(0)
  expect(bounced.velocity.z).toBeGreaterThan(6)
  expect(bounced.contacts).toMatchObject([{ kind: 'impact', material: 'rail', normal: { x: -1 } }])
  expect(bounced.contacts[0].speed).toBeGreaterThan(speed * 0.85)
  expect(bounced.contacts[0].speed).toBeLessThanOrEqual(speed)
})

it('limits wall friction by the impact and stops at the moving wall’s tangential speed', () => {
  const sim = createSurfaceMotion({
    tune: { wallFriction: 0.5, drag: 0, friction: 0, grip: 0 },
    sweep: (_, point) => ({ point, normal: { x: -1, y: 0, z: 0 }, velocity: { x: 1, z: 3 }, bounce: 0.5 })
  })
  for (const [incoming, expected] of [[10, 7], [-1, 2], [4, 3]]) {
    sim.reset(origin, 0, { x: 5, y: 0, z: incoming })
    sim.step(1 / 120, {})
    expect(sim.body.velocity.x).toBeCloseTo(-1)
    expect(sim.body.velocity.z).toBeCloseTo(expected)
  }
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
