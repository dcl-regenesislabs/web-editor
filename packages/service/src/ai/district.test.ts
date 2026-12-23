import { it, expect } from 'vitest'
import { districtDirection } from './district.ts'
import { GAME_WORLD, gameWorld } from './game-world.ts'

it('states the island waterline up front and identifies every submerged area in a single retry', () => {
  const area = (name: string, x: number, height: number) => ({ name, x, z: 15, radius: 4, height })
  const plan = { world: {
    edge: 'sea', ground: '#dabd70', path: '#f3e2ab',
    sky: { zenith: '#2f4e74', horizon: '#ffbbac', mist: 0.2, hour: 17, ambient: '#ffeecc', brightness: 1 }
  } }
  const design = { text: '', place: '', look: '', origins: [area('Shore', 12, 0), area('Pier', 26, 3), area('Hill', 40, 4)] }
  expect(() => gameWorld(plan, design, true)).toThrow(/Shore, Pier to at least 3\.3 m/)
  design.origins[0].height = design.origins[1].height = 3.3
  expect(gameWorld(plan, design, true)?.map.areas).toEqual(design.origins)
  expect(JSON.stringify(GAME_WORLD)).toContain('3.3 m')
})

it('hands only validated art and layout fields from a complete district to model writers', () => {
  const result = { art: { seed: 22, weather: 'rain', trim: '#334455', arbitrary: 'untrusted' }, spawnApplied: true }
  const art = districtDirection(JSON.stringify(result))
  expect(art?.look).toContain('#334455')
  expect(art?.place).toContain('Landmark')
  expect(art?.look).not.toContain('untrusted')
  expect(districtDirection(JSON.stringify({ ...result, spawnApplied: false }))).toBeUndefined()
  expect(districtDirection(JSON.stringify({ ...result, art: { wall: 'invalid' } }))).toBeUndefined()
})

it('shares the entry from the saved plan and ignores unverified coordinates', () => {
  const district = { art: { alignedEntry: true, setting: 'landscape', radius: 8, rise: 2 }, spawnApplied: true }
  const art = districtDirection(JSON.stringify({ ...district, entryLocal: [100, 400, -900] }))
  expect(art?.place).toContain('LOCAL [0,0,-8]')
  expect(art?.place).not.toContain('-900')
  const legacy = districtDirection(JSON.stringify({ ...district, art: { setting: 'landscape' } }))
  expect(legacy?.place).not.toContain('LOCAL')
})
