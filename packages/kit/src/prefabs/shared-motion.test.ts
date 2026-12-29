import { expect, it, vi } from 'vitest'
import { createDiskArena } from '../../runtime-modules/pure/arena'
import { makeStroke } from '../../runtime-modules/pure/stroke'
import { elapsedSeconds, platformAt } from '../../runtime-modules/sharedMotion'

vi.mock('../../runtime-modules/game', () => ({ game: { now: () => 51_000 } }))

it('restores a moving wall and a swing at the same contact time for a late joiner', () => {
  const start = 49_000
  const path = { axis: 'x' as const, distance: 2 / Math.PI, periodSeconds: 4 }
  const origin = { x: .2, y: 2, z: 0 }
  const wall = (t: number) => {
    const { position, velocity } = platformAt(origin, path, t)
    return [{ a: { x: position.x, z: -1 }, b: { x: position.x, z: 1 }, velocity }]
  }
  const arena = () => createDiskArena([{
    body: { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 } }, radius: .05, mass: 1
  }], wall)
  const server = arena(), late = arena()
  for (let i = 0; i < 8; i++) server.step(.25)
  late.reset(elapsedSeconds(start))
  const hits = late.step(.2)
  expect(hits).toEqual(server.step(.2))
  expect(hits[0].time).toBeCloseTo(2.15)
  const swing = makeStroke({ axis: [1,0,0], keys: [[0,0],[.25,.5],[.5,0]], contact: .25 })
  const at = elapsedSeconds(50_900, start + hits[0].time * 1000)
  expect(swing.at(at).value).toBeCloseTo(.5)
  expect(elapsedSeconds(start, start - 1)).toBe(0)
  late.reset()
  expect(late.step(.2)).toEqual([])
})
