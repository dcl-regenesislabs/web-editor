import { worldToScreenPx } from '@scene/camera/perspective-to-screen'
import { entityName, nameKey } from '@scene/custom-components'
import type { Snapshot } from '@scene/state'
import { withWorldOrigin } from '@scene/world-origin'
import { readPlayCamera, type PlayCamera } from '../engine/play-camera'
import { cmd } from '../engine/cmd'
import { meshKind, sceneSpace, type Vec3 } from '../features/editor/scene-check-space'

// Estimate the avatar's silhouette along this ray. The engine still decides what receives the click.
function playerClearance({ position: eye, player }: PlayCamera, target: Vec3): number {
  if (!player) return Infinity
  const dx = target.x - eye.x, dz = target.z - eye.z
  const px = player.x - eye.x, pz = player.z - eye.z
  const t = (px * dx + pz * dz) / (dx * dx + dz * dz)
  if (!(t > 0 && t < 1) || Math.hypot(px, pz) < 0.5) return Infinity
  const height = eye.y + (target.y - eye.y) * t - player.y
  return height >= 0 && height <= 2 ? Math.hypot(px - dx * t, pz - dz * t) : Infinity
}

export async function aimAtEntity(snapshot: Snapshot, name: string) {
  const key = nameKey(name)
  const matches = Object.keys(snapshot).filter(id => nameKey(entityName(snapshot, id) ?? '') === key)
  if (matches.length !== 1) throw Error(`Found ${matches.length} entities named "${name}". Use a unique target or click x/y from the camera.`)
  const id = matches[0]
  const [live, camera] = await Promise.all([cmd.crdtSnapshot(), readPlayCamera()])
  if (!camera || !(camera.width > 0 && camera.height > 0 && camera.fov > 0 && camera.fov < Math.PI))
    throw Error('Camera projection unavailable. Click x/y from the camera.')
  if (!live[id]?.Transform || !withWorldOrigin(live)['5'])
    throw Error(`No live transform for "${name}". Click x/y from the camera.`)
  const space = sceneSpace(live)
  const origin = space.position('5')
  const { center, axes } = space.box(id)
  const points = [{ x: center.x - origin.x, y: center.y - origin.y, z: center.z - origin.z }]
  if (meshKind(live[id].MeshCollider) === 'box') {
    const [middle] = points
    for (const axis of axes) {
      for (const offset of [-0.3, 0.3]) {
        points.push({ x: middle.x + axis.x * offset, y: middle.y + axis.y * offset, z: middle.z + axis.z * offset })
      }
    }
  }
  let fallback
  let best = -1
  for (const point of points) {
    const pixel = worldToScreenPx(point, camera.position, camera.rotation, camera.fov, camera.width, camera.height)
    if (!pixel.onScreen) continue
    const aim = { entity: name, x: pixel.left / camera.width, y: pixel.top / camera.height }
    const clearance = playerClearance(camera, point)
    if (clearance >= 0.5) return aim
    if (clearance > best) {
      best = clearance
      fallback = aim
    }
  }
  if (fallback) return fallback
  throw Error(`"${name}" projects outside the camera. Change the approach or click a visible part using x/y.`)
}
