import { expect, it } from 'vitest'
import { readSweep, sweepAt } from '../runtime-modules/pure/sweep'

const pass = {
  from: { x: 48, y: 0, z: 0 }, to: { x: 48, y: 0, z: 120 },
  startsAt: 1000, endsAt: 13000, width: 96, height: 14, depth: 8
}

it('matches the server hit to the visible front on a late client and spares high ground', () => {
  const player = { x: 72, y: 8, z: 60 }
  expect(sweepAt(pass, 999)).toBeNull()
  expect(sweepAt(pass, 3000)?.hits(player)).toBe(false)
  const server = sweepAt(pass, 7000)!
  const client = sweepAt(JSON.parse(JSON.stringify(pass)), 7000)!
  expect(client.position).toEqual({ x: 48, y: 0, z: 60 })
  expect(server.hits(player)).toBe(true)
  expect(server.hits({ ...player, y: 14 })).toBe(false)
  expect(server.hits(null)).toBe(false)
  expect(sweepAt(pass, 9000)?.hits(player)).toBe(false)
  expect(sweepAt(pass, 13001)).toBeNull()
})

it('turns the width and thickness with the visible wall as it descends', () => {
  const slope = { ...pass, from: { x: 20, y: 20, z: 40 }, to: { x: 80, y: 0, z: 40 } }
  const at = sweepAt(slope, 7000)!
  expect(at.yawDegrees).toBeCloseTo(90)
  expect(at.position).toEqual({ x: 50, y: 10, z: 40 })
  expect(at.hits({ x: 50, y: 11, z: 76 })).toBe(true)
  expect(at.hits({ x: 55, y: 11, z: 40 })).toBe(false)
  expect(at.hits({ x: 50, y: 6, z: 40 })).toBe(false)
})

it('shows the gap to the nearest edge on both sides, including after a shield rescue', () => {
  const front = sweepAt(readSweep(JSON.parse(JSON.stringify(pass))), 7000)!
  const feet = { x: 48, y: 0, z: 96 }
  expect(front.warning(feet)).toBe('32 m behind')
  expect(front.warning({ ...feet, z: 64.01 })).toBe('1 m behind')
  for (const z of [56, 60, 64]) {
    expect(front.warning({ ...feet, z })).toBe('Contact')
    expect(front.hits({ ...feet, z })).toBe(true)
  }
  expect(front.warning({ ...feet, z: 50 })).toBe('6 m ahead')
  expect(front.warning({ ...feet, x: 110, z: 60 })).toBe('Clear')
  expect(front.warning({ ...feet, y: 14, z: 60 })).toBe('Clear')
  expect(front.warning(null)).toBe('')
})

it('measures along the sweep heading and rejects partial or stale state', () => {
  const diagonal = { ...pass, from: { x: 30, y: 0, z: 40 }, to: { x: -30, y: 0, z: -40 } }
  const front = sweepAt(diagonal, 7000)!
  expect(front.warning({ x: -6, y: 0, z: -8 })).toBe('6 m behind')
  expect(front.warning({ x: 6, y: 0, z: 8 })).toBe('6 m ahead')
  for (const raw of [null, undefined, {}, { ...pass, depth: 0 }, { ...pass, from: { x: 0 } }, { ...pass, endsAt: Infinity }]) {
    expect(sweepAt(readSweep(raw), 7000)).toBeNull()
  }
  expect(sweepAt(readSweep(pass), 13001)).toBeNull()
})
