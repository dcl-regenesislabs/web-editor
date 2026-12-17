import { engine, Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

const effects = {
  fireflies: { life: 6, size: .105, speed: .29, rate: 5, rgb: [1, .92, .28], glow: true },
  sparks: { life: 1.1, size: .055, speed: 2.7, rate: 23, rgb: [1, .42, .07], glow: true },
  smoke: { life: 4.5, size: .6, speed: .92, rate: 8, rgb: [.45, .46, .5], glow: false },
  bubbles: { life: 5.2, size: .14, speed: 1.32, rate: 9, rgb: [.55, .86, 1], glow: false },
  rain: { life: .84, size: .39, speed: 14, rate: 880, rgb: [.78, .9, 1], glow: false },
  snow: { life: 6, size: .085, speed: 1.35, rate: 46, rgb: [1, 1, 1], glow: false }
}

export class AmbientParticles {
  constructor(
    public src: string,
    public entity: Entity,
    public effect: 'fireflies' | 'sparks' | 'smoke' | 'bubbles' | 'rain' | 'snow' = 'fireflies',
    /** Width of the source in metres. Place the emitter above the ground for falling weather. */
    public spread: number = 3,
    /** Horizontal acceleration in world X. */
    public drift: number = .055,
    /** Multiplier for the emission rate. Set to zero to switch it off. */
    public density: number = 1,
    /** Track the local avatar. Place at scene root with a spread of 20 for traveling weather. */
    public followPlayer: boolean = false,
    /** For rain or snow, add windblown mist. Use with a wide source. */
    public storm: boolean = false
  ) {}

  start(): void {
    if (isServer()) return
    const p = effects[this.effect]
    if (!p || ![this.spread, this.drift, this.density].every(Number.isFinite)) return
    const width = Math.max(.01, this.spread)
    const [r, g, b] = p.rgb
    const rain = this.effect === 'rain'
    const snow = this.effect === 'snow'
    const smoke = this.effect === 'smoke'
    const storm = this.storm && (snow || rain) && this.density > 0
    const size = snow && storm ? .15 : p.size
    const source = this.src.replace(/\/scripts\/?$/, '')
    const sprite = rain ? 'rain' : this.effect === 'bubbles' ? 'bubble' : smoke ? 'mist' : 'glow'
    const rotation = Quaternion.fromEulerDegrees(rain || snow ? 90 : -90, 0, 0)
    this.update()
    const pose = Transform.getMutable(this.entity)
    const minSpeed = rain ? 12 : snow ? 1.2 : p.speed * .55
    const height = this.followPlayer ? 8 : pose.position.y
    const life = rain || snow ? Math.min(16, Math.max(p.life, (height + .5) / minSpeed)) : p.life
    const rateScale = rain ? Math.min(2, width * width / 400) : snow ? Math.max(1, width * width / 256) : 1
    const rate = Math.max(0, Math.min(rain ? 1800 : 250, 2000 / life, p.rate * this.density * rateScale))
    pose.rotation = Quaternion.multiply(pose.rotation, rotation)
    ParticleSystem.createOrReplace(this.entity, {
      active: rate > 0, loop: true, prewarm: true, billboard: !rain, faceTravelDirection: rain,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      blendMode: p.glow ? PBParticleSystem_BlendMode.PSB_ADD : PBParticleSystem_BlendMode.PSB_ALPHA,
      rate, maxParticles: Math.max(1, Math.min(2000, Math.ceil(rate * life))), lifetime: life,
      texture: { src: source + '/' + sprite + '.png' },
      // A runner leaves a thin overhead snow source before slow flakes reach eye level.
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(width, width, snow && this.followPlayer ? 7 : .04) }),
      initialVelocitySpeed: { start: minSpeed, end: p.speed },
      initialSize: { start: size * .55, end: size * 1.3 },
      additionalForce: Vector3.create(this.drift, this.effect === 'sparks' ? -2.4 : 0, 0),
      sizeOverTime: { start: smoke ? .4 : 1, end: smoke ? 2.8 : this.effect === 'sparks' ? .12 : .9 },
      colorOverTime: { start: Color4.create(r, g, b, rain ? .68 : smoke ? .4 : 1), end: Color4.create(r, g, b, rain ? .32 : snow ? .55 : 0) }
    })
    if (storm) this.addMist(source, width)
  }

  private addMist(source: string, width: number): void {
    const mist = engine.addEntity()
    const wind = Math.sign(this.drift)
    // The falling emitter's local Z points down. Start the mist upwind so it crosses the trail.
    Transform.create(mist, { parent: this.entity, position: Vector3.create(-wind * 4, 0, this.effect === 'rain' ? 5 : 1.5) })
    ParticleSystem.createOrReplace(mist, {
      active: true, loop: true, prewarm: true, billboard: true,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
      rate: 12, maxParticles: 48, lifetime: 4, texture: { src: source + '/mist.png' },
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(width, width, 6) }),
      initialVelocitySpeed: { start: 0, end: .2 },
      initialSize: { start: 5, end: 10 },
      additionalForce: Vector3.create(1.8 * wind, 0, 0),
      sizeOverTime: { start: .6, end: 1.6 },
      colorOverTime: { start: Color4.create(.72, .82, .93, .32), end: Color4.create(.65, .78, .9, 0) }
    })
  }

  update(): void {
    if (!this.followPlayer || isServer() || this.density <= 0) return
    const at = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!at) return
    const y = at.y + (this.effect === 'rain' ? 8 : this.effect === 'snow' ? 4.5 : 0)
    const last = Transform.get(this.entity).position
    if (Math.hypot(last.x - at.x, last.y - y, last.z - at.z) > .5) {
      Transform.getMutable(this.entity).position = Vector3.create(at.x, y, at.z)
    }
  }
}
