// What hiders look like. Every client draws every hider still in play as a copy of
// the scene model they picked, put on that player's feet each frame; the avatars
// themselves are hidden while a match runs. The copy has no collider, so it never
// blocks its own player or a bullet's path to them.
import { ColliderLayer, GltfContainer, Material, MeshRenderer, Transform, engine, type Entity, type PBMaterial, type PBMeshRenderer } from '@dcl/sdk/ecs'
import { playerPositions } from '~runtime/playerPositions'
import { entityWorld, namedEntity } from '~runtime/sceneNames'

interface Copy {
  entity: Entity
  name: string
  lift: number
}

interface Source {
  entity: Entity
  lift: number
}

const copies = new Map<string, Copy>()
const warned = new Set<string>()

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

function sourceOf(name: string): Source | null {
  const named = findNamed(name)
  const entity = named === null ? null : modelled(named)
  if (entity === null) {
    if (!warned.has(name)) console.log(`[propHunt] no model named "${name}" in the scene — hiders can't become it`)
    warned.add(name)
    return null
  }
  // a primitive mesh is centred on its origin, a model usually stands on it
  const scaleY = entityWorld(entity)?.scale.y ?? 1
  return { entity, lift: MeshRenderer.has(entity) ? Math.abs(scaleY) / 2 : 0 }
}

/** Whether the scene has a model by that name a hider could become. */
export function canDisguiseAs(name: string): boolean {
  return sourceOf(name) !== null
}

function makeCopy(name: string): Copy | null {
  const source = sourceOf(name)
  if (source === null) return null
  const world = entityWorld(source.entity)
  const entity = engine.addEntity()
  Transform.create(entity, {
    position: { x: 0, y: -1000, z: 0 },
    rotation: world?.rotation ?? { x: 0, y: 0, z: 0, w: 1 },
    scale: world?.scale ?? { x: 1, y: 1, z: 1 }
  })
  const model = GltfContainer.getOrNull(source.entity)
  if (model !== null) {
    GltfContainer.create(entity, {
      src: model.src,
      visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
      invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
    })
  } else {
    MeshRenderer.createOrReplace(entity, plainCopy<PBMeshRenderer>(MeshRenderer.get(source.entity)))
    const material = Material.getOrNull(source.entity)
    if (material !== null) Material.createOrReplace(entity, plainCopy<PBMaterial>(material))
  }
  return { entity, name, lift: source.lift }
}

// the engine hands components back read-only; a copy for another entity must be its own
function plainCopy<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function drop(player: string): void {
  const copy = copies.get(player)
  if (copy === undefined) return
  engine.removeEntity(copy.entity)
  copies.delete(player)
}

/** Draws exactly the hiders in `wanted` (wallet → scene name) and follows their feet. */
export function syncDisguises(wanted: Record<string, string>): void {
  for (const player of [...copies.keys()]) {
    if (wanted[player] === undefined || wanted[player] !== copies.get(player)?.name) drop(player)
  }
  for (const [player, name] of Object.entries(wanted)) {
    if (copies.has(player)) continue
    const copy = makeCopy(name)
    if (copy !== null) copies.set(player, copy)
  }
  if (copies.size === 0) return
  for (const seen of playerPositions()) {
    const copy = copies.get(seen.address)
    if (copy === undefined) continue
    Transform.getMutable(copy.entity).position = { x: seen.position.x, y: seen.position.y + copy.lift, z: seen.position.z }
  }
}

export function clearDisguises(): void {
  for (const player of [...copies.keys()]) drop(player)
}
