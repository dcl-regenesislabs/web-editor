import type { ModelSpec } from './model-builds.ts'
import { object } from '../../../contract/src/assistant.ts'
import type { TargetSpec } from './prefab-plan.ts'

type Station = { root: string; visual: string; prefab: NonNullable<TargetSpec['placePrefab']> }

export function stationArt() {
  const placed = new Map<string, Station>()
  function forget(id: unknown) {
    for (const row of placed.values()) {
      if (row.root === id || row.visual === id || row.prefab.name === id) placed.delete(row.root)
    }
  }
  return {
    clear() { placed.clear() },
    observe(request: Record<string, unknown>, result: Record<string, unknown>) {
      if (request.type === 'deleteEntity' && Array.isArray(result.deleted)) {
        for (const entry of result.deleted) if (object(entry)) forget(entry.id)
      }
      if (request.type === 'setParams' || request.type === 'setComponent' || request.type === 'removeComponent') {
        forget(request.to)
        forget(result.id)
      }
      const { rootId, visualId, problems } = result
      if (request.type !== 'placePrefab' || typeof rootId !== 'string') return
      forget(rootId)
      if (request.slug !== 'builtin:work-station' || typeof visualId !== 'string' ||
          !/^[1-9]\d*$/.test(rootId) || !/^[1-9]\d*$/.test(visualId) ||
          (problems !== undefined && (!Array.isArray(problems) || problems.length)) || request.scale !== undefined) return
      const name = typeof request.name === 'string' ? request.name.trim() : ''
      const params = object(request.params) ? request.params : {}
      placed.set(rootId, { root: rootId, visual: visualId, prefab: { name, slug: request.slug, params } })
    },
    forModel(spec: TargetSpec) {
      if (spec.placePrefab || spec.at || spec.nearSpawn || spec.parent || spec.area) return spec.placePrefab
      const matches = [...placed.values()].filter(row =>
        row.root === spec.into || row.visual === spec.into || row.prefab.name === spec.into)
      return matches.length === 1 ? matches[0].prefab : undefined
    }
  }
}

function clipParam(prefab: TargetSpec['placePrefab']) {
  if (prefab?.slug === 'builtin:task-point') return 'successClip'
  if (prefab?.slug === 'builtin:work-station') return 'workClip'
}

export function bindActionClip(spec: ModelSpec, prefab: TargetSpec['placePrefab']): ModelSpec {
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
  const value = params?.[key]
  if (value === undefined || value === '') return spec
  if (typeof value !== 'string' || !value.trim() || value.length > 64) throw Error('Use an exact ' + key + ' name up to 64 characters.')
  const clip = value.trim()
  const requiredClips = [...new Set([...(spec.requiredClips ?? []), clip])]
  if (requiredClips.length > 16) throw Error('Include ' + key + ' in the 16 required clips.')
  const period = params?.workAnimation === 'chop' ? '0.6 s' : params?.workAnimation === 'stir' ? '1 s' : 'seamless'
  const motion = key === 'workClip'
    ? ' While working play ' + JSON.stringify(clip) + ' as a ' + period + ' loop, with visible contact and a return to rest.'
    : ' On success play ' + JSON.stringify(clip) + ' once, moving visibly from the authored resting pose to a distinct final pose.'
  return { ...spec, actionClip: clip, autoplay: false, requiredClips, brief: spec.brief + motion }
}
