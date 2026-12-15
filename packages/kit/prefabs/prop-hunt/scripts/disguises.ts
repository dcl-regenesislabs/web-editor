// What hiders look like. Every client draws every hider still in play as a copy of
// the prop they picked, put on that player's feet each frame; the avatars
// themselves are hidden while a match runs. The copy has no collider, so it never
// blocks its own player or a bullet's path to them.
//
// A look is one of the props this prefab ships (pure/props.ts) or, by name, a
// model already in the scene.
import {
  Billboard,
  BillboardMode,
  ColliderLayer,
  GltfContainer,
  Material,
  MeshRenderer,
  Transform,
  VisibilityComponent,
  engine,
  type Entity,
  type PBMaterial,
  type PBMeshRenderer
} from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { playerPositions } from '~runtime/playerPositions'
import { entityWorld, namedEntity } from '~runtime/sceneNames'
import { shippedProp } from './pure/props'

interface Copy {
  entity: Entity
  name: string
  lift: number
  bar: Entity
  fill: Entity
  shown: number
  blink: number
}

interface SceneSource {
  entity: Entity
  lift: number
}

const BAR_WIDTH = 1.2
const BAR_HEIGHT = 0.14
const BAR_ABOVE = 2.2
const BAR_SHOW_S = 2.5
const BLINK_S = 1.2
const BLINK_STEP_S = 0.1

const copies = new Map<string, Copy>()
const warned = new Set<string>()

function file(base: string, name: string): string {
  return base === '' ? name : `${base}/${name}`
}

function findNamed(name: string): Entity | null {
  try {
    return namedEntity(name)
  } catch (error) {
    if (!warned.has(name)) console.log(`[propHunt] ${String(error)}`)
    warned.add(name)
    return null
  }
}

// A placed prefab often keeps its model on a child, so the named entity or its first modelled child is the look.
function modelled(entity: Entity): Entity | null {
  if (GltfContainer.has(entity) || MeshRenderer.has(entity)) return entity
  for (const [child, transform] of engine.getEntitiesWith(Transform)) {
    if (transform.parent === entity && (GltfContainer.has(child) || MeshRenderer.has(child))) return child
  }
  return null
}

function sceneSource(name: string): SceneSource | null {
  const named = findNamed(name)
  const entity = named === null ? null : modelled(named)
  if (entity === null) {
    if (!warned.has(name)) console.log(`[propHunt] no prop called "${name}" ships with Prop Hunt or stands in the scene — hiders can't become it`)
    warned.add(name)
    return null
  }
  // a primitive mesh is centred on its origin, a model usually stands on it
  const scaleY = entityWorld(entity)?.scale.y ?? 1
  return { entity, lift: MeshRenderer.has(entity) ? Math.abs(scaleY) / 2 : 0 }
}

function noColliders(src: string) {
  return { src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE }
}

function healthBar(parent: Entity): { bar: Entity; fill: Entity } {
  const bar = engine.addEntity()
  Transform.create(bar, { parent, position: { x: 0, y: BAR_ABOVE, z: 0 } })
  Billboard.create(bar, { billboardMode: BillboardMode.BM_Y })
  MeshRenderer.setPlane(bar)
  Material.setBasicMaterial(bar, { diffuseColor: Color4.create(0.08, 0.08, 0.08, 0.9) })
  const fill = engine.addEntity()
  Transform.create(fill, { parent: bar, position: { x: 0, y: 0, z: -0.01 }, scale: { x: 1, y: 1, z: 1 } })
  MeshRenderer.setPlane(fill)
  Material.setBasicMaterial(fill, { diffuseColor: Color4.create(0.15, 0.9, 0.2, 1) })
  Transform.getMutable(bar).scale = { x: BAR_WIDTH, y: BAR_HEIGHT, z: 1 }
  VisibilityComponent.create(bar, { visible: false, propagateToChildren: true })
  return { bar, fill }
}

function makeCopy(base: string, name: string): Copy | null {
  const entity = engine.addEntity()
  const shipped = shippedProp(name)
  let lift = 0
  if (shipped !== null) {
    Transform.create(entity, { position: { x: 0, y: -1000, z: 0 } })
    GltfContainer.create(entity, noColliders(file(base, shipped.model)))
  } else {
    const source = sceneSource(name)
    if (source === null) {
      engine.removeEntity(entity)
      return null
    }
    const world = entityWorld(source.entity)
    Transform.create(entity, {
      position: { x: 0, y: -1000, z: 0 },
      rotation: world?.rotation ?? { x: 0, y: 0, z: 0, w: 1 },
      scale: world?.scale ?? { x: 1, y: 1, z: 1 }
    })
    const model = GltfContainer.getOrNull(source.entity)
    if (model !== null) {
      GltfContainer.create(entity, noColliders(model.src))
    } else {
      MeshRenderer.createOrReplace(entity, plainCopy<PBMeshRenderer>(MeshRenderer.get(source.entity)))
      const material = Material.getOrNull(source.entity)
      if (material !== null) Material.createOrReplace(entity, plainCopy<PBMaterial>(material))
    }
    lift = source.lift
  }
  VisibilityComponent.create(entity, { visible: true })
  const { bar, fill } = healthBar(entity)
  return { entity, name, lift, bar, fill, shown: 0, blink: 0 }
}

// the engine hands components back read-only; a copy for another entity must be its own
function plainCopy<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function drop(player: string): void {
  const copy = copies.get(player)
  if (copy === undefined) return
  engine.removeEntity(copy.fill)
  engine.removeEntity(copy.bar)
  engine.removeEntity(copy.entity)
  copies.delete(player)
}

/** Draws exactly the hiders in `wanted` (wallet → look name) and follows their feet. */
export function syncDisguises(base: string, wanted: Record<string, string>, dt: number): void {
  for (const player of [...copies.keys()]) {
    if (wanted[player] === undefined || wanted[player] !== copies.get(player)?.name) drop(player)
  }
  for (const [player, name] of Object.entries(wanted)) {
    if (copies.has(player)) continue
    const copy = makeCopy(base, name)
    if (copy !== null) copies.set(player, copy)
  }
  if (copies.size === 0) return
  for (const seen of playerPositions()) {
    const copy = copies.get(seen.address)
    if (copy === undefined) continue
    Transform.getMutable(copy.entity).position = { x: seen.position.x, y: seen.position.y + copy.lift, z: seen.position.z }
  }
  for (const copy of copies.values()) animate(copy, dt)
}

function animate(copy: Copy, dt: number): void {
  if (copy.blink > 0) {
    copy.blink = Math.max(0, copy.blink - dt)
    const visible = copy.blink === 0 || Math.floor(copy.blink / BLINK_STEP_S) % 2 === 0
    if (VisibilityComponent.get(copy.entity).visible !== visible) VisibilityComponent.getMutable(copy.entity).visible = visible
  }
  if (copy.shown > 0) {
    copy.shown = Math.max(0, copy.shown - dt)
    if (copy.shown === 0) VisibilityComponent.getMutable(copy.bar).visible = false
  }
}

/** A hider lost a hit: their prop blinks and shows what is left of `share` (0–1) above it. */
export function showHit(player: string, share: number): void {
  const copy = copies.get(player)
  if (copy === undefined) return
  const left = Math.max(0, Math.min(1, share))
  const fill = Transform.getMutable(copy.fill)
  fill.scale = { x: left, y: 1, z: 1 }
  fill.position = { x: -(1 - left) / 2, y: 0, z: -0.01 }
  const color = left > 0.7 ? Color4.create(0.15, 0.9, 0.2, 1) : left > 0.35 ? Color4.create(1, 0.85, 0, 1) : Color4.create(0.95, 0.15, 0.15, 1)
  Material.setBasicMaterial(copy.fill, { diffuseColor: color })
  VisibilityComponent.getMutable(copy.bar).visible = true
  copy.shown = BAR_SHOW_S
  copy.blink = BLINK_S
}

export function clearDisguises(): void {
  for (const player of [...copies.keys()]) drop(player)
}
