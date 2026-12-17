import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { MAX_MODEL_COPIES } from '../../../contract/src/model-placement.ts'
import type { RecordedDesign } from './game-plan.ts'
import type { CopyTarget } from './prefab-plan.ts'
import { type BrowserCall, ToolRefused } from './types.ts'

export function occupiedTargets(models: Record<string, unknown>[]) {
  const rows = models.flatMap(model => [model, ...(Array.isArray(model.also) ? model.also.filter(object) : [])])
  const slugs = new Set(rows.flatMap(row => [row.into, row.rootName, object(row.placePrefab) && row.placePrefab.name])
    .filter((name): name is string => typeof name === 'string').map(modelSlug))
  return { rows, slugs }
}

export async function placeWeather(plan: unknown, design: RecordedDesign, call: BrowserCall, signal?: AbortSignal) {
  if (!design.groundBuilt || !object(plan)) return ''
  const weather = design.moments?.filter(m => m.kind === 'weather' && m.particles) ?? []
  const effect = weather[0]?.particles
  if (!effect || weather.some(m => m.particles !== effect)) return ''
  if (Array.isArray(plan.models) && plan.models.some(m => object(m) && object(m.placePrefab) &&
    m.placePrefab.slug === 'builtin:ambient-particles' && object(m.placePrefab.params) && m.placePrefab.params.effect === effect)) return ''
  const storm = weather.some(m => m.storm)
  const request = {
    type: 'placePrefab', slug: 'builtin:ambient-particles', name: 'Traveling ' + effect,
    position: { x: 0, y: 8, z: 0 },
    params: { effect, followPlayer: true, spread: 20, ...(storm ? { storm } : {}), density: storm ? (effect === 'snow' ? 3 : 2) : 1,
      drift: storm ? (effect === 'snow' ? 0.35 : 3) : 0.055 }
  }
  design.text += '\nThe editor handles visible ' + effect + ' with Ambient Particles. Do not draw precipitation in scripts. Implement the gameplay and feedback it drives.'
  try {
    const result: unknown = JSON.parse(await call('scene_request', { request, label: 'Adding traveling ' + effect }, signal))
    if (object(result) && typeof result.rootId === 'string' &&
      (result.problems === undefined || (Array.isArray(result.problems) && !result.problems.length)))
      return '\nPlaced ' + request.name + ' (entity ' + result.rootId + ') with Ambient Particles. Keep one weather prefab. Check visibility in Play.' +
        (storm ? ' Mist moves with the wind. For a cold night storm set Sky hour:21.5, ambient:"#b1cee8", brightness:1.12. Respect requested time and existing lighting controls.' : '')
  } catch (error) {
    if (signal?.aborted || error instanceof ToolRefused) throw error
  }
  return '\nCould not confirm ' + request.name + '. Inspect the emitter and repair just the weather if needed. Keep the terrain.'
}

export function trailMarkers(plan: unknown, models: unknown[], notes: unknown[]) {
  if (!object(plan) || !object(plan.world) || plan.world.ground !== 'journey' || typeof plan.world.trailMarker !== 'string') return
  const name = plan.world.trailMarker
  const marker = models.find(m => object(m) && m.into === name)
  if (!object(marker) || marker.setSize || marker.placePrefab || marker.parent || (marker.collisions && marker.collisions !== 'none')) return
  const { rows, slugs } = occupiedTargets(models.filter(object))
  const also = Array.isArray(marker.also) ? marker.also : []
  const room = Math.min(MAX_MODEL_COPIES - also.length, 200 - rows.length)
  let index = 0
  const copies: CopyTarget[] = []
  for (const line of notes) {
    if (typeof line !== 'string' || !line.startsWith('MarkerSites ')) continue
    let sites: unknown
    try { sites = JSON.parse(line.slice('MarkerSites '.length)) } catch { continue }
    if (!Array.isArray(sites)) continue
    for (const at of sites) {
      if (copies.length >= room) break
      if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) continue
      let into: string
      do { into = 'Trail beacon ' + ++index } while (slugs.has(modelSlug(into)))
      copies.push({ into, at, collisions: 'none' })
    }
  }
  if (!copies.length) return
  return { count: copies.length, models: models.map(m => m === marker ? { ...marker, also: [...also, ...copies] } : m) }
}
