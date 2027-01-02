import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'
import { districtSpec } from '@dcl-editor/contract'
import { weatherSource } from './district-weather'

it('starts the emitter inside a small map and rejects invalid tints', () => {
  const input = {
    width: 8, depth: 8, weather: 'motes', setting: 'landscape',
    custom: { ground: '#113344', path: '#aa8899', sky: { zenith: '#114455', horizon: '#ffaabb' } },
    map: { areas: [{ name: 'Camp', x: 4, z: 4, radius: 2, height: 0 }] }
  }
  expect(weatherSource(districtSpec(input))?.origin).toEqual({ x: 4, y: 0.75, z: 4 })
  expect(() => districtSpec({ ...input, weatherColor: 'purple' })).toThrow(/#rrggbb/)
})

it('scales the wind and fall speed for a storm within a fixed particle pool', () => {
  const weather = (weatherIntensity?: number) => weatherSource(districtSpec({ weather: 'snow', weatherIntensity }))!.source
  const calm = weather(0.15)
  const normal = weather()
  const storm = weather(1)
  expect(normal).toEqual(weather(0.5))
  expect(normal).toContain('rate: 100, maxParticles: 700, lifetime: 7')
  const measure = (source: string, key: string) => Number(source.split(key)[1].split(/[,\s]/)[0])
  expect(measure(calm, 'rate: ')).toBeLessThan(100)
  expect(measure(storm, 'rate: ')).toBeGreaterThan(100)
  expect(measure(storm, 'maxParticles: ')).toBeLessThanOrEqual(800)
  expect(measure(storm, 'lifetime: ')).toBeLessThan(7)
  expect(measure(storm, 'additionalForce: Vector3.create(')).toBeGreaterThan(1)
  expect(storm).toContain('faceTravelDirection: true')
  expect(normal).toContain('billboard: true')
  const sprite = (weatherIntensity: number) => weatherSource(districtSpec({ weather: 'snow', weatherIntensity }))?.svg
  expect(sprite(1)).not.toBe(sprite(0.5))
  expect(sprite(1)).toContain('stop-opacity="0"')
  expect(() => weather(1.1)).toThrow(/weatherIntensity/)
})

it.each(['rain', 'snow', 'leaves', 'petals', 'motes', 'embers', 'dust', 'bubbles'])(
  'keeps %s client-side and follows the player without moving past drops',
  (weather) => {
    const { source, texture } = weatherSource(districtSpec({ weather, width: 80, depth: 96, weatherColor: '#77ddff' }))!
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
    })
    const create = (x: number, y: number, z: number) => ({ x, y, z })
    const emitter = { position: create(0, 0, 0) }
    const player = { position: create(24, 1, 21) }
    const createOrReplace = vi.fn()
    let server = true
    const sdk = {
      engine: { PlayerEntity: 1 },
      isServer: () => server,
      Transform: { get: () => emitter, getMutable: () => emitter, getOrNull: () => player },
      Vector3: { create },
      Quaternion: { fromEulerDegrees: create },
      PBParticleSystem_SimulationSpace: { PSS_WORLD: 1 },
      ParticleSystem: { createOrReplace, Shape: { Box: (shape: unknown) => shape } }
    }
    const exports: { DistrictWeather?: new (src: string, id: number) => { start(): void; update(): void } } = {}
    runInNewContext(compiled.outputText, { exports, require: () => sdk }, { timeout: 1000 })
    const instance = new exports.DistrictWeather!('weather', 45)
    instance.start()
    instance.update()
    expect(createOrReplace).not.toHaveBeenCalled()
    expect(emitter.position).toEqual(create(0, 0, 0))
    server = false
    instance.start()
    expect(createOrReplace).toHaveBeenCalledWith(
      45,
      expect.objectContaining({
        texture: { src: texture },
        active: true,
        loop: true,
        prewarm: true,
        simulationSpace: 1
      })
    )
    const upward = weather === 'embers' || weather === 'motes' || weather === 'bubbles'
    const offset = upward ? 0.75 : weather === 'petals' ? 5 : weather === 'dust' ? 3 : 9
    const system = createOrReplace.mock.calls[0][1]
    expect(system.colorOverTime.start.b).toBe(1)
    expect(system.colorOverTime.start.r).toBeCloseTo(119 / 255)
    if (upward || weather === 'petals') {
      expect(system.maxParticles).toBeLessThanOrEqual(180)
      expect(system.colorOverTime.end.a).toBe(0)
    }
    expect(emitter.position).toEqual(create(24, 1 + offset, 21))
    expect(emitter).toHaveProperty('rotation.x', upward ? -90 : 90)
    player.position = create(79, 4, 2)
    instance.update()
    expect(emitter.position).toEqual(create(70, 4 + offset, 10))
    expect(createOrReplace).toHaveBeenCalledTimes(1)
  }
)
