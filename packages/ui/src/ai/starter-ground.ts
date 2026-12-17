import type { Snapshot } from '@scene/state'
import { starterMeadow } from './starter-meadow'
import { terrainScript, TERRAIN_SCRIPT } from '../actions/terrain-ground'
import { dataLayerReadFile } from '../engine/datalayer'
import type { SceneSettingsEditor } from './scene'

export async function fitStarterGround(request: Record<string, unknown>, snapshot: Snapshot, target: string | undefined, signal: AbortSignal, settings?: SceneSettingsEditor) {
  if (!settings || request.into !== 'Terrain' || !target || !starterMeadow(snapshot, target) ||
    (await dataLayerReadFile(TERRAIN_SCRIPT)).replace(/\r\n/g, '\n') !== terrainScript('meadow', [64, 64], 11))
    throw Error('Keep this terrain. Automatic land fitting only applies to the unchanged blank meadow. Choose preserve.')
  signal.throwIfAborted()
  await settings({ fitArea: request.starterGround })
}
