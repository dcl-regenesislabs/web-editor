import { it, expect } from 'vitest'
import { planDistrict } from '../../../contract/src/district.ts'
import { districtDirection, moduleDesign } from './district.ts'
import { updateEnvironment, type SceneStyle } from './scene-palette.ts'
import { GAME_WORLD, gameWorld } from './game-world.ts'

it('frames a nearby subject on either side without moving the player or the action', () => {
  const design = { text: '', place: '', look: '', origins: [{ name: 'Dock', x: 14, z: 15, radius: 5, height: 2 }] }
  const world = { ground: '#dabd70', path: '#f3e2ab', spawn: [15, 15], face: [17, 15],
    sky: { zenith: '#2f4e74', horizon: '#ffbbac', mist: 0.2, hour: 17, ambient: '#ffeecc', brightness: 1 } }
  const open = (subjectSide?: string, spawnLift?: number) => planDistrict(gameWorld({ world: { ...world, subjectSide, spawnLift } }, design, true))
  const center = open()
  expect(center.cameraTarget).toEqual({ x: 17, y: 3.25, z: 15 })
  const models = [{ into: 'Dial', role: 'focal', area: 'Dock', at: [2, 1, 0.2] }]
  const auto = (options = {}) => gameWorld({ world: { ...world, ...options }, models }, design, true)
  const close = planDistrict(auto())
  expect(close.spec.map).toMatchObject({ face: [16, 15.2], subjectSide: 'left' })
  expect(close.cameraTarget.y - close.arrival.height).toBeLessThan(0.6)
  const writer = (spawnApplied: boolean) => {
    const district = districtDirection(JSON.stringify({ art: close.spec, sites: {}, spawnApplied }))
    return moduleDesign(design, district, {})?.text
  }
  expect(writer(true)).toContain(JSON.stringify(close.cameraTarget))
  expect(writer(false)).not.toContain(JSON.stringify(close.cameraTarget))
  expect(auto({ subjectSide: 'center' })?.map.face).toEqual(world.face)
  const action = { world: { ...world, subjectSide: 'center' }, models, bindings: { actions: [{ target: 'Dial', avatar: 'clip' }] } }
  expect(gameWorld(action, design, true)?.map.subjectSide).toBe('left')
  expect(gameWorld({ ...action, bindings: { actions: [{ target: 'Dial', avatar: 'world' }] } }, design, true)?.map.face).toEqual(world.face)
  expect(gameWorld({ ...action, framing: 'First-person view down the dial' }, design, true)?.map.face).toEqual(world.face)
  expect(gameWorld({ world, models, framing: 'Aim down the sight at the dial' }, design, true)?.map.face).toEqual(world.face)
  expect(gameWorld({ world, models: [{ ...models[0], area: undefined, parent: 'Wheel', at: [16, 0, 15] }] }, design, true)?.map.face).toEqual(world.face)
  expect(gameWorld({ ...action, singleView: true }, design, true)?.map.face).toEqual(world.face)
  expect(auto({ face: [15, 14] })?.map.subjectSide).toBeUndefined()
  expect(gameWorld({ world, models, singleView: true }, design, true)?.map.subjectSide).toBeUndefined()
  for (const side of ['left', 'right']) {
    const { cameraTarget, arrival, spec } = open(side)
    expect(arrival).toEqual(center.arrival)
    expect(spec.map?.face).toEqual(world.face)
    const { x, z } = cameraTarget
    expect(Math.hypot(x - arrival.x, z - arrival.z)).toBeCloseTo(2)
    expect(x).toBeGreaterThan(arrival.x)
    expect((z - arrival.z) * (side === 'right' ? 1 : -1)).toBeGreaterThan(0.6)
    const raised = open(side, 0.6)
    expect(raised.route).toEqual(center.route)
    expect(raised.arrival.height).toBeCloseTo(2.6)
    expect(raised.cameraTarget).toEqual({ ...cameraTarget, y: expect.closeTo(cameraTarget.y + 0.6) })
  }
})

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
