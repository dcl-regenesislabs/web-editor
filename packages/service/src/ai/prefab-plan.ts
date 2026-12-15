import { Type } from '@earendil-works/pi-ai'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { GAME_PLAN_SCHEMA, type RecordedDesign } from './game-plan.ts'
import type { BrowserCall } from './types.ts'

export const PART_PLAN_DESCRIPTION = `Record a complete playable design once. Budget about 2,000 characters for an open brief. Write compact facts and numbers, one thought per field. When the creator supplies a design, copy it word for word including every number, even when that takes more space. Put each detail in one place. Supply areas and progression unless creatorScope applies. The look and place go to every model writer. Choose specific actions the setting makes possible, a real decision, a later change of strategy and a visible payoff.`

const intent = (description: string) => Type.String({ minLength: 40, maxLength: 1000, description })

export const PART_PLAN_SCHEMA = Type.Object({
  ...GAME_PLAN_SCHEMA.properties,
  game: intent('Title, player role, setting and concrete goal.'),
  look: intent('Art direction. Distinct silhouette, moving parts and scale from the gameplay camera. Specify finishes and palette.'),
  place: intent('Camera, spatial composition and approach. Enter inside a world with depth, enclosure and a reveal. Area details below.'),
  screen: intent('World cues and essential HUD, including touch controls and requested languages.'),
  loop: intent('State owner, input and decision. Identify alternatives, cue and payoff. For co-op include roles and handoffs.'),
  content: intent('Opening action and a later twist that changes strategy. Give actual values and a discovery off the route.'),
  session: intent('Progress across visits in an open-ended world or across rounds. Include relevant timing, scoring, recovery and retry.'),
  feedback: intent('Action-specific body motion, prop contact, sound and visible result. Interrupted state and reset.'),
  firstTenSeconds: intent('Visible goal, usable first action and response. Account for late joiners in a shared game.'),
  parts: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }), {
    minItems: 1, maxItems: 24,
    description: 'Search terms for individual behaviors and visual parts. Use short words. The plan returns matching prefab refs in one lookup.'
  }))
})

export const PLACEMENT_RULE = `Include parts in plan_game. Its catalog matches are data. Use exact refs as placePrefab slugs. Read relevant guides once.
In a scene_request batch use at:[x,y,z] on placePrefab or createEntity. With area:"planned area name", at is an offset from its planned ground center. Otherwise it is a world position or a local offset under parent. For new models include at and optional area or parent directly in build_models. This creates the targets for you. Omit placement on existing targets and refinements.
For planned outdoor ground use scene_request {type:"buildModel",into:"Terrain",terrain:{theme,seed,paths,features,...}}. Use only for fresh ground. Preserve existing creator features and paths. Size, origin and areas come from the plan. Omit paths to join consecutive areas or give explicit {from,to,width?} paths. Use the full addons.terrain options and choose details for this world. Use ordinary code for custom geometry.
Resolve build avatarMotion.actions.issues in the normal repair pass. Check custom scripts before changing a flagged binding. These static checks cannot prove visible motion or a complete progression.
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
const isLayout = (r: unknown): r is Entry => object(r) && (r.type === 'placePrefab' || r.type === 'createEntity') &&
  ['area', 'at', 'copies', 'children'].some(k => k in r)
const key = (name: string) => name.trim().toLowerCase()

function position(entry: Entry, design: Pick<RecordedDesign, 'origins'> | undefined) {
  if (entry.at === undefined && entry.area === undefined) return undefined
  const at = entry.at ?? [0, 0, 0]
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) throw Error('at needs three finite coordinates.')
  if (entry.position !== undefined) throw Error('Choose either position or at.')
  const [x, y, z] = at as number[]
  if (entry.area === undefined) return { x, y, z }
  if (entry.parent !== undefined && entry.parent !== '0') throw Error('A child uses local coordinates. Remove area.')
  const matches = design?.origins?.filter(p => typeof entry.area === 'string' && key(p.name) === key(entry.area))
  if (matches?.length !== 1) throw Error('Unknown or ambiguous planned area. Use a unique area name or world coordinates.')
  const center = matches[0]
  return { x: center.x + x, y: center.height + y, z: center.z + z }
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
    const { at, area, copies, children, ...base } = entry
    if (copies !== undefined) {
      if (entry.type !== 'placePrefab' || !Array.isArray(copies) || copies.length === 0) throw Error('Give placePrefab at least one copy.')
      for (const copy of copies) {
        if (!object(copy) || typeof copy.name !== 'string' || !copy.name.trim() ||
          Object.keys(copy).some(k => !['name', 'at', 'area', 'params', 'scale'].includes(k))) {
          throw Error('Each copy needs a unique name and accepts at, area, scale or params.')
        }
        const params = { ...(object(entry.params) ? entry.params : {}), ...(object(copy.params) ? copy.params : {}) }
        add({ ...base, at, area, children, ...copy, params }, depth)
      }
      return
    }
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (name) {
      if (name.length > 100 || names.has(key(name))) throw Error('Use distinct layout names of at most 100 characters.')
      names.add(key(name))
    }
    const point = position(entry, design)
    if (entry.type === 'createEntity' && point) {
      const components = object(base.components) ? base.components : {}
      const transform = object(components.Transform) ? components.Transform : {}
      if (transform.position !== undefined) throw Error('Choose either Transform.position or at.')
      base.components = { ...components, Transform: { ...transform, position: point } }
    } else if (point) base.position = point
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

function plannedTerrain(request: Entry, design?: RecordedDesign) {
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
  const options = { paths, ...terrain, size: [design.footprint.width, design.footprint.depth], areas }
  const code = 'const ground=addons.terrain(JSON.parse(' + JSON.stringify(JSON.stringify(options)) + '))\n' +
    'root.add(ground.group)\naddons.note(ground.areas,ground.sea)'
  return { ...model, code, position: { x: 0, y: 0, z: 0 } }
}

async function displayTransform(call: BrowserCall, signal: AbortSignal) {
  const result: unknown = JSON.parse(await call('read_file', { path: 'scene.json' }, signal))
  signal.throwIfAborted()
  const scene: unknown = object(result) && typeof result.content === 'string' ? JSON.parse(result.content) : null
  const spawns = object(scene) && Array.isArray(scene.spawnPoints) ? scene.spawnPoints.filter(object) : []
  const spawn = spawns.find(s => s.default === true) ?? spawns[0]
  const origin = spawn?.position
  const target = spawn?.cameraTarget
  const settings = object(scene) && object(scene.scene) ? scene.scene : {}
  if (object(origin) && object(target) && typeof settings.base === 'string' && Array.isArray(settings.parcels)) {
    const [bx, bz] = settings.base.split(',').map(Number)
    const dx = Number(target.x) - Number(origin.x)
    const dz = Number(target.z) - Number(origin.z)
    const length = Math.hypot(dx, dz)
    const y = origin.y
    if (Number.isFinite(y) && length > 0) {
      for (const forward of [2.5, 1.75]) for (const offset of [-1.2, 1.2]) {
        const x = Number(origin.x) + (forward * dx + offset * dz) / length
        const z = Number(origin.z) + (forward * dz - offset * dx) / length
        if (!settings.parcels.includes(`${bx + Math.floor(x / 16)},${bz + Math.floor(z / 16)}`)) continue
        const half = Math.atan2(x - Number(origin.x), z - Number(origin.z)) / 2
        return { position: { x, y, z }, rotation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) } }
      }
    }
  }
  throw Error('No usable starting view. Specify an explicit at:[x,y,z].')
}

export interface TargetSpec {
  nearSpawn?: boolean
  into: string
  at?: number[]
  area?: string
  parent?: string
  script?: string
}

export async function createTargets(models: TargetSpec[], design: Pick<RecordedDesign, 'origins'> | undefined,
  call: BrowserCall, signal: AbortSignal) {
  const display = models.find(m => m.nearSpawn)
  if (display && (models.length !== 1 || display.at !== undefined || display.area !== undefined ||
    display.parent !== undefined || display.script !== undefined)) throw Error('Use nearSpawn alone for one new model.')
  const transform = display && await displayTransform(call, signal)
  const targets = models.filter(m => m.nearSpawn || m.at !== undefined || m.area !== undefined || m.parent !== undefined)
  const ids = new Map<string, string>()
  const failures = new Map<string, string>()
  if (!targets.length) return { ids, failures }
  const slugs = new Set<string>()
  const requests = targets.map(m => {
    const slug = modelSlug(m.into)
    if (!slug || slug.length > 60 || slugs.has(slug) || m.into.length > 100 || /^\d+$/.test(m.into)) {
      throw Error('Give new models distinct nonnumeric names with unique source filenames.')
    }
    slugs.add(slug)
    if (m.script || (!transform && !Array.isArray(m.at)) || (m.parent !== undefined && (typeof m.parent !== 'string' || !m.parent.trim()))) {
      throw Error('Include at:[x,y,z] for a new target. Omit at, area and parent to refine an existing one.')
    }
    return { type: 'createEntity', name: m.into, ...(m.parent ? { parent: m.parent } : {}),
      components: { Transform: transform ?? { position: position({ ...m }, design) } } }
  })
  const result: unknown = JSON.parse(await call('scene_request', {
    request: { type: 'batch', requests }, label: 'Placing model targets'
  }, signal))
  signal.throwIfAborted()
  if (!object(result) || !Array.isArray(result.results)) throw Error('Unconfirmed target placements. Inspect the scene before retrying.')
  const rows: unknown[] = result.results
  const used = new Set<string>()
  for (const [i, target] of targets.entries()) {
    const row = rows[i]
    const data = object(row) && row.ok === true && object(row.result) ? row.result : undefined
    const id = data?.id
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || used.has(id) || (Array.isArray(data?.failed) && data.failed.length)) {
      const reason = object(row) && typeof row.error === 'string' ? row.error.slice(0, 200) : 'Inspect the target and its Transform before retrying.'
      failures.set(target.into, reason)
      continue
    }
    used.add(id)
    ids.set(target.into, id)
  }
  return { ids, failures }
}
