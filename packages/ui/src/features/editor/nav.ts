import { useSyncExternalStore } from 'react'
import { getHost, hostedRoute } from '../../engine/hosted'
import { flushPendingSave } from '../../core/autosave'
import { endSession, reattachScene } from '../../boot/boot'

// Leaving waits for the last save and its uploads, which can take seconds: the button says so,
// and a second press does not leave twice.
let leaving = false
const listeners = new Set<() => void>()

function setLeaving(value: boolean): void {
  leaving = value
  for (const listener of listeners) listener()
}

export function useLeaving(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => leaving
  )
}

// Leave the current scene for the host's Create page. The shell closes the
// project once the last save is written.
export function backToProjects(): void {
  const host = getHost()
  if (leaving || host === null) return
  setLeaving(true)
  // no page to navigate away from: the debounced save would outlive the project
  void flushPendingSave()
    .then(() => window.editorShell?.closeProject?.())
    .finally(() => {
      endSession()
      hostedRoute.project = null
      host.setMode('off')
      if (host.openCreatePage !== undefined) host.openCreatePage()
      else host.exit()
      setLeaving(false)
    })
}

export const BACK_LABEL = 'Back to scenes'

// A page reload would restart the engine and the host's whole session.
export function reloadEditor(): void {
  void reattachScene()
}
