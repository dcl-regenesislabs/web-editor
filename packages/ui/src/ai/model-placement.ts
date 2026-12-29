import { fitDisplay, object } from '@dcl-editor/contract'
import { Matrix, Quaternion, Vector3 } from '@dcl/sdk/math'
import { parseLayout } from '../script/parser'
import type { inspectModel } from '../model-info'

export type Bounds = ReturnType<typeof inspectModel>['bounds']

export function checkStrokeGrips(bounds: Bounds, grips: unknown) {
  if (!bounds || !Array.isArray(grips)) return
  const { min, max } = bounds
  const axes = ['x', 'y', 'z'] as const
  for (const grip of grips) {
    if (!Array.isArray(grip) || grip.length !== 3 || !grip.every(Number.isFinite)) continue
    for (const [i, axis] of axes.entries()) {
      const value = grip[i]
      if (!(value > 0 && max[axis] < 0 || value < 0 && min[axis] > 0)) continue
      if (axes.every((a, j) => {
        const p = i === j ? -grip[j] : grip[j]
        return min[a] <= p && p <= max[a]
      })) throw Error(`The tool is on the wrong side of its grip at [${grip}]. Remove the ${axis.toUpperCase()} reflection. Use SDK coordinates directly in THREE.Vector3 (+X right, +Z forward).`)
    }
  }
}

export function stationSurface(snapshot: Record<string, Record<string, unknown>>, id: string): string | undefined {
  const root = snapshot[id]
  const scripts = root?.['asset-packs::Script']
  if (root?.GltfContainer || !object(scripts) || !Array.isArray(scripts.value) ||
      !scripts.value.some((s: unknown) => object(s) && typeof s.path === 'string' && /^custom\/[^/]+\/scripts\/work-station\.ts$/.test(s.path))) return
  const children = Object.entries(snapshot).filter(([, child]) => object(child.Transform) && String(child.Transform.parent) === id)
  if (children.length !== 1) return
  const [target, child] = children[0]
  const t = child.Transform
  const mesh = object(child.MeshRenderer) && child.MeshRenderer.mesh
  if (!object(t) || !object(t.position) || t.position.x !== 0 || t.position.z !== 0) return
  // an earlier build already landed here, whatever it was named or optimised to
  if (object(child.GltfContainer) && typeof child.GltfContainer.src === 'string' && /^models\/[^/]+\.glb$/.test(child.GltfContainer.src)) return target
  if (object(t.scale) && typeof t.scale.y === 'number' && t.scale.y > 0 && t.position.y === t.scale.y / 2 &&
      object(mesh) && object(mesh.box) && !child.GltfContainer) return target
}

export function workSurface(snapshot: Record<string, Record<string, unknown>>, request: Record<string, unknown>, id?: string) {
  if (!id || request.position || request.rotation || request.scale) return
  const child = snapshot[id]
  const t = child?.Transform
  if (!object(t) || !t.parent || !object(t.position) || t.position.x !== 0 || t.position.z !== 0) return
  const station = snapshot[String(t.parent)]
  const scripts = station?.['asset-packs::Script']
  if (!object(scripts) || !Array.isArray(scripts.value)) return
  const row = scripts.value.find((s: unknown) => object(s) && typeof s.path === 'string' && /^custom\/[^/]+\/scripts\/work-station\.ts$/.test(s.path))
  if (!object(row) || typeof row.layout !== 'string') return
  const params = parseLayout(row.layout)?.params
  const height = params?.itemHeight?.value
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0 ||
      !['counter', 'hold to work'].includes(String(params?.mode?.value))) return
  const parent = station.Transform
  if (!object(parent) || parent.parent || (object(parent.scale) && parent.scale.y !== 1)) return
  if (object(t.rotation) && (t.rotation.x || t.rotation.z)) return
  const clip = params?.workClip?.value
  const workClip = params?.mode?.value === 'hold to work' && typeof clip === 'string' ? clip.trim() : undefined
  const surface = { itemHeight: height, workClip }
  if (child.MeshRenderer && object(t.scale) && typeof t.scale.y === 'number' && t.position.y === t.scale.y / 2) return surface
  if (child.GltfContainer && t.position.y === 0 && object(t.scale) && t.scale.y === 1) return surface
}

export function replacementPose(target: Record<string, unknown>, pose: Record<string, unknown>, bounds?: Bounds) {
  const reset = { scale: { x: 1, y: 1, z: 1 }, ...pose }
  if (!bounds || Object.keys(pose).length) return reset
  // A projecting foot or rim can extend slightly below the authored support plane.
  const trim = Math.min(0.08, bounds.size.y * 0.1)
  if (bounds.min.y > 0.01 || bounds.min.y < -Math.max(0.01, trim)) return reset
  const t = target.Transform
  const mesh = object(target.MeshRenderer) && target.MeshRenderer.mesh
  if (!object(mesh) || !object(mesh.box) || !object(t) || !Number(t.parent) || !object(t.scale) || !object(t.position)) return reset
  const { position, rotation, scale } = t
  if (object(rotation) && (rotation.x || rotation.z)) return reset
  // A box centred half its height above the local floor is replaced by a model authored from its feet.
  if (typeof position.y !== 'number' || typeof scale.y !== 'number' || scale.y <= 0 ||
      Math.abs(position.y - scale.y / 2) > 0.001) return reset
  return { ...reset, position: { ...position, y: 0 } }
}

export function fitNewDisplay(config: unknown, snapshot: Record<string, Record<string, unknown>>, id: string,
  bounds: NonNullable<Bounds>, showcase: boolean) {
  const target = snapshot[id]
  if (!target || target.GltfContainer || target.MeshRenderer) return
  const attached = showcase && Object.values(snapshot).some(child => object(child.Transform) && String(child.Transform.parent) === id)
  return fitDisplay(config, target.Transform, bounds, showcase && !attached)
}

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

export function modelCollisions(value: unknown): Record<string, number> {
  if (value === undefined) return {}
  if (value !== 'none' && value !== 'model') throw new Error('collisions is none (visual only) or model (the model meshes).')
  return { visibleMeshesCollisionMask: value === 'none' ? 0 : 3, invisibleMeshesCollisionMask: value === 'none' ? 0 : 3 }
}

export function hasPlacementScale(transform: unknown): boolean {
  const scale = object(transform) && object(transform.scale) ? transform.scale : {}
  return ['x', 'y', 'z'].some((axis) => scale[axis] !== undefined && scale[axis] !== 1)
}

// An Animator is replaced when there is none, or when it is an earlier build's autoplay (every clip looping at
// normal speed, the first one playing) and the rebuilt model has none of its clips. States a creator set stay.
export function staleAnimator(animator: unknown, clips: string[]): boolean {
  if (animator == null) return true
  if (!object(animator) || !Array.isArray(animator.states) || animator.states.length === 0) return false
  const generated = animator.states.every((s: unknown, i: number) => object(s) && typeof s.clip === 'string' &&
    s.loop === true && (s.speed ?? 1) === 1 && (s.weight ?? 1) === 1 && (s.playing === true) === (i === 0))
  return generated && animator.states.every((s: unknown) => object(s) && typeof s.clip === 'string' && !clips.includes(s.clip))
}
