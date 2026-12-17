import { expect, it } from 'vitest'
import { arenaRound } from '../runtime-modules/pure/arenaRound'

const deck = { x: 32, y: 0.3, z: 6 }
const plaza = { x: 32, y: 0, z: 34 }
const inside = (pos: typeof deck) => pos.z > 10 && pos.z < 60

it('excludes a missed move, a late join and invalid locations even if everyone is present at payout', () => {
  const positions = new Map([['missed', deck], ['entered', plaza], ['invalid', { ...plaza, x: NaN }]])
  const invited = ['entered', 'missed', 'unknown', 'invalid', 'entered']
  const round = arenaRound(invited, p => positions.get(p) ?? null, inside)
  invited.push('late')
  for (const p of invited) positions.set(p, plaza)
  expect(round.finish()).toEqual(['entered'])
  expect(round.finish()).toEqual([])
})

it('drops eliminated, disconnected and out-of-bounds players for the rest of this round', () => {
  const positions = new Map(['hit', 'left', 'escaped', 'safe'].map(p => [p, plaza] as const))
  const create = () => arenaRound(positions.keys(), p => positions.get(p) ?? null, inside)
  const round = create()
  round.eliminate('hit')
  round.eliminate('left')
  positions.set('escaped', deck)
  expect(round.remaining()).toEqual(['safe'])
  positions.set('escaped', plaza)
  expect(round.finish()).toEqual(['safe'])
  expect(create().remaining()).toHaveLength(4)
})

it('allows escape only after verified entry and still checks positions at the end', () => {
  const positions = new Map([['idle', deck], ['runner', plaza], ['left', plaza], ['outside', plaza]])
  const round = arenaRound(positions.keys(), p => positions.get(p) ?? null, inside,
    pos => inside(pos) || (pos.z >= 0 && pos.z <= 10))
  positions.set('idle', plaza)
  positions.set('late', deck)
  positions.set('runner', deck)
  positions.set('outside', { ...plaza, z: -5 })
  expect(round.remaining()).toEqual(['runner', 'left'])
  positions.delete('left')
  positions.set('outside', plaza)
  expect(round.finish()).toEqual(['runner'])
  expect(round.finish()).toEqual([])
})

it('rechecks positions at payout and lets a solo game end on the last knockout', () => {
  let location: typeof plaza | null = plaza
  const create = () => arenaRound(['solo'], () => location, inside)
  const first = create()
  first.eliminate('solo')
  expect(first.remaining()).toEqual([])
  const second = create()
  location = null
  expect(second.finish()).toEqual([])
})
