import { isModelScriptPath, object } from '../../../contract/src/assistant.ts'
import { MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_UNSUPPORTED } from '../../../contract/src/editor-tools.ts'

const READ_SCENE = new Set(['outline', 'inspect', 'check', 'readThumbnail', 'findModels', 'findIcons', 'findSounds'])
// A build runs nothing new after one of these is set or removed: only the entity's look changes. A model landing is
// not among them: on a stand-in it takes the collider with the renderer and resets the size.
const LOOK_COMPONENTS = new Set(['Material', 'MeshRenderer', 'TextShape'])
type Effect = 'none' | 'look' | 'behaviour'
const worst = (effects: Effect[]): Effect => effects.includes('behaviour') ? 'behaviour' : effects.includes('look') ? 'look' : 'none'

function sceneEffect(request: unknown): Effect {
  if (typeof request === 'string') {
    try { return sceneEffect(JSON.parse(request)) } catch { return 'none' }
  }
  if (Array.isArray(request)) return worst(request.map(sceneEffect))
  if (!object(request) || typeof request.type !== 'string' || READ_SCENE.has(request.type)) return 'none'
  if (request.type === 'batch' && Array.isArray(request.requests)) return worst(request.requests.map(sceneEffect))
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
  return object(result) && result.ok === true && (!object(result.run) || clean(result.run))
}
function picture(value: unknown): value is { image: string; mimeType: string; framed?: unknown } {
  return object(value) && typeof value.image === 'string' && value.image.length > 0 && value.image.length <= 2_000_000 && value.mimeType === 'image/jpeg'
}
// a scene check the playing scene kept from running checked nothing: the verdict of the build before it stands
export function heldByPlay(result: unknown): boolean {
  return object(result) && object(result.run) && object(result.run.check) && result.run.check.playing === true
}
function touchesUi(args: Record<string, unknown>): boolean {
  const path = typeof args.path === 'string' ? args.path : ''
  if (!path.startsWith('src/') || /(^|\/)runtime\//.test(path)) return false
  const text = [args.content, args.new].filter((value): value is string => typeof value === 'string').join('\n')
  return path.endsWith('.tsx') || /addHudItem|declareTouchButtons|TouchScreenControls|InputAction|ReactEcsRenderer/.test(text)
}

const PHONE_PICTURE = 'a phone picture of the running game' as const
// what a turn can still owe its changes, as the creator reads it, and the calls that give it
const HOW = {
  'a clean build after the last change': 'build, and fix what it reports',
  'the phone layout check': 'mobile_check',
  'a desktop picture of the running game': 'playtest start, then view with target "editor"',
  [PHONE_PICTURE]: 'view with target "mobile" and openIfClosed true'
}
export type Unvalidated = keyof typeof HOW
// the editor's answers that no retry in the same turn changes, and how the creator reads each
const NO_PHONE_PICTURE = [
  [MOBILE_VIEW_CANNOT_OPEN, 'the mobile preview could not open'],
  [MOBILE_VIEW_UNSUPPORTED, 'this editor takes no mobile preview pictures']
] as const

/** What a turn's changes were validated with: machine checks and two pictures, never play. */
export function gameReview() {
  // a game is being built: its skill was read or its brief recorded
  let game = false
  let changed = false
  // screen UI or player input changed this turn, in a game or not
  let ui = false
  // code or behaviour changed since the last clean build, in this turn or an earlier one
  let unbuilt = false
  // the files this turn wrote, and those written since the last clean build: a build's scene check holds a script
  // among them to running on an entity, since one built clean can still lose its entity later in the turn
  const turnWrites = new Set<string>()
  const unbuiltWrites = new Set<string>()
  let layout = false
  let desktop = false
  let mobile = false
  let playing = false
  let platform = ''
  let noPhonePicture: string | undefined
  return {
    begin(): void { changed = ui = layout = desktop = mobile = playing = false; platform = ''; noPhonePicture = undefined; turnWrites.clear() },
    skill(path: string): void { if (path.startsWith('game-feel/')) game = true },
    plan(): void { game = true },
    /** `failure` is what a call that failed answered. */
    saw(tool: string, args: Record<string, unknown>, text: string, failure?: string): void {
      let result: unknown
      try { result = JSON.parse(text) } catch { result = undefined }
      const stillUnbuilt = tool === 'build' && unbuilt && heldByPlay(result)
      const edit = tool === 'write_file' || tool === 'edit_file'
      if (edit && typeof args.path === 'string') for (const writes of [turnWrites, unbuiltWrites]) writes.add(args.path)
      // a model script reaches the scene only through the buildModel that follows it
      const effect: Effect = edit ? (isModelScriptPath(args.path) ? 'none' : 'behaviour') : tool === 'scene_request' ? sceneEffect(args.request) : 'none'
      if (effect !== 'none') changed = true
      if (effect === 'behaviour' || tool === 'asset_request' && (args.action === 'import_prefab' || args.action === 'import_animation')) unbuilt = true
      if (edit && touchesUi(args)) ui = true
      if (tool === 'build') unbuilt = !cleanBuild(text)
      if (tool === 'view' && failure !== undefined) noPhonePicture = NO_PHONE_PICTURE.find(([answer]) => failure.includes(answer))?.[1] ?? noPhonePicture
      // a call the editor never answered is no check and no picture
      if (!object(result)) return
      if (tool === 'build') playing = false
      if (stillUnbuilt) unbuilt = true
      if (tool === 'build' && !unbuilt) unbuiltWrites.clear()
      if (tool === 'mobile_check') { layout = true; playing = true; platform = 'mobile' }
      if (tool === 'playtest') {
        playing = result.playing === true
        platform = typeof result.platform === 'string' ? result.platform : ''
        if (playing && platform === 'desktop' && picture(result.view) && result.view.framed !== 'mobile preview') desktop = true
      }
      if (tool === 'view' && picture(result)) {
        if (result.framed === 'mobile preview') mobile = true
        else if (playing && platform === 'desktop' && args.entity === undefined && args.from === undefined && args.lookAt === undefined) desktop = true
      }
    },
    // the phone check and the pictures stand for the turn once taken: only the build answers to later edits
    missing(): Unvalidated[] {
      const gameChanged = game && changed
      return [
        ...gameChanged && unbuilt ? ['a clean build after the last change' as const] : [],
        ...(gameChanged || ui) && !layout ? ['the phone layout check' as const] : [],
        ...gameChanged && !desktop ? ['a desktop picture of the running game' as const] : [],
        ...gameChanged && !mobile ? [PHONE_PICTURE] : []
      ]
    },
    /** Why something missing cannot be had this turn; undefined while another try can still give it. */
    cannot(name: Unvalidated): string | undefined { return name === PHONE_PICTURE ? noPhonePicture : undefined },
    /** The files this turn wrote and those written since the last clean build, which the next build's scene check is given. */
    written(): string[] { return [...new Set([...turnWrites, ...unbuiltWrites])] }
  }
}

export function validationPrompt(missing: Unvalidated[]): string {
  return `Still missing for this turn's changes: ${missing.map(name => `${name} (${HOW[name]})`).join('; ')}. ` +
    'Do only that now, once each, and send the game no input: this is not play. Then stop the game (playtest stop) in a message of its own, ' +
    'fix what the checks, the pictures and any errors or serverErrors playtest start answered show in one batch, build again if you edited, ' +
    'and reply. Nothing asks again: what is still missing is named to the creator as not done.'
}
