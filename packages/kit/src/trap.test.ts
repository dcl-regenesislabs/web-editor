import { expect, it } from 'vitest'
import { readTraps, trapAt, trapContacts, type Trap } from '../runtime-modules/pure/trap'
import { rotateVec } from '../runtime-modules/pure/worldTransform'

const origin = { x: 5, y: 4, z: 7 }
const base = { name: 'Weight', origin, startsAt: 500, periodMs: 2400, radius: 0.4 }
const swing: Trap = { ...base, kind: 'swing', length: 3, arcDegrees: 60 }
const jet: Trap = { ...base, kind: 'jet', height: 3, warningMs: 300, activeMs: 500 }

it('matches contact to the rendered swing after a late join and a quarter turn', () => {
  const feet = { ...origin, y: 0 }
  expect(trapAt(swing, 499)).toBeNull()
  expect(trapAt(swing, 500)?.hits(feet)).toBe(true)
  expect(trapAt(swing, 500)?.hits({ ...feet, y: 1.41 })).toBe(false)
  for (const yawDegrees of [0, 90, -30]) {
    const spec = { ...swing, yawDegrees }
    const [copy] = readTraps(JSON.parse(JSON.stringify([spec])))
    const time = 500 + 33 * 2400 + 600
    const visual = trapAt(copy, time)!
    const server = trapAt(spec, time)!
    const delta = rotateVec(visual.rotation, { x: 0, y: -3, z: 0 })
    expect(delta.y).toBeCloseTo(-1.5)
    expect(server.hits(feet)).toBe(false)
    const below = { x: origin.x + delta.x, y: 0, z: origin.z + delta.z }
    expect(server.hits(below)).toBe(false)
    expect(server.hits({ ...below, y: 1 })).toBe(true)
    expect(server.hits({ ...below, y: 1, z: below.z + 0.41 })).toBe(false)
  }
})

it('keeps the warning and recovery harmless and offsets each jet independently', () => {
  const warning = trapAt(jet, 799)!
  expect(warning.scale.y).toBeLessThan(1)
  expect(warning.hits(origin)).toBe(false)
  const active = trapAt(jet, 800)!
  expect(active.hits(origin)).toBe(true)
  expect(active.hits({ ...origin, y: 7 })).toBe(false)
  expect(active.hits(null)).toBe(false)
  expect(trapAt({ ...jet, startsAt: 700 }, 800)?.hits(origin)).toBe(false)
  expect(trapAt(jet, 1300)).toBeNull()
  expect(trapAt(jet, 3200)?.cycle).toBe(1)
})

it('ignores missing or invalid shared state', () => {
  expect(readTraps(undefined)).toEqual([])
  expect(readTraps([null, { ...jet, activeMs: 2400 }, { ...swing, periodMs: 0 },
    { ...jet, origin: {} }, { ...swing, yawDegrees: NaN }, swing])).toEqual([swing])
})

it('checks active players on the server without a client report or a proximity fallback', () => {
  const traps = [jet, { ...jet, name: 'Second' }]
  const players = ['inside', 'inside', 'near', 'missing']
  const position = (id: string) => id === 'inside' ? origin : id === 'near' ? { ...origin, x: 6 } : null
  expect(trapContacts(traps, 799, players, position)).toEqual([])
  expect(trapContacts(traps, 800, players, position)).toEqual([{ player: 'inside', name: jet.name }])
  expect(trapContacts(traps, 1300, players, position)).toEqual([])
})
