import { avatarMotions, withWorkMotion } from './plan-motion.ts'
import { AREA_ATMOSPHERE, GAME_WORLD } from './game-world.ts'
import { SOUND_CUES, plannedSounds, retainedAudio, type PlannedSound } from './sound-plan.ts'
import { artBrief, directionSchema, finishesSchema, modelViewFor, type ModelView, paletteSchema, readDirection, readPalette } from './scene-palette.ts'
import { Type } from 'typebox'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { MAX_FIT_PARCELS } from '../../../contract/src/scene-metadata.ts'
import { sharedDesign } from '../../../contract/src/scene-design.ts'
import type { SpawnPointSetting } from '../../../contract/src/shell.ts'
import { createHash } from 'node:crypto'
import { BINDINGS, bindingIssue, balanceNote, type Bindings } from './design-bindings.ts'
import { checkSettingNames, clipSummary, designBrief } from './scene-design.ts'
import { makeCourse, type CourseDesign } from '../../../kit/runtime-modules/pure/course.ts'

export function boundModelMotion(source: Record<string, unknown> | undefined, into: string, prefab = into) {
  const names = new Set([into, prefab])
  const bindings = source?.bindings
  if (!object(bindings) || !Array.isArray(bindings.actions)) return
  const race = bindings.race
  const upgrade = object(race) && object(race.upgrade) && race.upgrade.grants === into ? race.work : undefined
  const { controls, strokes } = sharedDesign(source) ?? {}
  const clips: string[] = []
  const drivers = new Map<unknown, 'tool' | 'target'>()
  const use = bindings.actions.filter(object).flatMap(({ id, target, tool, avatar, motion, contact, feedback, clip }) => {
    if (upgrade !== undefined && id === upgrade) tool = into
    const held = typeof tool === 'string' && names.has(tool)
    const hit = typeof target === 'string' && names.has(target)
    if (!hit && !held) return []
    if (hit && typeof clip === 'string') clips.push(clip)
    const moves = (held || !tool) && typeof id === 'string'
    if (moves) drivers.set(id, held ? 'tool' : 'target')
    return [{ id, target, tool, avatar, motion, contact, feedback, clip,
      control: moves && controls && Object.hasOwn(controls, id) ? controls[id] : undefined,
      stroke: moves && strokes && Object.hasOwn(strokes, id) ? strokes[id] : undefined }]
  })
  if (!use.length) return
  const driven = Array.isArray(source?.avatarClips) ? source.avatarClips.filter(object).filter(c => drivers.has(c.action)) : []
  const holds = driven.filter(c => c.fixedHands).map(c => c.name)
  const cycles = driven.filter(c => c.cycle).map(c => c.name)
  const equipment = driven.filter(c => drivers.get(c.action) === 'tool')
  const strokeGrips = equipment.flatMap(c => Array.isArray(c.strokeGrips) ? c.strokeGrips : [])
  return { use, clips, holds, cycles, equipped: equipment.length > 0, strokeGrips }
}

type Assignment = ModelView & {
  into: string; brief: string; script?: string; site?: string
  placePrefab?: { name: string; slug: string }; requiredClips?: string[]; autoplay?: boolean
}

export function modelAssignment<T extends Assignment>(
  spec: T, design?: Pick<RecordedDesign, 'source' | 'revision'>
): T & ModelView & { strokeGrips?: number[][] } {
  const source = design?.source
  const course = designBrief(source, true)
  if (course) spec = { ...spec, brief: spec.brief + course }
  const models = Array.isArray(source?.models) ? source.models.filter(object) : []
  const planned = models.find(m => m.into === spec.into) ?? models.find(m =>
    spec.script && typeof m.into === 'string' && spec.script === 'models/src/' + modelSlug(m.into) + '.js')
  const into = typeof planned?.into === 'string' ? planned.into : spec.into
  const prefab = spec.placePrefab ?? planned?.placePrefab
  const bound = boundModelMotion(source, into, object(prefab) && typeof prefab.name === 'string' ? prefab.name : undefined)
  spec = { ...spec, ...modelViewFor(spec, planned, Boolean(bound || prefab)) }
  if (planned?.surroundings === true && spec.role !== 'background') {
    spec = { ...spec, brief: spec.brief + '\nFrame the play space with layers of silhouettes. Leave breathing room around the action.' }
  }
  if (!bound) return spec
  const { use, clips, holds, cycles, strokeGrips } = bound
  const placement = spec.placePrefab && withWorkMotion(spec.placePrefab, source?.bindings)
  const play = source?.playthrough
  const cue = object(play) && use.some(a => a.id === play.action) ? '\nMake this decision readable: ' + String(play.change) : ''
  const anchors = holds.length ? '\nUse addons.sceneDesign.fixedHands[clipName] for ' + JSON.stringify(holds) +
    '. Each left/right at is in SDK metres from the feet. A grip marks the handle center, a wrist marks the joint.' : ''
  const equipment = bound.equipped ? '\nModel the equipment without a body. Match the exact grip and pivot in SDK metres (+X right). Keep the same origin and scale for spawned copies. A gesture’s toward point is only an aim.' : ''
  const moving = use.some(a => a.control)
    ? '\nBuild the controlled part separately at its planned neutral placement. Read pivot and grip geometry from addons.sceneDesign.controls[actionId]. These coordinates are relative to the player’s feet (+X right, +Z forward). Subtract the model origin once. Leave the player path clear of colliders.'
    : use.some(a => a.stroke) ? '\nBuild the moving part separately at rest, origin at the feet. Use SDK coordinates directly in THREE.Vector3 (+X right, +Z forward). The exporter converts axes. Match the same contact points as the controller.' : ''
  const grip = strokeGrips.length ? '\nRun the handle through these grip centers in metres: ' + JSON.stringify(strokeGrips) : ''
  const cycle = cycles.length ? '\nLeave moving contacts to the script. Shape the supports around addons.sceneDesign.cycles[clipName].paths[joint] for ' +
    JSON.stringify(cycles) + ' (arrays of [right,up,forward] in metres from the avatar feet). No fixed duplicates.' : ''
  const brief = spec.brief + equipment + moving + grip + anchors + cycle + '\nDesign ' + design?.revision + ' action requirements ' + JSON.stringify(use) + cue
  return {
    ...spec, brief, ...(placement ? { placePrefab: placement } : {}), ...(strokeGrips.length ? { strokeGrips } : {}),
    ...(clips.length ? { autoplay: false, requiredClips: [...new Set([...(spec.requiredClips ?? []), ...clips])] } : {})
  }
}

const SECTIONS = {
  game: 'THE GAME', firstTenSeconds: 'THE FIRST TEN SECONDS',
  place: 'THE PLACE', loop: 'THE LOOP', feedback: 'FEEDBACK',
  session: 'PLAY STRUCTURE', content: 'CONTENT', look: 'ONE LOOK', screen: 'THE SCREEN'
} as const

const section = (description: string) => Type.String({ minLength: 1, pattern: '\\S', description })
const positive = Type.Number({ exclusiveMinimum: 0 })
const setting = Type.Union([Type.Number(), Type.Boolean(), Type.String(), Type.Array(Type.Number())])
const intervals = (description: string) => Type.Optional(Type.Array(Type.Array(Type.Number(), { minItems: 2, maxItems: 2 }), { description }))
const scoreBounds = { seconds: positive, every: positive, pays: Type.Number({ minimum: 0 }), top: Type.Number({ minimum: 0 }) }

export const GAME_PLAN_SCHEMA = Type.Object({
  game: section('Player fantasy and signature playable interaction unique to this setting.'),
  framing: Type.Optional(section('Honor the requested viewpoint. For close contact, choose a view that separates the actors at approach and impact. Keep controls relative to the view.')),
  firstTenSeconds: section(SECTIONS.firstTenSeconds),
  areas: Type.Optional(Type.Array(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 40 }),
    landmark: Type.String({ minLength: 3, maxLength: 200, description: 'Distinctive playable structure and silhouette on approach.' }),
    introduces: Type.String({ minLength: 3, maxLength: 200, description: 'What different skill or choice does this encounter demand? How does its geometry create that challenge?' }),
    height: Type.Number({ minimum: 0, description: 'Playable elevation in metres, under the build limit of 20 × log2(parcels + 1). For traversal design the vertical profile before placing art.' }),
    x: Type.Number(), z: Type.Number(), radius: positive,
    gate: Type.Optional(Type.String({ maxLength: 200, description: 'How access changes. Omit for open access.' })),
    mood: Type.String({ minLength: 3, maxLength: 200, description: 'Its light, sound and moving element.' }),
    atmosphere: Type.Optional(AREA_ATMOSPHERE)
  }), {
    description: 'For games about travel, plan the entire journey here first. Map each encounter from the opening to the climax in its own playable area in route order, in metres. Use custom geometry for vertical spaces. Origin at the base parcel south-west corner. X east, Z north. For terrain paths allow at most 0.4 m climb per metre between edges.'
  })),
  playthrough: Type.Optional(Type.Object({
    shortcut: section('Trace the score from spawn through every reset with everyone idle, then with one input held or repeated. Include progress kept on retry. What deliberate move wins the challenge? Respect easy modes and free play.'),
    change: section('Visible cue and different technique that succeeds there. In a contest, how can the opponent react in time to change the outcome? Trace a mistake through contact and recovery.'),
    defeat: Type.Optional(Type.Union([
      Type.Literal(false),
      Type.Object({
        action: section('ID of the avatar reaction to a lethal hit or fall.'),
        respawn: Type.Union([Type.Literal('checkpoint'), Type.Literal('start'), Type.Literal('retry'), Type.Literal('out')])
      })
    ], { description: 'Include recoverable falls. When the player can fall off a mount, default to a fall action and checkpoint recovery on hard contact, even if only rivals are mentioned. Use start for short runs, retry for manual restart, out for elimination. Use false only when the avatar stays in control.' })),
    mastery: section('How does the player combine learned skills for a memorable payoff or revisit?'),
    action: section('ID in bindings.actions that implements this change.')
  }, { description: 'Required for new games. Work through the easiest solution before choosing the world size. For free play describe a discovery.' })),
  loop: section(SECTIONS.loop), content: section(SECTIONS.content), session: section(SECTIONS.session), feedback: section(SECTIONS.feedback),
  look: section('One visual language for the place, objects, characters and HUD. Describe what makes this particular world recognizable.'),
  palette: Type.Optional(paletteSchema),
  finishes: Type.Optional(finishesSchema),
  direction: Type.Optional(directionSchema),
  world: Type.Optional(GAME_WORLD),
  place: section('How the setting affects the avatar, objects and atmosphere from arrival through recovery. Include scale.'),
  screen: section(SECTIONS.screen),
  soundCues: Type.Optional(SOUND_CUES),
  bindings: BINDINGS,
  settings: Type.Optional(Type.Record(Type.String(), Type.Union([
    setting, Type.Array(Type.Array(Type.Number())), Type.Array(Type.Record(Type.String(), setting))
  ]), {
    description: 'Shared rules and dimensions. Use simple keys. Group repeated elements in one list of records, e.g. markers:[{name:"Arch",at:[8,1,3]}]. Replace a list in full with revise.'
  })),
  course: Type.Optional(Type.Object({
    width: positive,
    widths: intervals('Increasing [distance, full width] pairs in metres. Linear taper, last width holds.'),
    gaps: intervals('Ordered [start, end] distances in metres with no deck or rails.'),
    points: Type.Array(Type.Array(Type.Number(), { minItems: 3, maxItems: 4 }), { minItems: 2, maxItems: 48 })
  }, { description: 'For continuous race or ride tracks. Full width in metres and ordered world [x,y,z,bankDegrees?] points (+bank lowers right edge). Include runout, vary turn radius and grade, allow for width. Shared smooth distance sampler supplied to writers.' })),
  avatarMotions,
  assumptions: Type.Optional(Type.Array(Type.String({ minLength: 1 }))),
  revise: Type.Optional(Type.String({ description: 'Revision from the receipt. Supply only changed fields. Lists replace in full. Supply avatarMotions for new or changed poses. Omit models and modules.' })),
  retry: Type.Optional(Type.Boolean({ description: 'After rejection in this turn send retry:true and only corrected fields.' })),
  singleView: Type.Optional(Type.Boolean({ description: 'One camera frames the play space.' })),
  footprint: Type.Object({
    width: positive, depth: positive,
    fit: Type.Optional(Type.Boolean({
      description: 'Grow land to cover the design before starting jobs. Defaults on for new game builds. Set false for creator-fixed land.'
    }))
  }, { description: 'Choose width and depth in metres from the experience, including approaches and scenery. The starter parcels can grow to ' + MAX_FIT_PARCELS + ' (512 × 512 m).' }),
  progression: Type.Optional(Type.Object({
    earn: section('Rewards'), tool: section('New ability'), mastery: section('Mastery')
  })),
  creatorScope: Type.Optional(Type.String({ description: 'Quote any fixed size or scope from the request.' })),
  reach: Type.Optional(Type.Union([
    Type.Object(scoreBounds),
    Type.Array(Type.Object({ players: Type.Integer({ minimum: 1 }), ...scoreBounds }), { minItems: 1 })
  ], {
    description: 'For paced scoring, give the round length (seconds), shortest interval between scoring opportunities for the whole team (every), ' +
      'maximum payout per opportunity including bonuses (pays), and top target (top). Use one object for solo play. For multiplayer, ' +
      'give a row with players for each supported team size with these rules. Account for extra opportunities from teammates. ' +
      'If refills or separate rewards make this bound inapplicable, describe their scoring in PLAY STRUCTURE and omit those rows.'
  }))
})

export const GAME_PLAN_DESCRIPTION = 'Record the game design before building. Preserve creator decisions. ' +
  'To revise a recorded design, send revise with its revision ID and only changed fields. Replace lists in full. Keep stable action IDs. Send avatarMotions for new or changed poses only.'

const GAME_PLAN_RECORDED = 'Design recorded. All model writers share the look and place. Use exact target names. ' +
  'Resolve avatarMotion.blockers after build. Check clip paths, permissions and action bindings in code. ' +
  'Read avatarMotion.actions.planned after build. Trace unconfirmed targets in code for runtime spawns. Resolve reported mismatches.'

export const PLAYER_RULE = `Show the player's Decentraland avatar and wearables. Keep walking native. For physical actions use one motion sample for the pose, equipment, camera and swept contact. Give immediate local feedback. Resolve collisions before scoring. Preserve momentum on release. Restore control and camera on exit.
Use bindings.owner for outcomes such as hits, checkpoints and scores. Test a stationary opponent, a near miss and a late join.
Keep retries personal. If a fall only costs the caller progress, request a reset for the current attempt. The server checks phase and cooldown, keeps elapsed time and returns the caller to its last earned checkpoint. A rebound can happen between samples, so this reset needs no second collision check.
Use avatarMotions.reach for body strikes. For rides pass rider:{gear,offset} to createMotionController. Use anchorPointId for worn gear. Only breakaway mounts need settings.ejectSpeed (closing m/s) and a playthrough.defeat movement clip.`

export const GAME_PLAN_RULE = `Interpret each request in its language with the conversation, images and project. Set intent on the first tool call, including a read. Keep it through retries.
Use "game" to create or replace a playable experience, including exploration and free play. Call plan_game before changes. Plan the experience and world together. Include framing for camera requests and close encounters.
Use "edit" to extend existing work, including adding mechanics. Revise changed values, actions or poses before starting model or script writers. Preserve unrelated systems and scenery.
Share dimensions, pacing and targets via settings and routes with tapers or gaps via course.
For custom gravity set settings.worldGravity (downward m/s²). For travel on foot include settings.jumpSpeed (m/s) and one avatar:walk action naming its controller.
${PLAYER_RULE}
For human-powered movement include a way to accelerate from rest and regain speed after braking, even downhill. Plan active propulsion alongside coasting unless the creator asks for passive travel. For repeated effort give avatarMotions.cycle the working joints and animate one full push and return. A balance pose alone is incomplete.
Read game-feel/avatar-motion.md for physical actions. Include incoming hits, falls and crashes in bindings.actions where relevant. Give the player's reaction its own avatarMotions clip. Use .control for continuous grips and .stroke for timed contact. Share contact points, axes, radii and origins. Model moving parts separately.
Read the relevant ./runtime API. Use playerControls for input, gameCamera for aim, motion for travel, pure/arena for contacts, pure/groupCamera for groups and pure/travel for timed paths. Extend these where needed.
Use "scene" for standalone scenery without gameplay. Design the setting as a district.
Use "asset" for a standalone item.
Use "plan" for advice or design only. Keep the project read-only.
For every new game include soundCues. Default to effects, ambience and optional instrumental music. Keep countdowns, starts and wins nonverbal by default. Infer speech from the creator’s brief, such as overhearing suspects or following whispered clues. An NPC or timer alone does not call for a voice. For deliberate silence set soundCues to "silent" and omit all sound jobs.
Start with what gives the setting its character and what changes as you approach a hazard or moving object. Then cover action and reset. Give each cue one client owner, emitter, trigger and exit or rearm rule. Find library names with findSounds. When implementing, copy each with addSound after planning and before build.
Give each model a role and closest view, accounting for zooms and pickups. Pick a focal subject per encounter. Put recurring materials in finishes and refer to them by key in model briefs. Share palette, proportions and motifs via direction. Ground direction.reference in life or a supplied image. Set referenceImage on relevant models.
Every fresh outdoor game needs areas and world:{ground,path,sky:{zenith,horizon,mist,hour,ambient,brightness}}. Use #rrggbb. Mist runs from 0 clear to .8 dense fog. Choose hour for shadow direction (sun from -X,-Z at dawn, overhead near noon, +X,+Z at dusk). Balance direct sun against ambient fill for the mood. For light spilling onto nearby surfaces use a local LightSource. Use wear:0 for clean graphics.
When the mood changes along an outdoor route, express each change in areas[].atmosphere. Match the local ground, mist and ambient light to the materials of its landmark. Keep one sky. The editor handles transitions.
If the camera can see the map edge, choose world.skyline for the setting. Use coast for headlands even on flat water, ridges for hills or city for rooftops.
Set world.spawn:[x,z] in the first area and spawnLift for raised floors. For an immediate action, start within reach. Set face:[x,z] at the subject and subjectSide to clear the avatar and nameplate in third person. Leave space behind the camera. Group framing pieces to the sides at varied depths. Contrast the subject against a quieter backdrop. Respect hidden goals. Use winding:true for curves. The editor builds the world and places site models. Never duplicate ground, sky, district or sceneLight. The blank card meadow is fresh land.
Omit jobs for planning requests.`

interface AreaOrigin { name: string; x: number; z: number; height: number; radius?: number }

export interface RecordedDesign {
  opening?: Required<Pick<SpawnPointSetting, 'position' | 'cameraTarget'>>
  audio?: { clips: PlannedSound[] }
  source?: Record<string, unknown>
  revision?: string
  origins?: AreaOrigin[]
  look: string
  place: string
  text: string
  footprint?: { width: number; depth: number }
}

const AREAS_HEADING = 'AREAS, in route order:'
const AREAS_RECORDED = '\nUse the same area names, positions and heights for art and gameplay.'

export function areaBrief(areas: unknown, name?: string): string {
  if (!Array.isArray(areas) || !areas.length) return ''
  const route = areas.filter(object)
  const key = name?.trim().toLowerCase()
  const local = key && route.find(a => typeof a.name === 'string' && a.name.trim().toLowerCase() === key)
  const rows = route.map(a => {
    const point = `${String(a.name)} at (${String(a.x)}, ${String(a.z)})`
    if (local && local !== a) return `- ${point}. Landmark: ${String(a.landmark)}.`
    return `- ${local ? 'This piece: ' : ''}${point}, radius ${String(a.radius)} m, height ${String(a.height)} m. ` +
      `Landmark: ${String(a.landmark)}. Introduces: ${String(a.introduces)}. Gate: ${String(a.gate || 'none')}. Mood: ${String(a.mood)}.` +
      (object(a.atmosphere) ? ' Local overrides to world: ' + JSON.stringify(a.atmosphere) : '')
  })
  return `${AREAS_HEADING}\n${rows.join('\n')}`
}

export function gamePlanReceipt(design: RecordedDesign | undefined, fitted = false): string {
  const course = designBrief(design?.source)
  const areas = design?.text.includes(`\n${AREAS_HEADING}`) === true ? AREAS_RECORDED : ''
  const clips = clipSummary(design?.source)
  const motion = course + (clips ? '\nPlayer avatar clips supplied to writers: ' + JSON.stringify(clips) : '')
  const bindings = design?.source?.bindings
  const prefab = object(bindings) && Array.isArray(bindings.actions) && bindings.actions.some(a =>
    object(a) && ['chop', 'stir', 'mine'].includes(String(a.avatar)))
  const emote = clips?.some(c => c.playback === 'emote')
  const permission = prefab || emote
    ? '\nDeclare ALLOW_TO_TRIGGER_AVATAR_EMOTE for scene emotes.' : ''
  return (design?.revision ? 'Design revision ' + design.revision + '. ' : '') + receipt(design, fitted) + areas + motion + permission +
    (emote ? '\nUse playAction and stopAction from ./runtime/avatarAction for the local player.' : '')
}

function receipt(design: RecordedDesign | undefined, fitted: boolean): string {
  if (!design?.footprint) return GAME_PLAN_RECORDED
  const { width, depth } = design.footprint
  if (fitted) return `${GAME_PLAN_RECORDED}\nLand confirmed for ${width} × ${depth} m.` +
    (object(design.source?.world) ? '' : ' Set spawn and cameraTarget for the planned opening view.')
  if (object(design.source?.footprint) && design.source.footprint.fit === false) {
    return `${GAME_PLAN_RECORDED}\nKeep the existing parcels. Verify the design fits before placement.`
  }
  return `${GAME_PLAN_RECORDED}\nPlanned ground: ${width} × ${depth} m. Compare it with the actual parcels in scene.json before placing anything. ` +
    `If it needs additional land, scene_request {type:"sceneSettings",fitArea:{width:${width},depth:${depth}}} grows from the base without removing existing parcels. ` +
    'Set x and z in local metres for an offset layout. Verify the returned parcels cover the route. An older editor can take the ' +
    'full merged parcels list instead. Keep fixed land the creator specified and adapt the design within it.'
}

const HEADINGS = Object.keys(SECTIONS) as Array<keyof typeof SECTIONS>

/** A brief an earlier service took is no design: its style sentence was that conversation's first style, not a look to keep. */
export function designOf(plan: unknown): RecordedDesign | undefined {
  if (!object(plan) || typeof plan.look !== 'string' || typeof plan.place !== 'string') return undefined
  const { intent: _intent, avatarMotions: _motions, modules: _jobs, sounds: _sounds, defer: _defer, retry: _retry, revise: _revise, modelRows: _rows, ...source } = plan
  if (object(_jobs) && typeof _jobs.contract === 'string') source.implementation = { contract: _jobs.contract, files: _jobs.files }
  const revision = createHash('sha256').update(JSON.stringify(source)).digest('hex').slice(0, 12)
  const sections = ['Design revision ' + revision]
  for (const key of HEADINGS) {
    const value = key === 'session' ? plan.session ?? plan.round : plan[key]
    if (typeof value !== 'string') return undefined
    const heading = key === 'session' && plan.session === undefined ? 'A ROUND' : SECTIONS[key]
    sections.push(`${heading}. ${value}`)
  }
  const art = artBrief('', { palette: readPalette(plan.palette), direction: readDirection(plan.direction) }).trim()
  if (art) sections.push(art)
  if (Array.isArray(plan.assumptions)) sections.push('ASSUMPTIONS. ' + JSON.stringify(plan.assumptions))
  if (object(plan.playthrough)) sections.push('PLAYTHROUGH. Show the cue before commitment. In skill challenges require the intended move through physics or scoring. With all players idle, automatic starts and resets alone must never award a win. ' + JSON.stringify(plan.playthrough))
  if (object(plan.bindings)) sections.push('SHARED BINDINGS. Use these names and values for scripts and HUD. ' + JSON.stringify(plan.bindings))
  if (plan.soundCues === 'silent') sections.push('SOUND. Keep the game silent.')
  if (Array.isArray(plan.soundCues)) sections.push('SOUND CUES. Only the owner plays each cue. ' + JSON.stringify(plan.soundCues))
  const clips = clipSummary(plan)
  if (clips) sections.push('PLAYER AVATAR. Use these exact clip paths. ' + JSON.stringify(clips))
  if (plan.singleView === true) sections.push('SINGLE VIEW. Keep the complete play space visible. Preserve clear approaches, action cues and progression.')
  let place = plan.place
  if (typeof plan.framing === 'string' && plan.framing.trim()) {
    const framing = 'GAMEPLAY CAMERA. ' + plan.framing
    sections.push(framing)
    place += '\n' + framing
  }
  const brief = designBrief(plan)
  if (brief) sections.push(brief)
  if (plan.world !== undefined) sections.push('WORLD. ' + JSON.stringify(plan.world))
  const origins: AreaOrigin[] = []
  if (Array.isArray(plan.areas) && plan.areas.length > 0) {
    for (const area of plan.areas.filter(object)) {
      const { name, x, z, height } = area
      if (typeof name === 'string' && typeof x === 'number' && typeof z === 'number' && typeof height === 'number' &&
        [x, z, height].every(Number.isFinite)) origins.push({
          name, x, z, height, ...(typeof area.radius === 'number' ? { radius: area.radius } : {}),
          ...(object(area.atmosphere) ? { atmosphere: area.atmosphere } : {})
        })
    }
    sections.push(areaBrief(plan.areas))
  }
  if (Array.isArray(plan.models)) {
    const targets = plan.models.filter(object).map(({ into, role, view, area, at, face, site, requiredClips, autoplay, placePrefab, also }) => {
      const root = object(placePrefab) ? withWorkMotion({
        name: placePrefab.name, slug: placePrefab.slug, params: placePrefab.params
      }, plan.bindings) : undefined
      // the design goes to every writer: copies keep where they stand, the first 12 of a row, and how many there are
      const copies = Array.isArray(also) ? also.filter(object).map(({ into, area, at }) => ({ into, area, at })) : undefined
      return { into, role, view, area, at, face, site, requiredClips, autoplay, root, also: copies?.slice(0, 12), copies: copies && copies.length > 12 ? copies.length : undefined }
    })
    if (targets.length) sections.push('Planned targets. Use root.name for behavior, into for art. ' +
      'At is relative to area when named. Check placement before relying on a target. ' + JSON.stringify(targets))
  }
  const progression = plan.progression
  if (object(progression) && typeof progression.earn === 'string' && typeof progression.tool === 'string' && typeof progression.mastery === 'string') {
    sections.push(`PROGRESSION. Earn and spend: ${progression.earn} Tool: ${progression.tool} Mastery: ${progression.mastery}`)
  }
  const size = plan.footprint
  if (object(size) && typeof size.width === 'number' && typeof size.depth === 'number' &&
      Number.isFinite(size.width) && Number.isFinite(size.depth) && size.width > 0 && size.depth > 0) {
    const footprint = { width: size.width, depth: size.depth }
    sections.push(`GROUND FOOTPRINT. ${footprint.width} × ${footprint.depth} m (width × depth).`)
    return { source, revision, ...(origins.length ? { origins } : {}), look: plan.look, place, text: sections.join('\n'), footprint }
  }
  return { source, revision, ...(origins.length ? { origins } : {}), look: plan.look, place, text: sections.join('\n') }
}

/** A repaired call contains only the patch. Its result records the validated plan. */
export function recordedDesign(entries: readonly unknown[]): RecordedDesign | undefined {
  const asked = new Map<string, unknown>()
  let recorded: RecordedDesign | undefined
  for (const entry of entries) {
    if (!object(entry) || !object(entry.message)) continue
    const message = entry.message
    if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (const part of message.content) {
        if (object(part) && part.type === 'toolCall' && part.name === 'plan_game' && typeof part.id === 'string') asked.set(part.id, part.arguments)
      }
    } else if (message.role === 'toolResult' && message.toolName === 'plan_game' && message.isError !== true && typeof message.toolCallId === 'string') {
      const call = asked.get(message.toolCallId)
      const plan = object(message.details) && object(message.details.resolvedPlan) ? message.details.resolvedPlan : call
      const design = designOf(plan)
      if (!design) continue
      const audio = object(message.details) && message.details.audio
      if (object(audio)) design.audio = retainedAudio(design.source?.soundCues, { clips: plannedSounds(audio.clips) })
      recorded = design
    }
  }
  const owners = recorded?.source?.implementation
  return recorded && owners ? { ...recorded, text: recorded.text + '\nSCRIPT OWNERS. ' + JSON.stringify(owners) } : recorded
}

// Decentraland cuts what a published scene draws above this height.
const buildLimit = ({ width, depth }: { width: number; depth: number }): number =>
  20 * Math.log2(Math.ceil(width / 16) * Math.ceil(depth / 16) + 1)

// Called only after the tool schema has validated the entire candidate.
export function checkDesign(plan: Record<string, unknown>, design: RecordedDesign, newGame = false): string {
  const bindings = plan.bindings as Bindings
  checkSettingNames(plan.settings)
  checkSettingNames(plan.finishes)
  const conflict = bindingIssue(bindings) ?? outOfReach(plan)
  if (conflict) throw Error(conflict)
  const play = plan.playthrough
  if (object(plan.settings) && plan.settings.ejectSpeed !== undefined) {
    const speed = plan.settings.ejectSpeed
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0 || !object(play) || !object(play.defeat))
      throw Error('settings.ejectSpeed needs positive closing m/s and playthrough.defeat with a fall action and recovery.')
  }
  if (object(play)) {
    if (!bindings.actions.some(a => a.id === play.action)) throw Error('Link playthrough.action to an existing action ID in bindings.actions.')
    if (newGame && play.defeat === undefined)
      throw Error('Include playthrough.defeat with {action, respawn} or false when the avatar cannot be knocked out.')
    if (object(play.defeat)) {
      const { action } = play.defeat
      const reaction = bindings.actions.find(a => a.id === action)
      if (!reaction || (reaction.avatar && reaction.avatar !== 'clip'))
        throw Error('Link playthrough.defeat.action ' + action + ' to an avatar:clip reaction in bindings.actions.')
    }
    const steps = [play.shortcut, play.change, play.mastery].map(step => plain(String(step)))
    if (new Set(steps).size < steps.length) throw Error('Give the opening tactic, different decision and payoff distinct descriptions.')
  } else if (newGame) {
    throw Error('Include playthrough. Trace the opening strategy, what changes, the payoff and which action implements the change.')
  }
  const areas = design.origins ?? []
  const names = new Set<string>()
  const size = design.footprint
  const outside = (x: number, z: number, r = 0) =>
    size && (x - r < 0 || z - r < 0 || x + r > size.width || z + r > size.depth)
  const ceiling = size ? buildLimit(size) : Infinity
  if (object(plan.course) && Array.isArray(plan.course.points)) {
    const points = plan.course.points as number[][]
    for (const [i, [x, y, z]] of points.entries()) {
      if (outside(x, z) || y < 0 || y > ceiling) throw Error('Course point ' + (i + 1) + ' is outside the planned build volume.')
    }
  }
  if (object(plan.course)) makeCourse(plan.course as CourseDesign)
  const distances: string[] = []
  let farthest = 0
  let metres = 0
  const links = object(plan.world) && Array.isArray(plan.world.paths) ? plan.world.paths : undefined
  for (const area of areas) {
    if (names.has(area.name.trim().toLowerCase())) throw Error('Duplicate area ' + area.name)
    names.add(area.name.trim().toLowerCase())
    if (outside(area.x, area.z, area.radius)) throw Error(area.name + ' extends outside the planned ground.')
    if (area.height > ceiling) {
      throw Error(`${area.name} stands at ${figure(area.height)} m, over the ${figure(ceiling)} m a published scene of this footprint shows. ` +
        'Lower it, or widen the footprint if the scene has more land.')
    }
    const start = areas[0]
    farthest = Math.max(farthest, Math.hypot(area.x - start.x, area.z - start.z) - (start.radius ?? 0) - (area.radius ?? 0))
  }
  const paths = links ? links.map(link => [areas.find(a => a.name === link.from), areas.find(a => a.name === link.to)])
    : areas.slice(1).map((a, i) => [areas[i], a])
  for (const [previous, area] of paths) {
    if (!area || !previous) throw Error('Use planned area names for every path.')
    const distance = Math.hypot(area.x - previous.x, area.z - previous.z)
    metres += distance
    const gap = distance - (area.radius ?? 0) - (previous.radius ?? 0)
    const steep = Math.abs(area.height - previous.height) > gap * 0.4
    distances.push(previous.name + ' to ' + area.name + ' ' + figure(distance) + ' m' +
      (steep ? ' (needs a custom approach for this grade)' : ''))
  }
  if (areas.length === 1 && areas[0].radius) metres = 2 * areas[0].radius
  if (metres > 0 && (!links || areas.length === 1)) {
    const route = areas.length === 1 ? 'Single area diameter' : 'Route through area centres'
    distances.push(route + ' ' + figure(metres) + ' m, about ' + figure(metres / 10) +
      ' s at 10 m/s before obstacles. Check the shortest playable shortcut too.')
  }
  if (areas.length > 1) {
    distances.push(`Direct gap from arrival to the farthest area: ${figure(farthest)} m, about ${figure(farthest / 10)} s at 10 m/s.`)
  }
  const placed = new Set<string>()
  for (const model of Array.isArray(plan.models) ? plan.models.filter(object) : []) {
    const copies = Array.isArray(model.also) ? model.also.filter(object) : []
    for (const row of [model, ...copies]) {
      const name = String(row.into)
      if (placed.has(name.trim().toLowerCase())) throw Error('Duplicate model target ' + name)
      placed.add(name.trim().toLowerCase())
      const origin = areas.find(a => a.name === row.area)
      if (row.area && !origin) throw Error(name + ' needs area ' + String(row.area))
      if (Array.isArray(row.at) && outside((origin?.x ?? 0) + Number(row.at[0]), (origin?.z ?? 0) + Number(row.at[2]))) {
        throw Error(name + ' is outside the planned ground.')
      }
    }
  }
  return [balanceNote(bindings.race), distances.join(' ')].filter(Boolean).join(' ')
}

const figure = (value: number): string => String(Math.round(value * 100) / 100)

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
/** Whether every passage creatorScope quotes is in the creator's message. Logged only: a paraphrase, a translation
 *  or a request made in an earlier turn would fail it. 'none' means it quoted nothing the matcher recognises, which
 *  includes a passage under three characters and a single-quoted passage with an apostrophe inside. */
export function scopeQuote(plan: unknown, request: string): 'found' | 'missing' | 'none' | undefined {
  if (!object(plan) || typeof plan.creatorScope !== 'string' || plan.creatorScope.trim() === '') return undefined
  // a single quote counts only outside a word, so the apostrophes of "creator's" and "don't" quote nothing
  const quotes = [...plan.creatorScope.slice(0, 2000).matchAll(/"([^"]{3,})"|“([^”]{3,})”|«([^»]{3,})»|‘([^’]{3,})’|(?<![\p{L}\p{N}])'([^']{3,})'(?![\p{L}\p{N}])/gu)]
    .map((match) => plain(match.slice(1).find((part) => part !== undefined) ?? '')).filter((quote) => quote !== '')
  if (quotes.length === 0) return 'none'
  const said = plain(request)
  return quotes.every((quote) => said.includes(quote)) ? 'found' : 'missing'
}
// in floating point 3 × 0.7 is 2.0999999999999996 and 21 ÷ 0.7 is 30.000000000000004
const SLACK = 1e-9

export function outOfReach(plan: unknown): string | undefined {
  if (!object(plan) || plan.reach === undefined) return undefined
  const bounds: unknown[] = Array.isArray(plan.reach) ? plan.reach : [plan.reach]
  const shortfalls: string[] = []
  for (const bound of bounds) {
    if (!object(bound)) continue
    const { seconds, every, pays, top, players = 1 } = bound
    if (typeof seconds !== 'number' || typeof every !== 'number' || typeof pays !== 'number' || typeof top !== 'number' || every <= 0) continue
    const targets = Math.ceil(seconds / every - SLACK)
    const most = targets * pays
    if (most < top - SLACK * Math.max(1, top)) {
      const party = players === 1 ? '1 player' : `${players} players`
      shortfalls.push(`${party} in ${figure(seconds)} s at one opportunity every ${figure(every)} s: ${targets} × ${figure(pays)} = ${figure(most)}, ` +
        `${figure(top - most)} short of the top ${figure(top)}.`)
    }
  }
  if (shortfalls.length === 0) return undefined
  return `Design not recorded. ${shortfalls.join(' ')} Adjust the figures you chose in PLAY STRUCTURE and reach, then call plan_game again. ` +
    'If the creator specified conflicting rules, explain the conflict and preserve their choice of which rule to change.'
}
