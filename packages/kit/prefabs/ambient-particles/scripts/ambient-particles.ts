import { Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

const effects = {
  fireflies: { life: 6, size: .105, speed: .29, rate: 5, rgb: [1, .92, .28], glow: true },
  sparks: { life: 1.1, size: .055, speed: 2.7, rate: 23, rgb: [1, .42, .07], glow: true },
  smoke: { life: 4.5, size: .6, speed: .92, rate: 8, rgb: [.45, .46, .5], glow: false },
  bubbles: { life: 5.2, size: .14, speed: 1.32, rate: 9, rgb: [.55, .86, 1], glow: false },
  snow: { life: 6, size: .085, speed: 1.35, rate: 46, rgb: [1, 1, 1], glow: false }
}

export class AmbientParticles {
  constructor(
    public src: string,
    public entity: Entity,
    public effect: 'fireflies' | 'sparks' | 'smoke' | 'bubbles' | 'snow' = 'fireflies',
    /** Width of the source in metres. Place the emitter above the ground for snow. */
    public spread: number = 3,
    /** Horizontal acceleration in world X. */
    public drift: number = .055,
    /** Multiplier for the emission rate. Set to zero to switch it off. */
    public density: number = 1
  ) {}

  start(): void {
    if (isServer()) return
    const p = effects[this.effect]
    if (!p || ![this.spread, this.drift, this.density].every(Number.isFinite)) return
    const width = Math.max(.01, this.spread)
    const [r, g, b] = p.rgb
    const snow = this.effect === 'snow'
    const smoke = this.effect === 'smoke'
    const source = this.src.replace(/\/scripts\/?$/, '')
    const sprite = this.effect === 'bubbles' ? 'bubble' : smoke ? 'mist' : 'glow'
    const rotation = Quaternion.fromEulerDegrees(snow ? 90 : -90, 0, 0)
    const pose = Transform.getMutable(this.entity)
    const minSpeed = snow ? 1.2 : p.speed * .55
    const life = snow ? Math.min(16, Math.max(p.life, (pose.position.y + .5) / minSpeed)) : p.life
    const rateScale = snow ? Math.max(1, width * width / 256) : 1
    const rate = Math.max(0, Math.min(250, 2000 / life, p.rate * this.density * rateScale))
    pose.rotation = Quaternion.multiply(pose.rotation, rotation)
    ParticleSystem.createOrReplace(this.entity, {
      active: rate > 0, loop: true, prewarm: true, billboard: true,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      blendMode: p.glow ? PBParticleSystem_BlendMode.PSB_ADD : PBParticleSystem_BlendMode.PSB_ALPHA,
      rate, maxParticles: Math.max(1, Math.min(2000, Math.ceil(rate * life))), lifetime: life,
      texture: { src: source + '/' + sprite + '.png' },
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(width, width, .04) }),
      initialVelocitySpeed: { start: minSpeed, end: p.speed },
      initialSize: { start: p.size * .55, end: p.size * 1.3 },
      additionalForce: Vector3.create(this.drift, this.effect === 'sparks' ? -2.4 : 0, 0),
      sizeOverTime: { start: smoke ? .4 : 1, end: smoke ? 2.8 : this.effect === 'sparks' ? .12 : .9 },
      colorOverTime: { start: Color4.create(r, g, b, smoke ? .4 : 1), end: Color4.create(r, g, b, snow ? .55 : 0) }
    })
  }
}
