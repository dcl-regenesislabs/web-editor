import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { AmbientParticles } from '../../prefabs/ambient-particles/scripts/ambient-particles'

const fx = vi.hoisted(() => ({
  server: true,
  player: vi.fn(),
  read: vi.fn(),
  create: vi.fn(),
  transform: vi.fn(() => ({ position: { x: 0, y: 3, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }))
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => fx.server }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1 },
  Transform: { getMutable: fx.transform, getOrNull: fx.player, get: fx.read },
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

it('emits snow at eye level immediately after a player outruns the old flakes', () => {
  const weather = new AmbientParticles('custom/winter', 557 as Entity, 'snow', 20, .35, 3, true)
  const pose = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
  fx.server = false
  fx.transform.mockReturnValue(pose)
  fx.read.mockReturnValue(pose)
  fx.player.mockReturnValue({ position: { x: 12, y: 0, z: 12 } })
  weather.start()
  fx.player.mockReturnValue({ position: { x: 60, y: 21, z: 12 } })
  weather.update()
  const snow = fx.create.mock.calls.at(-1)?.[1]
  const halfHeight = snow.shape.size.z / 2
  expect(pose.position.x).toBe(60)
  expect(pose.position.y - halfHeight).toBeLessThan(22.6)
  expect(pose.position.y + halfHeight).toBeGreaterThanOrEqual(29)
  expect(snow.maxParticles).toBeLessThanOrEqual(2000)
  expect(snow.simulationSpace).toBe(1)
  fx.player.mockClear()
})

it('tracks local weather through elevation changes, independent of world altitude', () => {
  const weather = new AmbientParticles('custom/ridge/scripts', 556 as Entity, 'rain', 20, 1, 1, true)
  const pose = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
  fx.transform.mockReturnValue(pose)
  fx.read.mockReturnValue(pose)
  fx.player.mockReturnValue({ position: { x: 15, y: 120, z: 18 } })
  fx.server = true
  weather.update()
  expect(fx.player).not.toHaveBeenCalled()
  fx.server = false
  weather.start()
  expect(pose.position).toEqual({ x: 15, y: 128, z: 18 })
  const rain = fx.create.mock.calls.at(-1)?.[1]
  expect(rain).toMatchObject({
    active: true, lifetime: .84, rate: 880, faceTravelDirection: true, billboard: false,
    texture: { src: 'custom/ridge/rain.png' }
  })
  expect(rain.initialVelocitySpeed.start * rain.lifetime).toBeGreaterThan(8)
  expect(rain.maxParticles).toBeLessThanOrEqual(2000)
  fx.transform.mockClear()
  weather.update()
  expect(fx.transform).not.toHaveBeenCalled()
  fx.player.mockReturnValue({ position: { x: 29, y: 9, z: 22 } })
  weather.update()
  expect(pose.position).toEqual({ x: 29, y: 17, z: 22 })
  weather.density = 0
  weather.update()
  expect(fx.transform).toHaveBeenCalledTimes(1)
})
