import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { MAX_MODEL_COPIES } from '../../../contract/src/model-placement.ts'
import { hasTrails, type RecordedDesign } from './game-plan.ts'
import type { CopyTarget } from './prefab-plan.ts'
import { type BrowserCall, ToolRefused } from './types.ts'

export function occupiedTargets(models: Record<string, unknown>[]) {
  const rows = models.flatMap(model => [model, ...(Array.isArray(model.also) ? model.also.filter(object) : [])])
  const slugs = new Set(rows.flatMap(row => [row.into, row.rootName, object(row.placePrefab) && row.placePrefab.name])
    .filter((name): name is string => typeof name === 'string').map(modelSlug))
  return { rows, slugs }
}

async function placeEffect(request: Record<string, unknown>, label: string, call: BrowserCall, signal?: AbortSignal) {
  try {
    const result: unknown = JSON.parse(await call('scene_request', { request, label }, signal))
    if (object(result) && typeof result.rootId === 'string' &&
      (result.problems === undefined || (Array.isArray(result.problems) && !result.problems.length))) return result.rootId
  } catch (error) {
    if (signal?.aborted || error instanceof ToolRefused) throw error
  }
  return null
}

export function floodSurface(plan: unknown, design: RecordedDesign) {
  if (!object(plan) || !object(plan.world) || plan.world.ground !== 'journey' || plan.world.flooded !== true ||
      !design.footprint || !design.origins?.length) return
  const lowest = Math.min(...design.origins.map(area => area.height))
  if (lowest < 1.5) throw Error('For shallow flooded ground raise every clearing to at least 1.5 m. Keep the trails dry.')
  if (plan.world.edge === 'drop') throw Error('Use rim or open edges to hold shallow water between trails.')
  const { width, depth } = design.footprint
  return {
    type: 'placePrefab', slug: 'builtin:sea', name: 'Floodwater',
    position: { x: width / 2, y: lowest - 0.5, z: depth / 2 },
    params: { width, length: depth, depth: 0.8, color: '#298f99', layers: 4, flow: 0.65, swim: false }
  }
}

export async function placeFlood(plan: unknown, design: RecordedDesign, call: BrowserCall, signal?: AbortSignal) {
  if (!design.groundBuilt) return ''
  const request = floodSurface(plan, design)
  if (!request || !object(plan)) return ''
  const water = 'Shallow water at y=' + request.position.y + ' m between dry paths. Keep spawn and interaction points on land.'
  design.place += '\n' + water
  design.text += '\n' + water
  if (Array.isArray(plan.models) && plan.models.some(m => object(m) && object(m.placePrefab) &&
    (m.placePrefab.slug === 'builtin:sea' || m.placePrefab.slug === 'sea')))
    return '\nUsing the planned Sea. Check it covers the floodplain at y=' + request.position.y + ' m.'
  const id = await placeEffect(request, 'Filling the shallows', call, signal)
  if (id) return '\nPlaced Floodwater (entity ' + id + '). Check for moving water beside the trail in Play. Keep a single Sea.'
  return '\nWater unconfirmed. Inspect Floodwater and repair only the Sea if needed: ' + JSON.stringify(request)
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
  const id = await placeEffect(request, 'Adding traveling ' + effect, call, signal)
  if (id) return '\nPlaced ' + request.name + ' (entity ' + id + ') with Ambient Particles. Keep one weather prefab. Check visibility in Play.' +
    (storm ? ' Mist moves with the wind. For a cold night storm set Sky hour:21.5, ambient:"#b1cee8", brightness:1.12. Respect requested time and existing lighting controls.' : '')
  return '\nCould not confirm ' + request.name + '. Inspect the emitter and repair just the weather if needed. Keep the terrain.'
}

export function trailMarkers(plan: unknown, models: unknown[], notes: unknown[]) {
  if (!object(plan) || !object(plan.world) || !hasTrails(plan.world) || typeof plan.world.trailMarker !== 'string') return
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
