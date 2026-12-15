import { describe, expect, it } from 'vitest'
import {
  decodeAll,
  decodeGroup,
  distance,
  encodeGroup,
  headingOf,
  nearest,
  nextStep,
  positionAt,
  readHit,
  spawnSpot,
  type ChaseRules,
  type Enemy
} from '../runtime-modules/pure/chase'

const rules: ChaseRules = { speed: 2, reach: 1, spacing: 1.2, legMs: 500 }

function enemy(over: Partial<Enemy> = {}): Enemy {
  return { id: 1, from: { x: 0, z: 0 }, to: { x: 10, z: 0 }, startMs: 1000, endMs: 2000, hp: 3, biteAtMs: 0, ...over }
}

describe('where an enemy is', () => {
  it('slides along its leg on the shared clock and holds at both ends', () => {
    expect(positionAt(enemy(), 500)).toEqual({ x: 0, z: 0 })
    expect(positionAt(enemy(), 1500)).toEqual({ x: 5, z: 0 })
    expect(positionAt(enemy(), 9000)).toEqual({ x: 10, z: 0 })
  })

  it('treats a zero-length leg as standing at its end', () => {
    expect(positionAt(enemy({ startMs: 1000, endMs: 1000 }), 1000)).toEqual({ x: 10, z: 0 })
  })

  it('faces the way it walks, and has no facing while still', () => {
    expect(headingOf(enemy())).toBeCloseTo(90)
    expect(headingOf(enemy({ to: { x: 0, z: 5 } }))).toBeCloseTo(0)
    expect(headingOf(enemy({ to: { x: 0, z: 0 } }))).toBeNull()
  })
})

describe('the chase', () => {
  it('picks the nearest player', () => {
    const found = nearest({ x: 0, z: 0 }, [
      { player: 'far', at: { x: 9, z: 0 } },
      { player: 'near', at: { x: 0, z: 3 } }
    ])
    expect(found?.player).toBe('near')
    expect(found?.distance).toBe(3)
    expect(nearest({ x: 0, z: 0 }, [])).toBeNull()
  })

  it('walks speed × leg towards the target', () => {
    const to = nextStep({ x: 0, z: 0 }, { x: 10, z: 0 }, [], rules)
    expect(to.x).toBeCloseTo(1)
    expect(to.z).toBeCloseTo(0)
  })

  it('stops reach metres short of the player instead of walking into them', () => {
    const to = nextStep({ x: 0, z: 0 }, { x: 1.4, z: 0 }, [], rules)
    expect(distance(to, { x: 1.4, z: 0 })).toBeCloseTo(1)
    expect(nextStep({ x: 0, z: 0 }, { x: 0.5, z: 0 }, [], rules)).toEqual({ x: 0, z: 0 })
  })

  it('stands still with nobody to chase', () => {
    expect(nextStep({ x: 3, z: 4 }, null, [], rules)).toEqual({ x: 3, z: 4 })
  })

  it('does not move at speed 0', () => {
    expect(nextStep({ x: 0, z: 0 }, { x: 10, z: 0 }, [], { ...rules, speed: 0 })).toEqual({ x: 0, z: 0 })
  })

  it('spreads a crowd apart, never by more than half a stride', () => {
    const lone = nextStep({ x: 0, z: 0 }, { x: 0, z: 10 }, [], rules)
    const crowded = nextStep({ x: 0, z: 0 }, { x: 0, z: 10 }, [{ x: 0.2, z: 1 }], rules)
    expect(crowded.x).toBeLessThan(lone.x)
    expect(distance(crowded, lone)).toBeLessThanOrEqual(0.5 + 1e-9)
  })

  it('never lets the crowd push an enemy into the player it reached', () => {
    const player = { x: 1.5, z: 0 }
    const to = nextStep({ x: 0.5, z: 0 }, player, [{ x: 0.2, z: 0 }, { x: 0.3, z: 0.1 }], rules)
    expect(distance(to, player)).toBeGreaterThanOrEqual(rules.reach - 1e-9)
  })

  it('separates two enemies standing on the same spot', () => {
    const to = nextStep({ x: 0, z: 0 }, null, [{ x: 0, z: 0 }], rules)
    expect(to).not.toEqual({ x: 0, z: 0 })
  })

  it('rings spawn spots around the centre at the spread radius', () => {
    const centre = { x: 8, z: 8 }
    expect(spawnSpot(centre, 0, 3)).toEqual(centre)
    const spots = [0, 1, 2, 3].map((n) => spawnSpot(centre, 2, n))
    for (const spot of spots) expect(distance(spot, centre)).toBeCloseTo(2)
    expect(new Set(spots.map((s) => `${s.x.toFixed(2)},${s.z.toFixed(2)}`)).size).toBe(4)
  })
})

describe('the wire', () => {
  it('round-trips a group through game.state', () => {
    const wire = encodeGroup(0.5, [enemy({ from: { x: 1.234, z: 2 }, to: { x: 3, z: 4.567 } })])
    expect(wire.rows[0]).toEqual([1, 1.23, 2, 3, 4.57, 1000, 1000, 3])
    const back = decodeGroup(JSON.parse(JSON.stringify(wire)))
    expect(back?.y).toBe(0.5)
    expect(back?.enemies[0]).toMatchObject({ id: 1, from: { x: 1.23, z: 2 }, to: { x: 3, z: 4.57 }, startMs: 1000, endMs: 2000, hp: 3 })
  })

  it('drops malformed rows and groups rather than drawing them in the wrong place', () => {
    expect(decodeGroup(null)).toBeNull()
    expect(decodeGroup({ y: 'x', rows: [] })).toBeNull()
    expect(decodeGroup({ y: 0, rows: [[1, 2, 3], [1, 0, 0, 0, 0, 0, 0, 'hp'], [2, 0, 0, 1, 1, 5, 500, 1]] })?.enemies.map((e) => e.id)).toEqual([2])
    const all = decodeAll({ A: { y: 0, rows: [] }, B: 'nope' })
    expect([...all.keys()]).toEqual(['A'])
    expect(decodeAll([1, 2]).size).toBe(0)
  })

  it('reads a hit request and clamps the damage', () => {
    expect(readHit({ group: 'Zombies', id: 4, amount: 3 }, 10)).toEqual({ group: 'Zombies', id: 4, amount: 3 })
    expect(readHit({ group: 'Zombies', id: 4 }, 10)?.amount).toBe(1)
    expect(readHit({ group: 'Zombies', id: 4, amount: 1e9 }, 10)?.amount).toBe(10)
    expect(readHit({ group: 'Zombies', id: 4, amount: -5 }, 10)?.amount).toBe(1)
    expect(readHit({ group: '', id: 4 }, 10)).toBeNull()
    expect(readHit({ group: 'Zombies', id: 1.5 }, 10)).toBeNull()
    expect(readHit('Zombies', 10)).toBeNull()
  })
})
