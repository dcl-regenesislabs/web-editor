// Where things are, for the rules that measure the scene: an entity's centre and its three scaled axes, carried
// through every parent the way the engine multiplies matrices (the kit's areaVolume in runtime-modules/game.ts).
// world-pos.ts multiplies scales per axis, which turns a stretched box once a parent over it is turned.
// Everything here is in scene metres, the frame of the root entities' Transforms.
import { isReservedEntity } from '@dcl-editor/contract'
import { INERT_COMPONENT, TRANSFORM_COMPONENT, isRecord, type PrefabSnapshot } from '../../prefabs/format'
import type { ParcelCoord } from '@scene/bridge-protocol'

export interface Vec3 { x: number; y: number; z: number }
interface Quat { x: number; y: number; z: number; w: number }

/** An entity's 1 m box in the scene: its centre, and its own x, y and z axes with their scale. */
export interface WorldBox { center: Vec3; axes: [Vec3, Vec3, Vec3] }

/** Axis-aligned bounds, in scene metres. */
export interface Bounds { min: Vec3; max: Vec3 }

/** A footprint on the ground: x from x0 to x1, z from z0 to z1. */
export interface Rect { x0: number; x1: number; z0: number; z1: number }

const PARCEL_M = 16
const MAX_PARENT_DEPTH = 64
const WORLD_ORIGIN = '5'

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function vec(value: unknown, fallback: number): Vec3 {
  const v = isRecord(value) ? value : {}
  return { x: num(v.x, fallback), y: num(v.y, fallback), z: num(v.z, fallback) }
}

function quat(value: unknown): Quat {
  const v = isRecord(value) ? value : {}
  const q = { x: num(v.x, 0), y: num(v.y, 0), z: num(v.z, 0), w: num(v.w, 1) }
  const length = Math.hypot(q.x, q.y, q.z, q.w)
  return length === 0 ? { x: 0, y: 0, z: 0, w: 1 } : { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length }
}

function rotate(q: Quat, v: Vec3): Vec3 {
  const cx = q.y * v.z - q.z * v.y
  const cy = q.z * v.x - q.x * v.z
  const cz = q.x * v.y - q.y * v.x
  const ux = q.w * cx + (q.y * cz - q.z * cy)
  const uy = q.w * cy + (q.z * cx - q.x * cz)
  const uz = q.w * cz + (q.x * cy - q.y * cx)
  return { x: v.x + 2 * ux, y: v.y + 2 * uy, z: v.z + 2 * uz }
}

interface Local { position: Vec3; rotation: Quat; scale: Vec3; parent: string | null }

function local(snapshot: PrefabSnapshot, id: string): Local | null {
  const t = snapshot[id]?.[TRANSFORM_COMPONENT]
  if (!isRecord(t)) return null
  const parent = typeof t.parent === 'number' && t.parent !== 0 ? String(t.parent) : null
  return { position: vec(t.position, 0), rotation: quat(t.rotation), scale: vec(t.scale, 1), parent: parent === id ? null : parent }
}

export function parentOf(snapshot: PrefabSnapshot, id: string): string | null {
  return local(snapshot, id)?.parent ?? null
}

/** Each entity's box in the scene, worked out once per snapshot. */
export function sceneSpace(snapshot: PrefabSnapshot) {
  const boxes = new Map<string, WorldBox>()

  function box(id: string): WorldBox {
    const cached = boxes.get(id)
    if (cached !== undefined) return cached
    const own = local(snapshot, id)
    let center = own?.position ?? { x: 0, y: 0, z: 0 }
    const rotation = own?.rotation ?? { x: 0, y: 0, z: 0, w: 1 }
    const scale = own?.scale ?? { x: 1, y: 1, z: 1 }
    let axes: [Vec3, Vec3, Vec3] = [
      rotate(rotation, { x: scale.x, y: 0, z: 0 }), rotate(rotation, { x: 0, y: scale.y, z: 0 }), rotate(rotation, { x: 0, y: 0, z: scale.z })
    ]
    let parent = own?.parent ?? null
    for (let depth = 0; depth < MAX_PARENT_DEPTH && parent !== null && parent !== id; depth++) {
      const up = local(snapshot, parent)
      // the engine keeps a parent it has no Transform for at the root, unmoved
      if (up === null) break
      const map = (v: Vec3): Vec3 => rotate(up.rotation, { x: up.scale.x * v.x, y: up.scale.y * v.y, z: up.scale.z * v.z })
      const moved = map(center)
      center = { x: up.position.x + moved.x, y: up.position.y + moved.y, z: up.position.z + moved.z }
      axes = [map(axes[0]), map(axes[1]), map(axes[2])]
      parent = up.parent
    }
    const found = { center, axes }
    boxes.set(id, found)
    return found
  }

  return {
    box,
    position: (id: string): Vec3 => box(id).center,
    /** the axis-aligned bounds of the entity's 1 m box (a box mesh or collider before its scale) */
    bounds(id: string): Bounds {
      const { center, axes } = box(id)
      const half = (pick: (v: Vec3) => number): number => (Math.abs(pick(axes[0])) + Math.abs(pick(axes[1])) + Math.abs(pick(axes[2]))) / 2
      const hx = half((v) => v.x)
      const hy = half((v) => v.y)
      const hz = half((v) => v.z)
      return { min: { x: center.x - hx, y: center.y - hy, z: center.z - hz }, max: { x: center.x + hx, y: center.y + hy, z: center.z + hz } }
    }
  }
}

export type SceneSpace = ReturnType<typeof sceneSpace>

/** The live parcels as rectangles in scene metres, placed by the world origin (entity 5); null without either. */
export function parcelRects(snapshot: PrefabSnapshot, parcels: ParcelCoord[] | undefined, space: SceneSpace = sceneSpace(snapshot)): Rect[] | null {
  if (parcels === undefined || parcels.length === 0 || !(WORLD_ORIGIN in snapshot)) return null
  const origin = space.position(WORLD_ORIGIN)
  return parcels.map((p) => ({ x0: p.x * PARCEL_M + origin.x, x1: (p.x + 1) * PARCEL_M + origin.x, z0: p.y * PARCEL_M + origin.z, z1: (p.y + 1) * PARCEL_M + origin.z }))
}

/** What the engine shows: an entity's own VisibilityComponent, else the nearest parent's that is passed down to children. */
export function isHidden(snapshot: PrefabSnapshot, id: string): boolean {
  const seen = new Set<string>()
  let current: string | null = id
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    const visibility = snapshot[current]?.VisibilityComponent
    if (isRecord(visibility) && (current === id || visibility.propagateToChildren === true)) return visibility.visible === false
    current = parentOf(snapshot, current)
  }
  return false
}

/** Left out of the built scene: "When spawned" on it or on a parent. */
export function isInert(snapshot: PrefabSnapshot, id: string): boolean {
  const seen = new Set<string>()
  for (let current: string | null = id; current !== null && !seen.has(current); current = parentOf(snapshot, current)) {
    seen.add(current)
    if (snapshot[current]?.[INERT_COMPONENT] !== undefined) return true
  }
  return false
}

/** The scene's own entities, as the built scene has them. */
export function builtEntities(snapshot: PrefabSnapshot): string[] {
  return Object.keys(snapshot).filter((id) => !isReservedEntity(id) && !isInert(snapshot, id))
}

/** 'box', 'sphere', … for a MeshRenderer or MeshCollider, as stored either way: `{$case:'box', box}` or `{box}`. */
export function meshKind(value: unknown): string | null {
  if (!isRecord(value)) return null
  const mesh = isRecord(value.mesh) ? value.mesh : value
  if (typeof mesh.$case === 'string') return mesh.$case
  return ['box', 'plane', 'sphere', 'cylinder', 'gltf'].find((kind) => mesh[kind] !== undefined) ?? null
}

/** A model or a mesh on the entity itself. */
export function drawsItself(components: Record<string, unknown> | undefined): boolean {
  return hasModel(components) || components?.MeshRenderer !== undefined
}

export function hasModel(components: Record<string, unknown> | undefined): boolean {
  const model = components?.GltfContainer
  return isRecord(model) && typeof model.src === 'string' && model.src !== ''
}
