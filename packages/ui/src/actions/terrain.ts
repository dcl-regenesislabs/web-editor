import { state } from '@scene/state'
import { parcelRects } from '../features/editor/scene-check-space'
import { buildModel } from '../ai/scene'
import { dataLayerListFiles, dataLayerReadFile, dataLayerRemoveFile } from '../engine/datalayer'
import { resolveEntityRef } from '../ai/request-format'
import { setScriptParams } from '../script/params'
import type { TerrainThemeName } from '../three/terrain-themes'
import { STARTER_SCRIPT, TERRAIN_NAME, TERRAIN_SCRIPT, TERRAIN_SEA, cardTerrain, cardTerrainModel, freeTerrainName, groundFor, terrainScript, type Ground } from './terrain-ground'
import { log } from '../log'
import { uiPlaceLibraryPrefab } from './prefabs'
import { uiDeleteEntityRecursive } from './entities'

const SEA_REF = 'builtin:sea'

export const uiPlaceTerrain = (theme: TerrainThemeName): Promise<void> => oneAtATime(async () => {
  if (!state.frozen) {
    state.saveStatus = 'Stop the game before adding terrain'
    return
  }
  const ground = sceneGround()
  if (ground === null) {
    state.saveStatus = 'The scene is still loading; add the terrain once it shows'
    return
  }
  const messages = { building: `Building the ${theme} terrain…`, failed: 'Could not build the terrain', logAs: 'terrain build failed' }
  await whileBuilding(messages, async () => {
    const files = await dataLayerListFiles()
    // a new scene's starter ground, or an earlier click, is rebuilt rather than stacked under a second one
    const existing = resolveEntityRef(state.snapshot, TERRAIN_NAME)
    const script = files.includes(TERRAIN_SCRIPT) ? await dataLayerReadFile(TERRAIN_SCRIPT) : ''
    const into = existing !== null && cardTerrainModel(state.snapshot[existing]?.GltfContainer) && cardTerrain(script, files) ? existing : undefined
    const name = into === undefined ? freeTerrainName(files) : TERRAIN_NAME
    const code = terrainScript(theme, ground.size, 1 + Math.floor(Math.random() * 999))
    const built = await buildGround({ name, code, ...(into === undefined ? {} : { into }) }, ground)
    await syncSea(seaOf(built.notes), ground)
    return `${into === undefined ? 'Placed' : 'Rebuilt'} ${name}: edit ${String(built.script)} to change it`
  })
})

// The Blank template ships the meadow's script but not its model (templates are text in the bundle), so a new
// scene builds it once, the first time it opens in edit mode.
export const buildStarterTerrain = (): Promise<void> => oneAtATime(async () => {
  if (!state.frozen) return
  const files = await dataLayerListFiles()
  if (!files.includes(STARTER_SCRIPT)) return
  const ground = sceneGround()
  if (ground === null) return
  const messages = { building: 'Building the ground…', failed: 'Could not build the starter ground', logAs: 'starter terrain build failed' }
  await whileBuilding(messages, async () => {
    try {
      if (resolveEntityRef(state.snapshot, TERRAIN_NAME) !== null) return ''
      await buildGround({ name: TERRAIN_NAME, code: await dataLayerReadFile(STARTER_SCRIPT) }, ground)
      return `Built the ground: pick another theme under Prefabs → Terrain, or edit ${TERRAIN_SCRIPT}`
    } finally {
      // once only, built or not: a failure is not retried on every open
      await dataLayerRemoveFile(STARTER_SCRIPT)
    }
  })
})

// placing the Sea clears assetBusy on its way out, so the lock against a second build is this flag, not that one
let building = false
async function oneAtATime(run: () => Promise<void>): Promise<void> {
  if (building) return
  building = true
  try {
    await run()
  } finally {
    building = false
  }
}

function sceneGround(): Ground | null {
  const rects = parcelRects(state.snapshot, state.scene?.parcels)
  return rects === null ? null : groundFor(rects)
}

/** Holds the asset lock and the status line while a build runs; the build returns its success status. */
async function whileBuilding(messages: { building: string; failed: string; logAs: string }, build: () => Promise<string>): Promise<void> {
  state.saveStatus = messages.building
  state.assetBusy = true
  try {
    state.saveStatus = await build()
  } catch (error) {
    log.warn(messages.logAs, error)
    state.saveStatus = `${messages.failed}: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    state.assetBusy = false
  }
}

function buildGround(request: Record<string, unknown>, ground: Ground): Promise<Record<string, unknown>> {
  const position = { x: ground.corner.x, y: 0, z: ground.corner.z }
  return buildModel({ ...request, position }, new AbortController().signal, undefined, false)
}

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

/** The card's own Sea follows its terrain: rebuilt over new water, removed when the new terrain has none. */
async function syncSea(sea: { level: number; depth: number } | null, ground: Ground): Promise<void> {
  const previous = resolveEntityRef(state.snapshot, TERRAIN_SEA)
  if (previous !== null) await uiDeleteEntityRecursive(previous)
  if (sea === null) return
  const [width, length] = ground.size
  const rootId = await uiPlaceLibraryPrefab(SEA_REF, 'prefabs_panel', {
    name: TERRAIN_SEA,
    position: { x: ground.corner.x + width / 2, y: sea.level, z: ground.corner.z + length / 2 },
    problems: []
  })
  state.assetBusy = true
  if (rootId === null) return
  // never deeper than the water, or the darkest layer sits under the seabed and the sea reads pale
  await setScriptParams(rootId, { width, length, depth: Math.max(0.5, sea.depth - 0.1) }, [], [])
}
