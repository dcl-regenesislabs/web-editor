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
