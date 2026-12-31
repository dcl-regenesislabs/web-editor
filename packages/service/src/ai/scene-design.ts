import { object } from '../../../contract/src/assistant.ts'
import { SCENE_DESIGN_PATH as path, encodeSceneDesign, sharedDesign } from '../../../contract/src/scene-design.ts'
import { makeCourse, type CourseDesign } from '../../../kit/runtime-modules/pure/course.ts'
import { courseSurface } from '../../../kit/runtime-modules/pure/courseSurface.ts'
import type { BrowserCall } from './types.ts'

export function checkSettingNames(value: unknown): void {
  if (Array.isArray(value)) value.forEach(checkSettingNames)
  if (!object(value)) return
  for (const [key, field] of Object.entries(value)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || ['constructor', 'prototype'].includes(key))
      throw Error('Use simple identifiers for settings.')
    checkSettingNames(field)
  }
}

export async function prepareSceneDesign(plan: Record<string, unknown>, previous: Record<string, unknown> | undefined, call: BrowserCall, signal?: AbortSignal) {
  const last = sharedDesign(previous)
  const baking = Array.isArray(plan.avatarMotions) && plan.avatarMotions.some(c => c.code || c.move)
  const planned = sharedDesign(plan)
  const hadMotion = last?.strokes || last?.controls || last?.reaches || last?.fixedHands || last?.cycles || last?.heldTools
  if (!baking && !planned && !(plan.revise && last) && !hadMotion) return
  const content = encodeSceneDesign(plan)
  const prior = encodeSceneDesign(previous ?? {})
  const current: unknown = JSON.parse(await call('read_file', { path }, signal))
  if (!object(current)) throw Error('Could not read ' + path)
  if (!baking && current.content === content) return
  const { revision } = current
  const missing = current.content === null && revision === null
  if (!baking && !missing && plan.revise && content === prior) return
  const conflict = !missing && (current.content !== prior || !previous || typeof revision !== 'string')
  const message = path + ' has separate edits. Read it and preserve those values before revising.'
  if (conflict && (planned || last)) throw Error(message)
  return async (resolved = plan) => {
    if (!last && !sharedDesign(resolved)) return
    const saved = baking ? encodeSceneDesign(resolved) : content
    if (saved === current.content) return
    if (conflict) throw Error(message)
    const result: unknown = JSON.parse(await call('write_file', { path, content: saved, revision }, signal))
    if (!object(result) || typeof result.revision !== 'string') throw Error('Unconfirmed update to ' + path)
  }
}

function reachSummary(reach: unknown) {
  if (!object(reach) || !Array.isArray(reach.points) || !reach.points.length) return
  const distance = ([x, , z]: number[]) => x * x + z * z
  const farthestXZ = reach.points.reduce((a, b) => distance(a) >= distance(b) ? a : b)
  return { joint: reach.joint, radius: reach.radius, start: reach.start, farthestXZ }
}

export function clipSummary(plan?: Record<string, unknown>): Record<string, unknown>[] | undefined {
  if (!Array.isArray(plan?.avatarClips)) return
  return plan.avatarClips.filter(object).map(({ control, stroke, reach, cycle, guard: _guard, handle: _handle, held: _held, ...clip }) => ({
    cycle: object(cycle) && object(cycle.paths) ? Object.keys(cycle.paths) : undefined,
    ...clip, control: control ? true : undefined, stroke: stroke ? true : undefined, reach: reachSummary(reach)
  }))
}

const strikeUsage = 'Use createStrike(sceneDesign.reaches[clipName]) from "./runtime/pure/strike" per clip. farthestXZ is [right,up,forward] metres from the feet at maximum extension. On press strike.begin(feetTransform). Each tick f=strike.advance(dt,feetTransform). Use animation:{src,...f.animation}. Test f.hit(targetId,previousCenter,currentCenter,radius) locally in scene space. For shared hits send the target and view when it returns {point,time}. Never replay the swing to decide a hit on receipt. Resume on f.done. Call strike.reset() on interrupt.'

function courseEntry(course: CourseDesign, spawn: unknown) {
  if (!Array.isArray(spawn) || spawn.length !== 2 || !spawn.every(Number.isFinite)) return ''
  const track = makeCourse(course)
  const road = courseSurface(track, track.widthAt)
  const [x, z] = spawn
  if (!road.deck(x, z)) return ''
  const { distance, right } = road.locate(x, z)
  const entry = { distance: +distance.toFixed(3), right: +right.toFixed(3) }
  return '\nPlanned spawn on course (metres): ' + JSON.stringify(entry) +
    '. For play starting here, initialize the simulation, avatar and equipment together at this point. Use the same start on retry.'
}

function serverOwned(plan?: Record<string, unknown>) {
  return object(plan?.bindings) && plan.bindings.owner === 'server'
}

export function recoveryRuntime(plan?: Record<string, unknown>) {
  const defeat = object(plan?.playthrough) && plan.playthrough.defeat
  if (!object(defeat) || !object(plan?.bindings)) return
  const { action, respawn } = defeat
  if (plan.bindings.owner === 'local') return { action, name: 'localLife.ts' }
  if (serverOwned(plan) && respawn !== 'out') return { action, name: 'respawn.ts' }
}

function recoveryBrief(plan: Record<string, unknown>) {
  const shared = serverOwned(plan)
  let text = shared ? '\nServer: check shared results in game.onRequest(name,(data,player)=>...). Reserve separate starts. Release slots on exit. Use serverLifeState() from ./runtime/serverLife for connection warnings.' : ''
  if (recoveryRuntime(plan)?.name === 'respawn.ts')
    text += '\nServer: use setRespawnPoint(player,safeFloor) and respawnPlayer(player) from ./runtime/respawn. Clear on leave. Client: handle onLocalRespawn once via LocalRestart. Wait for pending({requireArrival:true}) to clear. Reset only on arrival, offer retry on failure.'
  if (object(plan.settings) && typeof plan.settings.ejectSpeed === 'number') {
    const gate = shared
      ? 'Gate canEject on round phase. React locally at contact. Clear stale notices on phase change. Restore control in place on rejection or timeout.'
      : 'Use canEject:()=>life.vulnerable with LocalLife.'
    return text + '\nPass rider:{gear,offset,ejectSpeed:sceneDesign.settings.ejectSpeed} to createMotionController. ' + gate +
      ' For selective impacts use canEject:hit=>active && hit?.material!==excluded. Read the contact directly, never a last-sweep flag.' +
      ' Sweeps eject automatically. Use pilot.impact(speed,normal) only for separate collisions. While pilot.crashed stop attacks and scoring, play the fall once and keep calling pilot.update(dt,{}). Reset on arrival to remount.'
  }
  if (Array.isArray(plan.avatarClips) && plan.avatarClips.some(c => object(c) && c.playback === 'movement'))
    text += '\nKeep simulating through falls and results. Use pilot.update(dt,{}) with custom integrate or pilot.update(dt,{coast:6}) with built-in physics. Hold only once settled.'
  return text
}

export function designBrief(plan?: Record<string, unknown>, model = false) {
  if (!plan) return ''
  const recovery = model ? '' : recoveryBrief(plan)
  const shared = sharedDesign(plan)
  if (!shared) return recovery
  const target = model ? 'addons.sceneDesign' : 'sceneDesign'
  const keys = Object.entries(shared).filter(([, value]) => value !== undefined).map(([key]) => key)
  let text = model ? '' : `\nImport { sceneDesign } from "./sceneDesign". Only these fields exist: ${keys.join(', ')}. Never copy constants.`
  if (plan.settings) text += '\nRead relevant ' + target + '.settings fields directly. Current values: ' + JSON.stringify(plan.settings)
  if (!model && shared.reaches) text += '\n' + strikeUsage
  if (!model && shared.cycles) text += '\nFor each cycle use createCycle(sceneDesign.cycles[clipName]) from "./runtime/pure/cycle" once per actor. After physics call c=cycle.advance(frame.elapsed,turnsPerSecond). Drive cadence from effort and motion. Zero holds the pose during rest or coasting. Use animation:{src,playbackTime:c.playbackTime,speed:0,loop:true,idle:false,sounds:[]}. Move the working parts with c.point(jointName) in SDK metres from the feet, subtracting gear offset. Reset on restart. For shared parts sample cycle.at(stampedPhase+rate*elapsedSeconds(startMs)).'
  if (!model && shared.strokes) text += '\nCreate swing=makeStroke(sceneDesign.strokes[actionId]) from "./runtime/pure/stroke" once per actor. Keys give travel in metres or rotation in degrees. Sweep swing.at(seconds).point(neutralTip) from the model’s resting geometry in avatar space. ' +
    'Call swing.start() with playAction and f=swing.advance(dt) each tick. Apply f.position and f.rotation only to mounted parts such as levers. Attach a tool held in the hand once with gripTool from "./runtime/hand" and never move it from f. The clip carries it. Seek remote mounted parts with swing.at(elapsedSeconds(startMs)) from the accepted start. Skip finished strokes. For throws release once on f.hit using point(local) and velocityAt(local) from swing.at(swing.contact). Simulate f.afterContact seconds. Recover on f.done and cancel with swing.reset().'
  if (!model && shared.fixedHands) text += '\nRead sceneDesign.fixedHands[clipName].left or .right when present. at is the grip center or wrist joint in SDK metres from the feet. Convert at to a Vector3 position. Use mountAvatar(visual,{position,avatarId}) from ./runtime/avatarMount for the holder. Omit avatarId for the local player. Detach on release or reset. ' +
    'For a world endpoint, subtract player position and use Vector3.rotate(delta, Quaternion.create(-q.x,-q.y,-q.z,q.w)) with player rotation q. A runtime MeshRenderer.setCylinder(e,.5,.5) spans one metre along Y. Scale Y to the full length.'
  text += recovery
  if (!model && object(plan.settings) && typeof plan.settings.worldGravity === 'number')
    text += '\nShare the active worldGravity across avatarGravity on foot, vehicle tune.gravity, falling props and burst options for debris. Keep it active after a crash or dismount and during free exploration.'
  if (object(plan.settings) && Object.values(plan.settings).some(v => Array.isArray(v) && object(v[0])))
    text += '\nIterate records directly. Derive counts, labels and positions from the same list.'
  if (object(plan.course)) {
    text += '\nFor course geometry only, const track=' + (model ? 'addons.' : '') + 'makeCourse(' + target + '.course). ' +
      'track.length in metres. track.widthAt(s) is the full width. Skip gaps (zero width). track.at(s,rightMetres=0) returns world {x,y,z,heading,downhill,bank,grade,bend}. ' +
      'Angles in degrees from +Z, positive right, nose down, right edge down. grade is downhill gravity fraction, bend is signed radians/m (+right). ' +
      (model ? 'Subtract model placement. Keep riders and vehicles local facing +Z.' :
        'Import { makeCourse } from "./runtime/pure/course" and { courseSurface } from "./runtime/pure/courseSurface". ' +
        'const road = courseSurface(track, track.widthAt). For manual steering use createMotionController({...road,tune:{turnRadius,grip}}) and drive,turn,brake. ' +
        'Keep heading in world space. Read progress and signed right from road.locate(x,z). Advancing distance and sampling track.at to move the player steers for them. Reserve that for guided travel. ' +
        'Under power rails deflect velocity while the driver steers. Set tune.wallFriction (e.g. 0.5) for rough rails. Give a blocked driver reverse or a checkpoint reset. Use surface:road.deck alone for open edges. Choose overpasses by progress.')
    if (object(plan.world)) text += courseEntry(plan.course as CourseDesign, plan.world.spawn)
  }
  return text
}

export function runtimeBrief(name: string, plan?: Record<string, unknown>): string | undefined {
  if (name === 'pure/arena.ts')
    return 'Use kinematic disks for driven bodies. Restore server-owned disks from a snapshot and refresh player disks from live poses. Then arena.reset(elapsedSeconds(startMs,snapshotMs)) and reset the fixed clock. Advance only active time.'
  if (name === 'carry.ts')
    return 'Use heldBy and stationActivity to show current work. Register a GLB with setKindLook before equipItemDisplay(kind,scale). For held props use createItemDisplay(kindOrEntity,parent,position,scale) on the client. Reuse the returned {root,remove} and remove it on replacement or reset.'
  if (name === 'playerControls.ts')
    return 'Keep one pressed=createPressReader() for discrete actions. For holds use inputSystem.isPressed. While stationary keep release=lockTravel() and release() on every exit.'
  if (name === 'avatarGravity.ts')
    return 'Create walk=createAvatarGravity({jumpSpeed:sceneDesign.settings.jumpSpeed}) once on the client. On foot call walk.update(dt,worldGravity) every frame. It returns true in the air and owns AvatarMovement then. Call walk.stop() before boarding, teleporting or leaving the world.'
  if (name === 'gameCamera.ts')
    return 'Keep one camera=createGameCamera(). On teleport call camera.settle(.35) once then camera.set(view,dt,target) every tick. For aiming call view=camera.aimOverShoulder(yaw,pitch) each tick in degrees, negative up. If defined use view.pointAt(distance) and aim from view.position along view.forward. Call camera.release() on exit.'
  if (name === 'pure/cameraRig.ts')
    return 'Use fitView(points,width/height,{insets}) for field corners, avatar feet and head with fractional HUD insets.'
  if (name === 'localLife.ts')
    return 'Keep one LocalLife. Pass a safe floor position to life.defeat(fallSeconds, checkpoint) for automatic return. Omit it for manual retry or elimination. On true start the reaction. Tick life.update(dt) before input in every phase. On arrival reset the simulation and resume play. Gate controls and scoring on active. Honor life.vulnerable. Offer life.respawn(start) on retry or failed. Call life.cancel() on exit.'
  if (name === 'pure/strike.ts' && !sharedDesign(plan)?.reaches) return strikeUsage
  if (name === 'pure/motion.ts')
    return 'For free flight use flightHeight(y, vy, gravity, seconds) and landingTime(y, vy, gravity, targetY). Gravity is positive down. For a release cue check the descending crossing x+vx*t, z+vz*t against the platform. Unreachable heights return undefined.'
  if (name === 'motion.ts')
    return (serverOwned(plan)
      ? 'Control only the local avatar. For mounts show a separate gear visual per rider from shared state. For remote riders use mountGear(entity,offset,playerAddress) from ./runtime/motion. Release on crash, dismount or leave. '
      : '') +
      'Create one pilot with createMotionController. After placement call pilot.reset(heading). Each tick use const f=pilot.update(dt,input) in seconds, waiting if absent. Use drive and turn to steer, target:{x,z} for guided m/s or move:{x,z} for free acceleration. For moving surfaces return {height,carry:{x,z},rise} in metres and m/s. ' +
      'For chained swings use tune:{drag:0,gravity}, surface returning undefined in gaps, one pilot.impulse at launch and pilot.update(dt,{tether:held && anchor ? {anchor} : undefined}). This takes up slack. Set length only for a fixed rope. Keep the same pilot through flight and recasts. Custom integrate replaces the built-in tether and landing logic. ' +
      'Write AvatarMovement.createOrReplace(engine.PlayerEntity,{...f.movement,animation}). For free playback use {src,loop,speed:1,idle:false,transitionSeconds:.12,sounds:[]}. Use hold:true for countdown and stationary results. On arrival ease out with pilot.reset(heading,.35). On exit call pilot.stop() and AvatarMovement.deleteFrom(engine.PlayerEntity).'
  if (name === 'control.ts' && sharedDesign(plan)?.controls)
    return 'Create station=createControl(sceneDesign.controls[actionId]) once. Frame with camera.set(station.view(neutralFeet,headingDegrees,field,{insets,obstacles})) on entry and resize. Supply world field points, fractional HUD insets and blocking spheres. Keep the path clear.' + ' ' +
      'After physics use f=station.sample(value,neutralFeet,headingDegrees). Call f.applyTo(movingEntity) even at rest on a scene-root prop in its neutral pose. When f.movement exists write AvatarMovement.createOrReplace(engine.PlayerEntity,{...f.movement,animation:{src,playbackTime:f.playbackTime,speed:0,loop:false,idle:false,transitionSeconds:.06,sounds:[]}}). Delete AvatarMovement on lost movement, release, reset or exit.'
  if (name === 'heldTool.ts')
    return 'On the client spawn the object without colliders and create tool=createHeldTool(visual,sceneDesign.heldTools[toolName],metresFromGripToTip) once when the player takes it. It owns the grip, ready pose, moves and their timing. Never attach, move or animate the object yourself, and do not call playAction or stopAction for it. On press call tool.swing() for the next move of the combo or tool.swing("chop"). It returns false while busy. ' +
      'Every frame call const from=tool.update(dt), then for melee tool.hit(targetId,previousCenter,currentCenter,radius) per target in scene metres. It returns {point} once per target and move. For throw, update returns the point once as the object leaves the hand. Place the visual there with no parent, launch it along the player’s aim at your own speed, and create a new tool for the next one. For shoot, cast the ray from the view when swing() returns true. ' +
      'For hold, aim or carry only create it and call tool.stop() to put it down, then place the visual. Call tool.stop() on exit. For every other player call release=showHeldTool(visual,sceneDesign.heldTools[toolName],address) once and release() when they throw, drop or leave.'
  if (name === 'hand.ts')
    return 'Spawn a collider-free visual. For a sword, bat or other tool with a handle call const release = gripTool(visual,{hand:"right",avatarId}) once on the client. It expects the origin at the grip, the shaft along +Y and the edge toward +Z. For another layout pass {at,axis,back,radius} of the handle in model metres. Never guess palm offsets or measure the anchor at runtime. Use mountHand with a hand-local position for things without a handle. Omit avatarId for the local holder. Call release() on drop, cancellation, departure or reset.'
  if (name === 'avatarAction.ts')
    return 'Use playAction("action ID","exact path",loop,upperBody) with literals. It handles triggerSceneEmote and AvatarMask.AM_UPPER_BODY. Stop with stopAction("action ID") on completion, interruption and reset. For an interrupted loop pass true as the fifth argument once on re-entry. For a held tool use release=gripTool(visual,{hand:"right"}) from ./runtime/hand once and keep it through every clip. Between swings loop a ready clip with a closed grip. Start it as the swing ends, never stopAction in between. Release on drop or cancel.'
}

export function revisionReceipt(revision: string | undefined, plan: Record<string, unknown>, changedPoses: boolean) {
  const clips = changedPoses && clipSummary(plan)
  return 'Design revision ' + revision + '. Update only affected bindings. Preserve manual changes.' +
    (clips ? '\nWire avatar clips: ' + JSON.stringify(clips) : '') +
    (sharedDesign(plan) ? ' Run build to refresh placed models that read changed values. Use buildModel only for new or changed artwork.' : '')
}
