import { expect, it } from 'vitest'
import { sweepAt } from '../runtime-modules/pure/sweep'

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
