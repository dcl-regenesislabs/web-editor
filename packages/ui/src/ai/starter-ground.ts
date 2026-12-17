import { object } from '@dcl-editor/contract'
import { terrainScript, TERRAIN_SCRIPT } from '../actions/terrain-ground'
import { dataLayerReadFile } from '../engine/datalayer'
import type { SceneSettingsEditor } from './scene'

function unchanged(pose: unknown) {
  if (!object(pose) || pose.parent) return false
  const { position, rotation, scale } = pose
  return (!position || (object(position) && !position.x && !position.y && !position.z)) &&
    (!rotation || (object(rotation) && !rotation.x && !rotation.y && !rotation.z && rotation.w === 1)) &&
    (!scale || (object(scale) && scale.x === 1 && scale.y === 1 && scale.z === 1))
}

export async function fitStarterGround(request: Record<string, unknown>, target: unknown, signal: AbortSignal, settings?: SceneSettingsEditor) {
  if (!settings || request.into !== 'Terrain' || !object(target) || !object(target.GltfContainer) ||
    target.GltfContainer.src !== 'models/terrain-f2bddd39.glb' || !unchanged(target.Transform) ||
    (await dataLayerReadFile(TERRAIN_SCRIPT)).replace(/\r\n/g, '\n') !== terrainScript('meadow', [64, 64], 11))
    throw Error('Keep this terrain. Automatic land fitting only applies to the unchanged blank meadow. Choose preserve.')
  signal.throwIfAborted()
  await settings({ fitArea: request.starterGround })
}
