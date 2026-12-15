// Hunters' guns and bullets, client side. A hunter's own client flies its bullet
// and reports the hider it touched; the server decides whether the hit counts.
// Everyone else draws the same bullet from the shot the server relays, so a shot
// is seen and heard by all without a message per frame.
import {
  AudioSource,
  AvatarAnchorPointType,
  AvatarAttach,
  ColliderLayer,
  GltfContainer,
  Transform,
  engine,
  type Entity
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import type { PlayerPosition } from '~runtime/playerPositions'

export interface Vec3 { x: number; y: number; z: number }

const BULLET_SPEED = 40
const BULLET_LIFE_S = 1.5
const HIT_RADIUS = 1.2
// feet to the middle of a prop-sized target
const TARGET_LIFT = 0.6
const SOUND_LIFE_S = 2
const FLASH_LIFE_S = 0.2
// held at the right hip, from the avatar's feet: right, up, forward
const GUN_AT = { x: 0.25, y: 1.05, z: 0.35 }

interface Bullet {
  entity: Entity
  velocity: Vec3
  life: number
  own: boolean
}

interface Sound {
  entity: Entity
  life: number
}

const bullets: Bullet[] = []
const sounds: Sound[] = []
const flashes: Sound[] = []
const guns = new Map<string, { anchor: Entity; gun: Entity }>()

function file(base: string, name: string): string {
  return base === '' ? name : `${base}/${name}`
}

function noColliders(src: string) {
  return { src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE }
}

export function aimFromCamera(): { origin: Vec3; direction: Vec3 } | null {
  const camera = Transform.getOrNull(engine.CameraEntity)
  if (camera === null) return null
  const forward = Vector3.rotate(Vector3.Forward(), camera.rotation)
  return { origin: { ...camera.position }, direction: { x: forward.x, y: forward.y, z: forward.z } }
}

/** Flies a bullet from `by`'s gun and plays the shot where it starts. `own` bullets look for hiders to hit. */
export function spawnShot(base: string, by: string, origin: Vec3, direction: Vec3, own: boolean): void {
  const length = Math.hypot(direction.x, direction.y, direction.z)
  if (!(length > 0)) return
  const dir = { x: direction.x / length, y: direction.y / length, z: direction.z / length }
  const entity = engine.addEntity()
  GltfContainer.create(entity, noColliders(file(base, 'bullet.glb')))
  Transform.create(entity, {
    position: { ...origin },
    rotation: Quaternion.lookRotation(dir),
    scale: { x: 0.18, y: 0.18, z: 0.18 }
  })
  bullets.push({ entity, velocity: { x: dir.x * BULLET_SPEED, y: dir.y * BULLET_SPEED, z: dir.z * BULLET_SPEED }, life: BULLET_LIFE_S, own })
  const sound = engine.addEntity()
  Transform.create(sound, { position: { ...origin } })
  AudioSource.create(sound, { audioClipUrl: file(base, 'gunshot.mp3'), playing: true, loop: false, volume: 1 })
  sounds.push({ entity: sound, life: SOUND_LIFE_S })
  flash(base, by)
}

// the muzzle in the gun model's own units: centimetres, barrel along -X
function flash(base: string, by: string): void {
  const gun = guns.get(by)?.gun
  if (gun === undefined) return
  const entity = engine.addEntity()
  GltfContainer.create(entity, noColliders(file(base, 'muzzle.glb')))
  Transform.create(entity, {
    parent: gun,
    position: { x: -30, y: 5, z: 0 },
    rotation: Quaternion.fromEulerDegrees(0, -90, 0),
    scale: { x: 30, y: 30, z: 30 }
  })
  flashes.push({ entity, life: FLASH_LIFE_S })
}

/**
 * Moves every bullet. An own bullet that passes within reach of a target reports it
 * once and stops there; the others fly through, since only the server decides.
 */
export function tickShots(dt: number, targets: readonly PlayerPosition[], onHit: (player: string) => void): void {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i]
    bullet.life -= dt
    if (bullet.life <= 0) {
      engine.removeEntity(bullet.entity)
      bullets.splice(i, 1)
      continue
    }
    const transform = Transform.getMutable(bullet.entity)
    const at = {
      x: transform.position.x + bullet.velocity.x * dt,
      y: transform.position.y + bullet.velocity.y * dt,
      z: transform.position.z + bullet.velocity.z * dt
    }
    transform.position = at
    if (!bullet.own) continue
    const hit = targets.find((target) => Math.hypot(
      target.position.x - at.x, target.position.y + TARGET_LIFT - at.y, target.position.z - at.z
    ) < HIT_RADIUS)
    if (hit === undefined) continue
    onHit(hit.address)
    engine.removeEntity(bullet.entity)
    bullets.splice(i, 1)
  }
  expire(sounds, dt)
  expire(flashes, dt)
}

function expire(list: Sound[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].life -= dt
    if (list[i].life > 0) continue
    engine.removeEntity(list[i].entity)
    list.splice(i, 1)
  }
}

export function clearShots(): void {
  for (const bullet of bullets) engine.removeEntity(bullet.entity)
  bullets.length = 0
}

/** A gun in the right hand of exactly these hunters; `me` is this viewer's own wallet. */
export function syncGuns(base: string, hunters: readonly string[], me: string): void {
  for (const [player, { anchor, gun }] of [...guns]) {
    if (hunters.includes(player)) continue
    for (const [i, flashed] of [...flashes.entries()].reverse()) {
      if (Transform.getOrNull(flashed.entity)?.parent !== gun) continue
      engine.removeEntity(flashed.entity)
      flashes.splice(i, 1)
    }
    engine.removeEntity(gun)
    engine.removeEntity(anchor)
    guns.delete(player)
  }
  for (const player of hunters) {
    if (guns.has(player)) continue
    const anchor = engine.addEntity()
    Transform.create(anchor, {})
    // On the body, not the hand: the hand anchor turns with the hand bone, which hangs down, so a gun there points anywhere.
    AvatarAttach.create(anchor, { avatarId: player === me ? undefined : player, anchorPointId: AvatarAnchorPointType.AAPT_POSITION })
    const gun = engine.addEntity()
    GltfContainer.create(gun, noColliders(file(base, 'gun.glb')))
    // the model is authored in centimetres, upright, its barrel along -X: a quarter turn points it where the avatar faces
    Transform.create(gun, {
      parent: anchor,
      position: GUN_AT,
      rotation: Quaternion.fromEulerDegrees(0, 90, 0),
      scale: { x: 0.02, y: 0.02, z: 0.02 }
    })
    guns.set(player, { anchor, gun })
  }
}
