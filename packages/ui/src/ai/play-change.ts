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

// Only the assistant's uninterrupted run may be stopped implicitly. A creator who stops
// and starts Play again owns the new run, even during the same assistant turn.
let release: (() => void) | undefined
let stopOwned: (() => Promise<void>) | undefined

export function releaseAssistantPlay(): void {
  release?.()
  release = stopOwned = undefined
}

export function ownAssistantPlay(stop: () => Promise<void>, subscribe: (listener: () => void) => () => void, frozen: () => boolean): void {
  releaseAssistantPlay()
  stopOwned = async () => {
    await stop()
    if (!frozen()) throw new Error('The editor is still playing.')
  }
  release = subscribe(() => {
    if (frozen()) releaseAssistantPlay()
  })
}

export function editTransition() {
  let elapsed: number | undefined
  let failure: Error | undefined
  return {
    async prepare(signal: AbortSignal): Promise<void> {
      await playChangeSettled(signal)
      signal.throwIfAborted()
      if (failure) throw failure
      if (!stopOwned) return
      const stop = stopOwned
      releaseAssistantPlay()
      const start = Date.now()
      try {
        await stop()
      } catch (error) {
        failure = new Error('Could not stop the assistant playtest before editing. ' + String(error))
        throw failure
      } finally {
        elapsed = Date.now() - start
      }
      await playChangeSettled(signal)
      signal.throwIfAborted()
    },
    timing: () => elapsed === undefined ? undefined : { ms: elapsed, ok: !failure }
  }
}
