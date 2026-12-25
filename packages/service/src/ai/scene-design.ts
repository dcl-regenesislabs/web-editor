import { object } from '../../../contract/src/assistant.ts'
import { SCENE_DESIGN_PATH as path, actionControls, actionStrokes, encodeSceneDesign } from '../../../contract/src/scene-design.ts'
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
  if (!plan.settings && !plan.course && !actionStrokes(plan) && !actionStrokes(previous) &&
      !actionControls(plan) && !actionControls(previous) &&
      !(plan.revise && previous && (previous.settings || previous.course))) return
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

export function designBrief(plan?: Record<string, unknown>, model = false) {
  const strokes = actionStrokes(plan)
  const controls = actionControls(plan)
  if (!plan || (!plan.settings && !plan.course && !strokes && !controls)) return ''
  const target = model ? 'addons.sceneDesign' : 'sceneDesign'
  let text = model ? '' : '\nImport { sceneDesign } from "./sceneDesign" for shared values. Never copy constants.'
  if (plan.settings) text += '\nRead relevant ' + target + '.settings fields directly. Current values: ' + JSON.stringify(plan.settings)
  if (controls && !model) text += '\nFor continuous controls create const station=createControl(sceneDesign.controls[actionId]) once from ./runtime/control. ' +
    'To see hands and distant action together, call camera.set(station.view(neutralFeet,headingDegrees,field,{insets,obstacles})) on entry or resize. Use world Vector3[] field points spanning the full action, fractional HUD insets {top,bottom,left,right} and optional {center:Vector3,radius:number}[] for blocking scenery. ' +
    'Enter at neutralFeet facing headingDegrees. After physics sample const f=station.sample(value,neutralFeet,headingDegrees) from the actual equipment value. ' +
    'Call f.applyTo(movingEntity) every update, including while idle at zero. Use a scene-root prop placed in its neutral pose. Never overwrite its transform or move its origin to the feet. When f.movement exists write AvatarMovement.createOrReplace(engine.PlayerEntity,{...f.movement,animation:{src:"exact clip path",playbackTime:f.playbackTime,speed:0,loop:false,idle:false,transitionSeconds:0.06,sounds:[]}}). ' +
    'Keep the player path free of colliders. Keep gameplay working without movement info. AvatarMovement.deleteFrom(engine.PlayerEntity) on lost movement, release, reset and exit. No second clock or motion controller while gripping.'
  if (strokes && !model) text += '\nFor each timed stroke create const lever=makeStroke(sceneDesign.strokes[actionId]) once from ./runtime/pure/stroke. ' +
    'Call lever.start() with playAction. Each update const f=lever.advance(dt). Apply f.position and f.rotation to the moving child in avatar space, with geometry authored from the feet. ' +
    'Use f.hit once for contact or release, f.done for recovery. For throws release the hand attachment on f.hit. Launch from lever.at(lever.contact) using point(local) and velocityAt(local) in the same space, advancing f.afterContact seconds. Reset with lever.reset() on cancel, exit and replay.'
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

export function revisionReceipt(revision: string | undefined, plan: Record<string, unknown>, changedPoses: boolean) {
  const clips = changedPoses && Array.isArray(plan.avatarClips) ? '\nWire avatar clips: ' + JSON.stringify(plan.avatarClips) : ''
  return 'Design revision ' + revision + '. Update only affected bindings. Preserve manual changes.' + clips +
    (plan.course || plan.settings || actionControls(plan) || actionStrokes(plan) ? ' Run build to refresh placed models that read changed values. Use buildModel only for new or changed artwork.' : '')
}
