import { describe, expect, it } from 'vitest'
import { getScriptParams } from '../script/parser'
import { readPrefabFile as read } from './builtin-fixtures'
import {
  addWins,
  afterHit,
  asHuntFact,
  assignTeams,
  decide,
  huntConfig,
  huntPhase,
  nameList,
  newMatch,
  refuseHit,
  secondsLeft,
  teamOf,
  winsBoard,
  withoutPlayer,
  type HuntFact
} from '../../../kit/prefabs/prop-hunt/scripts/pure/hunt'
import { SHIPPED_PROPS, disguiseNames, shippedProp } from '../../../kit/prefabs/prop-hunt/scripts/pure/props'

const config = huntConfig(30, 180, 3)
const fixed = (value: number) => () => value

function match(players: string[], now = 1000): HuntFact {
  return newMatch('r2', players, ['Barrel', 'Crate'], config, now, fixed(0))
}

describe('Prop Hunt teams', () => {
  it('sends half the players hunting, rounded down, and the odd one hiding', () => {
    expect(assignTeams(['a', 'b'], fixed(0))).toEqual({ hunters: ['b'], hiders: ['a'] })
    const five = assignTeams(['a', 'b', 'c', 'd', 'e'], Math.random)
    expect(five.hunters).toHaveLength(2)
    expect(five.hiders).toHaveLength(3)
    expect(new Set([...five.hunters, ...five.hiders]).size).toBe(5)
  })

  it('makes a player alone a hider, so a playtest can try the disguises', () => {
    expect(assignTeams(['solo'], Math.random)).toEqual({ hunters: [], hiders: ['solo'] })
  })

  it('starts every hider disguised and at full health', () => {
    const fact = match(['a', 'b', 'c'])
    for (const hider of fact.hiders) {
      expect(fact.health[hider]).toBe(3)
      expect(['Barrel', 'Crate']).toContain(fact.disguise[hider])
    }
    expect(fact.hideUntil).toBe(31_000)
    expect(fact.huntUntil).toBe(211_000)
  })
})

describe('Prop Hunt phases', () => {
  it('reads hiding, then hunting, and nothing outside a Game Flow round', () => {
    const fact = match(['a', 'b'])
    expect(huntPhase(fact, true, 5000)).toBe('hiding')
    expect(huntPhase(fact, true, 31_000)).toBe('hunting')
    expect(huntPhase(fact, false, 5000)).toBe('idle')
    expect(huntPhase(null, true, 5000)).toBe('idle')
    expect(huntPhase({ ...fact, winner: 'hiders' }, true, 5000)).toBe('over')
    expect(secondsLeft(fact, 'hiding', 30_500)).toBe(1)
  })

  it('gives hunters the win when every hider is found, and hiders the win at the end of the hunt', () => {
    const fact = match(['a', 'b'])
    const hider = fact.hiders[0]
    let hit = fact
    for (let i = 0; i < 3; i++) hit = afterHit(hit, hider)
    expect(teamOf(hit, hider)).toBe('hiders')
    expect(decide(hit, 40_000)).toBe('hunters')
    expect(decide(fact, 40_000)).toBe('')
    expect(decide(fact, 211_000)).toBe('hiders')
  })

  it('ends the match when the last of a team leaves', () => {
    const fact = match(['a', 'b'])
    expect(withoutPlayer(fact, fact.hunters[0]).winner).toBe('hiders')
    expect(withoutPlayer(fact, fact.hiders[0]).winner).toBe('hunters')
    const solo = match(['solo'])
    expect(withoutPlayer(solo, 'solo').winner).toBe('')
  })
})

describe('Prop Hunt hits', () => {
  const fact = match(['a', 'b'])
  const [hunter] = fact.hunters
  const [hider] = fact.hiders
  const base = { fact, shooter: hunter, target: hider, nowMs: 40_000, shooterAt: { x: 0, y: 0, z: 0 }, targetAt: { x: 5, y: 0, z: 0 }, lastHitMs: 0 }

  it('counts a hunter hitting a hider in play during the hunt', () => {
    expect(refuseHit(base)).toBeNull()
  })

  it('refuses a hit before the hunt, from a hider, on a hunter, too fast or from too far', () => {
    expect(refuseHit({ ...base, nowMs: 10_000 })).toBe('not hunting')
    expect(refuseHit({ ...base, shooter: hider, target: hunter })).toBe('not a hunter')
    expect(refuseHit({ ...base, target: 'nobody' })).toBe('not a hider in play')
    expect(refuseHit({ ...base, lastHitMs: 39_900 })).toBe('too fast')
    expect(refuseHit({ ...base, targetAt: { x: 500, y: 0, z: 0 } })).toBe('out of range')
  })
})

describe('Prop Hunt state and board', () => {
  it('reads a clobbered fact without throwing', () => {
    expect(asHuntFact('nope')).toBeNull()
    expect(asHuntFact({ hiders: ['a', 3], health: { a: 'x', b: 2 } })).toMatchObject({ hiders: ['a'], health: { b: 2 }, winner: '' })
  })

  it('splits the disguise list on commas without blanks or repeats', () => {
    expect(nameList(' Barrel, crate ,, Crate, Lamp ')).toEqual(['Barrel', 'crate', 'Lamp'])
  })

  it('ranks wins for a Leaderboard', () => {
    const wins = addWins(addWins({}, ['a', 'b']), ['b'])
    expect(winsBoard(wins)).toEqual([{ player: 'b', score: 2 }, { player: 'a', score: 1 }])
  })

  it('exposes the params its guide documents', () => {
    const { params, error } = getScriptParams(read('prop-hunt/scripts/prop-hunt.ts'))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['disguises', 'hideSeconds', 'huntSeconds', 'hitsToFind', 'hidersStart', 'huntersStart', 'boardKey'])
  })
})

describe('Prop Hunt props', () => {
  it('offers every prop it ships when the creator lists none, and only the listed ones otherwise', () => {
    expect(disguiseNames([])).toEqual(SHIPPED_PROPS.map((prop) => prop.name))
    expect(disguiseNames(['Chair', 'Market Stall'])).toEqual(['Chair', 'Market Stall'])
    expect(shippedProp(' clay pot ')?.model).toBe('props/clay-pot/clay-pot.glb')
    expect(shippedProp('Market Stall')).toBeNull()
  })

  it('ships the model and picker picture of each prop', () => {
    for (const prop of SHIPPED_PROPS) {
      expect(() => read(`prop-hunt/${prop.model}`)).not.toThrow()
      if (prop.thumb !== '') expect(() => read(`prop-hunt/${prop.thumb}`)).not.toThrow()
    }
  })

  it('places two decoys of every prop under the Prop Hunt entity', () => {
    const composite = JSON.parse(read('prop-hunt/composite.json')) as { components: Array<{ name: string; data: Record<string, { json: Record<string, unknown> }> }> }
    const component = (name: string) => composite.components.find((entry) => entry.name === name)?.data ?? {}
    const models = Object.values(component('core::GltfContainer')).map((row) => String(row.json.src))
    for (const prop of SHIPPED_PROPS) expect(models.filter((src) => src === `{assetPath}/${prop.model}`)).toHaveLength(2)
    for (const row of Object.values(component('core::Transform'))) expect(row.json.parent).toBe(512)
    expect(Object.keys(component('asset-packs::Script'))).toEqual(['512'])
  })
})
