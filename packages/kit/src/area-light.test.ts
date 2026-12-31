import { expect, it, vi } from 'vitest'
import { areaLight } from '../runtime-modules/areaLight'

const { light, fog } = vi.hoisted(() => ({ light: vi.fn(), fog: vi.fn() }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { RootEntity: 0 },
  GlobalLight: { getMutableOrNull: light },
  EnvironmentFog: { getMutableOrNull: fog }
}))

it('blends only the changing fields and restores them on the way back', () => {
  const sun = { ambientBrightness: 1.5, ambientColor: {} }
  const haze = { density: 0, color: 'custom' }
  light.mockReturnValue(sun)
  fog.mockReturnValue(haze)
  const apply = areaLight([
    { x: 0, z: 0, radius: 2, values: [1, 0, 0, 1, 1, 1, 1, 0] },
    { x: 20, z: 0, radius: 2, values: [0, 0, 1, 1, 1, 1, 1, 0.1] }
  ])
  apply({ x: 0, z: 0 })
  const start = haze.density
  expect(start).toBeLessThan(0.001)
  apply({ x: 0.01, z: 0 })
  expect(fog).toHaveBeenCalledOnce()
  apply({ x: 10, z: 0 })
  expect(sun).toEqual({ ambientBrightness: 1.5, ambientColor: { r: 0.5, g: 0, b: 0.5 } })
  expect(haze).toEqual({ density: 0.05, color: 'custom' })
  apply({ x: 20, z: 0 })
  expect(haze.density).toBeGreaterThan(0.099)
  apply({ x: 0, z: 0 })
  expect(haze.density).toBe(start)
})
