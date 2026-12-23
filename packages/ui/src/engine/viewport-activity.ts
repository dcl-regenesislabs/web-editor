import { log } from '../log'
import { consoleCommand, engineReady } from './console'
import { getHost } from './hosted'

let covered = false
let users = 0

export function syncBackgroundRendering(): void {
  if (!engineReady()) return
  void consoleCommand('/session_graphics', ['run_in_background', String(users > 0)])
    .catch(error => log.warn('Could not update background rendering', error))
}

function updateViewport(): void {
  getHost()?.setViewportActive?.(!covered || users > 0)
}

export function setViewportCovered(value: boolean): void {
  covered = value
  updateViewport()
}

export async function withActiveViewport<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  let released = false
  function release(): void {
    if (released) return
    released = true
    users--
    if (users === 0) {
      syncBackgroundRendering()
      updateViewport()
    }
  }
  users++
  signal?.addEventListener('abort', release, { once: true })
  try {
    if (users === 1) {
      syncBackgroundRendering()
      updateViewport()
    }
    return await run()
  } finally {
    signal?.removeEventListener('abort', release)
    release()
  }
}
