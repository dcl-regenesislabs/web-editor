// Viewport display toggles. These live scene-side (it owns the drag math and the
// debug draw), so each one travels over the bus or a console command rather than
// being read off the page's own copy of state.
import { state } from '@scene/state'
import { sendToScene } from '../engine/bus'
import { launchParam } from '../boot/launch-params'
import { chrome, setRightOpen } from '../core/chrome'
import { uiSetTool } from './selection'
import { advancedOffered, showAdvanced } from '../features/editor/entry-mode'

// Draw scene.json's spawn points in the viewport. Nothing authors them in this
// editor yet, so a scene made here has none to show — it earns its keep on
// imported projects, where walling off the spawn point is easy to do by accident.
export const uiToggleSpawnAreas = (): void => {
  state.showSpawnAreas = !state.showSpawnAreas
  void sendToScene({ type: 'set-flags', showSpawnAreas: state.showSpawnAreas })
  // scene.json without spawnPoints is the common case — the overlay then has
  // nothing to draw, which used to read as the toggle being broken
  if (state.showSpawnAreas && !hasAuthoredSpawnPoints()) {
    state.saveStatus = 'no spawn points in scene.json — the ghost figure marks the default spot. Add your own in Scene settings'
  }
}

function hasAuthoredSpawnPoints(): boolean {
  try {
    const parsed: unknown = JSON.parse(launchParam('spawnPoints') ?? '[]')
    return Array.isArray(parsed) && parsed.length > 0
  } catch {
    return false
  }
}

// Snap gizmo drags to the grid. The scene owns the drag math, so the flag has to
// travel over the bus — the page's own copy of state is a separate module
// instance. Holding Shift while dragging inverts whatever this is set to.
export const uiToggleSnap = (): void => {
  state.snap = !state.snap
  void sendToScene({ type: 'set-flags', snap: state.snap })
}

// The handles and markers for placing by hand, off in Simple mode. Selecting works without them.
export const uiShowGizmos = (on: boolean): void => {
  state.showGizmos = on
  void sendToScene({ type: 'set-flags', showGizmos: on })
}

// Inspect a playing scene: the editor and the gizmo come back over the game so
// values can be tuned live (they revert on Stop) and copied.
export const uiSetPlayInspect = (on: boolean): void => {
  if (state.playInspect === on || (on && !advancedOffered())) return
  state.playInspect = on
  void sendToScene({ type: 'set-flags', playInspect: on })
  if (!on) return
  showAdvanced()
  if (!chrome.rightOpen) setRightOpen(true)
  if (state.activeAction === 'select') uiSetTool(state.lastTool)
}

// The assistant's view borrows the creator's camera: hold keeps their pose, release puts it back.
export const uiHoldCamera = (): Promise<void> => sendToScene({ type: 'camera-hold' })
export const uiReleaseCamera = (): Promise<void> => sendToScene({ type: 'camera-release' })
export const uiPoseCamera = (position: { x: number; y: number; z: number }, lookAt: { x: number; y: number; z: number } | null): Promise<void> =>
  sendToScene({ type: 'camera-pose', position, ...(lookAt === null ? {} : { lookAt }) })
