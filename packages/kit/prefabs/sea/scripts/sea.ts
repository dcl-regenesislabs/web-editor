import { AvatarLocomotionSettings, AvatarMovement, engine, Entity, InputAction, InputModifier, inputSystem, LastWriteWinElementSetComponentDefinition, Material, MaterialTransparencyMode, MeshRenderer, PhysicsCombinedForce, PhysicsCombinedImpulse, TextureWrapMode, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { isMobile } from '@dcl/sdk/platform'

// Stacked see-through layers, more opaque the deeper they sit, read as water with depth; their ripples drift
// in different directions so the surface moves without any layer turning, which would show its edges.
const STACK = [
  { at: 0, alpha: 0.14 },
  { at: 0.15, alpha: 0.35 },
  { at: 0.35, alpha: 0.55 },
  { at: 0.65, alpha: 0.72 },
  { at: 0.95, alpha: 0.94 }
]
// fewer layers drop the deep ones first: the shallow tint is what reads as water where the seabed is near
const ORDER = [0, 2, 4, 1, 3]
const TILE = 8
// Swimming: in deep water the script drives the player (AvatarMovement) with a full-body stroke, and treads
// water when they stop. They swim where the camera looks, so they can dive to the bottom; jump swims back up
// and does nothing at the surface, so nobody leaves the water in the air. The engine takes movement back on
// the first frame it is not written, so leaving the water needs nothing.
const FLOAT_BELOW = 1.35
const RISE_SPEED = 0.6
// Start swimming chest-deep, stop once the seabed lifts the player: no swimming on the sand at the shore.
const START_BELOW = 1.2
const STOP_BELOW = 1.0
const SWIM_SPEED = 3
const ACCEL_SECONDS = 0.5
const TURN_DEGREES_PER_SECOND = 300
// Phones have no AvatarMovement, so there the water holds the player up with a push against gravity instead:
// it eases off when they swim looking down, so they dive, and a kick lifts them off the seabed, where the
// engine ignores the push. The phone explorer's gravity is 10 while falling and 40 while rising, so a push
// between the two brakes either way and holds the player at a depth without reading their speed.
const PHONE_HOLD = 15
const PHONE_GRAVITY = 10
const PHONE_RISING_GRAVITY = 40
const PHONE_SWIM_UP_DOWN = 1.5
const PHONE_KICK_SECONDS = 0.5

function folder(src: string): string {
  const dir = /\.tsx?$/.test(src) ? src.slice(0, src.lastIndexOf('/')) : src.replace(/\/+$/, '')
  return dir === 'scripts' ? '' : dir.replace(/\/scripts$/, '')
}

function hex(value: string, alpha: number): Color4 {
  const m = /^#?([0-9a-f]{6})$/i.exec(value.trim())
  const n = m === null ? 0x2d7771 : parseInt(m[1], 16)
  return Color4.create(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha)
}

export class Sea {
  constructor(
    public src: string,
    public entity: Entity,
    /** Width of the water along x, in metres; the item is its centre, at the surface */ public width: number = 64,
    /** Length of the water along z, in metres */ public length: number = 64,
    /** How deep the water looks, in metres: the deepest layer sits this far under the surface */ public depth: number = 3,
    /** Colour of the water, as #rrggbb */ public color: string = '#2d7771',
    /** Layers of water, 2 to 5: more reads deeper, fewer is lighter on phones */ public layers: number = 4,
    /** How fast the ripples drift, 0 to stop them */ public flow: number = 1,
    /** Players swim at the surface instead of walking on the bottom */ public swim: boolean = true
  ) {}

  private base = ''
  private swimming = false
  private velocity = Vector3.Zero()
  private yaw = 0
  private afloat = false
  private dive = FLOAT_BELOW
  private last: Vector3 | null = null
  private kicks = 0
  private kickWait = 0

  start(): void {
    this.settle()
    if (isServer()) return
    const base = folder(this.src)
    this.base = base
    const picked = ORDER.slice(0, this.layers).sort((a, b) => a - b).map((k) => STACK[k])
    const tiling = Vector2.create(Math.max(1, this.width / TILE), Math.max(1, this.length / TILE))
    picked.forEach((layer, i) => {
      const plane = engine.addEntity()
      Transform.create(plane, {
        parent: this.entity,
        position: Vector3.create(0, -layer.at * this.depth, 0),
        rotation: Quaternion.fromEulerDegrees(90, 0, 0),
        scale: Vector3.create(this.width, this.length, 1)
      })
      MeshRenderer.setPlane(plane)
      Material.setPbrMaterial(plane, {
        albedoColor: hex(this.color, layer.alpha),
        texture: Material.Texture.Common({ src: `${base}/textures/ripple_colour.png`, wrapMode: TextureWrapMode.TWM_REPEAT, tiling }),
        bumpTexture: Material.Texture.Common({ src: `${base}/textures/ripple_normal.png`, wrapMode: TextureWrapMode.TWM_REPEAT, tiling }),
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
        metallic: 0.3,
        roughness: 0.22,
        castShadows: false
      })
      if (this.flow > 0) {
        const angle = i * 2.4 + 0.7
        Tween.setTextureMoveContinuous(plane, Vector2.create(Math.cos(angle), Math.sin(angle)), 0.015 * this.flow * (1 + i * 0.35))
      }
    })
  }

  // A typed-in value can be empty, zero or out of range: water that is NaN or 0 wide draws nothing and
  // puts the swim box nowhere, so each value falls back to its default or its nearest bound.
  private settle(): void {
    const within = (value: number, min: number, max: number, fallback: number): number =>
      Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
    this.width = within(this.width, 1, 1024, 64)
    this.length = within(this.length, 1, 1024, 64)
    this.depth = within(this.depth, 0.2, 100, 3)
    this.layers = Math.round(within(this.layers, 2, 5, 4))
    this.flow = within(this.flow, 0, 10, 1)
  }

  private swims(): boolean {
    return this.swim && this.depth >= FLOAT_BELOW + 0.25
  }

  update(dt: number): void {
    if (!this.swims() || isServer() || dt <= 0) return
    const player = Transform.getOrNull(engine.PlayerEntity)
    const sea = Transform.getOrNull(this.entity)
    if (player === null || sea === null) return
    const p = player.position, frame = sceneFrame(this.entity)
    // the player in the water's own axes, so a turned, scaled or parented sea still knows where its water is
    const local = Vector3.rotate(Vector3.subtract(p, frame.position), Quaternion.create(-frame.rotation.x, -frame.rotation.y, -frame.rotation.z, frame.rotation.w))
    const inside = Math.abs(local.x) < this.width * frame.scale.x / 2 && Math.abs(local.z) < this.length * frame.scale.z / 2
    const below = frame.position.y - p.y
    const swimming = inside && below > (this.swimming ? STOP_BELOW : START_BELOW)
    if (isMobile()) {
      this.swimming = swimming
      this.float(dt, p, frame.position.y, below)
      return
    }
    if (swimming && !this.swimming) this.yaw = Quaternion.toEulerAngles(player.rotation).y
    this.swimming = swimming
    if (!swimming) {
      this.velocity = Vector3.Zero()
      return
    }

    let ax = 0, az = 0
    if (inputSystem.isPressed(InputAction.IA_FORWARD)) az += 1
    if (inputSystem.isPressed(InputAction.IA_BACKWARD)) az -= 1
    if (inputSystem.isPressed(InputAction.IA_RIGHT)) ax += 1
    if (inputSystem.isPressed(InputAction.IA_LEFT)) ax -= 1
    const camera = Transform.getOrNull(engine.CameraEntity)
    const dir = Vector3.rotate(Vector3.create(ax, 0, az), camera?.rotation ?? Quaternion.Identity())
    const steering = (ax !== 0 || az !== 0) && Vector3.length(dir) > 0.001
    const aim = steering ? Vector3.normalize(dir) : Vector3.Zero()
    const atSurface = below < FLOAT_BELOW + 0.15
    // at the surface only a dive steep enough goes under, so swimming along it does not bob; jump swims up to it
    if (atSurface && aim.y > -0.45) aim.y = 0
    if (!atSurface && inputSystem.isPressed(InputAction.IA_JUMP)) aim.y = 1

    const ease = Math.min(1, dt / ACCEL_SECONDS)
    this.velocity.x += (aim.x * SWIM_SPEED - this.velocity.x) * ease
    this.velocity.z += (aim.z * SWIM_SPEED - this.velocity.z) * ease
    if (aim.y !== 0) this.velocity.y += (aim.y * SWIM_SPEED - this.velocity.y) * ease
    else if (atSurface) this.velocity.y += ((below - FLOAT_BELOW) * 6 - this.velocity.y * 3) * dt
    else this.velocity.y += (RISE_SPEED - this.velocity.y) * ease
    if (below > this.depth - 0.1 && this.velocity.y < 0) this.velocity.y = 0

    if (Math.hypot(aim.x, aim.z) > 0.05) {
      const target = (Math.atan2(aim.x, aim.z) * 180) / Math.PI
      const turn = ((target - this.yaw + 540) % 360) - 180
      const step = TURN_DEGREES_PER_SECOND * dt
      this.yaw = (this.yaw + Math.max(-step, Math.min(step, turn)) + 360) % 360
    }

    const speed = Vector3.length(this.velocity)
    const stroking = steering && speed > 0.3
    AvatarMovement.createOrReplace(engine.PlayerEntity, {
      velocity: Vector3.clone(this.velocity),
      orientation: -this.yaw,
      tiltPitch: stroking ? (Math.asin(Math.max(-1, Math.min(1, this.velocity.y / speed))) * 180) / Math.PI : 0,
      animation: {
        src: `${this.base}/animations/${stroking ? 'swim_emote' : 'tread_water_emote'}.glb`,
        speed: stroking ? Math.max(0.5, speed / 2.5) : 1,
        loop: true,
        idle: !stroking,
        transitionSeconds: 0.4,
        sounds: []
      }
    })
  }

  private float(dt: number, p: Vector3, surface: number, below: number): void {
    const last = this.last
    this.last = Vector3.clone(p)
    // the player's first frames read the origin before the engine places them, and need a second to give a speed
    if (last === null || (p.x === 0 && p.y === 0 && p.z === 0)) return
    const vy = (p.y - last.y) / dt
    const moving = Math.hypot(p.x - last.x, p.z - last.z) / dt > 0.5
    if (!this.swimming) {
      if (this.afloat) {
        release()
        this.afloat = false
      }
      this.dive = FLOAT_BELOW
      return
    }
    if (!this.afloat) {
      hold()
      InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableJump: true, disableDoubleJump: true, disableGliding: true }) })
      AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, { walkSpeed: SWIM_SPEED, jogSpeed: SWIM_SPEED, runSpeed: SWIM_SPEED })
      this.afloat = true
      this.dive = Math.max(FLOAT_BELOW, Math.min(below, this.depth - 0.1))
    }
    const camera = Transform.getOrNull(engine.CameraEntity)
    const look = Vector3.rotate(Vector3.Forward(), camera?.rotation ?? Quaternion.Identity()).y
    // as on desktop, only a steep enough look takes a swimmer at the surface under
    if (moving && (this.dive > FLOAT_BELOW + 0.15 || look < -0.45)) this.dive -= look * SWIM_SPEED * dt
    else if (!moving) this.dive -= RISE_SPEED * dt
    this.dive = Math.max(FLOAT_BELOW, Math.min(this.depth - 0.1, this.dive))
    const error = surface - this.dive - p.y
    let push = PHONE_HOLD
    if (error > 0.1 && vy < PHONE_SWIM_UP_DOWN) push = PHONE_RISING_GRAVITY + 4 * Math.min(1, error)
    else if (error < -0.1 && vy > -PHONE_SWIM_UP_DOWN) push = PHONE_GRAVITY - 4 * Math.min(1, -error)
    PhysicsCombinedForce.createOrReplace(engine.PlayerEntity, { vector: Vector3.create(0, push, 0) })
    this.kickWait -= dt
    if (error > 0.4 && Math.abs(vy) < 0.05 && this.kickWait <= 0) {
      this.kickWait = PHONE_KICK_SECONDS
      PhysicsCombinedImpulse.createOrReplace(engine.PlayerEntity, { vector: Vector3.create(0, 3, 0), eventId: ++this.kicks })
    }
  }
}

// Every placed sea (each its own module) shares one count of who holds the swimmer, so the player's own settings
// are saved by the first sea to take them and given back by the last to let go, however the seas overlap.
const SWIM_KEY = '__dclSeaSwim_v1'
interface SwimHold { holders: number; restore: Array<() => void> }

function swimHold(): SwimHold {
  const globals = globalThis as unknown as Record<string, SwimHold | undefined>
  return (globals[SWIM_KEY] ??= { holders: 0, restore: [] })
}

function hold(): void {
  const shared = swimHold()
  if (shared.holders++ === 0) shared.restore = [saved(PhysicsCombinedForce), saved(InputModifier), saved(AvatarLocomotionSettings)]
}

function release(): void {
  const shared = swimHold()
  shared.holders = Math.max(0, shared.holders - 1)
  if (shared.holders > 0) return
  for (const restore of shared.restore) restore()
  shared.restore = []
}

function saved<T>(component: LastWriteWinElementSetComponentDefinition<T>): () => void {
  const value = component.getOrNull(engine.PlayerEntity)
  return () => {
    if (value === null) component.deleteFrom(engine.PlayerEntity)
    else component.createOrReplace(engine.PlayerEntity, value as T)
  }
}

function sceneFrame(entity: Entity): { position: Vector3; rotation: Quaternion; scale: Vector3 } {
  let position = Vector3.Zero(), rotation = Quaternion.Identity(), scale = Vector3.One()
  const seen = new Set<Entity>()
  for (let current: Entity | undefined = entity; current !== undefined && !seen.has(current) && seen.size < 32;) {
    seen.add(current)
    const t = Transform.getOrNull(current)
    if (t === null) break
    position = Vector3.add(t.position, Vector3.rotate(Vector3.multiply(position, t.scale), t.rotation))
    rotation = Quaternion.multiply(t.rotation, rotation)
    scale = Vector3.multiply(t.scale, scale)
    current = t.parent
  }
  return { position, rotation, scale }
}
