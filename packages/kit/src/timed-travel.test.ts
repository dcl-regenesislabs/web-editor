import { expect, it } from 'vitest'
import { makeCourse } from '../runtime-modules/pure/course'
import { makeTravel } from '../runtime-modules/pure/travel'

it('carries a moving cart through either fork and brakes at the siding on the same beat', () => {
  for (const side of [-1, 1]) {
    const track = makeCourse(Array.from({ length: 33 }, (_, i) => {
      const t = i / 32
      return [i === 1 ? 0 : side * 7 * t * t, 0, i === 31 ? 6 : 6 + 3 * (1 - t) ** 2]
    }))
    for (const hz of [30, 60, 120]) {
      const dt = 1 / hz
      for (let round = 0; round < 7; round++) {
        const approach = Math.max(1.65, 3.6 - .33 * round)
        const startSpeed = 9 / approach
        const sample = makeTravel(track.length, 1.4, { startSpeed })
        const first = track.at(sample(dt).distance)
        expect(Math.abs((9 - first.z) / dt - startSpeed)).toBeLessThan(30 * dt * dt)
        expect(sample(1.4 - dt).done).toBe(false)
        expect((track.length - sample(1.4 - dt).distance) / dt).toBeLessThan(40 * dt * dt)
        const end = sample(1.4)
        expect(end).toEqual({ distance: track.length, speed: 0, done: true, overflow: 0 })
        expect(track.at(end.distance)).toMatchObject({ x: 7 * side, z: 6 })
      }
    }
  }
})

it('puts a lantern at the hoop halfway through a four-second flight in either direction', () => {
  const leg = makeTravel(16, 4)
  expect(leg(0).speed).toBe(0)
  expect(leg(2).distance).toBeCloseTo(8)
  expect(leg(4).speed).toBe(0)
  for (const hz of [30, 60, 120]) {
    let elapsed = 0
    for (let i = 0; i < 4 * hz; i++) elapsed += 1 / hz
    expect(leg(elapsed)).toEqual({ distance: 16, speed: 0, done: true, overflow: 0 })
  }
  for (const t of [0, .33, 1.75, 2, 3.6, 4]) {
    expect(leg(t).distance + leg(4 - t).distance).toBeCloseTo(16)
    expect(leg(t).speed).toBeCloseTo(leg(4 - t).speed)
  }
})

it('hands leftover frame time and speed to the next leg of a moving target', () => {
  const first = makeTravel(6, 1.75, { endSpeed: 4 })
  const cross = first(1.8)
  expect(cross.done).toBe(true)
  expect(cross.speed).toBe(4)
  expect(cross.overflow).toBeCloseTo(.05)
  const next = makeTravel(8, 2, { startSpeed: cross.speed, endSpeed: 4 })
  expect(next(cross.overflow).distance).toBeCloseTo(.2)
  expect(next(1.1).distance).toBeCloseTo(4.4)
  expect(next(0)).toEqual({ distance: 0, speed: 4, done: false, overflow: 0 })
})

it.each([[0, 0], [0, 80], [75, 0], [50, 80], [3, 2]])('keeps speed consistent with distance from %s to %s m/s', (startSpeed, endSpeed) => {
  const sample = makeTravel(5, 2, { startSpeed, endSpeed })
  expect(sample(-1)).toEqual(sample(0))
  expect(sample(0).speed).toBe(startSpeed)
  let last = 0
  for (let i = 1; i < 200; i++) {
    const t = i / 100
    const { distance, speed } = sample(t)
    expect(distance).toBeGreaterThan(last)
    expect(distance).toBeLessThan(5)
    expect(speed).toBeCloseTo((sample(t + .000001).distance - sample(t - .000001).distance) / .000002, 5)
    last = distance
  }
  expect(sample(2)).toEqual({ distance: 5, speed: endSpeed, done: true, overflow: 0 })
})

it('rejects impossible timings before sending an invalid transform to the scene', () => {
  expect(() => makeTravel(0, 1)).toThrow(/length/)
  expect(() => makeTravel(1, -1)).toThrow(/seconds/)
  expect(() => makeTravel(1, 1, { startSpeed: -1 })).toThrow(/speed/)
  expect(() => makeTravel(1, 1, { endSpeed: Infinity })).toThrow(/speed/)
  expect(() => makeTravel(1, 1)(NaN)).toThrow(/elapsed/)
})
