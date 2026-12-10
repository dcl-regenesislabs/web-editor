import { cmd } from '../cmd'
import { log } from '../log'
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
    held.push({ entity, name, json: JSON.stringify(value) })
  }
  return held
}

let held: HeldView[] = []

export async function releaseGameView(): Promise<void> {
  let found: HeldView[]
  try {
    found = gameViewIn(await cmd.crdtSnapshot())
  } catch (e) {
    log.warn('could not read the game camera to release it for editing', e)
    return
  }
  // A frozen scene never ticks our deletes into its own CRDT, so a second pause
  // reads the same values again; after Stop's reload it reads the new instance's.
  held = found
  for (const view of found) {
    try {
      await cmd.deleteComponent(view.entity, view.name)
    } catch (e) {
      log.warn('could not release the game view for editing', view.name, e)
    }
  }
}

export async function restoreGameView(): Promise<void> {
  const views = held
  held = []
  for (const view of views) {
    try {
      await cmd.setComponent(view.entity, view.name, view.json)
    } catch (e) {
      log.warn('could not give the game its view back on Play', view.name, e)
    }
  }
}
