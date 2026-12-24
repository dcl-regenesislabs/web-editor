// Players who play by themselves while a creator tries their game (runtime-modules/simulatedPlayers.ts).
// The editor only says how many: the played scene asks its Multiplayer Server for them, and stops asking
// when it is reloaded or frozen, so they leave with Play.
import { MAX_SIMULATED_PLAYERS } from '@dcl-editor/contract'
import { writeCustomComponent } from '@scene/inspector'
import { reactive } from '../core/store'

const COMPONENT = 'editor::SimulatedPlayers'

export const simulatedPlayers = reactive<{ count: number }>({ count: 0 })

export async function setSimulatedPlayers(count: number): Promise<void> {
  const before = simulatedPlayers.count
  simulatedPlayers.count = Math.min(MAX_SIMULATED_PLAYERS, Math.max(0, Math.round(count)))
  try {
    await writeCustomComponent('0', COMPONENT, { count: simulatedPlayers.count })
  } catch (e) {
    simulatedPlayers.count = before
    throw e
  }
}

/** A new or stopped scene has none, whatever the last one had. */
export function forgetSimulatedPlayers(): void {
  simulatedPlayers.count = 0
}
