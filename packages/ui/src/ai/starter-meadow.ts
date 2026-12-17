import { isReservedEntity, object } from '@dcl-editor/contract'
import type { Snapshot } from '@scene/state'

export function starterMeadow(snapshot: Snapshot, id: string) {
  if (Object.keys(snapshot).some(key => key !== id && !isReservedEntity(key))) return false
  const bag = snapshot[id]
  const pose = bag?.Transform
  if (!object(bag?.GltfContainer) || bag.GltfContainer.src !== 'models/terrain-f2bddd39.glb' || !object(pose) || pose.parent) return false
  const { position, rotation, scale } = pose
  return (!position || (object(position) && !position.x && !position.y && !position.z)) &&
    (!rotation || (object(rotation) && !rotation.x && !rotation.y && !rotation.z && rotation.w === 1)) &&
    (!scale || (object(scale) && scale.x === 1 && scale.y === 1 && scale.z === 1))
}
