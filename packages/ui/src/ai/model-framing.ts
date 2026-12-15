import { object } from '@dcl-editor/contract'
import { Matrix, Vector3 } from '@dcl/sdk/math'
import { worldTransformOf } from '@scene/world-pos'
import type { inspectModel } from '../model-info'

type Bounds = ReturnType<typeof inspectModel>['bounds']
const boundsByExport = new Map<string, NonNullable<Bounds>>()

export function rememberBounds(path: string, bounds: Bounds) {
  boundsByExport.delete(path)
  if (!bounds) return
  if (boundsByExport.size >= 64) {
    const oldest = boundsByExport.keys().next()
    if (!oldest.done) boundsByExport.delete(oldest.value)
  }
  boundsByExport.set(path, bounds)
}

export function modelFraming(snapshot: Parameters<typeof worldTransformOf>[0], id: string) {
  const model = snapshot[id]?.GltfContainer
  if (!object(model) || typeof model.src !== 'string') return
  const bounds = boundsByExport.get(model.src)
  const pose = worldTransformOf(snapshot, id)
  if (!pose || !bounds) return
  const { scale, rotation, position } = pose
  const { x, y, z } = Vector3.multiply(bounds.size, scale)
  const diameter = Math.hypot(x, y, z)
  if (!(diameter > 0 && diameter <= 8)) return
  const center = Vector3.scale(Vector3.add(bounds.min, bounds.max), 0.5)
  const lookAt = Vector3.transformCoordinates(center, Matrix.compose(scale, rotation, position))
  const direction = Vector3.rotate(Vector3.create(-0.5, 0.31, -0.87), rotation)
  const from = Vector3.add(lookAt, Vector3.scale(direction, Math.max(0.48, diameter * 1.36)))
  from.y = Math.max(from.y, lookAt.y + 0.12, 0.28)
  if (![from.x, from.y, from.z, lookAt.x, lookAt.y, lookAt.z].every(Number.isFinite)) return
  return { from, lookAt }
}
