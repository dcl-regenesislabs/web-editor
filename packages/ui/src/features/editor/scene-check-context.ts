// Collecting what the scene checks read: the authored snapshot, the project's
// prefab folders, its script texts and the Game Config component. The impure
// half of the registry — every rule stays a pure function because this module
// does the reading for all of them.
//
// Two rules govern when it runs:
//   * never while the scene is playing. The scene's own code spawns entities
//     then, and instance drift computed over those is a lie.
//   * file reads are cached. Autosave writes the composite constantly, and a
//     round trip per prefab folder per keystroke would be the most expensive
//     thing in the editor. The list of relevant files is the cheap change
//     detector; a TTL catches edits made to a file's contents.
import { isRuntimeEntity, provenanceBaseline, state } from '@scene/state'
import { isReservedEntity } from '@dcl-editor/contract'
import { dataLayerAvailable, dataLayerListFiles, dataLayerReadFile, dataLayerWriteTick } from '../../engine/datalayer'
import { authoredOnly } from '../../prefabs/capture'
import { INERT_COMPONENT, isRecord } from '../../prefabs/format'
import { prefabBodyHeightWarning } from '../../prefabs/body-height'
import { instancesOf, spawnedPrefabIds } from './scene-check-model'
import { prefabFoldersIn, readPrefabFolder } from '../../prefabs/storage'
import { findGameConfig } from '../../gameconfig/generate'
import { log } from '../../log'
import { SPAWNABLES_PATH } from '../../prefabs/codegen'
import { registeredPrefabIds } from '../../prefabs/registry-ids'
import { sceneBudget, storedModelBox, storedModelHeight, type ModelBox, type SceneBudget } from '../../scene-budget'
import { heldModels } from './scene-check-held'
import {
  runSceneChecks,
  sceneFindings,
  setSceneFindings,
  type SceneCheckContext,
  type SceneCheckPrefab,
  type SceneFinding
} from './scene-checks'

const CACHE_TTL_MS = 30_000
const DEBOUNCE_MS = 1_200
// carried copies of the runtime modules are vendored masters, not consumer code
const RUNTIME_DIR = '/runtime/'
const MAX_SCRIPTS = 400
// the rules read every script on the main thread
const MAX_SCRIPT_CHARS = 512 * 1024
const MAX_SCRIPTS_CHARS = 4 * 1024 * 1024

// A script is a script whichever extension it carries: the Announcer ships as
// `.tsx`, and a `.ts`-only listing made every rule blind to it — including the
// one that accuses a scene of never answering a message it does answer.
const SCRIPT_EXT = /\.tsx?$/

export function isCheckedScript(path: string): boolean {
  if (!SCRIPT_EXT.test(path) || path.includes(RUNTIME_DIR)) return false
  return path.startsWith('src/') || path.startsWith('custom/')
}

type SceneJsonRead = Pick<SceneCheckContext, 'thumbnailPath' | 'title' | 'spawnPoints'>

interface ProjectRead extends SceneJsonRead {
  key: string
  prefabs: SceneCheckPrefab[]
  scripts: Record<string, string>
  registeredSpawnables?: ReadonlySet<string>
}

// a spawn point can also name a range of positions, which no rule measures
function spawnPointsIn(value: unknown): NonNullable<SceneCheckContext['spawnPoints']> {
  if (!Array.isArray(value)) return []
  return value.flatMap((point) => {
    const position = isRecord(point) && isRecord(point.position) ? point.position : {}
    const { x, y, z } = position
    return typeof x === 'number' && typeof y === 'number' && typeof z === 'number' ? [{ x, y, z }] : []
  })
}

async function readSceneJson(files: string[]): Promise<SceneJsonRead> {
  try {
    const scene: unknown = JSON.parse(await dataLayerReadFile('scene.json'))
    const display = isRecord(scene) && isRecord(scene.display) ? scene.display : {}
    const path = display.navmapThumbnail
    return {
      thumbnailPath: typeof path === 'string' && files.includes(path) ? path : null,
      title: typeof display.title === 'string' ? display.title : '',
      spawnPoints: spawnPointsIn(isRecord(scene) ? scene.spawnPoints : undefined)
    }
  } catch (e) {
    log.debug('scene checks: scene.json unreadable', e)
    return { thumbnailPath: undefined, title: undefined, spawnPoints: undefined }
  }
}

let cached: ProjectRead | null = null
let cachedAt = 0

async function readProject(): Promise<ProjectRead> {
  const files = await dataLayerListFiles()
  const scriptPaths = files.filter(isCheckedScript).slice(0, MAX_SCRIPTS)
  if (files.includes(SPAWNABLES_PATH) && !scriptPaths.includes(SPAWNABLES_PATH)) scriptPaths.push(SPAWNABLES_PATH)
  // The write tick is part of the key: a `data.json` rewritten in place leaves
  // the file list identical, so without it a raised Max alive stayed invisible
  // for the whole TTL and Play kept refusing with the reason already fixed.
  const key = [...prefabFoldersIn(files), ...scriptPaths, `w${dataLayerWriteTick()}`].join('|')
  if (cached !== null && cached.key === key && Date.now() - cachedAt < CACHE_TTL_MS) return cached

  const prefabs: SceneCheckPrefab[] = []
  for (const folder of prefabFoldersIn(files)) {
    try {
      prefabs.push(await readPrefabFolder(folder))
    } catch (e) {
      log.debug('scene checks: prefab folder unreadable', folder, e)
    }
  }
  const scripts: Record<string, string> = {}
  let read = 0
  for (const path of scriptPaths) {
    try {
      const text = await dataLayerReadFile(path)
      // generated from the prefabs, and what says which of them are registered
      if (path !== SPAWNABLES_PATH) {
        if (text.length > MAX_SCRIPT_CHARS || read + text.length > MAX_SCRIPTS_CHARS) {
          log.debug('scene checks: script too big to check', path)
          continue
        }
        read += text.length
      }
      scripts[path] = text
    } catch (e) {
      log.debug('scene checks: script unreadable', path, e)
    }
  }
  const registeredSpawnables = files.includes(SPAWNABLES_PATH) ? registeredPrefabIds(scripts[SPAWNABLES_PATH]) : new Set<string>()
  cached = { key, prefabs, scripts, registeredSpawnables, ...(await readSceneJson(files)) }
  cachedAt = Date.now()
  return cached
}

export function invalidateSceneCheckCache(): void {
  cached = null
}

// The model files it reads are cached per write, so counting on every check run is cheap. A count that
// fails costs only the budget finding, never the other checks.
async function readBudget(): Promise<SceneBudget | undefined> {
  try {
    return await sceneBudget()
  } catch (e) {
    log.warn('scene checks: budget uncountable', e)
    return undefined
  }
}

export async function collectSceneCheckContext(): Promise<SceneCheckContext | null> {
  if (dataLayerAvailable() !== true) return null
  const { prefabs, scripts, registeredSpawnables, thumbnailPath, title, spawnPoints } = await readProject()
  const budget = await readBudget()
  const baseline = provenanceBaseline()
  const ctx: SceneCheckContext = {
    snapshot: authoredOnly(state.snapshot, (id) => !isReservedEntity(id) && isRuntimeEntity(id, baseline)),
    prefabs,
    scripts,
    registeredSpawnables,
    gameConfig: findGameConfig(state.snapshot)?.value ?? null,
    parcels: state.scene?.parcels,
    thumbnailPath,
    title,
    spawnPoints,
    budget
  }
  return { ...ctx, prefabs: await withBodyHeights(ctx), heldModelBoxes: await heldBoxes(ctx) }
}

// The rules are synchronous, so the GLB measurement happens here, only for prefabs something spawns or
// whose source sits inert in the scene.
async function withBodyHeights(ctx: SceneCheckContext): Promise<SceneCheckPrefab[]> {
  const spawned = spawnedPrefabIds(ctx)
  for (const { entityId, prefab } of instancesOf(ctx)) {
    if (ctx.snapshot[entityId][INERT_COMPONENT] !== undefined) spawned.add(prefab.data.id)
  }
  const checked: SceneCheckPrefab[] = []
  for (const prefab of ctx.prefabs) {
    const detail = spawned.has(prefab.data.id)
      ? await prefabBodyHeightWarning(prefab.folder, prefab.composite, storedModelHeight) : undefined
    checked.push(detail ? { ...prefab, bodyHeightWarning: detail } : prefab)
  }
  return checked
}

// The rules are synchronous, so the files of the models hands hold are measured here; a read is cached per write.
async function heldBoxes(ctx: SceneCheckContext): Promise<Record<string, ModelBox | null>> {
  const out: Record<string, ModelBox | null> = {}
  for (const { src } of heldModels(ctx.snapshot)) {
    if (!(src in out)) out[src] = await storedModelBox(src)
  }
  return out
}

export async function refreshSceneChecks(): Promise<SceneFinding[]> {
  // `frozen` is edit mode: while the scene runs, its own entities are in the
  // snapshot and half these rules would report them as the creator's work
  if (!state.frozen) return sceneFindings()
  try {
    const ctx = await collectSceneCheckContext()
    if (ctx === null) return sceneFindings()
    const findings = runSceneChecks(ctx)
    setSceneFindings(findings)
    return findings
  } catch (e) {
    log.warn('scene checks failed', e)
    return sceneFindings()
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
let running = false
let queued = false

// Trailing debounce with an in-flight guard: a burst of edits produces one run,
// and a run that lands mid-burst schedules exactly one more.
export function scheduleSceneChecks(): void {
  if (running) {
    queued = true
    return
  }
  if (timer !== null) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    running = true
    void refreshSceneChecks().finally(() => {
      running = false
      if (!queued) return
      queued = false
      scheduleSceneChecks()
    })
  }, DEBOUNCE_MS)
}
