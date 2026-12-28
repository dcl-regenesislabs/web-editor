import { cmd } from '../cmd'
import { log } from '../log'
import { CMD_ATTEMPT_TIMEOUT_MS, withTimeout } from './writes'
import type { Snapshot } from '../state'

// The editor freezes a scene a moment after it starts (on open, and again after
// Stop reloads it), so the game's code has already run a few frames. A fixed
// game camera (MainCamera on the camera entity) or a frozen avatar
// (InputModifier on the player) written in those frames would then hold for the
// whole edit session: the creator could neither walk nor look around before
// pressing Play. While editing they are taken off in the engine, and Play puts
// back exactly what the game had written, so the game's code (which only
// rewrites them when its own state changes) carries on as if nothing happened.
const PLAYER = '1'
const CAMERA = '2'
export const GAME_VIEW: ReadonlyArray<{ entity: string; name: string }> = [
  { entity: CAMERA, name: 'MainCamera' },
  { entity: PLAYER, name: 'InputModifier' }
]

export interface HeldView { entity: string; name: string; json: string }

/** What the game holds on the player and camera right now, from the scene's own CRDT. */
export function gameViewIn(snapshot: Snapshot): HeldView[] {
  const held: HeldView[] = []
  for (const { entity, name } of GAME_VIEW) {
    const value = snapshot[entity]?.[name]
    if (value === undefined || value === null) continue
    // Restoring Bevy's empty camera after unfreeze can erase the game's first camera.
    if (name === 'MainCamera') {
      if (typeof value !== 'object' || !('virtualCameraEntity' in value) || value.virtualCameraEntity == null) continue
    }
    held.push({ entity, name, json: JSON.stringify(value) })
  }
  return held
}

// What the game last wrote, by component. Kept across pauses rather than read
// again each time: a frozen scene's own CRDT is refreshed only on a tick, and a
// Step (or a Play into a scene already running) ticks our delete into it, after
// which a fresh read would find nothing and lose the game's camera for good.
let held = new Map<string, HeldView>()

/**
 * Take the game's camera and avatar lock off in the engine, remembering them for
 * Play. Safe to call again on a frozen scene: what the game rewrote since (in a
 * Step) replaces what was held, and what it no longer shows is kept.
 */
export async function releaseGameView(): Promise<void> {
  let found: HeldView[]
  try {
    found = gameViewIn(await withTimeout(cmd.crdtSnapshot(), CMD_ATTEMPT_TIMEOUT_MS, 'crdt_snapshot'))
  } catch (e) {
    log.warn('could not read the game camera to release it for editing', e)
    return
  }
  const next = new Map(held)
  for (const view of found) next.set(`${view.entity} ${view.name}`, view)
  held = next
  for (const view of found) {
    try {
      await cmd.deleteComponent(view.entity, view.name)
    } catch (e) {
      log.warn('could not release the game view for editing', view.name, e)
    }
  }
}

/** A reloaded scene is a new instance: what the old one held is not the game's any more. */
export function resetGameView(): void {
  held = new Map()
}

export async function restoreGameView(): Promise<void> {
  const views = [...held.values()]
  held = new Map()
  for (const view of views) {
    try {
      await cmd.setComponent(view.entity, view.name, view.json)
    } catch (e) {
      log.warn('could not give the game its view back on Play', view.name, e)
    }
  }
}
