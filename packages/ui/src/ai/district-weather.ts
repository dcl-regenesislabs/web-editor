import type { DistrictSpec } from '@dcl-editor/contract'
import { fogDensity, rgb } from './scene-colors'

export const WEATHER_SCRIPT = 'src/scripts/DistrictWeather.ts'
export const WEATHER_NAME = 'District weather'

const sprites = {
  bubbles: '<circle cx="32" cy="32" r="27" stroke="white" stroke-width="3" opacity=".54" fill="white" fill-opacity=".09"/><path d="M13 30Q15 14 31 12" stroke="white" stroke-linecap="round" stroke-width="5" fill="none"/><circle cx="46" cy="46" r="3" fill="white"/>',
  dust: '<radialGradient id="a"><stop stop-color="white" stop-opacity=".42"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient><ellipse cx="32" cy="32" rx="32" ry="23" fill="url(#a)"/>',
  rain: '<path d="M32 1Q27 49 32 63Q37 49 32 1" fill="#fff"/>',
  snow: '<radialGradient id="flake"><stop stop-color="white"/><stop offset=".36" stop-color="white" stop-opacity=".8"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>',
  petals: '<path d="M8 48Q12 4 45 7L44 15L53 10Q62 46 8 48Z" fill="white"/><path d="M8 48L42 19Q24 46 8 48" fill="#cfb5d3"/>',
  motes: '<circle cx="32" cy="32" r="31" fill="white" opacity=".12"/><circle cx="32" cy="32" r="18" fill="white" opacity=".3"/><circle cx="32" cy="32" r="9" fill="white"/>',
  embers: '<path d="M25 61L13 35L43 2L49 31Z" fill="white"/><circle cx="32" cy="32" r="30" fill="white" opacity=".14"/>',
  leaves:
    '<path d="M9 55Q-2 25 55 7Q62 52 9 55" fill="#ff9433"/><path d="M9 55Q31 27 55 7Q62 52 9 55" fill="#cb4420"/><path d="M4 61L48 15" stroke="#ffd27a" stroke-width="2"/>'
}

const motion = {
  bubbles: { size: [0.05, 0.18], speed: [0.5, 1.4], lifetime: 6, rate: 26, height: 0.75, wind: 0.07, color: '#bdefff' },
  dust: { size: [0.22, 0.86], speed: [0.35, 0.85], lifetime: 5, rate: 58, height: 3, wind: 0.72, color: '#f2b572' },
  rain: { size: [0.26, 0.49], speed: [12, 14], lifetime: 0.84, rate: 880, height: 9, wind: 1.6, color: '#ffffff' },
  leaves: { size: [0.12, 0.24], speed: [1.6, 2.1], lifetime: 5.5, rate: 72, height: 9, wind: 0.26, color: '#ffffff' },
  snow: { size: [0.038, 0.095], speed: [1.25, 1.75], lifetime: 7, rate: 100, height: 9, wind: 0.26, color: '#ffffff' },
  petals: { size: [0.06, 0.14], speed: [0.65, 1.1], lifetime: 8, rate: 20, height: 5, wind: 0.14, color: '#ffbaba' },
  motes: { size: [0.06, 0.15], speed: [0.07, 0.38], lifetime: 6, rate: 22, height: 0.75, wind: 0.05, color: '#ffeb91' },
  embers: { size: [0.025, 0.07], speed: [0.5, 1.3], lifetime: 4, rate: 36, height: 0.75, wind: 0.23, color: '#ff7733' }
}

function areaLights({ map, custom }: DistrictSpec) {
  if (!map || !custom) return
  const stops = map.areas.map(({ x, z, radius, atmosphere }) => {
    const sky = { ...custom.sky, ...atmosphere }
    const light = rgb(sky.ambient, 'linear')
    const fog = rgb(sky.mistColor ?? sky.horizon, 'linear')
    return { x, z, radius, values: [light.r, light.g, light.b, sky.brightness, fog.r, fog.g, fog.b, fogDensity(sky.mist)] }
  })
  return stops.some(s => s.values.some((v, i) => v !== stops[0].values[i])) ? stops : undefined
}

export function weatherSource(spec: DistrictSpec) {
  const { weather, width, depth } = spec
  const lights = areaLights(spec)
  const lighting = lights ? `import { areaLight } from './runtime/areaLight'

const applyLight = areaLight(${JSON.stringify(lights)})
` : ''
  if (weather === 'clear') {
    if (!lights) return
    const source = `import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
${lighting}
export class DistrictWeather {
  constructor(public src: string, public entity: Entity) {}

  update(): void {
    if (isServer()) return
    const at = Transform.getOrNull(engine.PlayerEntity)?.position
    if (at) applyLight(at)
  }
}
`
    return { source, origin: { x: width / 2, y: 0, z: depth / 2 } }
  }
  const rain = weather === 'rain'
  const rising = weather === 'motes' || weather === 'embers' || weather === 'bubbles'
  const base = motion[weather]
  const { height, color } = base
  const intensity = spec.weatherIntensity * 2
  const storm = Math.max(0, intensity - 1)
  const pace = 1 + storm * (rising ? 0.4 : 1.2)
  const lifetime = Number((base.lifetime / pace).toFixed(3))
  const speed = base.speed.map(v => Number((v * pace).toFixed(3)))
  const size = base.size.map(v => Number((v * (1 + 0.45 * storm)).toFixed(3)))
  const tint = spec.weatherColor ?? color
  const [r, g, b] = [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16) / 255)
  const texture = 'assets/weather/' + weather + '.png'
  const blowingSnow = weather === 'snow' && storm >= 0.5
  const flake = weather === 'snow' ? `<ellipse cx="32" cy="32" rx="${blowingSnow ? 9 : 26}" ry="31" fill="url(#flake)"/>` : ''
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + sprites[weather] + flake + '</svg>'
  const w = Math.min(width, 20), d = Math.min(depth, 20)
  const rate = Math.max(1, Math.floor(Math.min(800 / lifetime, base.rate * pace * intensity) * w * d / 400))
  // Keep the player in the storm as flakes travel downwind from the emitter.
  const drift = Math.min(w * 0.7, base.wind * base.lifetime ** 2 * intensity / 2 + (rising ? 0 : 6 * storm))
  const wind = Number((2 * drift / lifetime ** 2).toFixed(3))
  const upwind = Number((drift * storm * 0.6).toFixed(2))
  const origin = { x: width / 2, y: height, z: Math.max(d / 2, depth * 0.15) }
  const source = `import { engine, Entity, ParticleSystem, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
${lighting}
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
      ${rain || blowingSnow ? 'faceTravelDirection: true, billboard: false,' : 'billboard: true, rotationOverTime: Quaternion.fromEulerDegrees(0, 0, 68),'}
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
    if (!at) return${lights ? '\n    applyLight(at)' : ''}
    const x = Math.max(${w / 2}, Math.min(${width - w / 2}, at.x${upwind ? ' - ' + upwind : ''}))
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
