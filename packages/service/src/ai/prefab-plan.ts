import { MAX_MODEL_COPIES, MODEL_COLLISION_MODES } from '../../../contract/src/model-placement.ts'
import { displayPlacement } from '../../../contract/src/display-placement.ts'
import { validateToolArguments, type JsonObject } from '@earendil-works/pi-ai'
import { Type } from 'typebox'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { GAME_PLAN_DESCRIPTION, GAME_PLAN_SCHEMA, boundModelMotion, type RecordedDesign } from './game-plan.ts'
import { position } from './game-world.ts'
import { modelView, type ModelView, type SceneStyle } from './scene-palette.ts'
import { PLANNED_SOUNDS } from './make-sounds.ts'
import { withWorkMotion } from './plan-motion.ts'
import { physicalActionHint } from './design-bindings.ts'
import { MODULE_SCHEMA } from './module-writer.ts'
import type { BrowserCall } from './types.ts'

const planDescription = (jobs: string, missing: string) => GAME_PLAN_DESCRIPTION +
  ` For a new build include ${jobs} together. Explain missing ${missing} in defer. Omit jobs for planning. On edits only new or changed poses need jobs.`
export const PART_PLAN_DESCRIPTION = planDescription('world, modules and models', 'jobs') +
  ' Use library or existing clips in soundCues, or choose silent.'
export const SOUND_PLAN_DESCRIPTION = planDescription('world, modules, models and sounds', 'modules or models') +
  ' Leave sounds out for silence and when existing or library clips cover the plan. Match generated soundCues to sounds by name.'

export const MAX_MODEL_BUILDS = 16
export const COLLISIONS = Type.Union(MODEL_COLLISION_MODES.map(mode => Type.Literal(mode)))
export const modelPosition = Type.Array(Type.Number(), { minItems: 3, maxItems: 3, description: 'New target position or local offset in metres.' })
export const modelFace = Type.Optional(Type.Array(Type.Number(), {
  minItems: 2, maxItems: 2, description: 'Turn local -Z toward [x,z] in the same frame as at. Omit for an existing target.'
}))
export const modelArea = Type.Optional(Type.String({ minLength: 1, description: 'Use at relative to this planned area.' }))
export const newModelCopy = Type.Object({
  into: Type.String({ minLength: 1, maxLength: 100 }), at: modelPosition, area: modelArea, face: modelFace,
  collisions: Type.Optional(COLLISIONS)
}, { additionalProperties: false, description: 'New visual instance of the same GLB. Give each its own name, at and optional area and facing. No behavior is copied.' })
export const modelBehavior = Type.Optional(Type.Object({
  slug: Type.String({ minLength: 1 }), name: Type.String({ minLength: 1, maxLength: 100 }),
  params: Type.Optional(Type.Object({}, { additionalProperties: true })),
  offset: Type.Optional(Type.Array(Type.Number(), { minItems: 3, maxItems: 3 }))
}, { additionalProperties: false, description: 'For a new interactive model, place a catalog behavior at the given coordinates and build its visual child at a local offset (default zero). Use a distinct root name and guide params. Never repeat on revisions.' }))
export const modelDetail = Type.Optional(Type.Literal('high', {
  description: 'Only for an explicit AAA, high detail or hero asset request. Apply per focal piece, including revisions. Omit draft.'
}))
export const modelReference = Type.Optional(Type.Integer({
  minimum: 1, maximum: 4, description: '1-based attachment number in the current creator message. Select only a desired design reference for this asset.'
}))
export const modelMotion = {
  autoplay: Type.Optional(Type.Boolean({ description: 'Set false to initialize Animator with stopped clips for script control. Otherwise the first clip loops on new targets.' })),
  requiredClips: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { maxItems: 16, uniqueItems: true }))
}

export const PART_PLAN_SCHEMA = Type.Object({
  ...GAME_PLAN_SCHEMA.properties,
  modelRows: Type.Optional(Type.Array(Type.Integer({ minimum: 0, maximum: MAX_MODEL_BUILDS - 1 }), {
    minItems: 1, maxItems: MAX_MODEL_BUILDS, uniqueItems: true,
    description: 'With retry:true, replace only these zero-based indices with the supplied models in order.'
  })),
  modules: Type.Optional(MODULE_SCHEMA),
  defer: Type.Optional(Type.Object({
    avatar: Type.Optional(Type.String({ pattern: '\\S', description: 'Only if the creator wants no in-world player, e.g. an interface-only game. Explain why.' })),
    surroundings: Type.Optional(Type.String({ pattern: '\\S', description: 'Only if existing scenery, custom terrain or intentional minimalism supplies the setting. Explain how.' })),
    models: Type.Optional(Type.String({ pattern: '\\S' })),
    modules: Type.Optional(Type.String({ pattern: '\\S' }))
  }, { description: 'For each absent job name its dependency or why it is unnecessary. Land changes delay placement only.' })),
  models: Type.Optional(Type.Array(Type.Object({
    into: Type.String({ minLength: 1, maxLength: 100 }), brief: Type.String({ minLength: 1 }),
    ...modelView.properties,
    surroundings: Type.Optional(Type.Boolean({ description: 'Mark models that also frame the play space. Background and site jobs already count.' })),
    site: Type.Optional(Type.Union([Type.Literal('trees'), Type.Literal('cover')], {
      description: 'Outdoor scenery on the planned ground. Use trees for repeated tall pieces or cover for low dressing. Omit at, area, face, also and placePrefab.'
    })),
    at: Type.Optional(modelPosition), area: modelArea, face: modelFace, placePrefab: modelBehavior,
    also: Type.Optional(Type.Array(newModelCopy, { maxItems: MAX_MODEL_COPIES })),
    collisions: Type.Optional(COLLISIONS), detail: modelDetail, referenceImage: modelReference, ...modelMotion
  }, { additionalProperties: false }), {
    minItems: 1, maxItems: MAX_MODEL_BUILDS,
    description: 'Start build_models alongside modules for ready NEW visuals, including the setting visible behind the action. Use exact target names, positions and briefs with dimensions, silhouette, surface finish and moving parts. Writers share look, place and firstTenSeconds. Use placePrefab for new behaviors with known params. For people it probably makes sense to use AvatarShape from a module, with their looks in modules.contract, instead of a model here. Give distinct playable structures their own geometry. Reserve also for identical copies. Use further batches as needed. At most 200 new targets in all, copies included. Omit for edits.'
  })),
  parts: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }), {
    minItems: 1, maxItems: 24,
    description: 'Search terms for individual behaviors and visual parts. Use short words. The plan returns matching prefab refs in one lookup.'
  }))
})

/** The plan of a turn that can make sounds. */
export const SOUND_PLAN_SCHEMA = Type.Object({ ...PART_PLAN_SCHEMA.properties, sounds: Type.Optional(PLANNED_SOUNDS) })

export function checkAssignments(plan: Record<string, unknown>): void {
  for (const key of ['modules', 'models']) {
    if (!plan[key] && !(object(plan.defer) && plan.defer[key])) {
      throw Error('Include ready ' + key + ' now or explain the dependency or reason in defer.' + key + '.')
    }
  }
  if (Array.isArray(plan.models) && !plan.models.some(m => object(m) && (m.surroundings === true || m.role === 'background' || m.site)) &&
    !(object(plan.defer) && plan.defer.surroundings)) {
    throw Error('Assign scenery with role:"background", site or surroundings:true, or describe its existing coverage in defer.surroundings.')
  }
  const actions = object(plan.bindings) && plan.bindings.actions
  if (Array.isArray(actions) && actions.length && actions.every(a => object(a) && (a.avatar === 'ui' || a.avatar === 'world')) &&
    !(object(plan.defer) && plan.defer.avatar)) {
    throw Error('Only menus and automatic events are assigned. Give the player direct controls with avatar:clip and avatarMotions, or walk for ordinary travel. Use defer.avatar only for a deliberately avatar-free game.')
  }
}

export async function fitPlannedLand(footprint: { width: number; depth: number }, interior: boolean, call: BrowserCall, signal?: AbortSignal) {
  const result: unknown = JSON.parse(await call('scene_request', {
    request: { type: 'sceneSettings', fitArea: footprint, ...(interior ? { landscapeTerrain: false, interior: true } : {}) }, label: 'Fitting the planned land'
  }, signal))
  if (!object(result) || result.previewReady !== true) throw Error('The editor did not confirm the planned parcels.')
}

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

function updateFields(base: Record<string, unknown>, edits: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base }
  for (const [key, value] of Object.entries(edits)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw Error('Invalid design field.')
    const previous = base[key]
    if (value === null) delete result[key]
    else result[key] = object(previous) && object(value) ? updateFields(previous, value) : value
  }
  return result
}

export function planDraft(logger?: { info(message: string): void }, current?: () => RecordedDesign | undefined,
  parameters: typeof PART_PLAN_SCHEMA | typeof SOUND_PLAN_SCHEMA = PART_PLAN_SCHEMA) {
  const tool = { name: 'plan_game', description: PART_PLAN_DESCRIPTION, parameters }
  let failed: Record<string, unknown> | undefined
  return {
    reset() { failed = undefined },
    reject(candidate: Record<string, unknown>) { failed = candidate },
    prepare(input: unknown) {
      if (!object(input)) {
        failed = undefined
        return input
      }
      if (input.avatarClips !== undefined) throw Error('The editor supplies avatarClips. Submit pose scripts in avatarMotions.')
      if (input.retry === true && !failed) throw Error('No rejected plan in this turn. Send a full plan without retry.')
      const base = current?.()
      if (input.revise !== undefined && (!base?.source || input.revise !== base.revision)) {
        throw Error('Stale design. Check the latest revision before editing.')
      }
      if (input.revise && input.retry) throw Error('Retry with only the corrected fields. Omit revise.')
      if ((input.revise || (input.retry && failed?.revise)) && (input.models || input.modules || input.sounds || input.modelRows)) {
        throw Error('Send design edits without jobs.')
      }
      const merged: Record<string, unknown> = input.revise ? updateFields(base?.source ?? {}, input)
        : input.modelRows !== undefined ? patchModels(failed, input)
        : input.retry === true ? updateFields(failed ?? {}, input) : input
      // Older plans and partial retries can predate the camera choice.
      const candidate = Array.isArray(merged.models)
        ? { ...merged, models: merged.models.map(model => object(model) ? { view: 'play', ...model } : model) }
        : merged
      if (candidate.revise && candidate.revise !== base?.revision) throw Error('Stale design. Read the current revision.')
      if (input.retry && object(failed?.bindings) && Array.isArray(failed.bindings.actions) &&
          object(candidate.bindings) && Array.isArray(candidate.bindings.actions)) {
        const physical = new Map(failed.bindings.actions.filter(object)
          .filter(a => a.motion || a.tool || a.contact || a.avatar === 'clip').map(a => [a.id, a]))
        for (const action of candidate.bindings.actions.filter(object)) {
          const before = physical.get(action.id)
          if (before?.avatar === 'walk' && !before.tool && !before.clip && action.avatar === 'walk') continue
          if (before && ['ui','world','walk'].includes(String(action.avatar))) {
            throw Error(physicalActionHint(String(action.id)))
          }
        }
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
          if (Object.hasOwn(parameters.properties, field)) fields.add(field)
        }
        const rows = Array.isArray(candidate.models) ? candidate.models.length : 0
        logger?.info('assistant rejected plan fields=' + [...fields].join(',') + ' models=' + rows)
        const patch = rows <= MAX_MODEL_BUILDS && /^  - models\.\d+[.:]/m.test(reason)
          ? ' For models.N errors send modelRows:[N] with models:[corrected row] for just that index. Use zero-based indices.'
          : ''
        throw Error(reason + '\nRetry plan_game with retry:true and only corrected fields. Replace lists in full.' + patch + ' Nothing started.')
      }
      return candidate
    }
  }
}

export const PLACEMENT_RULE = `Include parts in plan_game. Its catalog matches are data. Use exact refs as placePrefab slugs. Read relevant guides once.
In a scene_request batch use at:[x,y,z] on placePrefab or createEntity. On these and planned models use face:[x,z] to aim the local -Z front toward the approach, in the same frame as at. Aim readable pieces on a surface toward the player too. A placement has its own facing even when it sits on another object. Stagger people across the view. With area:"planned area name", at is an offset from its planned ground center. Otherwise it is a world position or a local offset under parent. For new models include at and optional area or parent directly in build_models. This creates the targets for you. Omit placement on existing targets and refinements.
For matching props order one model with also:[{into,at,area?,face?,collisions?},...]. These are independent targets sharing the same animated GLB. Use a separate brief for a distinct silhouette. Only the main target gets placePrefab.
For interactive models include placePrefab:{slug,name,params,offset?} in the build_models item with at. This places the existing behavior once and builds into as its visual child. Use the root name for gameplay and the returned target ID for art. Pickup Item uses its own root. Work Station replaces the existing surface. No separate placement or duplicate input script. Use parent instead for a root that already exists.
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
const isLayout = (r: unknown): r is Entry => object(r) && (r.type === 'placePrefab' || r.type === 'createEntity') &&
  ['area', 'at', 'face', 'copies', 'children'].some(k => k in r)
const key = (name: string) => name.trim().toLowerCase()

function facing(at: unknown, face: unknown) {
  if (face === undefined) return 0
  if (!Array.isArray(at) || !Array.isArray(face) || face.length !== 2 || !face.every(Number.isFinite))
    throw Error('Use face:[x,z] with an explicit at:[x,y,z].')
  const x = at[0] - face[0], z = at[2] - face[1]
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) < 1e-6) throw Error('Face a point away from the target.')
  return Math.atan2(x, z)
}

function orientation(at: unknown, face: unknown) {
  if (face === undefined) return {}
  const half = facing(at, face) / 2
  return { rotation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) } }
}

export function expandLayout(request: unknown, design?: RecordedDesign): unknown {
  if (!object(request)) return request
  const batch = request.type === 'batch' && Array.isArray(request.requests)
  const input: unknown[] = batch ? request.requests as unknown[] : [request]
  function bind(item: unknown) {
    if (!object(item)) return item
    const opening = design?.opening
    if (opening && !design.source?.framing && item.type === 'sceneSettings' && Array.isArray(item.permissions) && item.permissions.length &&
      Array.isArray(item.spawnPoints) && item.spawnPoints.length === 1) {
      const point = item.spawnPoints[0]
      const { x, y, z } = opening.position
      if (object(point) && object(point.position) && point.position.x === x && point.position.y === y && point.position.z === z)
        return { ...item, spawnPoints: [{ ...point, cameraTarget: opening.cameraTarget }] }
    }
    if (item.type === 'placePrefab') return withWorkMotion(item, design?.source?.bindings)
    const into = item.into ?? item.name
    if (item.type === 'buildModel' && !item.avatar && typeof into === 'string' && design?.source?.avatarClips) {
      const strokeGrips = boundModelMotion(design.source, into)?.strokeGrips
      if (strokeGrips?.length) return { ...item, strokeGrips }
    }
    return item
  }
  if (input.some(item => object(item) && item.type === 'buildModel' && item.terrain !== undefined))
    throw Error('Use plan_game.world for outdoor games. For existing terrain edit its saved script.')
  if (!input.some(isLayout)) {
    if (!batch) return bind(request)
    const requests = input.map(bind)
    return requests.some((item, i) => item !== input[i]) ? { ...request, requests } : request
  }
  const requests: unknown[] = []
  const names = new Set<string>()
  function add(entry: Entry, depth = 0): void {
    if (depth > 12 || requests.length >= 200) throw Error('Split this layout across smaller batches.')
    const { at, area, face, copies, children, ...base } = entry
    if (copies !== undefined) {
      if (entry.type !== 'placePrefab' || !Array.isArray(copies) || copies.length === 0) throw Error('Give placePrefab at least one copy.')
      for (const copy of copies) {
        if (!object(copy) || typeof copy.name !== 'string' || !copy.name.trim() ||
          Object.keys(copy).some(k => !['name', 'at', 'area', 'face', 'params', 'scale'].includes(k))) {
          throw Error('Each copy needs a unique name and accepts at, area, face, scale or params.')
        }
        const params = { ...(object(entry.params) ? entry.params : {}), ...(object(copy.params) ? copy.params : {}) }
        add({ ...base, at, area, face, children, ...copy, params }, depth)
      }
      return
    }
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (name) {
      if (name.length > 100 || names.has(key(name))) throw Error('Use distinct layout names of at most 100 characters.')
      names.add(key(name))
    }
    const point = position(entry, design)
    const turn = orientation(at, face)
    if (face !== undefined && entry.rotation !== undefined) throw Error('Choose either rotation or face.')
    if (entry.type === 'createEntity' && point) {
      const components = object(base.components) ? base.components : {}
      const transform = object(components.Transform) ? components.Transform : {}
      if (transform.position !== undefined) throw Error('Choose either Transform.position or at.')
      if (face !== undefined && transform.rotation !== undefined) throw Error('Choose either Transform.rotation or face.')
      base.components = { ...components, Transform: { ...transform, position: point, ...turn } }
    } else if (point) Object.assign(base, { position: point }, turn)
    requests.push(bind(base))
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
    else requests.push(bind(item))
  }
  if (requests.length > 200) throw Error('Split this layout across smaller batches.')
  return { type: 'batch', requests }
}

async function displayTransform(call: BrowserCall, signal: AbortSignal) {
  const result: unknown = JSON.parse(await call('read_file', { path: 'scene.json' }, signal))
  signal.throwIfAborted()
  const scene: unknown = object(result) && typeof result.content === 'string' ? JSON.parse(result.content) : null
  return displayPlacement(scene)
}

export interface TargetSpec {
  role?: ModelView['role']
  placePrefab?: { slug: string; name: string; params?: Entry; offset?: number[] }
  nearSpawn?: boolean
  into: string
  at?: number[]
  face?: number[]
  area?: string
  parent?: string
  script?: string
  /** A placed copy of this model: it shares the model's file, so the model's writer is not told to leave room for it. */
  copyOf?: string
  canopyScale?: number
}

export function layoutNotes(models: TargetSpec[], placed: ReadonlyMap<string, string>, design?: Pick<RecordedDesign, 'origins' | 'source'>, light?: SceneStyle['light']) {
  const world = design?.source?.world
  const spawn = object(world) && Array.isArray(world.spawn) && world.spawn.length === 2 && world.spawn.every(Number.isFinite) ? world.spawn : undefined
  // The DCL sun crosses the parcel diagonal, passing overhead around 12:38.
  const hour = light?.hour
  const sun = hour === undefined || light?.sky?.sun?.intensity === 0 ? 0 :
    hour >= 6.5 && hour < 12 ? -Math.SQRT1_2 : hour > 13 && hour <= 18.75 ? Math.SQRT1_2 : 0
  const points = models.flatMap(model => {
    if (!model.at || !placed.has(model.into) || model.placePrefab?.params?.supply === 'look only') return []
    const at = position({ ...model }, design)
    if (!at) return []
    const [x, y, z] = model.placePrefab?.offset ?? [0, 0, 0]
    const yaw = facing(model.at, model.face)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    return [{ name: model.into, role: model.role, copyOf: model.copyOf, parent: model.parent ?? '0', c, s, oriented: !!model.face,
      x: at.x + c * x + s * z, y: at.y + y, z: at.z - s * x + c * z }]
  })
  const notes = new Map<string, string>()
  for (const origin of points) {
    const local = (x: number, z: number) => [origin.c * x - origin.s * z, origin.s * x + origin.c * z]
    const rounded = (n: number) => Number(n.toFixed(3))
    // past six copies a model's own instances would crowd out the neighbours it has to fit between
    const nearest = points.filter(p => p !== origin && p.parent === origin.parent && p.copyOf !== origin.name)
      .map(p => {
        const [x, z] = local(p.x - origin.x, p.z - origin.z)
        return { name: p.name, role: p.role, delta: [x, p.y - origin.y, z] }
      })
      .sort((a, b) => Math.hypot(...a.delta) - Math.hypot(...b.delta)).slice(0, 6)
    const copies = points.filter(p => p.copyOf === origin.name).length
    let direction = (origin.oriented ? '\nAuthor the front facing local -Z. The editor turns this piece and these relative offsets already account for the turn.' : '') +
      (copies ? `\nThe editor also places ${copies} ${copies === 1 ? 'copy' : 'copies'} of this piece. Build one.` : '')
    if (origin.parent === '0') {
      if (spawn) {
        direction += '\nPlayer starts at local [x,z] metres ' + JSON.stringify(local(spawn[0] - origin.x, spawn[1] - origin.z).map(rounded)) + '. Leave the approach clear.'
        const focus = nearest.find(p => p.role === 'focal')
        if (focus && (origin.role === 'support' || origin.role === 'background'))
          direction += ' Frame ' + JSON.stringify(focus.name) + ' from there. Keep strong edges clear of its outline unless concealment is intended.'
      }
      if (sun) direction += '\nSunlight comes from local [x,z] ' + JSON.stringify(local(sun, sun).map(rounded)) + '. Shape highlights with normals and roughness. Keep shadows dynamic.'
    }
    if (!nearest.length) {
      if (direction) notes.set(origin.name, direction)
      continue
    }
    const offsets = nearest.map(p => [p.name, ...p.delta.map(rounded)])
    notes.set(origin.name, direction + '\nOther pieces ordered separately [name,dx,dy,dz] in metres from your origin: ' +
      JSON.stringify(offsets) + '. Leave room for them and their approaches. Build only your piece.')
  }
  return notes
}

export async function createTargets(models: TargetSpec[], design: Pick<RecordedDesign, 'origins'> | undefined,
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
    const s = m.copyOf && m.canopyScale
    const frame = transform ?? {
      position: position({ ...m }, design), ...orientation(m.at, m.face),
      ...(s ? { scale: { x: s, y: s, z: s } } : {})
    }
    if (!m.placePrefab) return { model: m, frame }
    const { slug: ref, name, params, offset } = m.placePrefab
    if (typeof name !== 'string' || !name.trim() || name.length > 100 || names.has(key(name)) ||
      typeof ref !== 'string' || !ref.trim() || (params !== undefined && !object(params))) {
      throw Error('Give each placePrefab a distinct root name, a catalog slug and optional params object.')
    }
    if (ref === 'builtin:pickup-item' && offset?.some(v => v !== 0)) throw Error('Center pickup art on its root. Omit the offset.')
    names.add(key(name))
    const index = parents.push({ type: 'placePrefab', name, slug: ref, params, parent: m.parent, ...frame }) - 1
    return { model: m, index, frame: { position: position({ at: offset ?? [0, 0, 0] }, undefined) } }
  })
  const used = new Set<string>()
  const placed = parents.length ? await placeBatch(parents, 'placePrefab', call, signal, used) : []
  const children: (Entry & { name: string })[] = []
  for (const { model, frame, index } of prepared) {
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
