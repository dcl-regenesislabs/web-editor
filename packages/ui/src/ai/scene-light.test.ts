import { beforeEach, expect, it, vi } from 'vitest'
import { sceneLight } from '@dcl-editor/contract'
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

it('keeps the mood of a scene when only its hour changes', async () => {
  await lightScene(sceneLight({ hour: 13, ambient: '#8090c0', brightness: 0.6 }, currentLight()))
  await lightScene(sceneLight({ hour: 14 }, currentLight()))
  expect(currentLight()).toEqual({ hour: 14, ambient: '#8090c0', brightness: 0.6 })
})

it('leaves the light to a placed Sky prefab, not to a script that shares its name', async () => {
  const script = (path: string) => ({ 'asset-packs::Script': { value: [{ path }] } })
  state.snapshot['512'] = script('src/scripts/sky.ts')
  await expect(lightScene(sceneLight({}))).resolves.toBeDefined()
  state.snapshot['513'] = script('custom/sky_2/scripts/sky.ts')
  await expect(lightScene(sceneLight({}))).rejects.toThrow('entity 513')
})
