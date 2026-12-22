import { beforeEach, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { uiSetComponentValue } from '../actions/components'
import { currentLight, lightScene } from './scene-light'

vi.mock('@scene/state', () => ({
  componentKey: (id: string, name: string) => `${id}:${name}`,
  state: { snapshot: {}, editStatus: new Map() }
}))
vi.mock('../actions/components', () => ({ uiSetComponentValue: vi.fn() }))
vi.mock('./batch-runs', () => ({ engineJson: async (_key: string, _name: string, value: unknown) => JSON.stringify(value) }))

beforeEach(() => {
  state.snapshot = { '0': {} }
  vi.mocked(uiSetComponentValue).mockImplementation(async (key, id, name, json) => {
    state.snapshot[id][name] = JSON.parse(json)
    state.editStatus.set(key, '✓ set')
  })
})

it('renders a clear sky or drifting painted clouds and separate light below and along the horizon', async () => {
  const sky = { zenith: '#112233', horizon: '#abcdee', nadir: '#0033ff', rim: '#ff6600' }
  await lightScene({ sky: { ...sky, clouds: { opacity: 0, speed: 0 } } })
  expect(state.snapshot['0'].Skybox).toMatchObject({
    clouds: { opacity: 0, speed: 0 },
    skyColors: { nadir: { keys: [{ color: { b: 1 } }] }, rim: { keys: [{ color: { r: 1 } }] } }
  })
  await lightScene({ sky: { ...sky, clouds: { opacity: 0.4, speed: -0.03, color: '#8000ff' } } })
  expect(state.snapshot['0'].Skybox).toMatchObject({
    clouds: { opacity: 0.4, speed: -0.03, color: { keys: [{ color: { r: 128 / 255, g: 0, b: 1 } }] } }
  })
  const saved = structuredClone(state.snapshot)
  await expect(lightScene({ hour: 23, sky: { ...sky, clouds: { opacity: 2 } } })).rejects.toThrow('opacity')
  expect(state.snapshot).toEqual(saved)
})

it('keeps the mood of a scene when only its hour changes', async () => {
  await lightScene({ hour: 13, ambient: '#8090c0', brightness: 0.6 })
  expect(state.snapshot['0'].GlobalLight).toMatchObject({
    ambientColor: { r: expect.closeTo(0.21586, 5), g: expect.closeTo(0.27889, 5), b: expect.closeTo(0.52712, 5) }
  })
  await lightScene({ hour: 14 })
  expect(currentLight()).toEqual({ hour: 14, ambient: '#8090c0', brightness: 0.6 })
})

it('saves the native gradient and distance fog on the root and keeps them across hour edits', async () => {
  const sky = { zenith: '#804000', horizon: '#ffccaa', mist: 0.7, mistColor: '#000080', stars: 0.5 }
  await lightScene({ sky: { ...sky, sun: { visible: false, intensity: 0, color: '#ff0000' } }, hour: 22 })
  const root = state.snapshot['0']
  expect(root.Skybox).toMatchObject({
    skyColors: { zenith: { keys: [{ time: 0, color: { r: 128 / 255, b: 0, a: 1 } }] } },
    stars: { brightness: expect.any(Number) }
  })
  expect(root.EnvironmentFog).toMatchObject({
    density: expect.closeTo(0.064, 3), color: { keys: [{ time: 0, color: { r: 0, g: 0, b: expect.closeTo(0.216, 3), a: 1 } }] }
  })
  expect(root.Sun).toMatchObject({ intensity: 0, visible: false, color: { keys: [{ color: { r: 1, g: 0, b: 0 } }] } })
  const original = structuredClone(root)
  await lightScene({ hour: 19 })
  expect(root.Skybox).toEqual(original.Skybox)
  expect(root.EnvironmentFog).toEqual(original.EnvironmentFog)
  expect(root.Sun).toEqual(original.Sun)
  await lightScene({ sky: { ...sky, mist: 0, stars: 0 } })
  expect(root.EnvironmentFog).toMatchObject({ density: 0 })
  expect(root.Skybox).toMatchObject({ stars: { brightness: 0 } })
  expect(currentLight().hour).toBe(19)
})

it('validates the sky before changing the hour', async () => {
  await expect(lightScene({ hour: 20, sky: { zenith: '#ffeeff', horizon: 'gold' } })).rejects.toThrow('#rrggbb')
  await expect(lightScene({ hour: 20, sky: { zenith: '#ffeeff', horizon: '#ffeeff', sun: { intensity: -1 } } })).rejects.toThrow('intensity')
  expect(state.snapshot['0']).toEqual({})
})

it('leaves the light to a placed Sky prefab, not to a script that shares its name', async () => {
  const script = (path: string) => ({ 'asset-packs::Script': { value: [{ path }] } })
  state.snapshot['512'] = script('src/scripts/sky.ts')
  await expect(lightScene({ hour: 9 })).resolves.toBeDefined()
  state.snapshot['513'] = script('custom/sky_2/scripts/sky.ts')
  await expect(lightScene({ hour: 9 })).rejects.toThrow('entity 513')
})
