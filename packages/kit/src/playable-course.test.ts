import { expect, it } from 'vitest'
import { createArenaSweep } from '../runtime-modules/pure/arena'
import { makeCourse } from '../runtime-modules/pure/course'
import { courseSurface } from '../runtime-modules/pure/courseSurface'
import { createFollowCamera } from '../runtime-modules/pure/follow'
import { createSurfaceMotion } from '../runtime-modules/pure/motion'

const point = (x: number, z: number, y = 0) => ({ x, y, z })

it('keeps the camera inside the rails while tracking a rider thrown across the road', () => {
  const road = courseSurface(makeCourse([[0, 0, 0], [0, 0, 50]]), 8)
  const sim = createSurfaceMotion(road)
  const camera = createFollowCamera({ bounds: road.cameraBounds })
  sim.reset(point(4, 25), -38)
  const view = camera.update(sim.sample(), 1 / 60, road.surface, point(-4, 25))
  expect(Math.abs(view.position.x)).toBeLessThan(4)
  for (const x of [-4, 4]) {
    const angle = Math.atan2(x - view.position.x, 25 - view.position.z) * 180 / Math.PI
    expect(Math.abs(angle - view.yaw)).toBeLessThan(view.fov / 2)
  }
  const track = makeCourse([[0, 0, 0], [0, 0, 22], [14, 0, 42], [19, 0, 54]])
  const bend = courseSurface(track, 8)
  const rider = track.at(27, 4)
  sim.reset(point(rider.x, rider.z), -28)
  const { position } = createFollowCamera({ bounds: bend.cameraBounds, distance: 10 }).update(sim.sample(), 1 / 60, bend.surface)
  for (const t of [.25, .5, .75]) {
    const x = position.x + t * (rider.x - position.x)
    const z = position.z + t * (rider.z - position.z)
    expect(bend.deck(x, z)).toBeDefined()
  }
})

it('uses one edited width profile for the mesh, deck and rails', () => {
  const course = { points: [[0, 4, 0], [0, 4, 30]], width: 8, widths: [[6, 8], [15, 2], [18, 2], [27, 8]], gaps: [[16, 17]] }
  for (const narrow of [2, 4, 3]) {
    course.widths[1][1] = course.widths[2][1] = narrow
    const track = makeCourse(course)
    const road = courseSurface(track, track.widthAt)
    expect(track.widthAt(10.5)).toBe((8 + narrow) / 2)
    expect(track.widthAt(16.5)).toBe(0)
    expect(road.surface(0, 16.5)).toBeUndefined()
    for (const s of [0, 6, 10.5, 15, 18, 27, 30]) {
      const edge = track.widthAt(s) / 2
      expect(road.deck(edge - 0.02, s)).toBeDefined()
      expect(road.deck(edge + 0.02, s)).toBeUndefined()
    }
  }
  expect(() => makeCourse({ ...course, widths: [[5, 8], [5, 4]] })).toThrow(/width/i)
  expect(() => makeCourse({ ...course, gaps: [[7, 5]] })).toThrow(/gap/i)
})

it('ends a banked deck at both ends and both edges, including at an angle', () => {
  const track = makeCourse([[0, 8, 0, 18], [8, 3, 8, -10], [14, 0, 14, -10]])
  const { deck } = courseSurface(track, 4)
  for (const s of [0, track.length * 0.4, track.length]) {
    for (const u of [-2.05, -1.95, 1.95, 2.05]) {
      const p = track.at(s, u)
      if (Math.abs(u) < 2) expect(deck(p.x, p.z)?.height).toBeCloseTo(p.y, 2)
      else expect(deck(p.x, p.z)).toBeUndefined()
    }
  }
  expect(deck(-0.1, -0.1)).toBeUndefined()
  expect(deck(14.1, 14.1)).toBeUndefined()
})

it('requires a real takeoff before a gap and drops a rider who misses the bridge', () => {
  const width = (s: number) => s > 4 && s < 8 ? 0 : s >= 8 ? 2 : 6
  const road = courseSurface(makeCourse([[0, 5, 0], [0, 5, 20]]), width)
  const ride = (jump: boolean, x = 0) => {
    const sim = createSurfaceMotion({ surface: road.deck, tune: { friction: 0, drag: 0 } })
    sim.reset(point(x, 0, 5), 0, point(0, 6))
    for (let i = 0; i < 240; i++) sim.step(1 / 120, { jump: i === 66 && jump })
    return sim.sample()
  }
  expect(ride(false).position.y).toBeLessThan(0)
  expect(ride(true, 1.25).position.y).toBeLessThan(4)
  expect(ride(true).contacts.map(c => c.kind)).toEqual(['jump', 'land'])
})

it('deflects straight travel off either taper and leaves the opening between railed sections empty', () => {
  const track = makeCourse([[0, 5, 0], [0, 5, 20]])
  const width = (s: number) => s >= 10 && s < 14 ? 0 : Math.max(2, 8 - s)
  const road = courseSurface(track, width)
  for (const side of [-1, 1]) {
    const sim = createSurfaceMotion({ ...road, tune: { friction: 0, drag: 0 } })
    sim.reset(point(2.5 * side, 0, 5), 0, point(0, 6))
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 120, { move: point(0, 0) })
      const { x, z } = sim.body.position
      expect(road.deck(x, z)).toBeDefined()
    }
    const frame = sim.sample()
    expect(frame.position.z).toBeGreaterThan(6)
    expect(frame.contacts[0]).toMatchObject({ kind: 'impact', material: 'rail' })
    expect(frame.contacts[0].normal.z).toBeLessThan(0)
    expect(frame.contacts[0].normal.x * side).toBeLessThan(0)
  }
  const sim = createSurfaceMotion(road)
  sim.reset(point(0, 9, 5), 0, point(0, 6))
  for (let i = 0; i < 60; i++) sim.step(1 / 120, {})
  expect(sim.body.grounded).toBe(false)
  expect(sim.body.position.y).toBeLessThan(5)
})

it('a pivot sweeps a resting player even if neither endpoint pose overlaps', () => {
  const sweep = createArenaSweep(0.22, [{ a: point(0, 0), b: point(3, 0), spin: Math.PI / 2, radius: 0.08 }])
  const p = point(1, 1)
  const hit = sweep(p, p, 1, 1)
  expect(hit?.fraction).toBeCloseTo(0.5 - Math.asin(0.3 / Math.SQRT2) * 2 / Math.PI, 4)
  expect(hit?.velocity?.z).toBeGreaterThan(1)
  expect(hit?.normal.z).toBeGreaterThan(0.7)
})

it('catches a disk near the pivot of a long moving sweeper', () => {
  const sweep = createArenaSweep(0.15, [{
    a: point(0, 0), b: point(12, 0), velocity: point(3, 0), spin: 12, radius: 0.05
  }])
  const hit = sweep(point(0.4, 0.22), point(0.425, 0.22), 1 / 120, 1 / 120)
  expect(hit?.fraction).toBeCloseTo(0.4935, 2)
  expect(hit?.velocity?.x).toBeLessThan(3)
  expect(hit?.velocity?.z).toBeGreaterThan(4.8)
})

it('a flipper tip launches harder than the hinge, and the return stroke lets go', () => {
  function launch(x: number, spin: number) {
    const sweep = createArenaSweep(0.32, [{ a: point(0, 0), b: point(2.6, 0), radius: 0.1, spin, bounce: 0.45 }])
    const sim = createSurfaceMotion({ sweep })
    sim.reset(point(x, 0.43))
    sim.step(1 / 120, { move: point(0, 0) })
    return sim.sample()
  }
  const outer = launch(2.4, 8), inner = launch(0.65, 8)
  expect(outer.velocity.z).toBeGreaterThan(24)
  expect(outer.velocity.z).toBeGreaterThan(3 * inner.velocity.z)
  expect(outer.contacts).toHaveLength(1)
  expect(launch(1, -8).contacts).toHaveLength(0)
})
