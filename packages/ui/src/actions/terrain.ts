import { state } from '@scene/state'
import { parcelRects } from '../features/editor/scene-check-space'
import { buildModel } from '../ai/scene'
import { dataLayerListFiles, dataLayerReadFile } from '../engine/datalayer'
import { resolveEntityRef } from '../ai/request-format'
import { setScriptParams } from '../script/params'
import type { TerrainThemeName } from '../three/terrain-themes'
import { CARD_HEADER, TERRAIN_SCRIPT, cardTerrain, freeTerrainName, groundFor, starterPending, terrainScript, type Ground } from './terrain-ground'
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
  const files = await dataLayerListFiles()
  // a new scene's starter ground, or an earlier click, is replaced rather than stacked under a second one
  const existing = resolveEntityRef(state.snapshot, 'Terrain')
  const script = files.includes(TERRAIN_SCRIPT) ? await dataLayerReadFile(TERRAIN_SCRIPT) : ''
  const into = existing !== null && cardTerrain(script, files) ? existing : undefined
  const name = into === undefined ? freeTerrainName(files) : 'Terrain'
  state.saveStatus = `Building the ${theme} terrain…`
  state.assetBusy = true
  try {
    const code = terrainScript(theme, ground.size, 1 + Math.floor(Math.random() * 999))
    const position = { x: ground.corner.x, y: 0, z: ground.corner.z }
    const built = await buildModel({ name, code, position, ...(into === undefined ? {} : { into }) }, new AbortController().signal, undefined, false)
    const sea = seaOf(built.notes)
    if (sea !== null && resolveEntityRef(state.snapshot, 'Sea') === null) await placeSea(sea, ground)
    state.saveStatus = `${into === undefined ? 'Placed' : 'Rebuilt'} ${name}: edit ${String(built.script)} to change it`
  } catch (error) {
    log.warn('terrain build failed', error)
    state.saveStatus = `Could not build the terrain: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    state.assetBusy = false
  }
}

// The Blank template ships the meadow's script but not its model (templates are text in the bundle), so a new
// scene builds it once, the first time it opens.
export async function buildStarterTerrain(): Promise<void> {
  if (!state.frozen || state.assetBusy) return
  const files = await dataLayerListFiles()
  if (!starterPending(files) || resolveEntityRef(state.snapshot, 'Terrain') !== null) return
  if (!(await dataLayerReadFile(TERRAIN_SCRIPT)).startsWith(CARD_HEADER)) return
  const rects = parcelRects(state.snapshot, state.scene?.parcels)
  if (rects === null) return
  const { corner } = groundFor(rects)
  state.saveStatus = 'Building the ground…'
  state.assetBusy = true
  try {
    await buildModel({ name: 'Terrain', script: TERRAIN_SCRIPT, position: { x: corner.x, y: 0, z: corner.z } }, new AbortController().signal, undefined, false)
    state.saveStatus = `Built the ground: pick another theme under Prefabs → Terrain, or edit ${TERRAIN_SCRIPT}`
  } catch (error) {
    log.warn('starter terrain build failed', error)
    state.saveStatus = `Could not build the starter ground: ${error instanceof Error ? error.message : String(error)}`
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
