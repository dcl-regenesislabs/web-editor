import { object } from '../../../contract/src/assistant.ts'
import { SCENE_DESIGN_PATH as path, encodeSceneDesign, sharedDesign } from '../../../contract/src/scene-design.ts'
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
  if (!sharedDesign(plan) && !(plan.revise && last) && !last?.strokes && !last?.controls) return
  const content = encodeSceneDesign(plan)
  const prior = encodeSceneDesign(previous ?? {})
  const current: unknown = JSON.parse(await call('read_file', { path }, signal))
  if (!object(current)) throw Error('Could not read ' + path)
  if (current.content === content) return
  const { revision } = current
  const missing = current.content === null && revision === null
  if (!missing && plan.revise && content === prior) return
  if (!missing && (current.content !== prior || !previous || typeof revision !== 'string'))
    throw Error(path + ' has separate edits. Read it and preserve those values before revising.')
  return async () => {
    const result: unknown = JSON.parse(await call('write_file', { path, content, revision }, signal))
    if (!object(result) || typeof result.revision !== 'string') throw Error('Unconfirmed update to ' + path)
  }
}

export function clipSummary(plan?: Record<string, unknown>): Record<string, unknown>[] | undefined {
  if (!Array.isArray(plan?.avatarClips)) return
  return plan.avatarClips.filter(object).map(({ control, stroke, ...clip }) => ({
    ...clip, control: control ? true : undefined, stroke: stroke ? true : undefined
  }))
}

export function designBrief(plan?: Record<string, unknown>, model = false) {
  if (!plan || !sharedDesign(plan)) return ''
  const target = model ? 'addons.sceneDesign' : 'sceneDesign'
  let text = model ? '' : '\nImport { sceneDesign } from "./sceneDesign" for shared values. Never copy constants.'
  if (plan.settings) text += '\nRead relevant ' + target + '.settings fields directly. Current values: ' + JSON.stringify(plan.settings)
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
        'const road = courseSurface(track, track.widthAt). Spread ...road into createMotionController for banked heights, gravity and rails. ' +
        'For open edges use surface:road.deck without rails. road.locate(x,z) gives distance and signed right. Choose overpasses by progress. Recover at a safe checkpoint.')
  }
  return text
}

export function runtimeBrief(name: string, plan?: Record<string, unknown>): string | undefined {
  if (name === 'carry.ts')
    return 'Use heldBy and stationActivity to show current work. Register a GLB with setKindLook before equipItemDisplay(kind,scale). For held props use createItemDisplay(kindOrEntity,parent,position,scale) on the client. Reuse the returned {root,remove} and remove it on replacement or reset.'
  if (name === 'playerControls.ts')
    return 'Keep one pressed=createPressReader() for discrete actions. For holds use inputSystem.isPressed. While stationary keep release=lockTravel() and release() on every exit.'
  if (name === 'avatarGravity.ts')
    return 'Create walk=createAvatarGravity({jumpSpeed:sceneDesign.settings.jumpSpeed}) once on the client. On foot call walk.update(dt,worldGravity) every frame. It returns true in the air and owns AvatarMovement then. Call walk.stop() before boarding, teleporting or leaving the world.'
  if (name === 'gameCamera.ts')
    return 'Keep one camera=createGameCamera(). For aiming call view=camera.aimOverShoulder(yaw,pitch) each tick in degrees, negative up. If defined use view.pointAt(distance) and aim from view.position along view.forward. Call camera.release() on exit.'
  if (name === 'pure/cameraRig.ts')
    return 'Use fitView(points,width/height,{insets}) for field corners, avatar feet and head with fractional HUD insets.'
  if (name === 'motion.ts')
    return 'Create one pilot with createMotionController. After placement call pilot.reset(heading). Each tick use const f=pilot.update(dt,input) in seconds, waiting if absent. Use drive and turn to steer, target:{x,z} for guided m/s or move:{x,z} for free acceleration. For moving surfaces return {height,carry:{x,z},rise} in metres and m/s. A custom integrate(body,input,dt,emit) replaces the solver including carry.' + ' ' +
      'Use camera:false for an independent view. Use f for stance and onContact for impacts. Write AvatarMovement.createOrReplace(engine.PlayerEntity,{...f.movement,animation:{src,loop,speed:1,idle:false,transitionSeconds:.12,sounds:[]}}) even during pilot.update(dt,{hold:true}). For rigid gear use mountGear(visual, localOffset). On exit call pilot.stop(), AvatarMovement.deleteFrom(engine.PlayerEntity) and gear cleanup.'
  if (name === 'control.ts' && sharedDesign(plan)?.controls)
    return 'Create station=createControl(sceneDesign.controls[actionId]) once. Frame with camera.set(station.view(neutralFeet,headingDegrees,field,{insets,obstacles})) on entry and resize. Supply world field points, fractional HUD insets and blocking spheres. Keep the path clear.' + ' ' +
      'After physics use f=station.sample(value,neutralFeet,headingDegrees). Call f.applyTo(movingEntity) even at rest on a scene-root prop in its neutral pose. When f.movement exists write AvatarMovement.createOrReplace(engine.PlayerEntity,{...f.movement,animation:{src,playbackTime:f.playbackTime,speed:0,loop:false,idle:false,transitionSeconds:.06,sounds:[]}}). Delete AvatarMovement on lost movement, release, reset or exit.'
  if (name === 'avatarAction.ts') {
    const emote = 'Use playAction("action ID","exact path",loop,upperBody) with literals. It handles triggerSceneEmote and AvatarMask.AM_UPPER_BODY. Stop with stopAction("action ID") on completion, interruption and reset. For an interrupted loop pass true as the fifth argument once on re-entry. Use release=mountHand(visual,{hand:"right",position,rotation}) from ./runtime/hand. Release on drop or cancel.'
    if (!sharedDesign(plan)?.strokes) return emote
    return emote + ' Create lever=makeStroke(sceneDesign.strokes[actionId]) once from ./runtime/pure/stroke. Pair lever.start() with playAction. Apply position and rotation from f=lever.advance(dt) in avatar space. On f.hit release once from lever.at(lever.contact) using point(local) and velocityAt(local). Simulate f.afterContact seconds. Recover on f.done and reset with lever.reset().'
  }
}

export function revisionReceipt(revision: string | undefined, plan: Record<string, unknown>, changedPoses: boolean) {
  const clips = changedPoses && clipSummary(plan)
  return 'Design revision ' + revision + '. Update only affected bindings. Preserve manual changes.' +
    (clips ? '\nWire avatar clips: ' + JSON.stringify(clips) : '') +
    (sharedDesign(plan) ? ' Run build to refresh placed models that read changed values. Use buildModel only for new or changed artwork.' : '')
}
