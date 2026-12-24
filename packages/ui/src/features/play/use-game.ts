import { useEffect, useMemo } from 'react'
import { state } from '@scene/state'
import { useStore } from '../../core/store'
import { consumerStore, ensureConsumersLoaded } from '../../prefabs/consumers'
import { usesGame } from '../../script/uses-game'
import { sceneScriptRows } from '../editor/scene-check-model'

/** Whether a script in the scene uses the `game` module. */
export function useSceneGame(): boolean {
  const scripts = useStore(() => consumerStore.scripts)
  const snapshot = useStore(() => state.snapshot)
  const attached = useMemo(() => sceneScriptRows(snapshot).map((row) => row.path), [snapshot])
  useEffect(() => ensureConsumersLoaded(), [])
  return useMemo(() => usesGame(scripts, attached), [scripts, attached])
}
