import { isModelScriptPath, object } from '../../../contract/src/assistant.ts'

const READ_SCENE = new Set(['outline', 'inspect', 'check', 'deploySize', 'readThumbnail', 'findModels', 'findIcons', 'findSounds'])
// A build runs nothing new after one of these is set or removed: only the entity's look changes. A model landing is
// not among them: on a stand-in it takes the collider with the renderer and resets the size.
const LOOK_COMPONENTS = new Set(['Material', 'MeshRenderer', 'TextShape'])
type Effect = 'none' | 'look' | 'behaviour'
const worst = (effects: Effect[]): Effect => effects.includes('behaviour') ? 'behaviour' : effects.includes('look') ? 'look' : 'none'

// a request that changes only what the scene looks like or which models stand in it, not what it does
const ART = new Set(['buildModel', 'placeModel'])
function artOnly(request: unknown): boolean {
  if (typeof request === 'string') {
    try { return artOnly(JSON.parse(request)) } catch { return false }
  }
  if (Array.isArray(request)) return request.every(artOnly)
  if (!object(request) || typeof request.type !== 'string') return false
  if (request.type === 'batch') return Array.isArray(request.requests) && request.requests.every(artOnly)
  // a model that sets collisions, or poses the entity it replaces, changes where the player can go; one that lands on
  // a primitive does too, which only its answer tells (landedOnPrimitive)
  const moves = request.into !== undefined && ['position', 'rotation', 'scale', 'height', 'nearSpawn'].some((key) => request[key] !== undefined)
  return READ_SCENE.has(request.type) || ART.has(request.type) && request.collisions === undefined && !moves || sceneEffect(request) === 'look'
}

// a model that replaced a primitive took its collider and reset its size (the editor's placeOn)
function landedOnPrimitive(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(landedOnPrimitive)
  return object(value) && (value.replacedPrimitive === true || Object.values(value).some((item) => (Array.isArray(item) || object(item)) && landedOnPrimitive(item)))
}

/** Whether a scene_request changes the scene, rather than only reading it. */
export const changesScene = (request: unknown): boolean => sceneEffect(request) !== 'none'
export function changesProject(tool: string, args: Record<string, unknown>): boolean {
  if (tool === 'scene_request') return sceneEffect(args.request, true) !== 'none'
  if (tool === 'asset_request') return args.action === 'import_prefab' || args.action === 'import_animation'
  if (tool === 'apply_review') return Array.isArray(args.apply) && args.apply.length > 0
  return ['write_file', 'edit_file', 'build_models', 'write_modules', 'make_thumbnail', 'draw_ui_style', 'draw_living_hud', 'draw_home_screen', 'make_sounds'].includes(tool)
}

function sceneEffect(request: unknown, includeFiles = false): Effect {
  if (typeof request === 'string') {
    try { return sceneEffect(JSON.parse(request), includeFiles) } catch { return 'none' }
  }
  if (Array.isArray(request)) return worst(request.map(item => sceneEffect(item, includeFiles)))
  if (!object(request) || typeof request.type !== 'string' || READ_SCENE.has(request.type)) return 'none'
  if (request.type === 'batch' && Array.isArray(request.requests)) return worst(request.requests.map(item => sceneEffect(item, includeFiles)))
  if (request.type === 'buildModel' && request.avatar === true) return includeFiles ? 'behaviour' : 'none'
  const look = (request.type === 'setComponent' || request.type === 'removeComponent') && typeof request.component === 'string' && LOOK_COMPONENTS.has(request.component)
  return look ? 'look' : 'behaviour'
}
// a build's run carries its scene check: a blocker there leaves it unclean, a warning or a check that could not run does not
function clean(result: Record<string, unknown>): boolean {
  return result.ok !== false && !result.error && ['errors', 'serverErrors'].every((key) => !Array.isArray(result[key]) || result[key].length === 0) &&
    !(object(result.check) && Array.isArray(result.check.blockers) && result.check.blockers.length > 0)
}
/** A build answer that compiled, ran without errors and whose scene check found no blocker. */
export function cleanBuild(text: string): boolean {
  let result: unknown
  try { result = JSON.parse(text) } catch { return false }
  if (!object(result) || result.ok !== true) return false
  if (Array.isArray(result.sdkErrors) && result.sdkErrors.length) return false
  const motion = result.avatarMotion
  if (object(motion) && Array.isArray(motion.blockers) && motion.blockers.length) return false
  return !object(result.run) || clean(result.run)
}
function picture(value: unknown): value is { image: string; mimeType: string; framed?: unknown } {
  return object(value) && typeof value.image === 'string' && value.image.length > 0 && value.image.length <= 2_000_000 && value.mimeType === 'image/jpeg'
}
// a scene check the playing scene kept from running checked nothing: the verdict of the build before it stands
export function heldByPlay(result: unknown): boolean {
  return object(result) && object(result.run) && object(result.run.check) && result.run.check.playing === true
}
/** A clean build the editor loaded: one the playing scene held back ran nothing yet. */
export const loadedClean = (text: string): boolean => cleanBuild(text) && !heldByPlay(JSON.parse(text))
const SCENE_PICTURE = 'a picture of the changed scene' as const
// what a turn can still owe its changes, as the creator reads it, and the calls that give it
const HOW = {
  'a clean build after the last change': 'build, and fix what it reports',
  [SCENE_PICTURE]: 'view of what changed, with from and lookAt or entity'
}
export type Unvalidated = keyof typeof HOW

export function gameReview() {
  // a game is being built: its skill was read or its brief recorded
  let game = false
  let changed = false
  // the game's code or behaviour changed this turn (an edit, an import, a script, a prefab, a collider, a moved or
  // deleted entity), not only its art
  let code = false
  // a picture was taken since the scene last changed
  let pictured = false
  // code or behaviour changed since the last clean build, in this turn or an earlier one
  let unbuilt = false
  let unbuiltCode = false
  // the files this turn wrote, and those written since the last clean build: a build's scene check holds a script
  // among them to running on an entity, since one built clean can still lose its entity later in the turn
  const turnWrites = new Set<string>()
  const unbuiltWrites = new Set<string>()
  return {
    begin(): void {
      changed = pictured = false
      code = unbuiltCode
      turnWrites.clear()
    },
    skill(path: string): void { if (path.startsWith('game-feel/') || path.startsWith('game-design/')) game = true },
    plan(): void { game = true },
    saw(tool: string, args: Record<string, unknown>, text: string): void {
      let result: unknown
      try { result = JSON.parse(text) } catch { result = undefined }
      const edit = tool === 'write_file' || tool === 'edit_file'
      if (edit && typeof args.path === 'string') for (const writes of [turnWrites, unbuiltWrites]) writes.add(args.path)
      // a model script reaches the scene only through the buildModel that follows it
      const effect: Effect = edit ? (isModelScriptPath(args.path) ? 'none' : 'behaviour') : tool === 'scene_request' ? sceneEffect(args.request) : 'none'
      const imported = tool === 'asset_request' && changesProject(tool, args)
      if (effect !== 'none' || imported) {
        changed = true
        pictured = false
      }
      // a model script reaches the scene through buildModel, as art
      if (edit && effect === 'behaviour' || imported || tool === 'scene_request' && effect !== 'none' && (!artOnly(args.request) || landedOnPrimitive(result))) {
        code = unbuiltCode = true
      }
      if (effect === 'behaviour' || imported) unbuilt = true
      if (tool === 'build') {
        if (!cleanBuild(text)) unbuilt = true
        else if (!heldByPlay(result)) {
          unbuilt = false
          unbuiltCode = false
          unbuiltWrites.clear()
        }
      }
      if (tool === 'view' && picture(result) && result.framed !== 'mobile preview') pictured = true
    },
    missing(): Unvalidated[] {
      if (!game || !changed) return []
      const missing: Unvalidated[] = []
      if (unbuilt) missing.push('a clean build after the last change')
      if (!code && !pictured) missing.push(SCENE_PICTURE)
      return missing
    },
    standIns(): void { pictured = false },
    written(): string[] { return [...new Set([...turnWrites, ...unbuiltWrites])] }
  }
}

export function validationPrompt(missing: Unvalidated[]): string {
  return 'Before replying, stay in edit mode and finish these checks once. ' + missing.map(key => key + ' (' + HOW[key] + ')').join('. ') +
    '. Repair any blockers and rebuild after changes. Report anything unresolved.'
}
