import { MAX_MODEL_COPIES, MODEL_COLLISION_MODES, type ModelCopy } from '../../../contract/src/model-placement.ts'
import { displayPlacement } from '../../../contract/src/display-placement.ts'
import { Type, validateToolArguments, type JsonObject } from '@earendil-works/pi-ai'
import { modelSlug, object, STARTER_SITE } from '../../../contract/src/assistant.ts'
import { designOf, GAME_PLAN_SCHEMA, hasTrails, type AreaOrigin, type RecordedDesign } from './game-plan.ts'
import { hasRace, momentsSchema } from './gameplay.ts'
import { facing, orientation, placementYaw, position, type PlacementDesign } from './placement-frame.ts'
import { firstOpening } from './opening.ts'
import { marksSchema } from './matching.ts'
import { MODULE_SCHEMA } from './module-writer.ts'
import type { BrowserCall } from './types.ts'
import { floodSurface, lightingModes, occupiedTargets, raceFork } from './journey-scenery.ts'

export const PART_PLAN_DESCRIPTION = `Record a complete playable design once. Start with world for a new setting. Connected areas automatically get a scenery writer each unless already covered by setSize. Use the area landmark and mood to direct that writer. Keep gameplay objects separate. Write compact facts and numbers, one thought per field. When the creator supplies a design, copy it word for word including every number, even when that takes more space. Put each detail in one place. Use singleView for gameplay that relies on seeing the whole play space at once. For outdoor rounds connect playable areas with world.paths. Include every requested effect and interaction, its owner and perceptible outcome. Mark your own additions requested:false. The look and place go to every model writer. For a new game include modules to launch the NEW game script alongside art, even for a single file. Split independent jobs when useful. Omit modules for planning only, edits or if the interface depends on catalog results. Choose specific actions the setting makes possible, a real decision, a later change of strategy and a visible payoff.`

const intent = (description: string) => Type.String({ minLength: 40, maxLength: 1000, description })
const direction = (description: string) => Type.String({ minLength: 8, maxLength: 240, description })

const world = Type.Object({
  arrival: direction('Name the moving focal attraction, its scale and foreground framing from player eye height.'),
  horizon: direction('What lies beyond the action? Describe layered silhouettes and how routes visibly disappear or continue.'),
  reveal: direction('After the first success, what visibly changes and what can the player do differently here or beyond it?'),
  ground: Type.Union(['preserve', 'flat', 'journey'].map(mode => Type.Literal(mode)), {
    description: 'On fresh land use journey for outdoor destinations, elevations and coasts, flat for a level floor at y=0. Flat with paths builds straight lanes between named areas. Both grow the site and build ground now. Use preserve for existing land, fixed size, custom terrain, districts or planning only.'
  }),
  paths: Type.Optional(Type.Array(Type.Object({
    from: Type.String({ minLength: 1 }), to: Type.String({ minLength: 1 }),
    via: Type.Optional(Type.Object({
      name: Type.String({ minLength: 1, maxLength: 40 }),
      landmark: direction('A visible landmark framing the passage, with a distinctive motion or sound.'),
      action: direction('What the player can do on the way and the response. Give the game script the same rule.')
    }, { additionalProperties: false, description: 'Create a playable stop midway along a long trail. The editor computes a level clearing, paths and scenery. Use its name as area for placed objects, never guess coordinates. Omit on short or deliberately empty stretches.' }))
  }, { additionalProperties: false }), { minItems: 1, maxItems: 28,
    description: 'For outdoor rounds connect the arrival to alternative destinations that change the odds. List each two-way trail once by exact area names. Connect every area. First area is arrival. For exploration add via to long trails for a decision, encounter or reveal. Omit paths only for a linear journey without intermediate stops.'
  })),
  theme: Type.Union(['meadow', 'tropical', 'autumn', 'desert', 'canyon', 'snow', 'volcanic', 'spooky', 'alien'].map(t => Type.Literal(t))),
  lighting: Type.Optional(Type.Union(lightingModes.map(t => Type.Literal(t)), {
    description: 'For new ground select a fixed Sky mood to place automatically. Use night for readable moonlight, phase for time changes driven by gameplay, preserve for existing or custom lighting. Spooky starter terrain defaults to night.'
  })),
  edge: Type.Optional(Type.Union(['rim', 'open', 'sea', 'drop', 'sky'].map(t => Type.Literal(t)), {
    description: 'Journey skyline. Use rim for hills, open for plains, sea for coastal islands with every area at y>=3.3, drop for one plateau, sky for separate floating islands with bridges. Sky requires every clearing at y>=5, radius>=5 and a 3m gap. Assign scenery including trees to area writers and fall recovery to gameplay.'
  })),
  style: Type.Optional(Type.Union(['hills', 'dunes', 'ridges', 'terraces'].map(t => Type.Literal(t)))),
  relief: Type.Optional(Type.Number({ minimum: 0, maximum: 20, description: 'Journey ground variation in metres outside play areas.' })),
  flooded: Type.Optional(Type.Boolean({ description: 'For a flooded journey, marsh or wetland. The editor adds shallow rippling water between dry trails. Use rim or open edges and clearing heights of at least 1.5 m. Omit for islands, deep water or changing water levels.' })),
  understory: Type.Optional(Type.Boolean({ description: 'Grow low plants in clusters beneath the trees. Defaults on for wooded tropical, meadow and autumn journeys. Set false for open parks and beaches.' })),
  nightTrails: Type.Optional(Type.Boolean({ description: 'Use for dusk or night journeys to bring softly lit paths into view at each exit. Defaults on for spooky. Disable for hidden routes.' })),
  skyScenery: Type.Optional(Type.Boolean({ description: 'Sky journeys get a cloud bank, rim clusters and bridge lamps. Set false for a bare void or custom scenery.' })),
  trailMarker: Type.Optional(Type.String({ minLength: 1, maxLength: 100,
    description: 'On connected paths give the exact into of one decorative model in this order to repeat at forks and beside trails. Design a distinctive all-sided beacon, under 1 m wide and visible at 20 m. Use no behavior or collision. Omit for hidden paths.'
  })),
  features: Type.Optional(Type.Array(Type.Object({
    kind: Type.Union(['volcano', 'mesa', 'spire', 'crater'].map(t => Type.Literal(t))),
    x: Type.Number(), z: Type.Number(), radius: Type.Number({ minimum: 2, maximum: 200 }),
    height: Type.Number({ minimum: 1, maximum: 80 })
  }, { additionalProperties: false }), { maxItems: 12, description: 'Shape distinctive journey landmarks into the terrain. Place off the walking line, visible on approach.' })),
  seed: Type.Integer({ minimum: 1, maximum: 1000000 }),
  trees: Type.Integer({ minimum: 0, maximum: 96 })
}, { additionalProperties: false })

export const MAX_MODEL_BUILDS = 16
export const COLLISIONS = Type.Union(MODEL_COLLISION_MODES.map(mode => Type.Literal(mode)))
export const modelPosition = Type.Array(Type.Number(), { minItems: 3, maxItems: 3, description: 'New target position or local offset in metres.' })
export const modelFace = Type.Optional(Type.Union([
  Type.Object({ area: Type.String({ minLength: 1 }) }, { additionalProperties: false }),
  Type.Literal('spawn'), Type.Literal('center'), Type.Array(Type.Number(), { minItems: 2, maxItems: 2 })
], {
  description: 'Aim the local -Z entrance at the incoming trail with {area:"approach area name"}. Use "spawn" for a facade seen on arrival or "center" for the center of its named area. Numeric [x,z] uses the same frame as at, so with area both are offsets. Omit for an existing target.'
}))
export const setSize = Type.Optional(Type.Array(Type.Number({ exclusiveMinimum: 0 }), {
  minItems: 2, maxItems: 2, description: 'For a new scenic model on level ground, [width,depth] centred at its position. Its writer fits the setting around the other placements. Defaults to no collision.'
}))
export const modelArea = Type.Optional(Type.String({ minLength: 1, description: 'Use at relative to this planned area.' }))
export const newModelCopy = Type.Object({
  rootName: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'For another working instance, name its new prefab root here. Reuses the main placePrefab and params. Omit for art only.' })),
  into: Type.String({ minLength: 1, maxLength: 100 }), at: modelPosition, area: modelArea, face: modelFace,
  collisions: Type.Optional(COLLISIONS)
}, { additionalProperties: false, description: 'New visual instance of the same GLB. Give each its own name, at and optional area and facing. Include rootName to copy the behavior.' })
export const modelBehavior = Type.Optional(Type.Object({
  slug: Type.String({ minLength: 1 }), name: Type.String({ minLength: 1, maxLength: 100 }),
  params: Type.Optional(Type.Object({}, { additionalProperties: true })),
  offset: Type.Optional(Type.Array(Type.Number(), { minItems: 3, maxItems: 3 }))
}, { additionalProperties: false, description: 'For a new interactive model, place a catalog behavior at the given coordinates and build its visual child at a local offset (default zero). Use guide params and a distinct root name. A builtin:pickup-item uses its root as the model, so it can reuse into as its name. Never repeat on revisions.' }))
export const modelMotion = {
  autoplay: Type.Optional(Type.Boolean({ description: 'Set false for script-controlled actions. Otherwise the first clip loops on new targets.' })),
  requiredClips: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 16, uniqueItems: true }))
}

export const PART_PLAN_SCHEMA = Type.Object({
  ...GAME_PLAN_SCHEMA.properties,
  world: Type.Union([world, Type.Null()], { description: 'Stage a first impression and a destination for every new world. Null only for edits or a request without a 3D setting.' }),
  moments: momentsSchema,
  retry: Type.Optional(Type.Boolean({ description: 'Only after a rejected plan before any job starts in this turn. Send just corrected fields. Inside modules keep unchanged fields by omitting them. Lists replace in full unless modelRows is given.' })),
  modelRows: Type.Optional(Type.Array(Type.Integer({ minimum: 0, maximum: MAX_MODEL_BUILDS - 1 }), {
    minItems: 1, maxItems: MAX_MODEL_BUILDS, uniqueItems: true,
    description: 'With retry:true, replace only these zero-based indices with the supplied models in order.'
  })),
  singleView: Type.Optional(Type.Boolean({ description: 'True only for play that needs a shared view of the entire board or workspace. Keep the action within one camera frame and size the surroundings to that view. Use at most one outdoor area.' })),
  footprint: Type.Object({ width: Type.Number({ exclusiveMinimum: 0 }), depth: Type.Number({ exclusiveMinimum: 0 }) }, {
    description: 'Width and depth in metres. Plan for 10 m/s, double jump and glide. For outdoor rounds fit several reachable routes in the warning time and longer crossings between them. For exploration use the depth of the site, e.g. 240x320 with branches 100–160 m apart and a choice on each long leg. Leave room behind the final landmark for expansion. Keep short handoffs close and respect fixed land.'
  }),
  modules: Type.Optional(Type.Object({ ...MODULE_SCHEMA.properties, marks: marksSchema }, {
    description: 'Include both contract and files even for a single script. Put the shared rules and API in contract. On retry send only changed fields.'
  })),
  models: Type.Optional(Type.Array(Type.Object({
    into: Type.String({ minLength: 1, maxLength: 100 }), brief: Type.String({ minLength: 1 }),
    at: modelPosition, area: modelArea, face: modelFace, setSize, placePrefab: modelBehavior,
    also: Type.Optional(Type.Array(newModelCopy, { maxItems: MAX_MODEL_COPIES })),
    collisions: Type.Optional(COLLISIONS), ...modelMotion
  }, { additionalProperties: false }), {
    minItems: 1, maxItems: MAX_MODEL_BUILDS,
    description: 'Start build_models alongside modules for ready NEW visuals on confirmed land. Use exact target names, positions and short briefs with size, shape and moving parts. The plan supplies look and place. Use placePrefab for new behaviors with known params. Put repeated visuals in also on one model. At most 200 new targets in all, copies included. Omit for edits or pending land changes.'
  })),
  game: intent('Title, player role, setting and concrete goal.'),
  look: intent('Art direction. Distinct silhouette, moving parts and scale from the gameplay camera. Specify finishes and palette.'),
  place: intent('Camera, spatial composition, approach and ground. Position the first action a few steps ahead and off the avatar centreline. Keep buildings beside paths. Use face:{area:"source name"} for each entrance reached from another area, including after a transfer. For two approaches give the model a passage or multiple doors. Keep trigger volumes reachable from the open side. Leave a view through to a distant attraction. For an unbroken flat set use one surrounding model with setSize. With paths let area writers dress the exits.'),
  screen: intent('World cues and essential HUD, touch controls and requested languages. For matching, use modules.marks to put the same shape on both objects and HUD. Check visibility from the decision point in low light.'),
  loop: intent('State owner, input and decision. Identify alternatives, cue and payoff. For co-op include roles and handoffs.'),
  content: intent('What changes the strategy during play? Make a first success reveal a different action, constraint or route. A counter, shuffle on restart or another identical target alone cannot do that. Respect deliberately simple play.'),
  session: intent('Progress in an open-ended world or across rounds, scoring, recovery and retry. In survival confirm entry with arenaRound and end on the last knockout. For races and escape rounds set race:true on a route moment. Give modules.contract the start, visible checkpoint landings on each path and finish with floor heights. Use raceRound on the server, time by distance, return winners too. For timed jobs allow travel, work and a decision before expiry. Stagger competing deadlines unless a synchronized rush is intentional.'),
  feedback: intent('Body motion, prop contact, sound and visible result. For one likely mistake say what the player keeps, what signals the cause and how to recover. Handle interruption and reset.'),
  firstTenSeconds: intent('Visible cue, first choice and response. Put spawn, standing spot and interaction name in the first applicable moment.opening. Account for late joiners.'),
  parts: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }), {
    minItems: 1, maxItems: 24,
    description: 'Search terms for individual behaviors and visual parts. Use short words. The plan returns matching prefab refs in one lookup.'
  }))
})

function patchModels(failed: Record<string, unknown> | undefined, input: Record<string, unknown>) {
  const { modelRows, models, ...fields } = input
  const previous = failed?.models
  if (input.retry !== true || !Array.isArray(previous) || previous.length > MAX_MODEL_BUILDS ||
    !Array.isArray(modelRows) || !modelRows.length || !Array.isArray(models) || models.length !== modelRows.length ||
    new Set(modelRows).size !== modelRows.length ||
    !modelRows.every(i => Number.isInteger(i) && i >= 0 && i < previous.length)) {
    throw Error('Use retry:true with distinct zero-based modelRows and one replacement model per index. Otherwise omit modelRows.')
  }
  const next = previous.slice()
  modelRows.forEach((index, i) => { next[index] = models[i] })
  return { ...failed, ...fields, models: next }
}

class TerrainPlanError extends Error {
  readonly field: 'paths' | 'areas' | 'edge' | 'features' | 'slope'
  constructor(field: TerrainPlanError['field'], message: string) {
    super(message)
    this.field = field
  }
}

export function planDraft(logger?: { info(message: string): void }) {
  const tool = { name: 'plan_game', description: PART_PLAN_DESCRIPTION, parameters: PART_PLAN_SCHEMA }
  let failed: Record<string, unknown> | undefined
  let starter = false
  return {
    reset(context?: string) {
      failed = undefined
      starter = context?.includes(STARTER_SITE) ?? false
    },
    rejectBeforeDispatch(args: unknown, failure: string | Error, stage?: 'crossings' | 'modules' | 'terrain') {
      const reason = typeof failure === 'string' ? failure : failure.message
      const detail = failure instanceof TerrainPlanError ? ' field=' + failure.field : ''
      if (stage) logger?.info('assistant plan rejected reason=' + stage + detail)
      if (!object(args)) return Error(reason)
      failed = args
      return Error(reason + '\nRetry plan_game with retry:true and only corrected fields. Inside modules send only changed fields, replacing files as a list. Nothing started.')
    },
    prepare(input: unknown) {
      if (!object(input)) {
        failed = undefined
        return input
      }
      if (input.retry === true && !failed) throw Error('No rejected plan in this turn. Send a full plan without retry.')
      const draft: Record<string, unknown> = input.modelRows !== undefined ? patchModels(failed, input)
        : input.retry === true ? { ...failed, ...input } : input
      const candidate: Record<string, unknown> = { world: null, ...draft }
      if (object(input.modules)) {
        const previous = input.retry === true && object(failed?.modules) ? failed.modules : {}
        candidate.modules = { marks: [], ...previous, ...input.modules }
      }
      failed = undefined
      // Check before dispatch so a rejected draft can be repaired without echoing it back.
      try {
        validateToolArguments(tool, { type: 'toolCall', id: '', name: tool.name, arguments: candidate as JsonObject })
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith('Validation failed')) throw error
        failed = candidate
        const reason = error.message.split('\n\nReceived arguments:')[0]
        const fields = new Set<string>()
        for (const [, field] of reason.matchAll(/^  - (\w+)[.:]/gm)) {
          if (Object.hasOwn(PART_PLAN_SCHEMA.properties, field)) fields.add(field)
        }
        const rows = Array.isArray(candidate.models) ? candidate.models.length : 0
        logger?.info('assistant rejected plan fields=' + [...fields].join(',') + ' models=' + rows)
        const patch = rows <= MAX_MODEL_BUILDS && /^  - models\.\d+[.:]/m.test(reason)
          ? ' For models.N errors send modelRows:[N] with models:[corrected row] for just that index. Use zero-based indices.'
          : ''
        throw Error(reason + '\nRetry plan_game with retry:true and only corrected fields. Replace lists in full.' + patch + ' Nothing started.')
      }
      if (starter && Array.isArray(candidate.models) && !candidate.world) {
        failed = candidate
        throw Error('This is the expandable starter meadow. Give the new 3D game a world with arrival, horizon, reveal, ground, theme, seed and trees. For exploration plan distinct playable areas across a large footprint. Keep fixed land with preserve. Retry plan_game with retry:true and only changed fields. Nothing started.')
      }
      if (starter && object(candidate.world) && candidate.world.theme === 'spooky' &&
          candidate.world.ground !== 'preserve' && candidate.world.lighting === undefined)
        candidate.world = { ...candidate.world, lighting: 'night' }
      return candidate
    }
  }
}

export const PLACEMENT_RULE = `For games played in one view set singleView:true. Put spawn inside the set with a clear sightline and a first interaction in reach. Even for a tiny game on bare ground, include the setting in the first art batch. Use setSize:[width,depth] on one central model for connected ground detail, landmarks and scenery around the actions. Keep interactive pieces separate. For interiors group fixtures within a few steps. Use wallBay, portal, filled shelf runs, overhead fixtures and a furnished view through openings. For street views place a frontage outside on flat land. Give rooms depth behind the play area. Avoid an isolated floor slab on default grass. Include parts in plan_game. Its catalog matches are data. Use exact refs as placePrefab slugs. Read relevant guides once.
In a scene_request batch use at:[x,y,z] on placePrefab or createEntity. For an entrance facing an incoming trail use face:{area:"name of area the player comes from"}. On these and planned models use face:[x,z] to aim the local -Z front toward the approach, in the same frame as at. Aim readable pieces on a surface toward the player too. A placement has its own facing even when it sits on another object. Stagger people across the view. Give a group varied poses, silhouettes or clothing where it benefits recognition. With area:"planned area name", at is an offset from its planned ground center. Otherwise it is a world position or a local offset under parent. For new models include at and optional area or parent directly in build_models. This creates the targets for you. Omit placement on existing targets and refinements.
For simple surfaces and hitboxes prefer {type:"createEntity",name:"Step",at:[8,1,8],box:[2,0.3,2],rgb:[0.35,0.55,1],collider:true}. Omit rgb for invisible collision. Use collider:true for solid + clicks, "pointer" for clicks only, "physics" for solid only when another entity handles clicks. Omit for decoration. Use copies:[{name,at,parent?},...]. Top-level name+at places the original too. For moving assemblies keep a unit-scale parent. If a child box owns clicks, name that child in modules.contract, place it under that exact name and use collisions:"none" on the visual.
For matching props order one model with also:[{into,at,area?,face?,collisions?,rootName?},...]. Every copy shares the GLB. For repeated interactions set placePrefab on the main model and give EACH working copy a distinct rootName to repeat that behavior and its params. Omit rootName for decoration. Author repeated work stations from the floor with no offset. Use separate models for different silhouettes.
For custom rules moving goods between a pile, hand and slots, build ONE detailed unit. Arrange the pile with also. Name the unit in modules.contract so createItemDisplay can reuse it in motion. Keep the support separate.
For interactive models include placePrefab:{slug,name,params,offset?} in the build_models item with at. This places the existing behavior once and builds into as its visual child. Use the root name for gameplay and the returned target ID for art. Pickup Item uses its own root. Work Station replaces the existing surface. No separate placement or duplicate input script. Use parent instead for a root that already exists.
For planned outdoor ground use scene_request {type:"buildModel",into:"Terrain",terrain:{theme,seed,paths,features,...}}. Use only for fresh ground. Preserve existing creator features and paths. Size, origin and areas come from the plan. Omit paths to join consecutive areas with gentle bends, or give explicit {from,to,width?,bend?} paths. Positive bend offsets the midpoint to the right in metres, at most 20% of the clear gap and 12 m. Set winding:false for straight approaches. Use Trail notes (width and [x,y,z] waypoints) for bends. Check planned Y against ground before placing markers. Preserve deliberate offsets. For forest cover allow roughly one tree per 100 square metres up to 96. Frame paths and the destination using grove with an area name. Fewer trees suit an open park. Use ordinary code for custom geometry.
Resolve build avatarMotion.actions.issues in the normal repair pass. Use actions.progress.endings as example Task Point paths by entity ID. Look for an unintended first-action victory. A stranded sequence needs a way back, such as a renewable input or a different reward. Check custom scripts before changing a flagged binding. Limited scopes have incomplete search results. These static checks cannot prove visible motion or a complete progression.
For repeated assemblies use a single placePrefab with copies:[{name,at,area?,params?},...] and children:[{slug,name,at,params?,scale?},...]. Copies inherit common params and scale. Child names become "parent name / child name". Children use local offsets and can have children. The result lists ordinary placements parent first, with a separate outcome for each. Repair failed items only.`

export async function partMatches(plan: unknown, call: BrowserCall, signal?: AbortSignal): Promise<string> {
  if (!object(plan) || !Array.isArray(plan.parts) || !plan.parts.length) return ''
  const terms = [...new Set(plan.parts.filter((s): s is string => typeof s === 'string').map(s => s.trim()).filter(Boolean))]
  if (!terms.length) return ''
  const answer = await call('asset_request', {
    action: 'search_prefabs', query: terms.join(' | '), label: 'Finding reusable game parts'
  }, signal)
  const page: unknown = JSON.parse(answer)
  if (!object(page) || !Array.isArray(page.results)) return '\nPrefab search unavailable. Check search_prefabs before placement.'
  const entries = page.results.filter(object).map(({ ref, description, requiresSdk, requiredPermissions }) =>
    [ref, typeof description === 'string' ? description.slice(0, 220) : '', requiresSdk, requiredPermissions].filter(Boolean))
  return '\nPrefab matches (ref, description, requirements) ' + JSON.stringify(entries) +
    (typeof page.nextOffset === 'number' ? ` More with search_prefabs offset ${page.nextOffset}.` : '')
}

type Entry = Record<string, unknown>
const boxFields = ['box', 'rgb', 'collider']
const isLayout = (r: unknown): r is Entry => object(r) && (r.type === 'placePrefab' || r.type === 'createEntity') &&
  (['area', 'at', 'face', 'copies', 'children'].some(k => k in r) || (r.type === 'createEntity' && boxFields.some(k => k in r)))
const key = (name: string) => name.trim().toLowerCase()

function expandBox(entry: Entry): Entry {
  const { box, rgb, collider, ...base } = entry
  if (base.components !== undefined) throw Error('Choose either box or explicit components.')
  if (!Array.isArray(box) || box.length !== 3 || !box.every(n => Number.isFinite(n) && n > 0))
    throw Error('box needs three positive dimensions in metres.')
  if (collider !== undefined && typeof collider !== 'boolean' && collider !== 'pointer' && collider !== 'physics')
    throw Error('Use true, false, "physics" or "pointer" for collider.')
  if (!collider && rgb === undefined) throw Error('A box needs rgb or a collider.')
  const [x, y, z] = box
  const components: Entry = { Transform: { scale: { x, y, z } } }
  if (rgb !== undefined) {
    if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every(n => Number.isFinite(n) && n >= 0 && n <= 1))
      throw Error('rgb needs three channels from 0 to 1.')
    const [r, g, b] = rgb
    components.MeshRenderer = { mesh: { box: {} } }
    components.Material = { material: { pbr: { albedoColor: { r, g, b, a: 1 }, metallic: 0, roughness: 1 } } }
  }
  if (collider) components.MeshCollider = { mesh: { box: {} }, ...(collider === true ? {} : { collisionMask: collider === 'pointer' ? 1 : 2 }) }
  return { ...base, components }
}

export function expandLayout(request: unknown, design?: RecordedDesign): unknown {
  if (!object(request)) return request
  if (request.type === 'buildModel' && request.terrain !== undefined) return plannedTerrain(request, design)
  const batch = request.type === 'batch' && Array.isArray(request.requests)
  const input: unknown[] = batch ? request.requests as unknown[] : [request]
  if (!input.some(item => isLayout(item) || (object(item) && item.type === 'buildModel' && item.terrain !== undefined))) return request
  const requests: unknown[] = []
  const names = new Set<string>()
  function add(entry: Entry, depth = 0): void {
    if (depth > 12 || requests.length >= 200) throw Error('Split this layout across smaller batches.')
    const { at, area, face, copies, children, ...common } = entry
    if (copies !== undefined) {
      if (!Array.isArray(copies) || copies.length === 0) throw Error('Give at least one copy.')
      const original = typeof entry.name === 'string' && key(entry.name)
      if (at !== undefined && original && !copies.some(c => object(c) && typeof c.name === 'string' && key(c.name) === original)) {
        add({ ...common, at, area, face, children }, depth)
      }
      const entity = entry.type === 'createEntity'
      const allowed = ['name', 'at', 'area', 'face', ...entity ? ['parent', ...boxFields] : ['params', 'scale']]
      for (const copy of copies) {
        if (!object(copy) || typeof copy.name !== 'string' || !copy.name.trim() ||
          Object.keys(copy).some(k => !allowed.includes(k))) {
          throw Error('Each copy needs a unique name. Allowed fields are ' + allowed.join(', ') + '.')
        }
        const item = { ...common, at, area, face, children, ...copy }
        if (entity) add(item, depth)
        else add({ ...item, params: { ...(object(entry.params) ? entry.params : {}), ...(object(copy.params) ? copy.params : {}) } }, depth)
      }
      return
    }
    const base = entry.type === 'createEntity' && boxFields.some(k => k in common) ? expandBox(common) : common
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (name) {
      if (name.length > 100 || names.has(key(name))) throw Error('Use distinct layout names of at most 100 characters.')
      names.add(key(name))
    }
    const point = position(entry, design)
    const turn = orientation(entry, point, design)
    if (face !== undefined && entry.rotation !== undefined) throw Error('Choose either rotation or face.')
    if (entry.type === 'createEntity' && point) {
      const components = object(base.components) ? base.components : {}
      const transform = object(components.Transform) ? components.Transform : {}
      if (transform.position !== undefined) throw Error('Choose either Transform.position or at.')
      if (face !== undefined && transform.rotation !== undefined) throw Error('Choose either Transform.rotation or face.')
      base.components = { ...components, Transform: { ...transform, position: point, ...turn } }
    } else if (point) Object.assign(base, { position: point }, turn)
    requests.push(base)
    if (children === undefined) return
    if (entry.type !== 'placePrefab' || !name || !Array.isArray(children)) throw Error('Only a named prefab takes children.')
    for (const child of children) {
      if (!object(child) || typeof child.name !== 'string' || !child.name.trim() || typeof child.slug !== 'string' ||
        child.parent !== undefined || child.copies !== undefined || child.type !== undefined) throw Error('A child needs its own slug and name.')
      add({ ...child, type: 'placePrefab', parent: name, name: name + ' / ' + child.name.trim() }, depth + 1)
    }
  }
  for (const item of input) {
    if (isLayout(item)) add(item)
    else if (object(item) && item.type === 'buildModel' && item.terrain !== undefined) requests.push(plannedTerrain(item, design))
    else requests.push(item)
  }
  if (requests.length > 200) throw Error('Split this layout across smaller batches.')
  return { type: 'batch', requests }
}

export function layoutWarning(request: unknown): string | undefined {
  if (!object(request) || request.type !== 'batch' || !Array.isArray(request.requests)) return
  const parents = new Set<string>()
  for (const item of request.requests) {
    if (!object(item)) continue
    const parent = item.type === 'setComponent' && item.component === 'Transform' && object(item.patch)
      ? item.patch.parent : item.parent
    if (typeof parent === 'string' && parents.has(parent)) {
      return 'This batch uses ' + JSON.stringify(parent) + ' as a parent with uneven collider scale. Children inherit it on geometry and offsets. For metre units, use a unit-scale root with a separate collider child.'
    }
    if (item.type !== 'createEntity' || typeof item.name !== 'string' || !object(item.components)) continue
    const { MeshCollider, Transform } = item.components
    if (!object(MeshCollider) || !object(Transform) || !object(Transform.scale)) continue
    const { x, y, z } = Transform.scale
    if ([x, y, z].every(Number.isFinite) && (x !== y || y !== z)) parents.add(item.name)
  }
}

function journeyPaths(areas: AreaOrigin[], paths: unknown) {
  if (paths === undefined) return areas.slice(1).map((b, i) => [areas[i], b])
  if (!Array.isArray(paths)) throw new TerrainPlanError('paths', 'List named trails in world.paths.')
  const seen = new Set<string>()
  const edges = paths.map(path => {
    if (!object(path)) throw new TerrainPlanError('paths', 'Each path needs two planned area names.')
    const a = areas.find(p => p.name === path.from), b = areas.find(p => p.name === path.to)
    if (!a || !b || a === b) throw new TerrainPlanError('paths', 'Each path needs two different planned area names.')
    const key = JSON.stringify([a.name, b.name].sort())
    if (seen.has(key)) throw new TerrainPlanError('paths', 'List each two-way path only once.')
    seen.add(key)
    return [a, b]
  })
  const connected = new Set([areas[0]])
  for (const p of connected) {
    for (const [a, b] of edges) {
      if (a === p) connected.add(b)
      if (b === p) connected.add(a)
    }
  }
  if (connected.size !== areas.length) throw new TerrainPlanError('paths', 'Connect every area to the arrival by a chain of trails.')
  return edges
}

function neighborsOf(area: AreaOrigin, paths: AreaOrigin[][]) {
  return paths.flatMap(([a, b]) => a === area ? [b] : b === area ? [a] : [])
}

export function resolveCrossings(plan: unknown) {
  if (!object(plan) || !object(plan.world) || !hasTrails(plan.world) ||
    !Array.isArray(plan.world.paths) || !plan.world.paths.some(p => object(p) && p.via)) return plan
  const areas = Array.isArray(plan.areas) ? plan.areas.filter(object) : []
  const origins = designOf(plan)?.origins ?? []
  const links = journeyPaths(origins, plan.world.paths)
  const stops = []
  const occupied = [...origins]
  const paths = []
  for (const [i, [a, b]] of links.entries()) {
    const { from, to, via } = plan.world.paths[i] as { from: string; to: string; via?: { name: string; landmark: string; action: string } }
    if (!via) {
      paths.push({ from, to })
      continue
    }
    const name = via.name.trim()
    if (!name || occupied.some(p => key(p.name) === key(name))) throw Error('Give each via stop its own unique area name.')
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const gap = length - a.radius! - b.radius!
    const radius = Math.min(10, Math.floor((gap - 2.5 * Math.abs(a.height - b.height)) / 4))
    if (radius < 5) throw Error('Leave more open trail between ' + from + ' and ' + to + ' or omit via.')
    // Split the free stretch evenly so both ramps keep the same grade even with unequal endpoints.
    const fraction = (a.radius! + gap / 2) / length
    const x = a.x + (b.x - a.x) * fraction
    const z = a.z + (b.z - a.z) * fraction
    const stop = { name, x, z, height: (a.height + b.height) / 2, radius }
    if (occupied.some(p => Math.hypot(x - p.x, z - p.z) < radius + p.radius!))
      throw Error('The trail stop ' + name + ' overlaps another clearing. Use a shared junction or reroute the trail.')
    occupied.push(stop)
    stops.push({ ...stop, landmark: via.landmark, introduces: via.action, gate: '', mood: areas[origins.indexOf(b)].mood })
    paths.push({ from, to: name }, { from: name, to })
  }
  areas.splice(areas.length - 1, 0, ...stops)
  return { ...plan, areas, world: { ...plan.world, paths } }
}

function arrivalFace(area: AreaOrigin, neighbors: AreaOrigin[], design: RecordedDesign) {
  const spawn = firstOpening(design.moments)?.spawn
  if (spawn && Math.hypot(spawn[0] - area.x, spawn[2] - area.z) > 0.5) return [spawn[0] - area.x, spawn[2] - area.z]
  const first = [area.x - neighbors[0].x, area.z - neighbors[0].z]
  if (neighbors.length !== 2) return first
  const other = [area.x - neighbors[1].x, area.z - neighbors[1].z]
  const mid = first.map((v, i) => v / Math.hypot(...first) + other[i] / Math.hypot(...other))
  return Math.hypot(...mid) > 0.5 ? mid : first
}

export function destinationModels(plan: unknown, design?: RecordedDesign) {
  if (!object(plan) || !Array.isArray(plan.models) || !object(plan.world) || !hasTrails(plan.world) ||
    !Array.isArray(plan.areas) || !design?.origins) return []
  const models = plan.models.filter(object)
  const { rows, slugs } = occupiedTargets(models)
  const sets = models.filter(m => Array.isArray(m.setSize)).map(m => position(m, design))
  const paths = journeyPaths(design.origins, plan.world.paths)
  const additions = []
  for (const [i, area] of design.origins.entries()) {
    if (models.length + additions.length >= MAX_MODEL_BUILDS || rows.length + additions.length >= 200) break
    const location = plan.areas[i]
    if (!object(location) || !area.radius || area.radius < 5 ||
      sets.some(p => p && Math.hypot(p.x - area.x, p.z - area.z) <= area.radius!)) continue
    const into = 'Surroundings ' + (i + 1) + ' ' + modelSlug(area.name).slice(0, 36)
    if (slugs.has(modelSlug(into))) continue
    const size = Math.floor(area.radius * 1.35)
    const neighbors = neighborsOf(area, paths)
    if (!neighbors.length) continue
    const approach = neighbors[0]
    const face = i ? [approach.x - area.x, approach.z - area.z] : arrivalFace(area, neighbors, design)
    const yaw = facing([0, 0, 0], face)
    const trails = neighbors.map(p => {
      const x = p.x - area.x, z = p.z - area.z
      const scale = area.radius! / Math.hypot(x, z)
      return [Math.cos(yaw) * x - Math.sin(yaw) * z, Math.sin(yaw) * x + Math.cos(yaw) * z]
        .map(v => Number((v * scale).toFixed(2)))
    })
    additions.push({
      into: into.trim(), at: [0, 0, 0], area: area.name, face, setSize: [size, size], collisions: 'none',
      brief: 'Build the inhabited surroundings of ' + area.name + '. Landmark: ' + location.landmark +
        '. Atmosphere: ' + location.mood + '. Frame the separately modeled action: ' + location.introduces +
        '. Layer a distinctive silhouette, mid-height structures and close detail. ' +
        (plan.world.edge === 'sky'
          ? 'The ground ends in midair. Keep the entire base of each prop within ' + (area.radius - 0.5) +
            ' m of local [0,0] by radial distance Math.hypot(x,z). Only canopies may overhang. ' : '') +
        (i === design.origins.length - 1 ? 'Show the destination at eye height from the approach AND from the center. Frame the far side with a recognizable part of the attraction even when the main landmark is overhead. ' : '') +
        (i ? 'The player approaches from -Z. ' :
          'The opening camera looks down +Z from behind the origin. Frame both edges. Keep |x| < 2 clear across the set. No roof, tree canopy or sign between the camera and either exit. ') +
        'Reserve a 4 m wide lane from local [0,0] to each trail mouth [x,z] ' + JSON.stringify(trails) +
        '. Keep trunks, roots and supports inside the set and off both sides of this lane. Keep low branches clear of the trailing camera on the return trip. Span overhead only above 5 m. Leave distant landmarks visible. ' +
        'Use a moving detail to draw the eye through the opening. Scenery only. Omit ground and gameplay objects.'
    })
  }
  return additions
}

export function worldGround(plan: unknown, design: RecordedDesign | undefined) {
  if (!object(plan) || !object(plan.world) || !design?.footprint || (!plan.modules && !plan.models)) return
  const { ground, seed, theme, trees, edge, style, relief, features } = plan.world
  if (ground !== 'flat' && ground !== 'journey') return
  const { width, depth } = design.footprint
  const route = ground === 'journey'
  const areas = design.origins ?? []
  if (route && areas.length < 2) throw new TerrainPlanError('areas', 'A journey needs distinct destinations. Give each its own landmark and playable purpose in areas.')
  const low = areas.some(a => a.height < 3.3)
  const water = floodSurface(plan, design)
  if (route && edge === 'sky') {
    if (water || (Array.isArray(features) && features.length)) throw new TerrainPlanError('edge', 'Use a dry sky route. Commission landmarks as models on each island.')
    for (const a of areas) {
      const r = a.radius ?? 0
      if (a.height < 5 || r < 5 || r > Math.min(a.x, a.z, width - a.x, depth - a.z))
        throw new TerrainPlanError('areas', 'Fit each sky island within the site. Use height and radius of at least 5 m.')
      if (areas.some(b => a !== b && Math.hypot(a.x - b.x, a.z - b.z) < r + (b.radius ?? 0) + 3))
        throw new TerrainPlanError('areas', 'Leave at least 3 m of air between sky islands.')
    }
  }
  if (route && !water && low && edge === 'sea') throw new TerrainPlanError('edge', 'Raise every island clearing to at least 3.3 m or choose a dry edge.')
  if (route && Array.isArray(features)) {
    for (const { x, z } of features.filter(object)) {
      if (typeof x !== 'number' || typeof z !== 'number' || x < 0 || z < 0 || x > width || z > depth)
        throw new TerrainPlanError('features', 'Keep terrain feature centers inside the footprint.')
    }
  }
  if (!route && areas.some(a => a.height !== 0)) throw new TerrainPlanError('areas', 'Flat ground is at y=0. For changes in elevation choose journey or preserve.')
  for (const a of areas) {
    if (a.x < 0 || a.x > width || a.z < 0 || a.z > depth) throw new TerrainPlanError('areas', 'Keep area centers inside the footprint.')
  }
  const paths = hasTrails(plan.world) ? journeyPaths(areas, plan.world.paths) : []
  const slopes: string[] = []
  for (const [prev, a] of paths) {
    const radii = (prev.radius ?? 0) + (a.radius ?? 0)
    const distance = Math.hypot(a.x - prev.x, a.z - prev.z)
    const rise = Math.abs(a.height - prev.height)
    if (distance <= radii || rise > (distance - radii) * 0.4) {
      const needed = Math.ceil(radii + Math.max(1, 2.5 * rise))
      slopes.push(prev.name + ' to ' + a.name + ' needs ' + needed + ' m between centers (now ' + distance.toFixed(1) + ' m)')
    }
  }
  if (slopes.length) throw new TerrainPlanError('slope', 'Space areas farther apart or reduce height differences. ' + slopes.join('. '))
  const dryEdge = low && (theme === 'tropical' || theme === 'volcanic') ? 'rim' : undefined
  const understory = typeof trees === 'number' && trees > 0 &&
    (plan.world.understory ?? (theme === 'tropical' || theme === 'meadow' || theme === 'autumn'))
  const finish = hasRace(design.moments) ? areas.at(-1) : undefined
  const terrain = route
    ? { theme, seed, trees, understory, nightTrails: plan.world.nightTrails ?? (theme === 'spooky' || plan.world.lighting === 'night'),
      relief: relief ?? 4, edge: edge ?? dryEdge, style, features, boulders: 18,
      ...(edge === 'sky' && { skyIslands: true, edge: 'open', trees: 0, boulders: 0, understory: false }),
      ...(water && { floodLevel: water.position.y, base: water.position.y - water.params.depth,
        edge: edge === 'open' || edge === 'sea' ? 'open' : 'rim', style: 'hills', relief: 0.45 }),
      winding: true, clearTrailViews: true,
      ...(edge !== 'sky' && !water && { gradedTrails: true,
        ...(finish && design.moments?.some(m => m.trap) && { raceExits: true }),
        ...((finish || design.moments?.some(m => m.trap)) && { raceTrails: true }) }),
      sightline: [...new Set([areas[0].name, ...neighborsOf(areas[0], paths).map(p => p.name), ...(finish ? [finish.name] : [])])] }
    : { theme, seed, trees: 0, boulders: 0, edge: 'open', relief: 0, style: 'hills', winding: false,
      ...(paths.length && plan.world.nightTrails === true ? { nightTrails: true } : {}) }
  const origins = areas.length ? areas : [{ name: 'Center', x: width / 2, z: depth / 2, height: 0, radius: 2 }]
  const links = paths.map(([a, b]) => ({ from: a.name, to: b.name }))
  const pennants = finish && raceFork(areas, paths)
  const request = plannedTerrain({ type: 'buildModel', into: 'Terrain', starterGround: { width, depth }, terrain: { ...terrain, paths: links, pennants } },
    { ...design, origins }, links.length > 0 && typeof plan.world.trailMarker === 'string')
  if (!route || edge !== 'sky' || plan.world.skyScenery === false) return request
  const cameraSide = arrivalFace(areas[0], neighborsOf(areas[0], paths), design)
  const skyLayer = { size: [width, depth], areas: origins, paths: links, winding: terrain.winding, seed, theme, cameraSide }
  return { ...request, skyLayer }
}

function plannedTerrain(request: Entry, design?: RecordedDesign, markers = false) {
  const { terrain, ...model } = request
  if (!object(terrain) || !design?.footprint || !design.origins?.length ||
      design.origins.some(a => !Number.isFinite(a.radius)) ||
      new Set(design.origins.map(a => key(a.name))).size !== design.origins.length) {
    throw Error('Planned terrain needs a footprint and distinct named areas with radii.')
  }
  if ('size' in terrain || 'areas' in terrain || ['script', 'code', 'parent', 'position', 'rotation', 'scale', 'at', 'area'].some(k => k in model)) {
    throw Error('Planned terrain takes size and areas from plan_game and is placed at the origin. Use code for a custom transform.')
  }
  const areas = design.origins
  const paths = areas.slice(1).map((a, i) => ({ from: areas[i].name, to: a.name }))
  const wooded = typeof terrain.trees === 'number' && terrain.trees > 0 &&
    (terrain.understory || terrain.theme === 'meadow' || terrain.theme === 'autumn' || terrain.theme === 'snow' || terrain.theme === 'spooky')
  const options = { paths, winding: terrain.paths === undefined,
    ...(wooded ? { grove: areas[areas.length - 1].name } : {}), ...terrain, size: [design.footprint.width, design.footprint.depth], areas }
  const probes = []
  for (const target of design.groundTargets ?? []) {
    const area = target.area
    if (area !== undefined && !areas.some(a => key(a.name) === key(area))) continue
    const point = position(target, design)
    if (!point || point.x < 0 || point.z < 0 || point.x > options.size[0] || point.z > options.size[1]) continue
    probes.push([target.into, point.x, point.y, point.z])
  }
  const code = [
    'const ground=addons.terrain(JSON.parse(' + JSON.stringify(JSON.stringify(options)) + '))',
    'root.add(ground.group)',
    'addons.note(ground.areas,ground.sea)',
    terrain.pennants && 'if(ground.pennants) addons.note("RacePennants")',
    terrain.raceExits && 'for(const e of ground.exits??[]) addons.note("RaceExit",[ground.areas.findIndex(a=>a.name===e.area),...[e.x,e.y,e.z,e.radius].map(n=>+n.toFixed(2))])',
    terrain.skyIslands && 'const decks=ground.trails.map(({points},i)=>[i,...points[Math.floor(points.length/2)].map(n=>+n.toFixed(2))])\n' +
      'for(let i=0;i<decks.length;i+=12) addons.note("BridgeLandings",decks.slice(i,i+12))',
    areas.length > 1 && hasRace(design.moments) &&
      'const centers=ground.areas.map(a=>[a.x,a.height,a.z]),index=name=>ground.areas.findIndex(a=>a.name===name)\n' +
      'addons.note("RaceDistances",ground.trails.map(({from,to,points})=>{const a=index(from),b=index(to),p=[centers[a],...points,centers[b]];return [a,b,+p.slice(1).reduce((sum,q,i)=>sum+Math.hypot(q[0]-p[i][0],q[1]-p[i][1],q[2]-p[i][2]),0).toFixed(2)]}))',
    markers && 'const sites=(ground.markerSites?.()??[]).slice(0,' + MAX_MODEL_COPIES + ')\n' +
      'for(let i=0;i<sites.length;i+=16) addons.note("MarkerSites",sites.slice(i,i+16).map(p=>p.map(n=>+n.toFixed(2))))',
    areas.length > 1 && 'for(const {from,to,width,points} of ground.trails??[]) addons.note("Trail",from,to,width,points.map(p=>p.map(n=>+n.toFixed(2))))',
    probes.length && 'for(const [name,x,y,z] of ' + JSON.stringify(probes) + '){\n' +
      '  const h=ground.heightAt(x,z)\n' +
      '  if(Math.abs(h-y)>0.15) addons.note("Check planned Y",name,y,"ground",+h.toFixed(2))\n}'
  ].filter(Boolean).join('\n')
  return { ...model, code, position: { x: 0, y: 0, z: 0 } }
}

async function displayTransform(call: BrowserCall, signal: AbortSignal) {
  const result: unknown = JSON.parse(await call('read_file', { path: 'scene.json' }, signal))
  signal.throwIfAborted()
  const scene: unknown = object(result) && typeof result.content === 'string' ? JSON.parse(result.content) : null
  return displayPlacement(scene)
}

export interface TargetSpec {
  setSize?: number[]
  placePrefab?: { slug: string; name: string; params?: Entry; offset?: number[] }
  nearSpawn?: boolean
  into: string
  at?: number[]
  face?: number[] | 'spawn' | 'center' | { area: string }
  area?: string
  parent?: string
  script?: string
  /** A placed copy of this model: it shares the model's file, so the model's writer is not told to leave room for it. */
  copyOf?: string
}

export type CopyTarget = ModelCopy & { at?: number[]; area?: string; face?: TargetSpec['face']; rootName?: string }

export function placementTargets(models: (TargetSpec & { also?: Array<string | CopyTarget> })[]): TargetSpec[] {
  const targets: TargetSpec[] = [...models]
  for (const model of models) {
    for (const copy of model.also ?? []) {
      if (typeof copy === 'string') continue
      const { into, at, area, face, rootName } = copy
      let placePrefab: TargetSpec['placePrefab']
      if (rootName !== undefined) {
        if (!at || !model.placePrefab || typeof rootName !== 'string' || !rootName.trim())
          throw Error('A copy with rootName needs at and a main model with placePrefab.')
        if (model.placePrefab.slug === 'builtin:work-station' && model.placePrefab.offset?.some(v => v !== 0))
          throw Error('Use floor-based station art for repeated stations. Omit the custom surface offset or place each separately.')
        placePrefab = { ...model.placePrefab, name: rootName }
      }
      if (at === undefined && area === undefined && face === undefined) continue
      if (!at || model.script || model.nearSpawn) throw Error('Use at on each new copy. Omit copy placements for revisions and nearSpawn.')
      if (/^\d+$/.test(into)) throw Error(`Omit at for the existing target ${into}: a placed copy is a new entity with its own name.`)
      // a copy sits in the same frame as its model: under a parent, at is local to it
      targets.push({ into, at, area, face, placePrefab, parent: model.parent, copyOf: model.into })
    }
  }
  return targets
}

export function layoutNotes(models: TargetSpec[], placed: ReadonlyMap<string, string>, design?: PlacementDesign) {
  const opening = firstOpening(design?.moments)
  const points = models.flatMap(model => {
    if (!model.at || !placed.has(model.into) || model.placePrefab?.params?.supply === 'look only') return []
    const at = position({ ...model }, design)
    if (!at) return []
    const [x, y, z] = model.placePrefab?.offset ?? [0, 0, 0]
    const yaw = placementYaw({ ...model }, at, design)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    return [{ name: model.into, root: model.placePrefab?.name, setSize: model.setSize, copyOf: model.copyOf, parent: model.parent ?? '0', c, s, oriented: !!model.face, arrival: object(model.face),
      x: at.x + c * x + s * z, y: at.y + y, z: at.z - s * x + c * z }]
  })
  const notes = new Map<string, string>()
  const target = opening && points.find(p => p.parent === '0' && (p.name === opening.entity || p.root === opening.entity))
  for (const origin of points) {
    const local = ([x, y, z]: number[]) => [
      origin.c * (x - origin.x) - origin.s * (z - origin.z), y - origin.y,
      origin.s * (x - origin.x) + origin.c * (z - origin.z)
    ].map(n => Number(n.toFixed(3)))
    const nearest = points.filter(p => p !== origin && p.parent === origin.parent && p.copyOf !== origin.name)
      .map(p => ({ name: p.name, delta: local([p.x, p.y, p.z]) }))
      .filter(({ delta: [x, , z] }) => !origin.setSize ||
        (Math.abs(x) <= origin.setSize[0] / 2 && Math.abs(z) <= origin.setSize[1] / 2))
      .sort((a, b) => Math.hypot(...a.delta) - Math.hypot(...b.delta))
      .slice(0, origin.setSize ? 24 : 6)
    const copies = points.filter(p => p.copyOf === origin.name).length
    const setting = origin.setSize
      ? '\nBuild one continuous setting centred at local zero, ' + origin.setSize[0] + ' m wide by ' + origin.setSize[1] +
        ' m deep. Ground is y=0. Tie the separate props together with themed paths or flooring just above grade. ' +
        'Frame the approach with clusters at different heights and a distinct landmark. Keep entrances clear. Reserve space behind spawn for the third-person camera, including through noncolliding scenery. ' +
        'Give receding routes a destination, bend or portal. Build a layered silhouette behind the action and foreground details close to the player. Leave exits open for expansion.'
      : ''
    let approach = ''
    if (opening && origin.parent === '0') {
      if (origin.setSize) {
        const lane = { spawn: local(opening.spawn), stand: local(opening.stand),
          target: target && local([target.x, target.y, target.z]) }
        const [x, y, z] = lane.spawn
        const toward = (p: number[]) => Math.hypot(p[0] - x, p[2] - z)
        const aim = toward(lane.stand) > 0.1 ? lane.stand : lane.target
        if (aim && toward(aim) > 0.1) {
          const back = 6 / toward(aim)
          const camera = [x + (x - aim[0]) * back, y + 3, z + (z - aim[2]) * back].map(n => Number(n.toFixed(2)))
          approach = '\nKeep a 3 m wide sightline from the estimated trailing camera at local ' + JSON.stringify(camera) +
            ' to the player and first action. Move walls, foliage, glowing surfaces and overhead details outside this view.'
        }
        approach += '\nOpening in your local metres ' + JSON.stringify(lane) +
          '. Keep a 1.5 m wide walking lane from spawn to stand, with a clear view and reach to the target. Put furniture beside the lane.'
      } else if (origin === target || target?.copyOf === origin.name) {
        const point = origin === target ? ' from local ' + JSON.stringify(local(opening.stand)) : ' on every copy'
        approach = '\nThe player acts here first. Make the moving or touchable part distinct and reachable' + point + '.'
      }
    }
    if (origin.arrival) approach += '\nPlayers arrive from local -Z. For an enterable structure keep a continuous clear opening at least 2 m wide and 3 m high from that side to the center, including through trim and steps.'
    const direction = setting + approach + (origin.oriented ? '\nAuthor the front facing local -Z. The editor turns this piece and these relative offsets already account for the turn.' : '') +
      (copies ? `\nThe editor also places ${copies} ${copies === 1 ? 'copy' : 'copies'} of this piece. Build one.` : '')
    if (!nearest.length) {
      if (direction) notes.set(origin.name, direction)
      continue
    }
    const offsets = nearest.map(p => [p.name, ...p.delta])
    notes.set(origin.name, direction + '\nOther pieces ordered separately [name,dx,dy,dz] in metres from your origin: ' +
      JSON.stringify(offsets) + '. Leave room for them and their approaches. Build only your piece.')
  }
  return notes
}

export async function createTargets(models: TargetSpec[], design: PlacementDesign | undefined,
  call: BrowserCall, signal: AbortSignal) {
  if (models.some(m => m.face !== undefined && !m.at)) throw Error('Give face with at on a new target only.')
  const display = models.find(m => m.nearSpawn)
  if (display && (models.length !== 1 || display.at !== undefined || display.area !== undefined ||
    display.placePrefab !== undefined || display.parent !== undefined || display.script !== undefined)) throw Error('Use nearSpawn alone for one new model.')
  const transform = display && await displayTransform(call, signal)
  const targets = models.filter(m => m.placePrefab !== undefined || m.nearSpawn || m.at !== undefined || m.area !== undefined || m.parent !== undefined)
  const ids = new Map<string, string>()
  const failures = new Map<string, string>()
  const roots = new Map<string, string>()
  if (!targets.length) return { ids, failures, roots }
  if (targets.length > 200) throw Error('Split this layout across smaller batches of at most 200 new targets.')
  const names = new Set(models.map(m => key(m.into)))
  const parents: Entry[] = []
  const slugs = new Set<string>()
  const prepared = targets.map(m => {
    const slug = modelSlug(m.into)
    if (!slug || slug.length > 60 || slugs.has(slug) || m.into.length > 100 || /^\d+$/.test(m.into)) {
      throw Error('Give new models distinct nonnumeric names with unique source filenames.')
    }
    slugs.add(slug)
    if (m.script || (!transform && !Array.isArray(m.at)) || (m.parent !== undefined && (typeof m.parent !== 'string' || !m.parent.trim()))) {
      throw Error('Include at:[x,y,z] for a new target. Omit at, area and parent to refine an existing one.')
    }
    if (m.copyOf && failures.has(m.copyOf)) {
      failures.set(m.into, 'Retry with the corrected source model ' + m.copyOf)
      return
    }
    let frame
    try {
      const point = transform?.position ?? position({ ...m }, design)
      frame = transform ?? { position: point, ...orientation({ ...m }, point, design) }
    } catch (error) {
      if (!(error instanceof Error)) throw error
      failures.set(m.into, error.message)
      return
    }
    if (!m.placePrefab) return { model: m, frame }
    const { slug: ref, name, params, offset } = m.placePrefab
    const samePickup = ref === 'builtin:pickup-item' && typeof name === 'string' && key(name) === key(m.into)
    if (typeof name !== 'string' || !name.trim() || name.length > 100 || (!samePickup && names.has(key(name))) ||
      typeof ref !== 'string' || !ref.trim() || (params !== undefined && !object(params))) {
      throw Error('Give each placePrefab a distinct root name, a catalog slug and optional params object.')
    }
    if (ref === 'builtin:pickup-item' && offset?.some(v => v !== 0)) throw Error('Center pickup art on its root. Omit the offset.')
    names.add(key(name))
    const index = parents.push({ type: 'placePrefab', name, slug: ref, params, parent: m.parent, ...frame }) - 1
    return { model: m, index, frame: { position: position({ at: offset ?? [0, 0, 0] }, undefined) } }
  })
  if (failures.size === models.length) throw Error([...failures.values()].join(' '))
  const used = new Set<string>()
  const placed = parents.length ? await placeBatch(parents, 'placePrefab', call, signal, used) : []
  const children: (Entry & { name: string })[] = []
  for (const item of prepared) {
    if (!item) continue
    const { model, frame, index } = item
    let parent = model.parent
    if (index !== undefined && model.placePrefab) {
      const { id, visualId, error } = placed[index]
      if (id) roots.set(model.placePrefab.name, id)
      if (error !== undefined || !id) {
        failures.set(model.into, error || 'Inspect the prefab before retrying.')
        continue
      }
      const slug = model.placePrefab.slug
      if (slug === 'builtin:pickup-item') {
        ids.set(model.into, id)
        continue
      }
      if (slug === 'builtin:work-station') {
        if (visualId) ids.set(model.into, visualId)
        else failures.set(model.into, 'Inspect the placed station. Build into its existing surface by ID.')
        continue
      }
      parent = id
    }
    children.push({ type: 'createEntity', name: model.into, ...(parent ? { parent } : {}), components: { Transform: frame } })
  }
  const created = await placeBatch(children, 'createEntity', call, signal, used)
  children.forEach(({ name }, i) => {
    const { id, error } = created[i]
    if (id && error === undefined) ids.set(name, id)
    else failures.set(name, error || 'Inspect the target before retrying.')
  })
  return { ids, failures, roots }
}

async function placeBatch(requests: Entry[], type: 'createEntity' | 'placePrefab', call: BrowserCall,
  signal: AbortSignal, used: Set<string>) {
  if (!requests.length) return []
  const prefab = type === 'placePrefab'
  const result: unknown = JSON.parse(await call('scene_request', {
    request: { type: 'batch', requests }, label: prefab ? 'Placing model behaviors' : 'Placing model targets'
  }, signal))
  signal.throwIfAborted()
  if (!object(result) || !Array.isArray(result.results) || result.cutShort) {
    throw Error('Unconfirmed placements. Inspect the scene before retrying.')
  }
  const rows: unknown[] = result.results
  const shared = object(result.same) ? result.same[type] : undefined
  return requests.map((_, i) => {
    const row = rows[i]
    const ok = object(row) && row.ok === true
    const data = { ...(object(shared) ? shared : {}), ...(ok && object(row.result) ? row.result : {}) }
    const raw = prefab ? data.rootId : data.id
    const id = ok && typeof raw === 'string' && /^[1-9]\d*$/.test(raw) && !used.has(raw) ? raw : undefined
    if (id) used.add(id)
    const problems = prefab ? data.problems : data.failed
    const error = object(row) && typeof row.error === 'string' ? row.error.slice(0, 200)
      : Array.isArray(problems) && problems.length ? problems.join(', ').slice(0, 200)
      : id ? undefined : 'Inspect the target and its Transform before retrying.'
    const visualId = id && prefab && typeof data.visualId === 'string' && /^[1-9]\d*$/.test(data.visualId) &&
      !used.has(data.visualId) ? data.visualId : undefined
    if (visualId) used.add(visualId)
    return { id, error, visualId }
  })
}
