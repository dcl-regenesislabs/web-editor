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

export async function playChangeSettled(): Promise<void> {
  while (changes.size > 0) await Promise.all(changes)
}
