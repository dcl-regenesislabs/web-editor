import type { DistrictSpec } from '@dcl-editor/contract'

export const WEATHER_SCRIPT = 'src/scripts/DistrictWeather.ts'
export const WEATHER_NAME = 'District weather'

const sprites = {
  rain: '<path d="M32 1Q27 49 32 63Q37 49 32 1" fill="#fff"/>',
  snow: '<circle cx="32" cy="32" r="24" fill="white"/><circle cx="32" cy="32" r="30" fill="white" opacity=".3"/>',
  leaves:
    '<path d="M9 55Q-2 25 55 7Q62 52 9 55" fill="#ff9433"/><path d="M9 55Q31 27 55 7Q62 52 9 55" fill="#cb4420"/><path d="M4 61L48 15" stroke="#ffd27a" stroke-width="2"/>'
}

export function weatherSource(spec: DistrictSpec) {
  const { weather, width, depth } = spec
  if (weather === 'clear') throw Error('Choose rain, leaves or snow')
  const rain = weather === 'rain',
    leaves = weather === 'leaves'
  const texture = 'assets/weather/' + weather + '.png'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + sprites[weather] + '</svg>'
  const spriteSize = rain ? [0.26, 0.49] : leaves ? [0.12, 0.24] : [0.038, 0.095]
  const fall = rain ? [12, 14] : leaves ? [1.6, 2.1] : [1.25, 1.75]
  const lifetime = rain ? 0.84 : leaves ? 5.5 : 7
  const rate = rain ? 880 : leaves ? 72 : 100
  const source = `import { engine, Entity, ParticleSystem, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

export class DistrictWeather {
  constructor(public src: string, public entity: Entity) {}

  start(): void {
    if (isServer()) return
    const emitter = Transform.getMutable(this.entity)
    emitter.rotation = Quaternion.fromEulerDegrees(90, 0, 0)
    this.update()
    ParticleSystem.createOrReplace(this.entity, {
      active: true, loop: true, prewarm: true,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      rate: ${rate}, maxParticles: ${Math.ceil(rate * lifetime)}, lifetime: ${lifetime},
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(20, 20, 0.25) }),
      initialVelocitySpeed: { start: ${fall[0]}, end: ${fall[1]} },
      initialSize: { start: ${spriteSize[0]}, end: ${spriteSize[1]} },
      additionalForce: Vector3.create(${rain ? 1.6 : 0.26}, 0, 0),
      ${rain ? 'faceTravelDirection: true, billboard: false,' : 'billboard: true, rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 68),'}
      texture: { src: '${texture}' },
      colorOverTime: {
        start: { r: 1, g: 1, b: 1, a: ${rain ? 0.68 : 1} },
        end: { r: ${rain ? 0.65 : 1}, g: ${rain ? 0.84 : 1}, b: 1, a: ${rain ? 0.32 : 0.65} }
      }
    })
  }

  update(): void {
    if (isServer()) return
    const at = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!at) return
    const x = Math.max(10, Math.min(${width - 10}, at.x))
    const z = Math.max(10, Math.min(${depth - 10}, at.z))
    const y = at.y + 9
    const last = Transform.get(this.entity).position
    if (Math.hypot(last.x - x, last.y - y, last.z - z) > 0.5) {
      Transform.getMutable(this.entity).position = Vector3.create(x, y, z)
    }
  }
}
`
  return { texture, svg, source }
}
