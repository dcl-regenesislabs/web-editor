import type { SceneLight } from '@dcl-editor/contract'
import { SCRIPT_COMPONENT } from '@scene/allowed-components'
import { componentKey, state } from '@scene/state'
import { uiSetComponentValue } from '../actions/components'
import { engineJson } from './batch-runs'

// SkyboxTime and GlobalLight live on the scene itself, where setComponent does not reach: saved with it, they light the editor's view as well as Play.
export async function lightScene({ hour, ambient, brightness }: SceneLight): Promise<SceneLight> {
  const sky = Object.keys(state.snapshot).find((id) => JSON.stringify(state.snapshot[id][SCRIPT_COMPONENT] ?? '').includes('/sky.ts'))
  if (sky !== undefined) throw new Error(`The Sky prefab (entity ${sky}) already lights Play. Change it with setParams, or delete it first.`)
  const n = parseInt(ambient.slice(1), 16)
  const values = {
    SkyboxTime: { fixedTime: Math.round((hour % 24) * 3600) },
    GlobalLight: { ambientColor: { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }, ambientBrightness: brightness }
  }
  for (const [name, value] of Object.entries(values)) {
    const key = componentKey('0', name)
    await uiSetComponentValue(key, '0', name, await engineJson(key, name, value))
    if (state.editStatus.get(key) !== '✓ set') throw new Error('The editor could not light the scene.')
  }
  return { hour, ambient, brightness }
}
