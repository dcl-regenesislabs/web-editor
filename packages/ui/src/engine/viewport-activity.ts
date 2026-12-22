import { getHost } from './hosted'

let covered = false
let users = 0
function update(): void {
  if (users > 0) getHost()?.setViewportActive?.(true, true)
  else getHost()?.setViewportActive?.(!covered)
}

export function setViewportCovered(value: boolean): void {
  covered = value
  update()
}

export async function withActiveViewport<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  let released = false
  function release(): void {
    if (released) return
    released = true
    users--
    update()
  }
  users++
  signal?.addEventListener('abort', release, { once: true })
  try {
    update()
    return await run()
  } finally {
    signal?.removeEventListener('abort', release)
    release()
  }
}
