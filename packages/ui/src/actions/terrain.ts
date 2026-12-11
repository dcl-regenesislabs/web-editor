import { state } from '@scene/state'
import { parcelRects } from '../features/editor/scene-check-space'
import { buildModel } from '../ai/scene'
import { dataLayerListFiles } from '../engine/datalayer'
import { setScriptParams } from '../script/params'
import type { TerrainThemeName } from '../three/terrain-themes'
import { freeTerrainName, groundFor, terrainScript, type Ground } from './terrain-ground'
import { log } from '../log'
import { uiPlaceLibraryPrefab } from './prefabs'

const SEA_REF = 'builtin:sea'

function seaOf(notes: unknown): { level: number; depth: number } | null {
  if (!Array.isArray(notes)) return null
  for (const note of notes) {
    try {
      const sea: unknown = JSON.parse(String(note))
      if (typeof sea === 'object' && sea !== null && 'level' in sea && 'depth' in sea && typeof sea.level === 'number' && typeof sea.depth === 'number') {
        return { level: sea.level, depth: sea.depth }
      }
    } catch {
      // a note that is not the sea's
    }
  }
  return null
}

export const uiPlaceTerrain = async (theme: TerrainThemeName): Promise<void> => {
  if (!state.frozen) {
    state.saveStatus = 'Stop the game before adding terrain'
    return
  }
  const rects = parcelRects(state.snapshot, state.scene?.parcels)
  if (rects === null) {
    state.saveStatus = 'The scene is still loading; add the terrain once it shows'
    return
  }
  const ground = groundFor(rects)
  const name = freeTerrainName(await dataLayerListFiles())
  state.saveStatus = `Building the ${theme} terrain…`
  state.assetBusy = true
  try {
    const code = terrainScript(theme, ground.size, 1 + Math.floor(Math.random() * 999))
    const built = await buildModel({ name, code, position: { x: ground.corner.x, y: 0, z: ground.corner.z } }, new AbortController().signal, undefined, false)
    const sea = seaOf(built.notes)
    if (sea !== null) await placeSea(sea, ground)
    state.saveStatus = `Placed ${name}: edit ${String(built.script)} to change it`
  } catch (error) {
    log.warn('terrain build failed', error)
    state.saveStatus = `Could not build the terrain: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    state.assetBusy = false
  }
}

async function placeSea(sea: { level: number; depth: number }, ground: Ground): Promise<void> {
  const [width, length] = ground.size
  const rootId = await uiPlaceLibraryPrefab(SEA_REF, 'prefabs_panel', {
    name: 'Sea',
    position: { x: ground.corner.x + width / 2, y: sea.level, z: ground.corner.z + length / 2 },
    problems: []
  })
  if (rootId === null) return
  // never deeper than the water, or the darkest layer sits under the seabed and the sea reads pale
  await setScriptParams(rootId, { width, length, depth: Math.max(0.5, sea.depth - 0.1) }, [], [])
}
