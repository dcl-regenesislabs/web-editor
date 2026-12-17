import { beforeEach, expect, it, vi } from 'vitest'
import { applySky, bindSky } from '../../runtime-modules/sky'

const host = vi.hoisted(() => ({ clock: vi.fn(), light: vi.fn(), server: false }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { RootEntity: 0 },
  SkyboxTime: { createOrReplace: host.clock },
  GlobalLight: { createOrReplace: host.light }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => host.server }))
vi.mock('@dcl/sdk/math', () => ({ Color3: { create: (r: number, g: number, b: number) => [r, g, b] }, Vector3: {} }))

beforeEach(() => {
  vi.clearAllMocks()
  host.server = false
})

it('lights a late join immediately and only rewrites the sky when the mood changes', () => {
  const state = { wave: 'defense' }
  const onStateChange = vi.fn()
  bindSky({ state, onStateChange }, 'wave', { defense: 'night', results: 'night', gather: 'morning' })
  expect(host.clock).toHaveBeenCalledWith(0, { fixedTime: 23 * 3600 })
  expect(host.light).toHaveBeenCalledWith(0, expect.objectContaining({ ambientBrightness: 0.7 }))
  const sync = onStateChange.mock.calls[0][0]
  for (const phase of ['defense', 'results', 'unknown', 'constructor', 'gather']) {
    state.wave = phase
    sync({ wave: phase })
  }
  expect(host.clock).toHaveBeenCalledTimes(2)
  expect(host.clock).toHaveBeenLastCalledWith(0, { fixedTime: 30600 })
})

it('keeps custom fixed hours and ambient settings working', () => {
  applySky({ mood: 'day', hour: 21.5, ambient: '#ffffff', brightness: 1.15, sunFrom: -1 })
  expect(host.clock).toHaveBeenCalledWith(0, { fixedTime: 77400 })
  expect(host.light).toHaveBeenCalledWith(0, { ambientColor: [1, 1, 1], ambientBrightness: 1.15 })
})

it('leaves the server free of lighting listeners', () => {
  host.server = true
  const onStateChange = vi.fn()
  bindSky({ state: { phase: 'night' }, onStateChange }, 'phase', { night: 'night' })
  expect(host.clock).not.toHaveBeenCalled()
  expect(onStateChange).not.toHaveBeenCalled()
})
