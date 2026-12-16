import type { ModelCollisionMode } from '../../../contract/src/model-placement.ts'
import type { CopyTarget, TargetSpec } from './prefab-plan.ts'

export type ModelSpec = TargetSpec & { brief: string; actionClips?: string[]; draft?: string; showcase?: boolean; autoplay?: boolean; triangles?: number; referenceImage?: number; usePreview?: boolean; requiredClips?: string[]; collisions?: ModelCollisionMode; also?: Array<string | CopyTarget> }

function clipParam(prefab: TargetSpec['placePrefab']) {
  if (prefab?.slug === 'builtin:task-point') return 'successClip'
  if (prefab?.slug === 'builtin:work-station') return 'workClip'
}

export function bindActionClips(spec: ModelSpec, prefab: TargetSpec['placePrefab']): ModelSpec {
  const key = clipParam(prefab)
  if (!key) return spec
  const params = prefab?.params
  if (key === 'workClip') {
    const [x, y, z] = prefab?.offset ?? [0, 0, 0]
    const height = typeof params?.itemHeight === 'number' ? params.itemHeight : 1.05
    const contact = [-x, height - y, -z].map(n => Number(n.toFixed(4)))
    const placement = ' Runtime places the changing item at local ' + JSON.stringify(contact) +
      ' m. Keep that spot empty at rest, supported just below. Never bake the item into the fixture.' +
      (params?.mode === 'hold to work' ? ' Aim the tool stroke at that point. Keep the front shallow and open for the worker.' : '')
    spec = { ...spec, brief: spec.brief + placement }
  }
  const actions = key === 'successClip' ? [key, 'readyClip'] : [key]
  const actionClips: string[] = []
  let brief = spec.brief
  for (const action of actions) {
    const value = params?.[action]
    if (value === undefined || value === '') continue
    if (typeof value !== 'string' || !value.trim() || value.length > 64) throw Error('Use an exact ' + action + ' name up to 64 characters.')
    const clip = value.trim()
    if (actionClips.includes(clip)) throw Error('Use distinct names for readyClip and successClip.')
    actionClips.push(clip)
    const name = JSON.stringify(clip)
    if (action === 'workClip') {
      const period = params?.workAnimation === 'chop' ? '0.6 s' : params?.workAnimation === 'stir' ? '1 s' : 'seamless'
      brief += ' While working play ' + name + ' as a ' + period + ' loop, with visible contact and a return to rest.'
    } else if (action === 'readyClip') {
      brief += ' While available loop ' + name + ' from rest and back. Make it recognizable at a distance. Use the same pivot and resting pose across clips.'
    } else {
      brief += ' On success play ' + name + ' once, moving visibly from the authored resting pose to a distinct final pose.'
    }
  }
  if (!actionClips.length) return spec
  const requiredClips = [...new Set([...(spec.requiredClips ?? []), ...actionClips])]
  if (requiredClips.length > 16) throw Error('Include the action clips in the 16 required clips.')
  return { ...spec, actionClips, autoplay: false, requiredClips, brief }
}
