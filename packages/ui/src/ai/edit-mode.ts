import { state } from '@scene/state'
import { playback } from '../actions/playback'
import { entryMode } from '../features/editor/entry-mode'
import { playChangeSettled } from './play-change'
import { stopPlay } from './playtest'

// Whether the scene can be edited. In Simple mode it stops a game the creator started: the play bar told them it
// would (PlayStop.tsx), and the hosted assistant has no playtest tool to stop it with.
export async function takeScene(signal: AbortSignal): Promise<boolean> {
  await playChangeSettled(signal)
  signal.throwIfAborted()
  if (entryMode() && !state.frozen && playback.by === 'creator') await stopPlay()
  signal.throwIfAborted()
  return state.frozen
}

// Edits made while it runs would be the running instance's only, gone on Stop. The calls of one message are not
// sure to run in the order written, so a stop sent beside the edit may not have run yet: the refusal says so.
export async function needEditMode(signal: AbortSignal): Promise<void> {
  if (!(await takeScene(signal))) {
    throw new Error('The scene is playing. Run playtest stop in a message of its own, wait for its answer, then make this change again: ' +
      'a stop sent in the same message as the change can run after it.')
  }
}
