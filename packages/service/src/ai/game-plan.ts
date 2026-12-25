import { avatarMotions, withWorkMotion } from './plan-motion.ts'
import { GAME_WORLD } from './game-world.ts'
import { artBrief, directionSchema, paletteSchema, readDirection, readPalette } from './scene-palette.ts'
import { Type } from 'typebox'
import { object } from '../../../contract/src/assistant.ts'
import { MAX_FIT_PARCELS } from '../../../contract/src/scene-metadata.ts'
import { actionControls, actionStrokes } from '../../../contract/src/scene-design.ts'
import { createHash } from 'node:crypto'
import { BINDINGS, bindingIssue, balanceNote, type Bindings } from './design-bindings.ts'
import { checkSettingNames, designBrief } from './scene-design.ts'
import { makeCourse, type CourseDesign } from '../../../kit/runtime-modules/pure/course.ts'

export function modelAssignment<T extends { into: string; brief: string; placePrefab?: { name: string; slug: string }; requiredClips?: string[]; autoplay?: boolean }>(
  spec: T, design?: Pick<RecordedDesign, 'source' | 'revision'>
): T {
  const course = designBrief(design?.source, true)
  if (course) spec = { ...spec, brief: spec.brief + course }
  const models = design?.source?.models
  if (Array.isArray(models) && models.some(m => object(m) && m.into === spec.into && m.surroundings === true)) {
    spec = { ...spec, brief: spec.brief + '\nFrame the play space with overlapping silhouettes at different depths. Preserve negative space around the action. Use simple profiles and grouped variation for distant repeats.' }
  }
  const bindings = design?.source?.bindings
  if (!object(bindings) || !Array.isArray(bindings.actions)) return spec
  const placement = spec.placePrefab && withWorkMotion(spec.placePrefab, bindings)
  const target = placement?.name ?? spec.into
  const race = bindings.race
  const upgradedWork = object(race) && object(race.upgrade) && race.upgrade.grants === spec.into ? race.work : undefined
  const actions = bindings.actions.filter(object).filter(a =>
    a.target === target || a.target === spec.into || a.tool === spec.into || a.tool === target ||
    (upgradedWork !== undefined && upgradedWork === a.id))
  if (!actions.length) return spec
  const clips = actions.flatMap(a => (a.target === target || a.target === spec.into) && typeof a.clip === 'string' ? [a.clip] : [])
  const controls = actionControls(design?.source)
  const strokes = actionStrokes(design?.source)
  const use = actions.map(({ id, target, tool, avatar, motion, contact, feedback, clip }) =>
    ({ id, target, tool: id === upgradedWork ? spec.into : tool, avatar, motion, contact, feedback, clip,
      control: typeof id === 'string' && controls && Object.hasOwn(controls, id) ? controls[id] : undefined,
      stroke: typeof id === 'string' && strokes && Object.hasOwn(strokes, id) ? strokes[id] : undefined }))
  const play = design?.source?.playthrough
  const cue = object(play) && actions.some(a => a.id === play.action) ? '\nMake this decision readable: ' + String(play.change) : ''
  const avatar = design?.source?.avatarClips
  const tool = Array.isArray(avatar) && avatar.some(c => object(c) && actions.some(a =>
    a.id === c.action && (a.tool === spec.into || a.tool === target || a.id === upgradedWork)))
  const equipment = tool ? '\nModel the equipment alone without a body. Match the player avatar’s contact points.' : ''
  const moving = use.some(a => a.control)
    ? '\nBuild the controlled part separately at its planned neutral placement. Read pivot and grip geometry from addons.sceneDesign.controls[actionId]. These coordinates are relative to the player’s feet (+X right, +Z forward). Subtract the model origin once. Leave the player path clear of colliders.'
    : use.some(a => a.stroke) ? '\nAuthor the moving part separately in the SDK frame (+X right, +Z forward, origin at the feet). The controller drives it. Leave clearance for the full stroke.' : ''
  const brief = spec.brief + equipment + moving + '\nDesign ' + design?.revision + ' action requirements ' + JSON.stringify(use) + cue
  return {
    ...spec, brief, ...(placement ? { placePrefab: placement } : {}),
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
  framing: Type.Optional(section('Quote the requested viewpoint. Describe what must stay in frame during play and through turns.')),
  firstTenSeconds: section(SECTIONS.firstTenSeconds),
  areas: Type.Optional(Type.Array(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 40 }),
    landmark: Type.String({ minLength: 3, maxLength: 200, description: 'Distinctive playable structure and silhouette on approach.' }),
    introduces: Type.String({ minLength: 3, maxLength: 200, description: 'What different skill or choice does this encounter demand? How does its geometry create that challenge?' }),
    height: Type.Number({ minimum: 0, description: 'Playable elevation in metres, under the build limit of 20 × log2(parcels + 1). For traversal design the vertical profile before placing art.' }),
    x: Type.Number(), z: Type.Number(), radius: positive,
    gate: Type.Optional(Type.String({ maxLength: 200, description: 'How access changes. Omit for open access.' })),
    mood: Type.String({ minLength: 3, maxLength: 200, description: 'Its light, sound and moving element.' })
  }), {
    description: 'For games about travel, plan the entire journey here first. Map each encounter from the opening to the climax in its own playable area in route order, in metres. Use custom geometry for vertical spaces. Origin at the base parcel south-west corner. X east, Z north. For terrain paths allow at most 0.4 m climb per metre between edges.'
  })),
  playthrough: Type.Optional(Type.Object({
    shortcut: section('Trace the fastest solution using all available abilities from the start. What stops a skilled player repeating it all the way to victory?'),
    change: section('Visible cue and different technique that succeeds there. Include recovery.'),
    mastery: section('How does the player combine learned skills for a memorable payoff or revisit?'),
    action: section('ID in bindings.actions that implements this change.')
  }, { description: 'Required for new games. Work through the easiest solution before choosing the world size. For free play describe a discovery.' })),
  loop: section(SECTIONS.loop), content: section(SECTIONS.content), session: section(SECTIONS.session), feedback: section(SECTIONS.feedback),
  look: section('One visual language for the place, objects, characters and HUD. Describe what makes this particular world recognizable.'),
  palette: Type.Optional(paletteSchema),
  direction: Type.Optional(directionSchema),
  world: Type.Optional(GAME_WORLD),
  place: section('How the environment transforms play from the opening view to the payoff. Include scale.'),
  screen: section(SECTIONS.screen),
  bindings: BINDINGS,
  settings: Type.Optional(Type.Record(Type.String(), Type.Union([setting, Type.Array(Type.Record(Type.String(), setting))]), {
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

export const PLAYER_RULE = `The player is always their own Decentraland avatar with wearables. Never park, hide or replace them with a model. Run unranked solo play and CPU rivals locally from the avatar transform, without waiting for a server position. Keep shared results, records and rewards server-authoritative. Keep ordinary locomotion for walking. Use ./runtime/playerControls. Keep one const pressed=createPressReader() per controller. Call pressed(button) for discrete actions and inputSystem.isPressed(button) for holds. For stationary actions call const release=lockTravel() on entry, then release() on cancel, reset and exit. For a separate view use const camera=createGameCamera() from ./runtime/gameCamera and camera.release() on exit. For over-the-shoulder framing use const view=camera.aimOverShoulder(yaw,pitch) each tick (degrees, negative up). It sets the view from the live avatar. Keep their shoulder visible through turns. If view is defined, place the sight at view.pointAt(distance) and aim from view.position along view.forward. Place props around that ray. For fixed overviews import fitView from ./runtime/pure/cameraRig. Use camera.set(fitView(points,width/height,{insets})) for playfield corners and avatar feet and head. Reserve HUD fractions in insets, e.g. {top:0.2} for phone instructions. Tilt to show equipment use. For custom views set {position,rotation,fov}. For continuous grips drive the body and prop from the simulated control value. For controlled travel give one client writer createMotionController from ./runtime/motion, avatar clips, camera and contact cues. Drive these from the same motion sample and reset smoothing on teleport. Choose drive for steering, target for guided velocity or move for free momentum. Request pure/arena.ts for swept obstacles or disk contacts and pure/groupCamera.ts for shared framing when useful. Invent missing mechanics with force, surface, sweep or a custom integrate step. Restore camera and input on exit, reset or failure.
For a moving deck return {height,carry:{x,z},rise} from surface(x,z,seconds) using its horizontal and vertical speeds in m/s. The standard solver carries the rider and preserves deck velocity on takeoff. Custom integrate bypasses this.
For fast round bodies on one plane use createDiskArena(disks,barriers,bounce) from ./runtime/pure/arena. Each disk has {body:{position:{x,z},velocity:{x,z}},radius,mass} with optional kinematic:true for a driven paddle. Call arena.step(seconds) once per fixed step for ordered contacts. It moves every disk. Apply inputs before stepping and draw from the resulting positions.
For scripted travel with a deadline use const leg=makeTravel(length,seconds,{startSpeed,endSpeed}) from ./runtime/pure/travel once per leg (metres, m/s, speeds default to zero). Sample leg(elapsedSeconds) for {distance,speed,done,overflow}. Share distance with visuals and collisions. On curves use const track=makeCourse(points) from ./runtime/pure/course with [x,y,z] points and track.at(distance). Match boundary speeds and carry overflow seconds into the next leg.`

export const GAME_PLAN_RULE = `Interpret the whole creator request in its language, with the conversation, images and project. Set intent once on the first tool call of each creator message, including a read. Keep it through retries and follow-ups.
Use "game" to create or substantially redesign a playable experience, including exploration and free play. A description of what the player can do counts even without a game title, genre or win condition. Call plan_game before changing anything. Put the entire experience and setting in one design. Put requested camera angles in framing.
Use settings for dimensions, pacing and targets that must agree across files. Put a route including tapers and gaps in course. Revise the same design before changing these values, actions or poses. Keep other systems intact. Use custom code for mechanics the helpers don't cover.
Physical actions default to the player's avatar. Read game-feel/avatar-motion.md for avatarMotions, including implied actions like picking up a prop. For continuous hand control such as steering or sliding, specify avatarMotions[].control with reachable grips and movement playback. For timed actions use avatarMotions[].stroke. Separate moving parts from their bases. Share contact points, axes, radii and model origins with equipment and controller writers. ${PLAYER_RULE}
Use "scene" for standalone scenery without gameplay. Design the setting as a district.
Use "asset" for a standalone item or "edit" for a focused change to existing work. Preserve the surrounding world.
Use "plan" for advice or design only. Keep the project read-only.
Share one palette and direction across model jobs. Use direction.reference for a physical detail from life or a supplied image. Set referenceImage on relevant models.
Every fresh outdoor game needs areas and world:{ground,path,sky:{zenith,horizon,mist,hour,ambient,brightness}}, even for one area. Choose the light, weather and terrain for the requested mood. Use #rrggbb. Mist ranges from 0 clear through .2 light haze to .8 dense fog. Tune mistColor, clouds, rim, stars and sun for the atmosphere. Use wear:0 for clean graphics.
If the camera can see the map edge, choose world.skyline for the setting. Use coast for headlands even on flat water, ridges for hills or city for rooftops.
Put spawn:[x,z] inside the first area. Aim face:[x,z] for the opening view. Use winding:true for curves. The editor builds the world and places site models automatically. Never order another ground, sky, district or sceneLight for it. The blank card meadow is fresh land.
Only start work for a build request. For a planning request omit jobs and stop after presenting the design.`

interface AreaOrigin { name: string; x: number; z: number; height: number; radius?: number }

export interface RecordedDesign {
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

export function gamePlanReceipt(design: RecordedDesign | undefined, fitted = false): string {
  const course = designBrief(design?.source)
  const areas = design?.text.includes(`\n${AREAS_HEADING}`) === true ? AREAS_RECORDED : ''
  const clips = design?.source?.avatarClips
  const motion = course + (Array.isArray(clips) ? '\nPlayer avatar clips supplied to writers: ' + JSON.stringify(clips) : '')
  const bindings = design?.source?.bindings
  const prefab = object(bindings) && Array.isArray(bindings.actions) && bindings.actions.some(a =>
    object(a) && ['chop', 'stir', 'mine'].includes(String(a.avatar)))
  const emote = Array.isArray(clips) && clips.some(c => object(c) && c.playback === 'emote')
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
  const { intent: _intent, avatarMotions: _motions, modules: _jobs, defer: _defer, retry: _retry, revise: _revise, modelRows: _rows, ...source } = plan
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
  if (object(plan.playthrough)) sections.push('PLAYTHROUGH. Implement the change and payoff. Show the cue before the player commits. ' + JSON.stringify(plan.playthrough))
  if (object(plan.bindings)) sections.push('SHARED BINDINGS. Use these names and values for scripts and HUD. ' + JSON.stringify(plan.bindings))
  if (Array.isArray(plan.avatarClips)) {
    sections.push('PLAYER AVATAR. Use the exact paths for these actions. ' + JSON.stringify(plan.avatarClips))
    if (plan.avatarClips.some(c => object(c) && c.playback === 'movement' && !c.control)) {
      sections.push('One local movement owner. Align the player to the starting surface. Import { createMotionController } from "./runtime/motion". Create pilot once. ' +
        'Per update const f=pilot.update(dt,input) in seconds. If absent wait. Choose drive and turn (-1..1) for steering, target:{x,z} for guided m/s, or move:{x,z} for free acceleration. A neutral move keeps sideways momentum. Optional brake 0..1, slide, tuck, jump. pilot.impulse({x,y,z}) adds m/s once. ' +
        'For wheels tune.turnRadius is metres at full lean, slideAngle degrees below 90. Match footHeight to sole clearance and skidMarks:{track,rear,width} to wheel geometry. ' +
        'Use surface(x,z,seconds) for {height,dx,dz,rise,carry,grip,material} or undefined over gaps. For moving floors set carry:{x,z} to deck velocity and target relative to it. Use tune:{gravity,jumpSpeed,drag:0} for ballistic jumps. Tune airControl, jumpGrace and jumpBuffer (last two in seconds). Add force(body,input) acceleration. ' +
        'For posts or rails use sweep:createArenaSweep(radius,barriers) from ./runtime/pure/arena. For moving barriers supply seconds=>[{a,b,velocity,spin}] from the same poses as the visuals. Spin is rad/s around a, +X toward +Z. For new physics write integrate(body,input,dt,emit), replacing the default solver. Mutate position, velocity, heading (degrees right of +Z) and grounded. Time advances automatically. ' +
        'Use camera.offset(f) for damped side/up/back. To frame a group use camera:createGroupCamera({targets:()=>liveFeet,aspect:()=>width/height}) from ./runtime/pure/groupCamera. For independent views set camera:false. ' +
        'Use onContact({kind,point,normal,material,strength,time}) once per jump, land, slide or impact. Return {burst,sound} for feedback. ' +
        'Use f.grounded, sliding, speed, lean and slip to choose the exact stance path. Write AvatarMovement.createOrReplace(engine.PlayerEntity, ' +
        '{...f.movement,animation:{src,loop,speed:1,idle:false,transitionSeconds:.12,sounds:[]}}) once. The helper owns the clock and follow camera. ' +
        'Use mountGear(visual, localOffset) from ./runtime/motion for rigid gear at the soles. Keep writing movement from pilot.update(dt,{hold:true}) during stationary countdowns and results. Call pilot.reset(heading) after placement. On exit call pilot.stop(), ' +
        'AvatarMovement.deleteFrom(engine.PlayerEntity) and the gear cleanup. Keep shared rewards server-authoritative.')
    }
    if (plan.avatarClips.some(c => object(c) && c.playback === 'emote')) {
      sections.push('Import playAction and stopAction from ./runtime/avatarAction. For each local action call ' +
        'playAction("action ID","exact path",loop,upperBody) with literal strings and booleans on entry. ' +
        'Call stopAction("action ID") on release, cancellation, completion and reset. If the explorer interrupted a held loop, ' +
        'pass true as the fifth playAction argument once on re-entry. The helper owns triggerSceneEmote ' +
        'and sets AvatarMask.AM_UPPER_BODY for upperBody:true. Coordinate contact, tool, sound and result from gameplay state. ' +
        'Attach held visuals once with const release=mountHand(visual,{hand:"right",position,rotation}) from ./runtime/hand. ' +
        'Use hand-local offsets. Call release() on drop, cancel and reset.')
    }
  }
  if (plan.singleView === true) sections.push('SINGLE VIEW. Keep the complete play space visible. Preserve clear approaches, action cues and progression.')
  let place = plan.place
  if (typeof plan.framing === 'string' && plan.framing.trim()) {
    const framing = 'GAMEPLAY CAMERA. ' + plan.framing
    sections.push(framing)
    place += '\n' + framing
  }
  if (plan.settings || plan.course || actionStrokes(plan) || actionControls(plan)) sections.push(designBrief(plan))
  if (plan.world !== undefined) sections.push('WORLD. ' + JSON.stringify(plan.world))
  const origins: AreaOrigin[] = []
  if (Array.isArray(plan.areas) && plan.areas.length > 0) {
    for (const area of plan.areas.filter(object)) {
      const { name, x, z, height } = area
      if (typeof name === 'string' && typeof x === 'number' && typeof z === 'number' && typeof height === 'number' &&
        [x, z, height].every(Number.isFinite)) origins.push({
          name, x, z, height, ...(typeof area.radius === 'number' ? { radius: area.radius } : {})
        })
    }
    const rows = plan.areas.filter(object).map((a) =>
      `- ${String(a.name)} at (${String(a.x)}, ${String(a.z)}), radius ${String(a.radius)} m, height ${String(a.height)} m. ` +
      `Landmark: ${String(a.landmark)}. Introduces: ${String(a.introduces)}. Gate: ${String(a.gate || 'none')}. Mood: ${String(a.mood)}.`)
    const route = `${AREAS_HEADING}\n${rows.join('\n')}`
    sections.push(route)
    place += '\n' + route
  }
  if (Array.isArray(plan.models)) {
    const targets = plan.models.filter(object).map(({ into, area, at, face, site, requiredClips, autoplay, placePrefab, also }) => {
      const root = object(placePrefab) ? withWorkMotion({
        name: placePrefab.name, slug: placePrefab.slug, params: placePrefab.params
      }, plan.bindings) : undefined
      // the design goes to every writer: copies keep where they stand, the first 12 of a row, and how many there are
      const copies = Array.isArray(also) ? also.filter(object).map(({ into, area, at }) => ({ into, area, at })) : undefined
      return { into, area, at, face, site, requiredClips, autoplay, root, also: copies?.slice(0, 12), copies: copies && copies.length > 12 ? copies.length : undefined }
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
      recorded = designOf(plan) ?? recorded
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
  const conflict = bindingIssue(bindings) ?? outOfReach(plan)
  if (conflict) throw Error(conflict)
  const play = plan.playthrough
  if (object(play)) {
    if (!bindings.actions.some(a => a.id === play.action)) throw Error('Link playthrough.action to an existing action ID in bindings.actions.')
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
      const prev = points[i - 1]
      if (prev && Math.hypot(x - prev[0], z - prev[2]) < 0.001) throw Error('Course points need horizontal separation.')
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
  const quotes = [...plan.creatorScope.matchAll(/"([^"]{3,})"|“([^”]{3,})”|«([^»]{3,})»|‘([^’]{3,})’|(?<![\p{L}\p{N}])'([^']{3,})'(?![\p{L}\p{N}])/gu)]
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
