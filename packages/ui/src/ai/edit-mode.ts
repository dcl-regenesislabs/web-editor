import { state } from '@scene/state'
import { playChangeSettled } from './play-change'
import { stopPlay } from './playtest'

export async function takeScene(signal: AbortSignal): Promise<boolean> {
  await playChangeSettled(signal)
  signal.throwIfAborted()
  if (!state.frozen) await stopPlay()
  signal.throwIfAborted()
  return state.frozen
}

export async function needEditMode(signal: AbortSignal): Promise<void> {
  if (await takeScene(signal)) return
  throw new Error('The scene is playing after an automatic stop. Nothing was changed. Retry the edit once.')
}
