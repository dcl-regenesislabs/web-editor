import { object, modelSlug, planDistrict, type DistrictLayer, type DistrictSpec } from '@dcl-editor/contract'
import { cardTerrain, cardTerrainModel, TERRAIN_SCRIPT } from '../actions/terrain-ground'
import { dataLayerListFiles, dataLayerReadFileBytes } from '../engine/datalayer'
import { WEATHER_NAME, WEATHER_SCRIPT, weatherSource } from './district-weather'
import type { SceneSettingsEditor } from './scene'

export function districtParts(input: unknown) {
  const { spec, lots, route, pond, pathWidth, arrival, cameraTarget, entry } = planDistrict(
    object(input) ? { ...input, alignedEntry: true } : input
  )
  const layers: Array<[string, DistrictLayer]> = [['Terrain', 'ground']]
  for (let i = 0; i < lots.length; i += 8) layers.push(['District block ' + (1 + i / 8), i / 8])
  layers.push(['District streets', 'street'])
  const parts = layers.map(([name, layer]) => ({
    name,
    layer,
    code:
      'const district = ' +
      JSON.stringify(spec) +
      '\naddons.note(addons.district(root, clips, district, ' +
      JSON.stringify(layer) +
      '))'
  }))
  const a = arrival,
    b = route[route.length - 1]
  return {
    parts,
    art: spec,
    buildings: lots.length,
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

interface DistrictHost {
  terrain: unknown
  occupied: (name: string) => boolean
  editing: () => boolean | Promise<boolean>
  build: (request: Record<string, unknown>) => Promise<Record<string, unknown>>
  weather: (spec: DistrictSpec) => Promise<{ id: string; script: string; texture: string }>
  settings?: SceneSettingsEditor
}
export async function buildDistrict(input: unknown, host: DistrictHost, signal: AbortSignal) {
  const draft =
    input && typeof input === 'object' && !Array.isArray(input) && !('seed' in input)
      ? { ...input, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 }
      : input
  const { parts, ...plan } = districtParts(draft)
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
  const layers: Array<Record<string, unknown>> = []
  let decoration: { failed: string; error: string; pending: string[] } | undefined
  const PLAYING = 'Play started during the district build. Stop it, then request the pending layers.'
  for (const { layer, name, code } of parts) {
    signal.throwIfAborted()
    try {
      if (!(await host.editing())) throw Error(PLAYING)
      const started = performance.now()
      const result = await host.build({
        type: 'buildModel',
        ...(layer === 'ground' ? { into: name } : { name }),
        code,
        position: { x: 0, y: 0, z: 0 },
        collisions: layer === 'street' ? 'none' : 'model'
      })
      const { id, model, script, modelBuildMs, delivery, kb, stats } = result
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
      if (layer === 'street') {
        decoration = { failed: name, error: String(error), pending: [name] }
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
  if (plan.art.weather !== 'clear') {
    try {
      if (!(await host.editing())) throw Error(PLAYING)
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
        layers,
        retry,
        failed: WEATHER_NAME,
        error: [decoration?.error, String(error)].filter(Boolean).join(' / '),
        pending: [...(decoration?.pending ?? []), WEATHER_NAME],
        spawnApplied: false
      }
    }
  }
  signal.throwIfAborted()
  const withoutSpawn = (why: string) => ({
    ...plan, layers, ...decoration, retry: [{ type: 'sceneSettings', spawnPoints: [plan.spawn] }],
    error: [decoration?.error, why].filter(Boolean).join(' / '),
    spawnApplied: false
  })
  if (!(await host.editing())) return withoutSpawn('Play started before the spawn was set. Stop it, then send retry.')
  try {
    await host.settings({ spawnPoints: [plan.spawn] })
  } catch (error) {
    signal.throwIfAborted()
    // a district wider than the scene's land arrives outside it; what was built stays built
    return withoutSpawn(`The spawn was not set. ${String(error)}`)
  }
  return { ...plan, layers, ...decoration, spawnApplied: true }
}
