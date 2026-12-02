// A play-test start or stop restarts the scene, and only once it is over is the scene editable or not. The restart
// pauses the scene before it reloads the editor's copy and clears the pending save, so an edit let in at that moment
// passes for edit mode and is then dropped. The desktop bridge runs the calls of one message together: a scene edit
// waits here for a start or stop already under way.
const changes = new Set<Promise<void>>()

export function playChange<T>(work: () => Promise<T>): Promise<T> {
  const run = work()
  const over = run.then(() => {}, () => {})
  changes.add(over)
  void over.then(() => changes.delete(over))
  return run
}

// Also over when the call is cancelled or past its deadline, so the caller checks its signal before it edits.
export async function playChangeSettled(signal: AbortSignal): Promise<void> {
  let cancel = (): void => {}
  const cancelled = new Promise<void>((resolve) => { cancel = resolve })
  signal.addEventListener('abort', cancel, { once: true })
  try {
    while (changes.size > 0 && !signal.aborted) await Promise.race([Promise.all(changes), cancelled])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
