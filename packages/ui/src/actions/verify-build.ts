// After a build lands: run the new bundle once, the way Play would, and report what it printed.
// A bundle that compiles can still throw in main(); without this the assistant called it done.
import { state } from '@scene/state'
import { entityName } from '@scene/custom-components'
import { object } from '@dcl-editor/contract'
import { cmd } from '../engine/cmd'
import { previewServerLogReader } from '../engine/hosted'
import { pauseScene, reloadSnapshot, resetGameView, syncFrozenState } from '@scene/inspector'
import { errorLines, isServerError } from '../features/editor/log-roles'
import { flushServerRestart, noteSceneUpToDate, sceneNeedsReload } from '../features/editor/scene-health'
import { collectSceneCheckContext, invalidateSceneCheckCache } from '../features/editor/scene-check-context'
import { runSceneChecks, type SceneCheckContext, type SceneFinding } from '../features/editor/scene-checks'
import { TITLE_CHECK_ID } from '../features/editor/scene-check-title'
import { flushPendingSave, refreshDerivedScripts } from '../core/autosave'
import { log } from '../log'
import { playback } from './playback'
import { creatorsGameYields, stopPlayAdvice } from './play-owner'

// a reloaded scene spawns, runs main() and is frozen by the editor within this; a heavy one takes longer
const RUN_SETTLE_MS = 2_500
// the reloaded instance is asked for again until then: a scene with many models can take seconds to spawn
const REATTACH_TIMEOUT_MS = 15_000
const REATTACH_POLL_MS = 500
const PAUSE_ATTEMPTS = 5
// the scene server restarts on the build and prints its startup within this
const SERVER_SETTLE_MS = 3_000
const MAX_LINES = 20

export interface BuildFinding {
  title: string
  detail: string
  entity?: string
}

// notRun says why the checks could not run; that blocks nothing. playing marks a scene that ran its own code then,
// which leaves the verdict of the build before standing.
export type BuildCheck = { blockers: BuildFinding[]; warnings: BuildFinding[] } | { notRun: string; playing?: true }

export interface BuildRun {
  // the scene was reloaded on the new bundle; false when nothing changed in it or it could not be
  reloaded: boolean
  // why the new bundle did not run, when it should have
  reason?: string
  // what the running scene's console flagged: the fresh instance's, or the current one's when nothing changed
  errors: string[]
  serverErrors: string[]
  // the scene was playing and was returned to edit mode to load the build, or to check it
  stoppedPlay?: true
  // the scene checks on the project as built: a blocker keeps the build from being clean, a warning never does
  check: BuildCheck
}

type ServiceContext = Pick<SceneCheckContext, 'modelBuilds' | 'written'>

// What the assistant service adds to a build call: its model builds, so the checks wait for stand-ins still being
// replaced, and the files it wrote this turn or since its last clean build, so a script among them that runs nowhere blocks.
function serviceContext(args: Record<string, unknown>): ServiceContext {
  const strings = (values: unknown[]): string[] => values.filter((value): value is string => typeof value === 'string')
  const { modelBuilds, written } = args
  const out: ServiceContext = {}
  if (object(modelBuilds) && typeof modelBuilds.started === 'boolean' && Array.isArray(modelBuilds.building)) {
    out.modelBuilds = { started: modelBuilds.started, building: strings(modelBuilds.building) }
  }
  if (Array.isArray(written)) out.written = strings(written)
  return out
}

async function checkBuilt(service: ServiceContext): Promise<BuildCheck> {
  if (!state.frozen) {
    return { notRun: `The scene is playing, so its own spawns would be checked as the creator's. ${stopPlayAdvice()}, then build again.`, playing: true }
  }
  try {
    // a web write does not move the data layer's write tick, so the cache can still hold a script from before it
    invalidateSceneCheckCache()
    const context = await collectSceneCheckContext()
    if (context === null) return { notRun: 'The project files could not be read.' }
    // the name is the creator's to pick: the assistant renames only when asked
    const findings = runSceneChecks({ ...context, ...service }).filter((f) => f.id !== TITLE_CHECK_ID)
    const lines = (found: SceneFinding[]): BuildFinding[] => found.slice(0, MAX_LINES).map((f) => ({
      title: f.title, detail: f.detail,
      ...(f.entityId === undefined ? {} : { entity: entityName(state.snapshot, f.entityId) ?? f.entityId })
    }))
    return { blockers: lines(findings.filter((f) => f.level !== 'warning')), warnings: lines(findings.filter((f) => f.level === 'warning')) }
  } catch (e) {
    log.warn('scene checks on the build failed', e)
    return { notRun: `The scene checks failed: ${e instanceof Error ? e.message : String(e)}` }
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// An edit still in the autosave's debounce is not in main.composite yet: a build that reads the
// project now compiles the scene without it, and the reload then drops it from the running scene.
export async function saveBeforeBuild(): Promise<void> {
  if (!(await flushPendingSave()).ok) {
    throw new Error('The scene could not be saved, so a build now would leave out the latest edits. Retry the build.')
  }
  await refreshDerivedScripts()
}

// The new instance is another scene to the inspector: pin it again, as Play does. It answers
// "no scene matching" until it has spawned, so ask until it does or the deadline passes.
async function reattach(hash: string): Promise<void> {
  const deadline = Date.now() + REATTACH_TIMEOUT_MS
  for (;;) {
    try {
      await cmd.setScene(hash)
      return
    } catch (e) {
      if (Date.now() + REATTACH_POLL_MS > deadline) throw e
    }
    await sleep(REATTACH_POLL_MS)
  }
}

// freeze_scene can be refused for a moment right after the pin
async function pauseFresh(): Promise<boolean> {
  for (let i = 0; i < PAUSE_ATTEMPTS; i++) {
    if (await pauseScene()) return true
    await sleep(REATTACH_POLL_MS)
  }
  return false
}

/** `stopPlay` returns a playing scene to edit mode, as the assistant's playtest stop does: its playtest and mobile
 *  check leave the scene playing, and a build asked for then is asked for to be run. A game of the creator's that
 *  gives way to the assistant is stopped for the scene checks too, which a playing scene holds back. `args` are the
 *  build call's. */
export async function runFreshBuild(stopPlay?: () => Promise<void>, args: Record<string, unknown> = {}): Promise<BuildRun> {
  const hash = state.scene?.hash
  const serverLogs = previewServerLogReader()
  const serverSince = serverLogs === undefined ? 0 : (serverLogs(0).at(-1)?.seq ?? 0)
  let watchingSince: number | undefined
  let reloaded = false
  let reason: string | undefined
  let stoppedPlay = false
  const fresh = sceneNeedsReload()
  if (hash !== undefined && (fresh || creatorsGameYields()) && !state.frozen && stopPlay !== undefined) {
    await stopPlay().catch((e: unknown) => log.warn('could not stop Play before running the build', e))
    stoppedPlay = state.frozen
    if (fresh && !sceneNeedsReload()) {
      reloaded = stoppedPlay
      if (!stoppedPlay) reason = `The new build is running but the editor could not pause it. ${stopPlayAdvice()} before editing.`
    }
  }
  if (hash !== undefined && sceneNeedsReload() && !state.frozen) {
    reason = `The scene is playing, so the new build was not loaded. ${stopPlayAdvice()}, then build again.`
  } else if (hash !== undefined && sceneNeedsReload()) {
    try {
      await cmd.reload(hash)
      noteSceneUpToDate()
      resetGameView()
      flushServerRestart()
      watchingSince = Date.now()
      await sleep(RUN_SETTLE_MS)
      await reattach(hash)
      // a main() that threw never reached the editor's auto-freeze: back to edit mode either way
      const paused = await pauseFresh()
      await syncFrozenState()
      await reloadSnapshot()
      if (paused) reloaded = true
      else reason = `The new build is running but the editor could not pause it. ${stopPlayAdvice()} before editing.`
    } catch (e) {
      log.warn('could not run the fresh build', e)
      reason = `The scene did not come back within ${Math.round((RUN_SETTLE_MS + REATTACH_TIMEOUT_MS) / 1000)} s of the reload ` +
        `(${e instanceof Error ? e.message : String(e)}). ` +
        `${playback.by === 'assistant' ? 'Run playtest stop to reattach the editor' : 'Ask the creator to choose Reload editor in the settings menu'}, then build again.`
    }
  }
  // the server errors below are the new bundle's only if the server restarted on it
  const restarted = flushServerRestart()
  const check = checkBuilt(serviceContext(args))
  const elapsed = Date.now() - Math.max(restarted, watchingSince ?? 0)
  if (serverLogs !== undefined && elapsed < SERVER_SETTLE_MS) await sleep(SERVER_SETTLE_MS - Math.max(0, elapsed))
  const errors = errorLines(await cmd.sceneLogs(300).catch(() => ''))
  const serverErrors = serverLogs === undefined ? [] : serverLogs(serverSince).filter(isServerError).map((line) => line.msg)
  return { reloaded, ...(reason === undefined ? {} : { reason }), errors: errors.slice(0, 20), serverErrors: serverErrors.slice(0, 20), ...(stoppedPlay ? { stoppedPlay } : {}), check: await check }
}
