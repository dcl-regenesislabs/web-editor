import { object, type SceneLight } from '@dcl-editor/contract'
import { SCRIPT_COMPONENT } from '@scene/allowed-components'
import { componentKey, state } from '@scene/state'
import { uiSetComponentValue } from '../actions/components'
import { engineJson } from './batch-runs'

// SkyboxTime and GlobalLight live on the scene itself, where setComponent does not reach: saved with it, they light the editor's view as well as Play.
/** What lights the scene now, so changing the hour alone keeps its mood. */
export function currentLight(): SceneLight {
  const root = state.snapshot['0'] ?? {}
  const time = object(root.SkyboxTime) ? root.SkyboxTime.fixedTime : undefined
  const light = object(root.GlobalLight) ? root.GlobalLight : {}
  const c = light.ambientColor
  const hex = (n: unknown) => Math.round((typeof n === 'number' ? Math.min(1, Math.max(0, n)) : 1) * 255).toString(16).padStart(2, '0')
  return {
    hour: typeof time === 'number' ? time / 3600 : 12,
    ambient: object(c) ? '#' + hex(c.r) + hex(c.g) + hex(c.b) : '#ffffff',
    brightness: typeof light.ambientBrightness === 'number' ? light.ambientBrightness : 1
  }
}

export async function lightScene({ hour, ambient, brightness }: SceneLight): Promise<SceneLight> {
  const sky = Object.keys(state.snapshot).find((id) => /custom\/sky(_\d+)?\/scripts\/sky\.ts/.test(JSON.stringify(state.snapshot[id][SCRIPT_COMPONENT] ?? '')))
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
