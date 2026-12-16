import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'
import { districtSpec } from '@dcl-editor/contract'
import { weatherSource } from './district-weather'

it.each(['rain', 'snow', 'leaves'])(
  'keeps %s client-side and follows the player without moving past drops',
  (weather) => {
    const { source, texture } = weatherSource(districtSpec({ weather, width: 80, depth: 96 }))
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
    expect(emitter.position).toEqual(create(24, 10, 21))
    player.position = create(79, 4, 2)
    instance.update()
    expect(emitter.position).toEqual(create(70, 13, 10))
    expect(createOrReplace).toHaveBeenCalledTimes(1)
  }
)
