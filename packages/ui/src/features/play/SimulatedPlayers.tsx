import { useEffect } from 'react'
import { MAX_SIMULATED_PLAYERS } from '@dcl-editor/contract'
import { forgetSimulatedPlayers, setSimulatedPlayers, simulatedPlayers } from '../../actions/simulated-players'
import { useStore } from '../../core/store'
import { labelTip } from '../../ds'
import { log } from '../../log'
import { entryMode } from '../editor/entry-mode'
import { useSceneGame } from './use-game'

// How many players join the creator's own try of the game and play by themselves. Simple mode only.
export function SimulatedPlayers(): JSX.Element | null {
  const count = useStore(() => simulatedPlayers.count)
  const simple = useStore(entryMode)
  const game = useSceneGame()
  useEffect(() => forgetSimulatedPlayers, [])
  if (!simple || !game) return null
  const change = (next: number): void => {
    setSimulatedPlayers(next).catch((e) => log.warn('simulated players were not set', e))
  }
  return (
    <div className="eui-play-players" role="group" aria-label="Simulated players">
      <button className="eui-play-btn" disabled={count === 0} {...labelTip('One simulated player less')} onClick={() => change(count - 1)}>
        −
      </button>
      <span className="eui-play-players-count" aria-live="polite">
        {count === 0 ? 'Just you' : `You + ${count}`}
      </span>
      <button
        className="eui-play-btn"
        disabled={count >= MAX_SIMULATED_PLAYERS}
        {...labelTip('Add a simulated player, to try the game with more people')}
        onClick={() => change(count + 1)}
      >
        +
      </button>
    </div>
  )
}
