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
  const { seed, canopy, weather, weatherColor, weatherIntensity, spawn, face, paths, features, winding, edge, ...custom } = world
  if (edge === 'sea' && custom.skyline === undefined) custom.skyline = 'coast'
  const trees = sites.filter(m => m.site === 'trees').length
  const count = canopy ?? (trees ? 16 : 0)
  if (building && typeof count === 'number' && ((count > 0 && !trees) || count < trees))
    throw Error('Provide site:"trees" models for the canopy, at least one spot per model.')
  const district = {
    ...design.footprint, setting: 'landscape', seed, canopy: count, weather, weatherColor, weatherIntensity, custom,
    map: { areas: design.origins, paths, winding, features, edge, spawn, face }
  }
  districtSpec(district)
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
    : 'Terrain, atmosphere, light, weather and spawn applied from world. Keep them. ' + JSON.stringify({ spawn, sites })
  return { report, data: JSON.stringify({ art, sites, trees, layers }) }
}
