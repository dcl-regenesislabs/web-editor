import { Type } from 'typebox'
import { object } from '../../../contract/src/assistant.ts'
import { DEFAULT_SEA_LEVEL, districtSpec, DISTRICT_WEATHER, LAND_EDGES, LANDMARK_SHAPES, SEA_CLEARANCE, SKYLINES } from '../../../contract/src/district.ts'
import type { RecordedDesign } from './game-plan.ts'
import type { BrowserCall } from './types.ts'

const pattern = '^#[A-Fa-f0-9]{6}$'
const shade = Type.String({ pattern })
const point = Type.Array(Type.Number(), { minItems: 2, maxItems: 2 })
const unit = Type.Number({ minimum: 0, maximum: 1 })
const options = { additionalProperties: false }

export const AREA_ATMOSPHERE = Type.Object({
  ground: Type.Optional(shade), path: Type.Optional(shade),
  ambient: Type.Optional(shade), brightness: Type.Optional(Type.Number({ minimum: 0.2, maximum: 2 })),
  mistColor: Type.Optional(shade), mist: Type.Optional(unit)
}, { ...options, description: 'Outdoor local overrides to world. The editor blends terrain, ambient light and mist between areas. Omit unchanged fields.' })

export const GAME_WORLD = Type.Union([
  Type.Object({
    ground: shade, path: shade, rock: Type.Optional(shade), water: Type.Optional(shade),
    textures: Type.Optional(Type.Object({
      ground: Type.Optional(Type.String()), path: Type.Optional(Type.String()), rock: Type.Optional(Type.String())
    }, { ...options, description: 'Only for realistic scanned finishes. Omit for painted surfaces and those changing color between areas.' })),
    sky: Type.Object({
      zenith: shade, horizon: shade, mist: unit, mistColor: Type.Optional(shade), stars: Type.Optional(unit),
      rim: Type.Optional(Type.String({ pattern, description: 'Thin band of color on the horizon.' })),
      nadir: Type.Optional(Type.String({ pattern, description: 'Sky below the horizon and light reflected up from the ground.' })),
      clouds: Type.Optional(Type.Object({
        color: Type.Optional(shade), opacity: Type.Optional(unit),
        speed: Type.Optional(Type.Number({ minimum: -Math.PI, maximum: Math.PI }))
      }, { ...options, description: 'Set opacity to 0 for a clear sky. Speed in radians per second, 0 for still, 0.01 for a gentle drift, negative to reverse.' })),
      sun: Type.Optional(Type.Object({
        color: Type.Optional(shade), intensity: Type.Optional(Type.Number({ minimum: 0, maximum: 65504 })),
        visible: Type.Optional(Type.Boolean())
      }, { ...options, description: 'Tint direct light, scale it from the time of day (1 is normal), or hide the disc and flare.' })),
      hour: Type.Number({ minimum: 0, maximum: 24 }), ambient: shade, brightness: Type.Number({ minimum: 0.2, maximum: 2 })
    }, options),
    land: Type.Optional(Type.Union(['flat', 'hills', 'dunes', 'ridges', 'terraces'].map(v => Type.Literal(v)))),
    relief: Type.Optional(Type.Number({ minimum: 0, maximum: 4 })),
    wear: Type.Optional(Type.Number({ minimum: 0, maximum: 1, description: 'Painted ground variation and worn trail edges. Default 0.8, use 0 for clean graphic surfaces.' })),
    rim: Type.Optional(Type.Number({ minimum: 0, maximum: 14 })),
    skyline: Type.Optional(Type.Union(SKYLINES.map(v => Type.Literal(v)), {
      description: 'Distant silhouettes beyond play. Sea defaults to coast. Use none for a clear horizon. Open exits and drops always stay clear.'
    })),
    edge: Type.Optional(Type.Union(LAND_EDGES.map(v => Type.Literal(v)), {
      description: `Sea puts water at y=${DEFAULT_SEA_LEVEL} m. Set every area height to at least ${DEFAULT_SEA_LEVEL + SEA_CLEARANCE} m and place models relative to their area. Use open only for intentional exits onto surrounding land. For flat edges with a play boundary set rim to 0 and omit edge.`
    })),
    seed: Type.Optional(Type.Integer({ minimum: 0, maximum: 2147483647 })),
    weather: Type.Optional(Type.Union(DISTRICT_WEATHER.map(v => Type.Literal(v)))),
    weatherColor: Type.Optional(shade),
    weatherIntensity: Type.Optional(Type.Number({ minimum: 0.05, maximum: 1, description: '0.1 for a trace, 0.5 normal, 1 for a wind-driven storm or dense stream.' })),
    canopy: Type.Optional(Type.Integer({ minimum: 0, maximum: 30, description: 'Number of tall pieces placed from models with site trees. Omit for automatic count.' })),
    spawn: Type.Optional(point), face: Type.Optional(point),
    spawnLift: Type.Optional(Type.Number({ minimum: 0, maximum: 60,
      description: 'For a raised floor, lift the spawn and aim together by this many metres above the first area. Keep the terrain below it.'
    })),
    subjectSide: Type.Optional(Type.Union([Type.Literal('left'), Type.Literal('right'), Type.Literal('center')], {
      description: 'Frame the subject at face beside the avatar. Omit for automatic framing. For exact aim use center and describe the viewpoint in framing. Otherwise close action targets still clear the avatar.'
    })),
    features: Type.Optional(Type.Array(Type.Object({
      kind: Type.Union(LANDMARK_SHAPES.map(v => Type.Literal(v))), x: Type.Number(), z: Type.Number(),
      radius: Type.Number(), height: Type.Number()
    }, options), { maxItems: 12 })),
    winding: Type.Optional(Type.Boolean()),
    paths: Type.Optional(Type.Array(Type.Object({
      from: Type.String(), to: Type.String(), width: Type.Optional(Type.Number()), bend: Type.Optional(Type.Number())
    }, options), { maxItems: 100, description: 'Link area names. Omit for gentle bends in order, [] for no paths. For curved paths prefer winding:true. Explicit bend must fit 20% of the gap between area edges, up to 12 m.' }))
  }, options),
  Type.Literal('interior'), Type.Literal('existing')
], { description: 'Required to build. For fresh outdoor games design all surfaces and sky here, with spawn and face in world [x,z] in and toward the opening. Use interior only for enclosed play or existing to preserve authored surroundings.' })

export function position(entry: Record<string, unknown>, design: Pick<RecordedDesign, 'origins'> | undefined) {
  if (entry.at === undefined && entry.area === undefined) return undefined
  const at = entry.at ?? [0, 0, 0]
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) throw Error('at needs three finite coordinates.')
  if (entry.position !== undefined) throw Error('Choose either position or at.')
  const [x, y, z] = at as number[]
  if (entry.area === undefined) return { x, y, z }
  if (entry.parent !== undefined && entry.parent !== '0') throw Error('A child uses local coordinates. Remove area.')
  const matches = design?.origins?.filter(p => typeof entry.area === 'string' && p.name.trim().toLowerCase() === entry.area.trim().toLowerCase())
  if (matches?.length !== 1) throw Error('Unknown or ambiguous planned area. Use a unique area name or world coordinates.')
  const center = matches[0]
  return { x: center.x + x, y: center.height + y, z: center.z + z }
}

function openingSubject(models: Record<string, unknown>[], design: RecordedDesign, [x, z]: number[], [fx, fz]: number[]) {
  const range = Math.hypot(fx - x, fz - z)
  const dx = (fx - x) / range, dz = (fz - z) / range
  for (const model of models) {
    if (model.role !== 'focal' || model.site || model.placePrefab || !model.at || (model.parent && model.parent !== '0')) continue
    const at = position(model, design)
    if (!at) continue
    const forward = (at.x - x) * dx + (at.z - z) * dz
    const across = (at.x - x) * dz - (at.z - z) * dx
    if (forward > 0 && forward <= 3 && Math.abs(across) < 0.6)
      return { face: [at.x, at.z], subjectSide: across < 0 ? 'left' : 'right' }
  }
}

export function gameWorld(plan: Record<string, unknown>, design: RecordedDesign, building: boolean) {
  const { world } = plan
  if (building && world === undefined) throw Error('Include world for the setting. For new outdoor games design ground, path and sky with the game.')
  const models = Array.isArray(plan.models) ? plan.models.filter(object) : []
  const sites = models.filter(m => m.site !== undefined)
  if (sites.length && !object(world)) throw Error('Use site only with an outdoor world.')
  for (const model of models) {
    if (model.site === undefined && model.at === undefined) throw Error(String(model.into) + ' needs at or site.')
    if (model.site && [model.at, model.area, model.face, model.also, model.placePrefab].some(v => v !== undefined))
      throw Error('A site places its own copies. Omit at, area, face, also and placePrefab.')
  }
  if (!object(world)) return
  const { seed, canopy, weather, weatherColor, weatherIntensity, spawn, spawnLift, face, subjectSide, paths, features, winding, edge, ...custom } = world
  if (edge === 'sea' && custom.skyline === undefined) custom.skyline = 'coast'
  const trees = sites.filter(m => m.site === 'trees').length
  const count = canopy ?? (trees ? 16 : 0)
  if (building && typeof count === 'number' && ((count > 0 && !trees) || count < trees))
    throw Error('Provide site:"trees" models for the canopy, at least one spot per model.')
  const district = {
    ...design.footprint, setting: 'landscape', seed, canopy: count, weather, weatherColor, weatherIntensity, custom,
    map: { areas: design.origins, paths, winding, features, edge, spawn, spawnLift, face, subjectSide: subjectSide === 'center' ? undefined : subjectSide }
  }
  const { map } = districtSpec(district)
  if (map && face && !plan.singleView && !plan.framing && !district.map.subjectSide) {
    let subjects = models
    if (subjectSide === 'center') {
      if (!object(plan.bindings) || !Array.isArray(plan.bindings.actions)) return district
      const targets = new Set(plan.bindings.actions.filter(object)
        .filter(a => a.avatar !== 'walk' && a.avatar !== 'world' && a.avatar !== 'ui').map(a => a.target))
      subjects = models.filter(model => targets.has(model.into))
    }
    const focus = openingSubject(subjects, design, map.spawn, map.face)
    if (focus) Object.assign(district.map, focus)
  }
  return district
}

export async function buildGameWorld(district: NonNullable<ReturnType<typeof gameWorld>>, call: BrowserCall, signal?: AbortSignal) {
  const raw = await call('scene_request', {
    request: { type: 'buildModel', into: 'Terrain', district }, label: 'Building the game world'
  }, signal)
  const result: unknown = JSON.parse(raw)
  if (!object(result) || !object(result.art) || !object(result.art.map) || !object(result.sites))
    throw Error(object(result) && typeof result.error === 'string' ? result.error : 'The editor did not confirm the planned ground.')
  const { art, sites, trees, layers, error, retry, pending, spawn, spawnApplied } = result
  const report = error || !spawnApplied
    ? 'Ground built. Repair only missing layers. ' + JSON.stringify({ error, pending, retry, spawn, spawnApplied })
    : 'Terrain, atmosphere, light, weather and spawn applied from world. Keep them. ' +
      (district.map.subjectSide ? 'The view is intentionally off-axis to clear the avatar. Reuse position and cameraTarget together for resets. Omit spawnPoints in permission edits. ' : '') + JSON.stringify({ spawn, sites })
  return { report, data: JSON.stringify({ art, sites, trees, layers, spawnApplied }) }
}
