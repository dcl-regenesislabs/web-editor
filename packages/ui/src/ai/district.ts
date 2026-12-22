import { object, modelSlug, districtLamps, planDistrict, type DistrictLayer, type DistrictSpec, type SceneLight } from '@dcl-editor/contract'
import { cardTerrain, cardTerrainModel, TERRAIN_SCRIPT } from '../actions/terrain-ground'
import { dataLayerListFiles, dataLayerReadFileBytes } from '../engine/datalayer'
import { WEATHER_NAME, WEATHER_SCRIPT, weatherSource } from './district-weather'
import type { SceneSettingsEditor } from './scene'

// said where the assistant decides what to commission
const next = (kinds: string[]) => `The land is bare. Commission pieces for ${kinds.join(', ')}, and the landmark, in one build_models call with site on each. No coordinates or copies for those.`

const DESIGN_IT = 'A village or city is designed for its request. Send the same district with custom:{ground,path,sky:{zenith,horizon,mist,hour,ambient,brightness}} in this place\'s own colors, then commission its buildings.'

export function districtParts(input: unknown) {
  const layout = planDistrict(object(input) ? { ...input, alignedEntry: true } : input)
  const { spec, lots, route, pond, pathWidth, arrival, cameraTarget, entry } = layout
  const layers: Array<[string, DistrictLayer]> = [['Terrain', 'ground']]
  if (!spec.custom) layers.push(['District streets', 'street'])
  const parts: Array<{ name: string; layer: DistrictLayer | 'sky'; code: string }> = layers.map(([name, layer]) => ({
    name,
    layer,
    code:
      'const district = ' +
      JSON.stringify(spec) +
      (spec.custom
        ? '\nconst spots = addons.district(root, clips, district, "ground")\n' +
          // a note keeps 600 characters
          'for (const kind in spots) for (let i = 0; i < spots[kind].length; i += 10) addons.note({ [kind]: spots[kind].slice(i, i + 10) })'
        : '\naddons.note(addons.district(root, clips, district, ' + JSON.stringify(layer) + '))')
  }))
  if (spec.custom) {
    const { zenith, horizon, mist, mistColor, stars } = spec.custom.sky
    const sky = {
      size: [spec.width, spec.depth], zenith, horizon, mist, mistColor, stars, seed: spec.seed,
      ...(spec.map ? { rectangular: true } : {})
    }
    parts.push({ name: 'Atmosphere', layer: 'sky', code: 'addons.atmosphere(root, ' + JSON.stringify(sky) + ')' })
  }
  const a = arrival,
    b = route[route.length - 1]
  return {
    parts,
    art: spec,
    sites: spec.custom ? { lots: lots.length, lamps: districtLamps(layout).length } : undefined,
    landmark: [b.x, b.height, b.z],
    ...(entry ? { entry, entryLocal: [0, 0, -b.radius] } : {}),
    route,
    ...(spec.approach === 'near'
      ? {
          framing: {
            secondary: [b.x - 1.15, b.height, b.z - 1.25],
            note: 'An optional position for a small companion prop. Keep the strip directly ahead of the player clear so the avatar does not hide details.'
          }
        }
      : {}),
    pond,
    pathWidth,
    spawn: {
      name: 'Arrival',
      default: true,
      position: { x: a.x, y: a.height, z: a.z },
      cameraTarget
    }
  }
}

function spots(notes: unknown, kind: 'trees' | 'lamps'): unknown[] {
  if (!Array.isArray(notes)) return []
  return notes.flatMap((note: unknown) => {
    try {
      const said: unknown = JSON.parse(String(note))
      return object(said) && Array.isArray(said[kind]) ? said[kind] : []
    } catch {
      return []
    }
  })
}

interface DistrictHost {
  terrain: unknown
  occupied: (name: string) => boolean
  editing: () => boolean
  build: (request: Record<string, unknown>) => Promise<Record<string, unknown>>
  light: (light: SceneLight) => Promise<unknown>
  weather: (spec: DistrictSpec) => Promise<{ id: string; script: string; texture: string }>
  settings?: SceneSettingsEditor
}
export async function buildDistrict(input: unknown, host: DistrictHost, signal: AbortSignal) {
  const draft =
    input && typeof input === 'object' && !Array.isArray(input) && !('seed' in input)
      ? { ...input, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 }
      : input
  const { parts, sites, ...plan } = districtParts(draft)
  if (plan.art.setting !== 'landscape' && !plan.art.custom) throw Error(DESIGN_IT)
  if (
    !host.settings ||
    !cardTerrainModel(host.terrain) ||
    !cardTerrain(new TextDecoder().decode(await dataLayerReadFileBytes(TERRAIN_SCRIPT)))
  )
    throw Error(
      'District needs untouched card terrain and scene settings. Keep the existing ground and build the individual parts instead.'
    )
  const files = new Set(await dataLayerListFiles())
  if (plan.art.weather !== 'clear') {
    const { texture } = weatherSource(plan.art)
    if (
      host.occupied(WEATHER_NAME) ||
      files.has(WEATHER_SCRIPT) ||
      files.has(texture) ||
      files.has('models/src/district-weather.js')
    )
      throw Error('Weather already exists. Edit its saved source.')
  }
  for (const { name, layer } of parts) {
    if (layer !== 'ground' && (host.occupied(name) || files.has('models/src/' + modelSlug(name) + '.js')))
      throw Error(name + ' already exists. Edit its saved script.')
  }
  const layers = []
  const trees: unknown[] = []
  const lamps: unknown[] = []
  // only once the ground stands: the pieces need its heights
  const land = () => {
    if (!sites) return {}
    const free = { ...sites, trees: trees.length, cover: 1 }
    return { trees, lamps, sites: free, next: plan.art.map ? undefined : next(Object.entries(free).flatMap(([kind, count]) => (count > 0 ? [kind] : []))) }
  }
  let decoration: { failed: string; error: string; pending: string[]; retry?: unknown[] } | undefined
  const PLAYING = 'Play started during the district build. Stop it, then send retry and request any other pending layer.'
  for (const { layer, name, code } of parts) {
    signal.throwIfAborted()
    const request = {
      type: 'buildModel',
      ...(layer === 'ground' ? { into: name } : { name }),
      code,
      position: layer === 'sky' ? { x: plan.art.width / 2, y: 0, z: plan.art.depth / 2 } : { x: 0, y: 0, z: 0 },
      collisions: layer === 'ground' ? 'model' : 'none'
    }
    try {
      if (!host.editing()) throw Error(PLAYING)
      const started = performance.now()
      const result = await host.build(request)
      const { id, model, script, modelBuildMs, delivery, kb, stats } = result
      if (layer === 'ground' && plan.art.custom) {
        trees.push(...spots(result.notes, 'trees'))
        lamps.push(...spots(result.notes, 'lamps'))
      }
      layers.push({
        name,
        id,
        model,
        script,
        modelBuildMs,
        delivery,
        kb,
        stats,
        elapsedMs: Math.round(performance.now() - started)
      })
    } catch (error) {
      signal.throwIfAborted()
      if (layer !== 'ground') {
        decoration = { failed: name, error: String(error), pending: [name], retry: [request] }
        continue
      }
      return {
        ...plan,
        layers,
        failed: name,
        error: String(error),
        pending: [
          ...parts.slice(layers.length).map((p) => p.name),
          ...(plan.art.weather === 'clear' ? [] : [WEATHER_NAME])
        ],
        spawnApplied: false
      }
    }
  }
  signal.throwIfAborted()
  if (plan.art.custom) {
    const { hour, ambient, brightness } = plan.art.custom.sky
    try {
      if (!host.editing()) throw Error(PLAYING)
      await host.light({ hour, ambient, brightness })
    } catch (error) {
      signal.throwIfAborted()
      decoration = {
        failed: decoration?.failed ?? 'Scene light',
        error: [decoration?.error, String(error)].filter(Boolean).join(' / '),
        pending: [...(decoration?.pending ?? []), 'Scene light'],
        retry: [...(decoration?.retry ?? []), { type: 'sceneLight', hour, ambient, brightness }]
      }
    }
  }
  signal.throwIfAborted()
  if (plan.art.weather !== 'clear') {
    try {
      if (!host.editing()) throw Error(PLAYING)
      layers.push({ name: WEATHER_NAME, ...(await host.weather(plan.art)) })
    } catch (error) {
      signal.throwIfAborted()
      const { texture } = weatherSource(plan.art)
      const saved = new Set(await dataLayerListFiles())
      const retry =
        saved.has(WEATHER_SCRIPT) && saved.has(texture) && host.occupied(WEATHER_NAME)
          ? [
              { type: 'attachScript', to: WEATHER_NAME, script: WEATHER_SCRIPT },
              { type: 'sceneSettings', spawnPoints: [plan.spawn] }
            ]
          : undefined
      return {
        ...plan,
        ...land(),
        layers,
        retry: retry ? [...(decoration?.retry ?? []), ...retry] : decoration?.retry,
        failed: WEATHER_NAME,
        error: [decoration?.error, String(error)].filter(Boolean).join(' / '),
        pending: [...(decoration?.pending ?? []), WEATHER_NAME],
        spawnApplied: false
      }
    }
  }
  signal.throwIfAborted()
  if (!host.editing()) {
    return {
      ...plan, ...land(), layers, ...decoration, retry: [...(decoration?.retry ?? []), { type: 'sceneSettings', spawnPoints: [plan.spawn] }],
      error: [decoration?.error, 'Play started before the spawn was set. Stop it, then send retry.'].filter(Boolean).join(' / '),
      spawnApplied: false
    }
  }
  try {
    await host.settings({ spawnPoints: [plan.spawn] })
  } catch (error) {
    signal.throwIfAborted()
    return {
      ...plan, ...land(), layers, ...decoration, retry: [...(decoration?.retry ?? []), { type: 'sceneSettings', spawnPoints: [plan.spawn] }],
      error: [decoration?.error, String(error)].filter(Boolean).join(' / '), spawnApplied: false
    }
  }
  return { ...plan, ...land(), layers, ...decoration, spawnApplied: true }
}
