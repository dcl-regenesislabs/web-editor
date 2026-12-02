import { object } from '@dcl-editor/contract'
import { Matrix, Quaternion, Vector3 } from '@dcl/sdk/math'
import type { inspectModel } from '../model-info'

type Bounds = ReturnType<typeof inspectModel>['bounds']

function coordinate(value: unknown, fallback: number): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Model position and rotation must contain finite numbers.')
  return value
}

export function fitModelHeight(bounds: Bounds, height: unknown, position?: unknown, rotation?: unknown) {
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) throw new Error('height must be a positive number in metres.')
  if (bounds === null) throw new Error('This model has no reliable bounds. Inspect and place it with an explicit scale instead of height.')
  if (position !== undefined && !object(position)) throw new Error('position must contain x, y and z coordinates.')
  if (rotation !== undefined && !object(rotation)) throw new Error('rotation must be a quaternion with x, y, z and w.')
  const p = position ?? {}, r = rotation ?? {}
  const anchor = { x: coordinate(p.x, 8), y: coordinate(p.y, 0), z: coordinate(p.z, 8) }
  const q = { x: coordinate(r.x, 0), y: coordinate(r.y, 0), z: coordinate(r.z, 0), w: coordinate(r.w, 1) }
  const length = Math.hypot(q.x, q.y, q.z, q.w)
  if (length < 1e-8) throw new Error('rotation must be a nonzero quaternion.')
  const orientation = Quaternion.create(q.x / length, q.y / length, q.z / length, q.w / length)
  const matrix = Matrix.compose(Vector3.One(), orientation, Vector3.Zero())
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (let corner = 0; corner < 8; corner++) {
    const point = Vector3.transformCoordinates({
      x: (corner & 1 ? bounds.max : bounds.min).x,
      y: (corner & 2 ? bounds.max : bounds.min).y,
      z: (corner & 4 ? bounds.max : bounds.min).z
    }, matrix)
    for (const axis of ['x', 'y', 'z'] as const) {
      min[axis] = Math.min(min[axis], point[axis]); max[axis] = Math.max(max[axis], point[axis])
    }
  }
  const nativeHeight = max.y - min.y
  if (!Number.isFinite(nativeHeight) || nativeHeight < 1e-8) throw new Error('This model has no height to fit.')
  const scale = height / nativeHeight
  const pose = {
    position: { x: anchor.x - (min.x + max.x) * scale / 2, y: anchor.y - min.y * scale, z: anchor.z - (min.z + max.z) * scale / 2 },
    rotation: orientation,
    scale: { x: scale, y: scale, z: scale }
  }
  if (![...Object.values(pose.position), scale].every(Number.isFinite)) throw new Error('The fitted model transform is too large.')
  return pose
}

// the engine's defaults: visible meshes collide with nothing, hidden collider meshes with pointer and physics
function collides(gltf: unknown): boolean {
  return object(gltf) && typeof gltf.src === 'string' && gltf.src !== '' &&
    ((gltf.visibleMeshesCollisionMask ?? 0) !== 0 || (gltf.invisibleMeshesCollisionMask ?? 3) !== 0)
}

/** Whether putting the model `gltf` on `target` changes only how it looks: the entity keeps its place, size and
 *  colliders, and neither the model it had nor the new one collides. */
export function lookOnlyPlacement(target: Record<string, unknown> | undefined, gltf: Record<string, unknown>, pose: Record<string, unknown>): boolean {
  if (Object.keys(pose).length > 0 || collides(target?.GltfContainer) || collides(gltf)) return false
  const hasModel = object(target?.GltfContainer) && typeof target.GltfContainer.src === 'string' && target.GltfContainer.src !== ''
  if (hasModel || !object(target?.MeshRenderer)) return true
  // a replaced primitive loses its collider and goes back to unit scale
  const scale = object(target.Transform) && object(target.Transform.scale) ? target.Transform.scale : {}
  return target.MeshCollider === undefined && ['x', 'y', 'z'].every((axis) => scale[axis] === undefined || scale[axis] === 1)
}
