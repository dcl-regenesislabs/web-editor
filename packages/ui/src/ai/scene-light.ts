import { object, sceneLight, sceneSky, type SceneLight } from '@dcl-editor/contract'
import { SCRIPT_COMPONENT } from '@scene/allowed-components'
import { componentKey, state } from '@scene/state'
import { uiSetComponentValue } from '../actions/components'
import { engineJson } from './batch-runs'

/** What lights the scene now, so changing the hour alone keeps its mood. */
export function currentLight(): SceneLight {
  const root = state.snapshot['0'] ?? {}
  const time = object(root.SkyboxTime) ? root.SkyboxTime.fixedTime : undefined
  const light = object(root.GlobalLight) ? root.GlobalLight : {}
  const c = light.ambientColor
  const hex = (n: unknown) => {
    const v = typeof n === 'number' ? Math.min(1, Math.max(0, n)) : 1
    const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
    return Math.round(srgb * 255).toString(16).padStart(2, '0')
  }
  return {
    hour: typeof time === 'number' ? time / 3600 : 12,
    ambient: object(c) ? '#' + hex(c.r) + hex(c.g) + hex(c.b) : '#ffffff',
    brightness: typeof light.ambientBrightness === 'number' ? light.ambientBrightness : 1
  }
}

// Bevy's procedural sky decodes sRGB in its shader. Fog and lighting take linear RGB.
function rgb(hex: string, space: 'srgb' | 'linear') {
  const channel = (start: number) => {
    const v = parseInt(hex.slice(start, start + 2), 16) / 255
    if (space === 'srgb') return v
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return { r: channel(1), g: channel(3), b: channel(5) }
}

function gradient(hex: string, space: 'srgb' | 'linear') {
  return { keys: [{ time: 0, color: { ...rgb(hex, space), a: 1 } }] }
}

export async function lightScene(input: Partial<Record<keyof SceneLight | 'sky', unknown>>) {
  const prefab = Object.keys(state.snapshot).find((id) => /custom\/sky(_\d+)?\/scripts\/sky\.ts/.test(JSON.stringify(state.snapshot[id][SCRIPT_COMPONENT] ?? '')))
  if (prefab !== undefined) throw new Error(`The Sky prefab (entity ${prefab}) already lights Play. Change it with setParams, or delete it first.`)
  const light = sceneLight(input, currentLight())
  const sky = input.sky === undefined ? undefined : sceneSky(input.sky)
  async function patch(name: 'SkyboxTime' | 'GlobalLight' | 'Skybox' | 'Sun' | 'EnvironmentFog', fields: Record<string, unknown>) {
    const current = state.snapshot['0']?.[name]
    const value = name !== 'Skybox' && object(current) ? { ...current, ...fields } : fields
    const key = componentKey('0', name)
    await uiSetComponentValue(key, '0', name, await engineJson(key, name, value))
    if (state.editStatus.get(key) !== '✓ set') throw new Error(`The editor could not set ${name} on the scene.`)
  }
  if (input.hour !== undefined) await patch('SkyboxTime', { fixedTime: Math.round((light.hour % 24) * 3600) })
  const fields: Record<string, unknown> = {}
  if (input.ambient !== undefined) fields.ambientColor = rgb(light.ambient, 'linear')
  if (input.brightness !== undefined) fields.ambientBrightness = light.brightness
  if (Object.keys(fields).length) await patch('GlobalLight', fields)
  if (!sky) return light
  const horizon = gradient(sky.horizon, 'srgb')
  const { color: cloudColor, ...clouds } = sky.clouds ?? {}
  await patch('Skybox', {
    skyColors: {
      zenith: gradient(sky.zenith, 'srgb'), horizon,
      ...(sky.rim ? { rim: gradient(sky.rim, 'srgb') } : {}),
      ...(sky.nadir ? { nadir: gradient(sky.nadir, 'srgb') } : {})
    },
    clouds: { ...clouds, color: cloudColor ? gradient(cloudColor, 'srgb') : horizon },
    stars: { brightness: sky.stars * 4.62 }
  })
  await patch('EnvironmentFog', {
    color: gradient(sky.mistColor ?? sky.horizon, 'linear'),
    density: sky.mist * (0.025 + 0.095 * sky.mist)
  })
  if (sky.sun) {
    const { color, ...settings } = sky.sun
    await patch('Sun', color ? { ...settings, color: gradient(color, 'linear') } : settings)
  }
  return { ...light, sky }
}
