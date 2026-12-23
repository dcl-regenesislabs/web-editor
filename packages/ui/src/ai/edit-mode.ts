import { state } from '@scene/state'
import { playback } from '../actions/playback'
import { creatorsGameYields, stopPlayAdvice } from '../actions/play-owner'
import { playChangeSettled } from './play-change'
import { stopPlay } from './playtest'

// Whether the scene can be edited, once a game of the creator's that may be stopped is.
export async function takeScene(signal: AbortSignal): Promise<boolean> {
  await playChangeSettled(signal)
  signal.throwIfAborted()
  if (!state.frozen && creatorsGameYields()) await stopPlay()
  signal.throwIfAborted()
  return state.frozen
}

// Edits made while it runs would be the running instance's only, gone on Stop. The calls of one message are not
// sure to run in the order written, so a stop sent beside the edit may not have run yet: the refusal says so.
export async function needEditMode(signal: AbortSignal): Promise<void> {
  if (await takeScene(signal)) return
  if (creatorsGameYields()) {
    throw new Error('The creator\'s game was stopped for this change, but the scene would not pause, so nothing was changed. ' +
      'Ask them to press Edit at the top right, then make this change again.')
  }
  if (playback.by !== 'assistant') {
    throw new Error('The scene is playing and has to be in edit mode for this, so nothing was changed. ' +
      `${stopPlayAdvice()}, then make this change again.`)
  }
  throw new Error('The scene is playing. Run playtest stop in a message of its own, wait for its answer, then make this change again: ' +
    'a stop sent in the same message as the change can run after it.')
}
