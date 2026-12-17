import { expect, it } from 'vitest'
import { raceRound } from '../runtime-modules/pure/raceRound'

const start = { x: 10, y: 1, z: 5, radius: 5 }
const left = { x: 5, y: 4, z: 30, radius: 3 }
const right = { ...left, x: 15 }
const crest = { ...start, y: 12, z: 60 }
const finish = { ...crest, z: 90 }
const course = { start, checkpoints: [[left, right], crest], finish }

it('does not let a stationary avatar advance through overlapping volumes', () => {
  let position = start
  const round = raceRound(['p'], () => position, { start, checkpoints: [left, { ...left, x: 8 }], finish }, 0)
  position = left
  expect(round.sample(1000).passed).toHaveLength(1)
  expect(round.sample(1200).passed).toEqual([])
  position = finish
  expect(round.sample(2400).finished).toEqual([])
})

it('requires real entry, ordered progress and the right floor, including on the next race', () => {
  const positions = new Map([['camping', finish], ['runner', start], ['missing', start]])
  const create = () => raceRound(positions.keys(), p => positions.get(p) ?? null, course, 100)
  const round = create()
  positions.set('late', start)
  positions.delete('missing')
  positions.set('runner', finish)
  expect(round.sample(300).finished).toEqual([])
  positions.set('runner', crest)
  expect(round.sample(400).passed).toEqual([])
  positions.set('runner', right)
  expect(round.sample(800).passed).toEqual([{ player: 'runner', count: 1 }])
  positions.set('runner', crest)
  expect(round.sample(1300).passed).toEqual([{ player: 'runner', count: 2 }])
  positions.set('runner', { ...finish, y: 0 })
  expect(round.sample(1500).finished).toEqual([])
  positions.set('runner', finish)
  expect(round.eliminate('missing')).toBe(true)
  expect(round.sample(1800)).toMatchObject({ finished: [{ player: 'runner', elapsedMs: 1700 }], done: true })
  expect(round.sample(2000).finished).toEqual([])
  expect(create().remaining()).toEqual(['late'])
})

it('pays each arrival once and keeps the other branch active until the final elimination', () => {
  const positions = new Map([['a', start], ['b', start]])
  const round = raceRound(['a', 'a', 'b'], p => positions.get(p) ?? null, course, 0)
  positions.set('a', left)
  positions.set('b', right)
  expect(round.sample(1000).passed).toHaveLength(2)
  positions.set('a', crest)
  round.sample(2000)
  positions.set('a', finish)
  expect(round.sample(3000)).toMatchObject({ done: false, finished: [{ player: 'a', elapsedMs: 3000 }] })
  expect(round.remaining()).toEqual(['b'])
  round.eliminate('b')
  positions.set('b', finish)
  expect(round.sample(3500)).toEqual({ passed: [], finished: [], done: true })
})
