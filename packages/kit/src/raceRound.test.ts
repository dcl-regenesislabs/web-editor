import { expect, it } from 'vitest'
import { forkHint, raceHint, raceRound } from '../runtime-modules/pure/raceRound'
import { trapContacts, type Trap } from '../runtime-modules/pure/trap'

const start = { x: 10, y: 1, z: 5, radius: 5 }
const left = { x: 5, y: 4, z: 30, radius: 3 }
const right = { ...left, x: 15 }
const crest = { ...start, y: 12, z: 60 }
const finish = { ...crest, z: 90 }
const course = { start, checkpoints: [[left, right], crest], finish }

it('requires an approach and clear exit on the same branch before paying a shortcut', () => {
  const exit = { ...left, z: 40 }
  const guarded = { ...left, id: 'shortcut', sign: 'Moon', exit, bonusMs: 3000 }
  const jet: Trap = { kind: 'jet', origin: exit, name: 'Steam', periodMs: 4000, startsAt: 0,
    radius: 1, height: 5, warningMs: 200, activeMs: 500 }
  let p = start
  const fork = [guarded, { ...right, sign: 'Sun shield', bonusMs: -1000 }]
  expect(forkHint(fork)).toBe('Moon -3s · Sun shield')
  const race = raceRound(['a'], () => p, { start, checkpoints: [fork], finish, traps: [jet] }, 0)
  function at(point: typeof start, now: number) {
    p = point
    return race.sample(now).passed
  }
  expect(at(exit, 100)).toEqual([])
  expect(at(left, 200)).toEqual([])
  expect(at(exit, 400)).toEqual([])
  expect(at(exit, 900)).toEqual([])
  expect(race.recoveryOf('a', 900)?.x).toBe(start.x)
  expect(at(left, 1000)).toEqual([])
  expect(at(finish, 1300)).toEqual([])
  expect(at(exit, 1400)).toEqual([])
  expect(at(left, 1600)).toEqual([])
  expect(at({ ...left, z: 35 }, 1800)).toEqual([])
  expect(at(exit, 2000)).toEqual([{ player: 'a', count: 1, gateId: 'shortcut' }])
  expect(at(exit, 2100)).toEqual([])
  at(finish, 10000)
  expect(race.takeStandings()).toEqual([{ player: 'a', elapsedMs: 10000, adjustedMs: 7000 }])
})

it('keeps a respawn outside the full swing and falls back only through earned gates', () => {
  const returnTo = { x: 41.86, y: 14.5, z: 118.4 }
  const alternateReturn = { x: 45.13, y: 14.5, z: 123.77 }
  const cliff = { ...crest, x: 43, y: 14, z: 123, returnTo, alternateReturn, bonusMs: 3000 }
  const anchor: Trap = { kind: 'swing', origin: { x: 42, y: 21, z: 122 }, name: 'Weight', periodMs: 2200,
    startsAt: 0, radius: 1.6, length: 6, arcDegrees: 120, yawDegrees: 90 }
  let position = start
  const race = raceRound(['p'], () => position, { start, checkpoints: [left, cliff], finish }, 0)
  position = left
  race.sample(500)
  position = cliff
  race.sample(1000)
  const safe = race.recoveryOf('p', 2200, [anchor])!
  expect(safe).toEqual(alternateReturn)
  const hit = (p: typeof safe) => Array.from({ length: 220 }, (_, i) =>
    trapContacts([anchor], i * 10, ['p'], () => ({ ...p, y: p.y - 0.5 }))).some(rows => rows.length)
  expect(hit(returnTo)).toBe(true)
  expect(hit(safe)).toBe(false)
  const jet: Trap = { kind: 'jet', origin: { ...safe, y: 14 }, name: 'Plume', periodMs: 4000, startsAt: 0,
    radius: 1, height: 5, warningMs: 200, activeMs: 500 }
  expect(race.recoveryOf('p', 2300, [anchor, jet])?.x).toBe(left.x)
  expect(race.recoveryOf('p', 2400, [anchor, jet, { ...jet, origin: left }, { ...jet, origin: start }])).toBeNull()
  position = finish
  race.sample(10000)
  expect(race.takeStandings()?.[0].adjustedMs).toBe(7000)
})

it('returns to the last earned branch without resetting time or granting a second bonus', () => {
  const landing = { x: 13, y: 4.5, z: 32 }
  const positions = new Map<string, typeof landing>([['a', start], ['b', start]])
  const race = raceRound(positions.keys(), p => positions.get(p) ?? null,
    { ...course, checkpoints: [[left, { ...right, returnTo: landing, bonusMs: 3000 }]], endsAt: 16000 }, 1000)
  expect(race.recoveryOf('observer', 2000)).toBeNull()
  expect(race.recoveryOf('a', 2000)).toEqual({ x: start.x, y: start.y + 0.5, z: start.z })
  positions.set('a', right)
  positions.set('b', left)
  race.sample(4000)
  positions.set('a', start)
  race.sample(6000)
  expect(race.recoveryOf('a', 6100)).toEqual(landing)
  expect(race.recoveryOf('b', 6100)?.x).toBe(left.x)
  positions.set('a', landing)
  expect(race.sample(7000).passed).toEqual([])
  positions.set('a', finish)
  race.sample(13000)
  expect(race.recoveryOf('a', 13000)).toBeNull()
  expect(race.recoveryOf('b', 16000)).toBeNull()
  race.eliminate('b')
  expect(race.recoveryOf('b', 14000)).toBeNull()
  expect(race.takeStandings()).toEqual([{ player: 'a', elapsedMs: 12000, adjustedMs: 9000 }])
})

it('settles adjusted places once after the later finisher earns a time advantage', () => {
  const positions = new Map([['early', start], ['bonus', start], ['late', start]])
  const fork = [left, { ...right, id: 'expert', bonusMs: 3000 }]
  const race = raceRound(positions.keys(), id => positions.get(id) ?? null,
    { start, checkpoints: [fork], finish, endsAt: 14000 }, 1000)
  positions.set('early', left)
  positions.set('bonus', right)
  race.sample(3000)
  race.sample(4000)
  positions.set('early', finish)
  expect(race.sample(11000).finished).toEqual([{ player: 'early', elapsedMs: 10000 }])
  expect(race.takeStandings()).toBeNull()
  positions.set('bonus', finish)
  expect(race.sample(12000).finished).toEqual([{ player: 'bonus', elapsedMs: 11000 }])
  expect(race.takeStandings()).toBeNull()
  expect(race.sample(14000).expired).toEqual(['late'])
  expect(race.takeStandings()).toEqual([
    { player: 'bonus', elapsedMs: 11000, adjustedMs: 8000 },
    { player: 'early', elapsedMs: 10000, adjustedMs: 10000 }
  ])
  expect(race.takeStandings()).toBeNull()
})

it('breaks equal adjusted times by raw finish and omits eliminated players', () => {
  const positions = new Map([['b', start], ['a', start], ['out', start]])
  const race = raceRound(positions.keys(), p => positions.get(p) ?? null,
    { start, checkpoints: [[left, { ...right, bonusMs: 1000 }]], finish }, 0)
  positions.set('a', left)
  positions.set('b', right)
  race.sample(1000)
  positions.set('a', finish)
  race.sample(4000)
  positions.set('b', finish)
  race.sample(5000)
  race.eliminate('out')
  expect(race.takeStandings()?.map(s => s.player)).toEqual(['a', 'b'])
})

it('identifies each fork choice once even when the runners double back', () => {
  const positions = new Map([['a', start], ['b', start]])
  const fork = [{ ...left, id: 'ledge' }, { ...right, id: 'tunnel' }]
  const round = raceRound(positions.keys(), p => positions.get(p) ?? null, { ...course, checkpoints: [fork, crest] }, 0)
  positions.set('a', right)
  positions.set('b', left)
  expect(round.sample(500).passed).toEqual([
    { player: 'a', count: 1, gateId: 'tunnel' },
    { player: 'b', count: 1, gateId: 'ledge' }
  ])
  positions.set('a', left)
  expect(round.sample(700).passed).toEqual([])
})

it.each([8000, 8100])('expires only active runners before accepting a late finish at %i', now => {
  const positions = new Map([['winner', start], ['late', start], ['out', start]])
  const round = raceRound(positions.keys(), p => positions.get(p) ?? null,
    { ...course, checkpoints: [left], endsAt: 8000 }, 3000)
  for (const player of positions.keys()) positions.set(player, left)
  round.sample(5000)
  round.eliminate('out')
  positions.set('winner', finish)
  expect(round.sample(7999).finished).toEqual([{ player: 'winner', elapsedMs: 4999 }])
  positions.set('late', finish)
  expect(round.sample(now)).toMatchObject({ expired: ['late'], finished: [], passed: [], done: true })
  expect(round.remaining()).toEqual([])
  expect(round.sample(now + 50).expired).toEqual([])
})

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
  expect(round.sample(3500)).toEqual({ passed: [], finished: [], expired: [], done: true })
})

it('guides each runner from branch choice through contact, exit and settlement without per-frame writes', () => {
  const exit = { ...left, z: 40 }
  const jet: Trap = { kind: 'jet', origin: exit, name: 'Steam', periodMs: 4000, startsAt: 0,
    radius: 1, height: 5, warningMs: 200, activeMs: 500 }
  const fork = [{ ...left, sign: 'Moon', crossing: 'Dodge steam', bonusMs: 3000, exit }, { ...right, sign: 'Sun' }]
  const state = {}
  let writes = 0
  const game = { state, setState(patch: object) { Object.assign(state, patch); writes++ } }
  let p = start
  const race = raceRound(['A', 'b', 'c'], id => id === 'A' ? p : start,
    { start, checkpoints: [fork], finish: { ...finish, sign: 'Enter the tower' }, traps: [jet], endsAt: 5000 }, 0, game)
  const hint = () => raceHint(game, 'a')
  expect(hint()).toBe('Moon -3s · Sun')
  p = left
  race.sample(100)
  race.sample(110)
  expect(writes).toBe(4)
  expect(hint()).toBe('Dodge steam')
  expect(raceHint(game, 'b')).toBe('Moon -3s · Sun')
  p = exit
  race.sample(400)
  expect(hint()).toBe('Moon -3s · Sun')
  p = left
  race.sample(900)
  p = exit
  race.sample(1000)
  expect(hint()).toBe('Enter the tower')
  p = finish
  race.sample(2000)
  expect(hint()).toBe('')
  race.eliminate('b')
  expect(raceHint(game, 'b')).toBe('')
  race.sample(5000)
  expect(state).toEqual({ raceHints: {} })
})

it('requires leaving an earned exit before advancing through an overlapping checkpoint', () => {
  const exit = { ...left, z: 40 }
  const next = { ...left, z: 42 }
  let p = start
  const race = raceRound(['a'], () => p, { start, checkpoints: [{ ...left, exit }, next], finish }, 0)
  p = left
  race.sample(300)
  p = exit
  expect(race.sample(800).passed).toHaveLength(1)
  expect(race.sample(900).passed).toEqual([])
  p = { ...next, z: 44 }
  expect(race.sample(1200).passed).toHaveLength(1)
})

it('withholds the finish while a trap is hitting the runner', () => {
  const jet: Trap = { kind: 'jet', origin: finish, name: 'Steam', periodMs: 3000, startsAt: 0,
    radius: 1, height: 5, warningMs: 200, activeMs: 2200 }
  let p = start
  const race = raceRound(['a'], () => p, { start, checkpoints: [left], finish, traps: [jet] }, 0)
  p = left
  race.sample(300)
  p = finish
  expect(race.sample(1800).finished).toEqual([])
  expect(race.sample(2600).finished).toEqual([{ player: 'a', elapsedMs: 2600 }])
})
