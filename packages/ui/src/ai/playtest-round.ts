import { state } from '@scene/state'
import { playbackGeneration, uiPlay } from '../actions/playback'

let round: { hash: string; generation: number; acted: boolean } | undefined

function currentRound() {
  return round && round.hash === state.scene?.hash && round.generation === playbackGeneration() ? round : undefined
}

// Client reloads freeze the scene, so capture who was playing before changing platforms.
export function beginRound() {
  const previous = currentRound()
  const hash = state.scene?.hash
  const generation = playbackGeneration()
  const ownsRound = state.frozen || previous !== undefined
  return async () => {
    await uiPlay()
    round = ownsRound && hash && hash === state.scene?.hash && playbackGeneration() === generation + 1
      ? { hash, generation: generation + 1, acted: previous?.acted ?? false }
      : undefined
  }
}

export function markInput(): void {
  const active = currentRound()
  if (active) active.acted = true
}

export function endRound(): boolean {
  const restart = currentRound()?.acted === true && !state.frozen
  round = undefined
  return restart
}
