import type { DistrictSpec } from '@dcl-editor/contract'

export const WEATHER_SCRIPT = 'src/scripts/DistrictWeather.ts'
export const WEATHER_NAME = 'District weather'

const sprites = {
  rain: '<path d="M32 1Q27 49 32 63Q37 49 32 1" fill="#fff"/>',
  snow: '<circle cx="32" cy="32" r="24" fill="white"/><circle cx="32" cy="32" r="30" fill="white" opacity=".3"/>',
  petals: '<path d="M8 48Q12 4 45 7L44 15L53 10Q62 46 8 48Z" fill="white"/><path d="M8 48L42 19Q24 46 8 48" fill="#cfb5d3"/>',
  motes: '<circle cx="32" cy="32" r="31" fill="white" opacity=".12"/><circle cx="32" cy="32" r="18" fill="white" opacity=".3"/><circle cx="32" cy="32" r="9" fill="white"/>',
  embers: '<path d="M25 61L13 35L43 2L49 31Z" fill="white"/><circle cx="32" cy="32" r="30" fill="white" opacity=".14"/>',
  leaves:
    '<path d="M9 55Q-2 25 55 7Q62 52 9 55" fill="#ff9433"/><path d="M9 55Q31 27 55 7Q62 52 9 55" fill="#cb4420"/><path d="M4 61L48 15" stroke="#ffd27a" stroke-width="2"/>'
}

const motion = {
  rain: { size: [0.26, 0.49], speed: [12, 14], lifetime: 0.84, rate: 880, height: 9, wind: 1.6, color: '#ffffff' },
  leaves: { size: [0.12, 0.24], speed: [1.6, 2.1], lifetime: 5.5, rate: 72, height: 9, wind: 0.26, color: '#ffffff' },
  snow: { size: [0.038, 0.095], speed: [1.25, 1.75], lifetime: 7, rate: 100, height: 9, wind: 0.26, color: '#ffffff' },
  petals: { size: [0.06, 0.14], speed: [0.65, 1.1], lifetime: 8, rate: 20, height: 5, wind: 0.14, color: '#ffbaba' },
  motes: { size: [0.06, 0.15], speed: [0.07, 0.38], lifetime: 6, rate: 22, height: 0.75, wind: 0.05, color: '#ffeb91' },
  embers: { size: [0.025, 0.07], speed: [0.5, 1.3], lifetime: 4, rate: 36, height: 0.75, wind: 0.23, color: '#ff7733' }
}

export function weatherSource(spec: DistrictSpec) {
  const { weather, width, depth } = spec
  if (weather === 'clear') throw Error('Clear skies have no weather emitter.')
  const rain = weather === 'rain'
  const rising = weather === 'motes' || weather === 'embers'
  const { size, speed, lifetime, height, wind, color } = motion[weather]
  const tint = spec.weatherColor ?? color
  const [r, g, b] = [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16) / 255)
  const texture = 'assets/weather/' + weather + '.png'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + sprites[weather] + '</svg>'
  const w = Math.min(width, 20), d = Math.min(depth, 20)
  const rate = Math.round(motion[weather].rate * w * d / 400)
  const origin = { x: width / 2, y: height, z: Math.max(d / 2, depth * 0.15) }
  const source = `import { engine, Entity, ParticleSystem, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

export class DistrictWeather {
  constructor(public src: string, public entity: Entity) {}

  start(): void {
    if (isServer()) return
    const emitter = Transform.getMutable(this.entity)
    emitter.rotation = Quaternion.fromEulerDegrees(${rising ? -90 : 90}, 0, 0)
    this.update()
    ParticleSystem.createOrReplace(this.entity, {
      active: true, loop: true, prewarm: true,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      rate: ${rate}, maxParticles: ${Math.ceil(rate * lifetime)}, lifetime: ${lifetime},
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(${w}, ${d}, ${rising ? 1.4 : 0.25}) }),
      initialVelocitySpeed: { start: ${speed[0]}, end: ${speed[1]} },
      initialSize: { start: ${size[0]}, end: ${size[1]} },
      additionalForce: Vector3.create(${wind}, 0, 0),
      ${rain ? 'faceTravelDirection: true, billboard: false,' : 'billboard: true, rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 68),'}
      texture: { src: '${texture}' },
      colorOverTime: {
        start: { r: ${r}, g: ${g}, b: ${b}, a: ${rain ? 0.68 : 1} },
        end: { r: ${rain ? r * 0.65 : r}, g: ${rain ? g * 0.84 : g}, b: ${b}, a: ${rain ? 0.32 : rising || weather === 'petals' ? 0 : 0.65} }
      }
    })
  }

  update(): void {
    if (isServer()) return
    const at = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!at) return
    const x = Math.max(${w / 2}, Math.min(${width - w / 2}, at.x))
    const z = Math.max(${d / 2}, Math.min(${depth - d / 2}, at.z))
    const y = at.y + ${height}
    const last = Transform.get(this.entity).position
    if (Math.hypot(last.x - x, last.y - y, last.z - z) > 0.5) {
      Transform.getMutable(this.entity).position = Vector3.create(x, y, z)
    }
  }
}
`
  return { texture, svg, source, origin }
}
