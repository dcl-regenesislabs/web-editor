import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { AmbientParticles } from '../../prefabs/ambient-particles/scripts/ambient-particles'

const fx = vi.hoisted(() => ({
  server: true,
  create: vi.fn(),
  transform: vi.fn(() => ({ position: { x: 0, y: 3, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }))
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => fx.server }))
vi.mock('@dcl/sdk/ecs', () => ({
  Transform: { getMutable: fx.transform },
  PBParticleSystem_BlendMode: { PSB_ALPHA: 1, PSB_ADD: 2 },
  PBParticleSystem_SimulationSpace: { PSS_WORLD: 1 },
  ParticleSystem: { createOrReplace: fx.create, Shape: { Box: (shape: unknown) => shape } }
}))

it('starts independent client emitters, resolves local textures and honors an off switch', () => {
  const effects = ['smoke', 'bubbles', 'sparks', 'snow', 'fireflies'] as const
  const emitters = effects.map(
    (effect, i) => new AmbientParticles('custom/local/scripts', (512 + i) as Entity, effect, i + 1)
  )
  emitters[0].start()
  expect(fx.create).not.toHaveBeenCalled()
  expect(fx.transform).not.toHaveBeenCalled()
  fx.server = false
  emitters.forEach((e) => e.start())
  for (const [i, e] of emitters.entries()) {
    const sprite = ['mist', 'bubble', 'glow', 'glow', 'glow'][i]
    expect(fx.create.mock.calls[i][0]).toBe(e.entity)
    expect(fx.create.mock.calls[i][1]).toMatchObject({
      active: true,
      loop: true,
      prewarm: true,
      rate: [8, 9, 23, 46, 5][i],
      texture: { src: 'custom/local/' + sprite + '.png' },
      shape: { size: { x: i + 1, y: i + 1 } }
    })
    const rotation = fx.transform.mock.results[i].value.rotation
    expect(Math.sign(rotation.x)).toBe(e.effect === 'snow' ? 1 : -1)
  }
  new AmbientParticles('custom/dark', 599 as Entity, 'sparks', 1, 0, 0).start()
  expect(fx.create.mock.calls.at(-1)?.[1]).toMatchObject({ active: false, rate: 0 })
})

it('carries falling snow to street level even from a high, wide emitter', () => {
  fx.server = false
  fx.transform.mockReturnValueOnce({ position: { x: 32, y: 12, z: 28 }, rotation: { x: 0, y: 0, z: 0, w: 1 } })
  new AmbientParticles('custom/winter', 555 as Entity, 'snow', 32).start()
  const snow = fx.create.mock.calls.at(-1)?.[1]
  expect(snow.initialVelocitySpeed.start * snow.lifetime).toBeGreaterThanOrEqual(12)
  expect(snow.maxParticles).toBeGreaterThanOrEqual(1024)
  expect(snow.maxParticles).toBeLessThanOrEqual(2000)
  expect(snow.colorOverTime.end.a).toBeGreaterThan(0.35)
})
