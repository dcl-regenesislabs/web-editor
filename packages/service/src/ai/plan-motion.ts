import { Type, type Static } from 'typebox'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { physicalActionHint, type Bindings } from './design-bindings.ts'
import { CARRY, CONTROL_MOVES, HANDLE_RADIUS, PEDAL, TOOL_MOVES, carryPoses, guardPoses, isControlMove, isToolMove, movePoses, supportPoint, toolMove } from '../../../contract/src/held-moves.ts'
import type { BrowserCall } from './types.ts'
import { makeControl, makeStroke } from '../../../kit/runtime-modules/pure/stroke.ts'

const MOVES = [...Object.keys(TOOL_MOVES), 'carry', ...Object.keys(CONTROL_MOVES), 'pedal']
const xyz = Type.Array(Type.Number(), { minItems: 3, maxItems: 3 })

export const avatarMotions = Type.Optional(Type.Array(Type.Object({
  action: Type.String({ minLength: 1, description: 'ID of the player action in bindings.actions.' }),
  name: Type.String({ minLength: 1, maxLength: 44 }),
  playback: Type.Union([Type.Literal('movement'), Type.Literal('emote')]),
  loop: Type.Boolean({ description: 'For human-powered travel include a looping drive with cycle. A static stance can cover passive travel.' }),
  cycle: Type.Optional(Type.Array(Type.String({ pattern: '^[A-Za-z][A-Za-z0-9]*$' }), {
    minItems: 1, uniqueItems: true,
    description: 'For repeated effort list the moving joints, e.g. ["LeftFoot","RightFoot"]. Use movement, loop:true and code posing one full cycle. Equipment will follow those baked joints.'
  })),
  reach: Type.Optional(Type.Object({
    joint: Type.String({ pattern: '^[A-Za-z][A-Za-z0-9]*$' }), radius: Type.Number({ exclusiveMinimum: 0 }),
    start: Type.Number({ minimum: 0 }), end: Type.Number({ exclusiveMinimum: 0 })
  }, { additionalProperties: false, description: 'For a body strike, sweep this bone of a custom non-looping movement clip. Use RightHand, LeftToeBase, etc. Radius in metres, active start and end in seconds.' })),
  control: Type.Optional(Type.Object({
    axis: xyz, pivot: Type.Optional(xyz),
    range: Type.Array(Type.Number(), { minItems: 2, maxItems: 2 }),
    travel: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    grips: Type.Array(Type.Object({
      at: xyz, axis: xyz, back: xyz, radius: Type.Optional(Type.Number({ exclusiveMinimum: 0 })),
      hand: Type.Optional(Type.Union([Type.Literal('left'), Type.Literal('right')]))
    }), { minItems: 1, maxItems: 2 })
  }, { description: 'For continuous hand control use movement, loop:false, omit code. SDK space from feet. [min,max] includes zero, degrees about pivot or metres along axis. Travel is the fraction of a horizontal slide covered by footsteps. Grips at neutral.' })),
  stroke: Type.Optional(Type.Object({
    axis: xyz, pivot: Type.Optional(xyz),
    keys: Type.Array(Type.Array(Type.Number(), { minItems: 2, maxItems: 2 }), { minItems: 2, maxItems: 300 }),
    contact: Type.Number({ exclusiveMinimum: 0 })
  }, { description: 'For a timed action or release, one non-looping emote. SDK space (+X right). [seconds,value] keys, degrees about pivot or metres without it. Contact in seconds. Use stroke.poses((t,f)=>pose(t,{...f.grip({at,axis,back,radius})})).' })),
  move: Type.Optional(Type.Union(MOVES.map(name => Type.Literal(name)), {
    description: 'Tested motion with the grip, pose and contact supplied. Prefer it over code. Omit code, ref, stroke, control, reach and cycle. ' +
      'One hand: slash, backhand, chop, stab, cut (knife on a board), throw, hold (torch, cup, wand), aim and shoot (pistol). ' +
      'Two hands: heavySlash, heavyChop, aimRifle, shootRifle. carry holds a box or big ball between both palms. ' +
      'Fixed gear: wheel, handlebar, lever. pedal cycles a bike. Name the held object as tool in its binding. Give one action several jobs for a combo.'
  })),
  radius: Type.Optional(Type.Number({ minimum: .012, maximum: .045, description: 'Handle radius in metres for a held move. Defaults to .02. A cup or small ball is about .035.' })),
  width: Type.Optional(Type.Number({ minimum: CARRY.min, maximum: CARRY.max, description: 'Metres between the palms for carry. Defaults to .4.' })),
  upperBody: Type.Optional(Type.Boolean({ description: 'Overlay an emote while walking.' })),
  ref: Type.Optional(Type.String({ pattern: '\\S', description: 'Copy a matching search_animations ref only when importable:true. Otherwise write code.' })),
  code: Type.Optional(Type.String({ pattern: '\\S', maxLength: 60_000, description: 'Pose script from game-feel/avatar-motion.md. Hold a support with LeftGrip/RightGrip and at. Use Reach with toward only for a free hand.' }))
}, { additionalProperties: false }), {
  minItems: 1,
  description: 'One job for each custom player action. Use movement when controlling travel, emote with upperBody:true for actions during ordinary walking, or emote for full-body actions. Omit jobs when planning only.'
}))

type Motion = Static<typeof avatarMotions>[number]
type Action = Bindings['actions'][number]

// Clips that bring their own prop or a hand pose the editor cannot place an object in.
const HAND_CLIP = /^editor:(sword_slash|hammer_idle|hold|carry_basket|rifle_idle)/

function holding({ move, radius = HANDLE_RADIUS, width = CARRY.width }: Motion) {
  if (move === 'carry') return { hands: 'palms', held: { width, radius } }
  if (!isToolMove(move)) return
  const support = supportPoint(toolMove(move))
  return { hands: support ?? 'one', held: { radius } }
}

function expandMove(motion: Motion): Motion {
  const { move, ...job } = motion
  if (!move) return motion
  if (job.code || job.ref || job.stroke || job.control || job.reach || job.cycle)
    throw Error(job.name + ' uses move. Omit code, ref, stroke, control, reach and cycle.')
  if (isControlMove(move)) return { ...job, playback: 'movement', loop: false, upperBody: undefined, control: CONTROL_MOVES[move] }
  if (move === 'pedal') return { ...job, playback: 'movement', loop: true, upperBody: undefined, cycle: PEDAL.cycle, code: PEDAL.code }
  return { ...motion, playback: 'emote', loop: !isToolMove(move) || !toolMove(move).stroke, upperBody: true }
}

function checkHeld(jobs: Motion[], actions: Action[]) {
  const tools = new Map<string, string>()
  for (const motion of jobs) {
    const tool = actions.find(a => a.id === motion.action)?.tool
    if (tool && motion.ref && HAND_CLIP.test(motion.ref)) throw Error(motion.name + ' cannot place ' + tool + ' in the hand. Use move instead of ' + motion.ref + '.')
    const grip = holding(motion)
    if (!grip) continue
    if (!tool) throw Error(motion.action + ' needs its tool in bindings.actions for ' + motion.move + '.')
    const key = JSON.stringify(grip)
    if ((tools.get(tool) ?? key) !== key) throw Error('Hold ' + tool + ' one way. Use moves for the same hands with the same radius or width.')
    tools.set(tool, key)
  }
}

export function checkMotions(plan: Record<string, unknown>, newGame = false, previous?: unknown,
  { prior, planningOnly }: { prior?: unknown; planningOnly?: boolean } = {}): Record<string, unknown> {
  const jobs = (plan.avatarMotions as Motion[] | undefined)?.map(expandMove)
  if (jobs) plan = { ...plan, avatarMotions: jobs }
  const bindings = plan.bindings as Bindings
  let { actions } = bindings
  const before = new Map(object(prior) && Array.isArray(prior.actions)
    ? prior.actions.filter(object).map(action => [action.id, action]) : [])
  const unchanged = (a: Action, fields: (keyof Action)[]) => {
    const old = before.get(a.id)
    return old && fields.every(key => old[key] === a[key])
  }
  const samePose = (a: Action) => unchanged(a, ['avatar', 'motion', 'contact', 'tool'])
  const building = newGame || jobs || (!plan.revise && (plan.models || plan.modules || plan.defer))
  const needsClip = (a: Action) => !a.avatar && (building || (before.size > 0 && !samePose(a)))
  if (actions.some(needsClip)) {
    actions = actions.map(a => needsClip(a) ? { ...a, avatar: 'clip' } : a)
    plan = { ...plan, bindings: { ...bindings, actions } }
  }
  const retained = !newGame && Array.isArray(previous) ? previous.filter(c => object(c) &&
    actions.some(a => a.avatar === 'clip' && a.id === c.action && (!before.size || samePose(a))) &&
    !jobs?.some(job => job.action === c.action)) : []
  const names = new Set<string>()
  const kept = retained.filter(clip => clip.move).map(clip => ({ ...clip, ...clip.held }) as Motion)
  checkHeld([...kept, ...jobs ?? []], actions)
  for (const motion of jobs ?? []) {
    const slug = modelSlug(motion.name)
    if (!slug || names.has(slug)) throw Error('Give each avatar motion a distinct name with letters or numbers.')
    names.add(slug)
    if (!actions.some(action => action.id === motion.action)) throw Error('Unknown avatar motion action ID ' + motion.action)
    if (motion.cycle || motion.reach) {
      if (motion.name === '__proto__' || retained.some(c => c.name === motion.name))
        throw Error('Give each joint path a unique clip name.')
      const customMovement = !!motion.code && motion.playback === 'movement' && !motion.control && !motion.stroke
      if (motion.cycle && (!customMovement || !motion.loop || motion.reach))
        throw Error('A cycle needs custom looping movement with one full repetition.')
      if (motion.reach && (!customMovement || motion.loop))
        throw Error('A joint path needs a custom non-looping movement clip.')
      if (motion.reach && Math.round(motion.reach.start * 30) >= Math.round(motion.reach.end * 30))
        throw Error('Contact needs at least one frame at 30 fps.')
    }
    if (motion.control) {
      if (motion.stroke || motion.ref || motion.loop || motion.upperBody || motion.playback !== 'movement')
        throw Error('A continuous control needs non-looping movement without a stroke or ref.')
      if (motion.action === '__proto__' || jobs?.some(m => m !== motion && m.action === motion.action))
        throw Error('Use one unique action ID per control.')
      makeControl(motion.control)
    } else if (!motion.move && !!motion.code === !!motion.ref) throw Error(motion.name + ' needs exactly one catalog ref or custom pose code.')
    if (motion.stroke) {
      if (!motion.code || motion.playback !== 'emote' || (motion.loop && motion.stroke.keys.some(([, value]) => value !== 0)))
        throw Error('A moving stroke needs a custom, non-looping emote. Use a fixed grip for a looping stance.')
      if (motion.action === '__proto__' || jobs?.some(m => m !== motion && m.action === motion.action))
        throw Error('Use one unique action ID per stroke.')
      const { seconds } = makeStroke(motion.stroke)
      if (seconds < 1/30 || seconds > 299/30) throw Error('Use 1–299 frame intervals at 30 fps for a stroke.')
    }
    if (motion.ref?.startsWith('builtin:')) throw Error('Choose an importable clip or write a pose. Built-in social emotes have no clip file.')
    if (motion.upperBody && motion.playback !== 'emote') throw Error('Only emotes support upperBody.')
  }
  const incomplete: string[] = []
  for (const a of actions) {
    if (planningOnly) continue
    const ordered = jobs?.some(m => m.action === a.id)
    if (a.avatar === 'clip' && !ordered && !retained.some(c => c.action === a.id)) {
      throw Error(a.id + ' needs avatarMotions with an exact catalog ref or custom pose code.')
    }
    if (!building && (!before.size || (samePose(a) && unchanged(a, ['via', 'clip', 'feedback', 'cancel'])))) continue
    if (a.avatar !== 'clip' && ordered) throw Error(a.id + ' has conflicting playback. Use avatar:clip for avatarMotions.')
    if (a.avatar === 'native' && newGame)
      throw Error(a.id + ' needs avatarMotions for player actions. Use walk only for ordinary travel, ui for menus or world for automatic events.')
    if (a.avatar === 'native' || a.avatar === 'walk' || a.avatar === 'ui' || a.avatar === 'world') {
      if (a.avatar === 'walk' && !a.tool && !a.clip && (a.motion || a.contact)) {
        incomplete.push(a.id + ' needs avatar:clip and avatarMotions for physical work or a stance. For native travel keep the ID, put triggers in input and result, and omit motion and contact.')
        continue
      }
      if (a.tool || a.motion || a.contact) throw Error(physicalActionHint(a.id))
      if (a.clip && a.avatar === 'ui') throw Error(a.id + ' has only a prop clip. Animate the player or separate an automatic world event.')
      continue
    }
    const missing = (['motion', 'contact', 'feedback', 'cancel'] as const).filter(key => !a[key])
    if (missing.length) {
      incomplete.push(a.id + ' needs ' + missing.join(', ') + '.')
      continue
    }
    if (a.avatar === 'clip') continue
    const station = a.avatar !== 'mine'
    const via = station ? 'work-station' : 'resource-node'
    if (a.via !== via && a.via !== 'builtin:' + via) throw Error(a.id + ' needs ' + via + ' for ' + a.avatar + ' or avatar:clip for custom scripts.')
    if (actions.some(other => other.target === a.target && (other.via === via || other.via === 'builtin:' + via) && other.avatar !== a.avatar && (other.avatar === 'mine' || other.avatar === 'chop' || other.avatar === 'stir')))
      throw Error(a.target + ' cannot play different built-in work motions. Use separate stations or a custom controller.')
  }
  if (incomplete.length) throw Error(incomplete.join(' '))
  if (!retained.length && plan.avatarClips === undefined) return plan
  const { avatarClips: _old, ...rest } = plan
  return retained.length ? { ...rest, avatarClips: retained } : rest
}

function jointPath(points: unknown, seconds: number, joint: string): number[][] {
  if (!Array.isArray(points) || points.length < 2 || points.length !== Math.round(seconds * 30) + 1 ||
      points.some(p => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)))
    throw Error('Expected a joint path covering the active frames of ' + joint)
  return points
}

function cyclePaths(joints: string[], traces: unknown, seconds: number) {
  const paths = Object.fromEntries(joints.map(joint => {
    const path = jointPath(object(traces) && traces[joint], seconds, joint)
    const [x, y, z] = path[0]
    if (!path.some(p => Math.hypot(p[0] - x, p[1] - y, p[2] - z) > .01))
      throw Error(joint + ' stays fixed. Animate the working limb through a full cycle. Omit planted joints from cycle.')
    return [joint, path]
  }))
  return { seconds, paths }
}

function poseScript({ code, control, stroke, move, radius, width }: Motion) {
  if (move === 'carry') return carryPoses(width ?? CARRY.width)
  if (isToolMove(move)) return movePoses(move, radius)
  if (control) return 'const control = makeControl(' + JSON.stringify(control) + ');\n' + (code ?? 'control.poses()')
  if (stroke) return 'const stroke = makeStroke(' + JSON.stringify(stroke) + ');\n' + code
  return code
}

export async function bakeMotions(plan: Record<string, unknown>, call: BrowserCall, signal?: AbortSignal) {
  if (!Array.isArray(plan.avatarMotions)) return plan
  const avatarClips = Array.isArray(plan.avatarClips) ? [...plan.avatarClips] : []
  const jobs = plan.avatarMotions as Motion[]
  const bindings = plan.bindings as Bindings | undefined
  const toolOf = (motion: Motion) => holding(motion) && bindings?.actions.find(a => a.id === motion.action)?.tool
  const guards = new Map<string, string>()
  for (const motion of jobs) {
    const tool = toolOf(motion)
    // A planned hold, aim or carry is already the pose between moves.
    if (!tool || !isToolMove(motion.move) || guards.has(tool) || jobs.some(m => m.loop && toolOf(m) === tool)) continue
    const result: unknown = JSON.parse(await call('scene_request', {
      request: { type: 'buildModel', avatar: true, name: tool.slice(0, 38) + ' guard', loop: true, code: guardPoses(motion.move, motion.radius) },
      label: 'Animating the ready pose'
    }, signal))
    if (!object(result) || typeof result.path !== 'string') throw Error('Missing ready pose for ' + tool)
    guards.set(tool, result.path)
  }
  for (const motion of jobs) {
    signal?.throwIfAborted()
    const { action, playback, name, loop, ref, control, reach, cycle, move, upperBody } = motion
    const held = isToolMove(move) ? toolMove(move) : undefined
    const stroke = held ? held.stroke : motion.stroke
    const tool = toolOf(motion)
    const result: unknown = JSON.parse(ref
      ? await call('asset_request', { action: 'import_animation', ref, label: 'Importing ' + name }, signal)
      : await call('scene_request', {
          request: { type: 'buildModel', avatar: true, name, loop, code: poseScript(motion),
            ...(reach ? { joint: reach.joint } : {}), ...(cycle ? { joints: cycle } : {}) }, label: 'Animating ' + name
        }, signal))
    if (!object(result) || typeof result.seconds !== 'number' || typeof result.path !== 'string' || !/^animations\/[\w-]+_emote\.glb$/i.test(result.path)) {
      throw Error('Missing avatar clip for ' + name)
    }
    if (control && Math.abs(result.seconds - makeControl(control).seconds) > 1/60 + 1e-6)
      throw Error(name + ' must cover the whole range. Use control.poses().')
    if (stroke && Math.abs(result.seconds - makeStroke(stroke).seconds) > 1/60 + 1e-6)
      throw Error(name + ' must cover the whole stroke. Use stroke.poses((t,f)=>pose(t,{...})).')
    const timed = stroke && !loop
    const strokeGrips = timed && !move && object(result.fixedHands) ? Object.values(result.fixedHands).filter(object)
      .filter(hand => hand.kind === 'grip' && Array.isArray(hand.at)).map(hand => hand.at) : []
    const fixedHands = !move && !control && !timed && object(result.fixedHands) ? result.fixedHands : undefined
    if (fixedHands && (name === '__proto__' || avatarClips.some(c => c.name === name)))
      throw Error('Give each clip with fixed contacts a unique name.')
    if (tool && loop) guards.set(tool, result.path)
    const clip = {
      action, playback, name, loop, path: result.path, seconds: result.seconds,
      ...(cycle ? { cycle: cyclePaths(cycle, result.traces, result.seconds) } : {}),
      ...(tool ? { move, tool, held: holding(motion)?.held } : {}),
      ...(held ? { handle: { at: held.right.at, axis: held.right.axis, ...(held.release ? { release: true } : {}) } } : {}),
      ...(upperBody ? { upperBody } : {}), ...(timed ? { stroke } : {}),
      ...(strokeGrips.length ? { strokeGrips } : {}),
      ...(control ? { control } : {}), ...(fixedHands ? { fixedHands } : {})
    }
    if (!reach) {
      avatarClips.push(clip)
      continue
    }
    const first = Math.round(reach.start * 30), last = Math.round(reach.end * 30)
    const trace = jointPath(result.trace, result.seconds, name)
    if (last >= trace.length) throw Error('Expected a joint path covering the active frames of ' + name)
    avatarClips.push({ ...clip, reach: { joint: reach.joint, start: first / 30, seconds: result.seconds,
      radius: reach.radius, points: trace.slice(first, last + 1) } })
  }
  for (const clip of avatarClips) if (guards.has(clip.tool)) clip.guard = guards.get(clip.tool)
  const { avatarMotions: _jobs, ...rest } = plan
  return { ...rest, avatarClips }
}

export function withWorkMotion<T extends { name?: unknown; slug?: unknown; params?: unknown }>(placement: T, bindings: unknown): T {
  if (placement.slug !== 'builtin:work-station' || !object(bindings) || !Array.isArray(bindings.actions)) return placement
  const match = bindings.actions.find(a => object(a) && a.target === placement.name && (a.avatar === 'chop' || a.avatar === 'stir'))
  if (!object(match)) return placement
  const params = object(placement.params) ? placement.params : {}
  return { ...placement, params: { mode: 'hold to work', workAnimation: match.avatar, ...(match.clip ? { workClip: match.clip } : {}), ...params } }
}
