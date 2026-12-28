import { it, expect } from 'vitest'
import { districtDirection } from './district.ts'
import { updateEnvironment, type SceneStyle } from './scene-palette.ts'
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
  expect(gameWorld(plan, design, true)?.custom.skyline).toBe('coast')
  const withSkyline = (skyline: string) => gameWorld({ world: { ...plan.world, skyline } }, design, true)
  expect(withSkyline('none')?.custom.skyline).toBe('none')
  expect(withSkyline('city')?.custom.skyline).toBe('city')
  expect(() => withSkyline('unknown')).toThrow('custom.skyline')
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

it('keeps the applied sun and materials across sky edits and rejects malformed saved colors', () => {
  const style: SceneStyle = { direction: { lighting: 'Daylight', materials: 'Polished oak' } }
  const light = { hour: 21, ambient: '#765995', brightness: 0.8 }
  const sky = { zenith: '#130029', horizon: '#321056' }
  updateEnvironment(style, { light: { ...light, sky: { ...sky, rim: '#cc5656', sun: { visible: false, intensity: 0.1 } } } })
  updateEnvironment(style, { light: { ...light, sky: { ...sky, sun: { intensity: 0.3 } } } })
  expect(style.light?.sky?.sun).toEqual({ visible: false, intensity: 0.3 })
  expect(style.light?.sky?.rim).toBeUndefined()
  expect(style.direction).toEqual({ materials: 'Polished oak' })
  const saved = structuredClone(style)
  updateEnvironment(style, { light: { ...light, sky: { zenith: 'bad', horizon: 'bad' } } })
  updateEnvironment(style, { surfaces: { ground: 'bad', path: '#000000' } })
  expect(style).toEqual(saved)
})

it('shares the entry from the saved plan and ignores unverified coordinates', () => {
  const district = { art: { alignedEntry: true, setting: 'landscape', radius: 8, rise: 2 }, spawnApplied: true }
  const art = districtDirection(JSON.stringify({ ...district, entryLocal: [100, 400, -900] }))
  expect(art?.place).toContain('LOCAL [0,0,-8]')
  expect(art?.place).not.toContain('-900')
  const legacy = districtDirection(JSON.stringify({ ...district, art: { setting: 'landscape' } }))
  expect(legacy?.place).not.toContain('LOCAL')
})
