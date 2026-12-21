import { ORDER_CHECK, ORDER_INSTRUCTIONS, orderCheck } from './order-check.ts'
import { isModelScriptPath, object } from '../../../contract/src/assistant.ts'
import { MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_SKIPPED, MOBILE_VIEW_UNSUPPORTED } from '../../../contract/src/editor-tools.ts'

const READ_SCENE = new Set(['outline', 'inspect', 'check', 'readThumbnail', 'findModels', 'findIcons', 'findSounds'])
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
/** A clean build the editor loaded: one the playing scene held back ran nothing yet. */
export const loadedClean = (text: string): boolean => cleanBuild(text) && !heldByPlay(JSON.parse(text))
const UI_CALLS = /addHudItem|declareTouchButtons|TouchScreenControls|InputAction|ReactEcsRenderer/
// JSX, a JSX attribute, the kit's UI pieces, or a UI style or compact HUD field
const TSX_UI = new RegExp([
  /<\/?[A-Za-z][\w.]*(?=[\s/>])/.source,
  /\b[\w-]+\s*=\s*[{"']/.source,
  /\b(?:uiTransform|uiBackground|uiText|fontSize|textAlign|textWrap|elementId|pointerFilter|mountCompactHud)\b/.source,
  /\b(?:Hud|Ui|Dcl)[A-Z]\w*/.source,
  /['"]?\b(?:width|height|minWidth|maxWidth|minHeight|maxHeight|margin|padding|position|positionType|display|overflow|opacity|flexDirection|flexWrap|flexGrow|flexShrink|flexBasis|justifyContent|alignItems|alignSelf|alignContent|borderRadius|borderWidth|borderColor|color|top|left|right|bottom|visible|timer|warnBelow|objective|score|scoreLabel|scoreIcon|status|tone)['"]?\s*:/.source
].join('|'))
const CODE = /\b(?:if|else|return|const|let|this|await|void|function|private|public|import|for|while|switch|case|throw|new)\b|=>|;/
// A component shows, hides or draws a piece through what it returns (return null, return panel(...)), with no UI
// token in the edit: in a .tsx, an edit that touches a return with a value counts as UI. A bare return does not.
const VALUE_RETURN = /\breturn[ \t]+(?![;}\s])/
const QUOTED = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g
const quoted = (text: string): string => text.split('\n').filter((line) => !line.trimStart().startsWith('import ')).join('\n').match(QUOTED)?.join('\n') ?? ''
// the code with its numbers, booleans and negations taken out: equal shapes mean only a value was tuned
const shape = (text: string): string => text.replace(/\b\d+(?:\.\d+)?\b/g, '0').replace(/\b(?:true|false)\b/g, 'b').replace(/!/g, '').replace(/\s+/g, ' ').trim()
// A .tsx edit changes no layout only when it is plainly logic: code whose shape changed, no UI in it, no quoted
// text changed (a caption can be a string in a const), and no return with a value in it. A tuned value (a width in a const, a flag) may be read by
// the UI out of view, so it counts as UI, as does anything else there, a whole-file write included.
function logicOnly(old: string, replacement: string): boolean {
  const text = `${old}\n${replacement}`
  return CODE.test(text) && !TSX_UI.test(text) && !VALUE_RETURN.test(text) && quoted(old) === quoted(replacement) &&
    shape(old) !== shape(replacement)
}
function changedUi(args: Record<string, unknown>, result: unknown): boolean {
  if (!object(result) || result.error || result.ok === false || (result.ok !== true && typeof result.revision !== 'string')) return false
  if (typeof args.old === 'string' && args.old === args.new) return false
  const path = typeof args.path === 'string' ? args.path : ''
  if (!/^(src|custom)\//.test(path) || /(^|\/)runtime\//.test(path)) return false
  const text = [args.content, args.old, args.new].filter((value): value is string => typeof value === 'string').join('\n')
  if (UI_CALLS.test(text)) return true
  return path.endsWith('.tsx') && !(typeof args.old === 'string' && typeof args.new === 'string' && logicOnly(args.old, args.new))
}

const PHONE_LAYOUT = 'the phone layout check' as const
const UPDATED_LAYOUT = 'a phone check of the updated layout' as const
const PASS_LAYOUT = 'a passing phone layout check' as const
const PHONE_PICTURE = 'a phone picture of the running game' as const
const SCENE_PICTURE = 'a picture of the changed scene' as const
// what a turn can still owe its changes, as the creator reads it, and the calls that give it
const HOW = {
  [ORDER_CHECK]: ORDER_INSTRUCTIONS,
  'a clean build after the last change': 'build, and fix what it reports',
  [PHONE_LAYOUT]: 'mobile_check',
  [UPDATED_LAYOUT]: 'run mobile_check once on the updated UI',
  [PASS_LAYOUT]: 'repair the reported issues together, then run mobile_check once more',
  'a desktop picture of the running game': 'playtest start, then view with target "editor"',
  [PHONE_PICTURE]: 'report the unavailable requested preview',
  [SCENE_PICTURE]: 'view of what changed, with from and lookAt or entity'
}
// what the game is started for; a changed scene alone is only pictured
const IN_PLAY: ReadonlySet<Unvalidated> = new Set([PHONE_LAYOUT, UPDATED_LAYOUT, PASS_LAYOUT, 'a desktop picture of the running game'])
export type Unvalidated = keyof typeof HOW
// the editor's answers that no retry in the same turn changes, and how the creator reads each
const NO_PHONE_PICTURE = [
  [MOBILE_VIEW_INTERRUPTED, 'the preview was closed or minimized during capture'],
  [MOBILE_VIEW_SKIPPED, 'the preview was dismissed'],
  [MOBILE_VIEW_CANNOT_OPEN, 'the mobile preview could not open'],
  [MOBILE_VIEW_UNSUPPORTED, 'this editor takes no mobile preview pictures']
] as const

/** Records machine, picture and delivery evidence. Other restart checks stay in the prompt. */
export function gameReview() {
  // a game is being built: its skill was read or its brief recorded
  let game: 'skill' | 'plan' | undefined
  let startedAt = 0
  let delivery: ReturnType<typeof orderCheck> | undefined
  let changed = false
  // the game's code or behaviour changed this turn (an edit, an import, a script, a prefab, a collider, a moved or
  // deleted entity), not only its art
  let code = false
  // a picture was taken since the scene last changed
  let pictured = false
  // screen UI or player input changed this turn, in a game or not
  let ui = false
  // code or behaviour changed since the last clean build, in this turn or an earlier one
  let unbuilt = false
  // the same, for a code change: the build that makes it run owes the game played, whatever turn it lands in
  let unbuiltCode = false
  // the files this turn wrote, and those written since the last clean build: a build's scene check holds a script
  // among them to running on an entity, since one built clean can still lose its entity later in the turn
  const turnWrites = new Set<string>()
  const unbuiltWrites = new Set<string>()
  let layoutNeeded: typeof PHONE_LAYOUT | typeof UPDATED_LAYOUT | typeof PASS_LAYOUT | undefined = PHONE_LAYOUT
  let layoutChecks = 0
  let desktop = false
  let mobile = false
  let playing = false
  // the game as the last call left it, across turns: a game an earlier turn left up still refuses a build
  let running = false
  let platform = ''
  let noPhonePicture: string | undefined
  return {
    begin(): void {
      startedAt = Date.now()
      delivery = undefined
      changed = pictured = ui = desktop = mobile = playing = false
      code = unbuiltCode
      layoutNeeded = PHONE_LAYOUT
      layoutChecks = 0
      platform = ''
      noPhonePicture = undefined
      turnWrites.clear()
    },
    skill(path: string): void { if (path.startsWith('game-feel/')) game ??= 'skill' },
    plan(orderService = false): void {
      game ??= 'plan'
      if (orderService) delivery ??= orderCheck(startedAt)
    },
    deliveryMetrics: () => delivery?.metrics() ?? {},
    trigger: () => game,
    needsValidation: () => (game !== undefined && changed) || ui,
    /** `failure` is what a call that failed answered. */
    saw(tool: string, args: Record<string, unknown>, text: string, failure?: string): void {
      let result: unknown
      try { result = JSON.parse(text) } catch { result = undefined }
      const stillUnbuilt = tool === 'build' && unbuilt && heldByPlay(result)
      const stillUnbuiltCode = tool === 'build' && unbuiltCode && heldByPlay(result)
      const edit = tool === 'write_file' || tool === 'edit_file'
      if (edit && typeof args.path === 'string') for (const writes of [turnWrites, unbuiltWrites]) writes.add(args.path)
      // a model script reaches the scene only through the buildModel that follows it
      const effect: Effect = edit ? (isModelScriptPath(args.path) ? 'none' : 'behaviour') : tool === 'scene_request' ? sceneEffect(args.request) : 'none'
      const imported = tool === 'asset_request' && (args.action === 'import_prefab' || args.action === 'import_animation')
      if (effect !== 'none' || imported) changed = true
      if (effect !== 'none' || imported) pictured = false
      // a model script reaches the scene through buildModel, as art
      if (edit && effect === 'behaviour' || imported || tool === 'scene_request' && effect !== 'none' && (!artOnly(args.request) || landedOnPrimitive(result))) {
        code = unbuiltCode = true
      }
      if (effect === 'behaviour' || imported) {
        unbuilt = true
        if (failure === undefined) delivery?.changed()
      }
      if (tool === 'build' || tool === 'mobile_check') delivery?.stop()
      if (tool === 'playtest' && !unbuilt) delivery?.observe(args, failure === undefined ? result : undefined)
      if (edit && failure === undefined && changedUi(args, result)) {
        ui = true
        if (layoutChecks > 0) layoutNeeded = UPDATED_LAYOUT
      }
      if (tool === 'build') unbuilt = !cleanBuild(text)
      if (tool === 'build' && !unbuilt) unbuiltCode = false
      if (tool === 'view' && args.target === 'mobile' && failure !== undefined)
        noPhonePicture = NO_PHONE_PICTURE.find(([answer]) => failure.includes(answer))?.[1] ?? 'the requested mobile capture failed'
      if (tool === 'mobile_check') {
        layoutChecks++
        const verdict = failure === undefined && object(result) && !result.error && result.ok !== false ? result.passed : undefined
        layoutNeeded = verdict === true ? undefined : PASS_LAYOUT
        playing = typeof verdict === 'boolean'
        platform = playing ? 'mobile' : ''
        running = playing
      }
      // a call the editor never answered is no check and no picture
      if (!object(result)) return
      if (tool === 'scene_request' && object(result.stoppedPlay) && result.stoppedPlay.ok === true) {
        running = playing = false
        platform = ''
      }
      if (tool === 'build') playing = false
      if (stillUnbuilt) unbuilt = true
      if (stillUnbuiltCode) unbuiltCode = true
      if (tool === 'build' && !unbuilt) unbuiltWrites.clear()
      if (tool === 'playtest') {
        playing = result.playing === true
        platform = typeof result.platform === 'string' ? result.platform : ''
        if (picture(result.view) && result.view.framed !== 'mobile preview') pictured = true
        if (playing && platform === 'desktop' && picture(result.view) && result.view.framed !== 'mobile preview') desktop = true
      }
      if (tool === 'view' && picture(result)) {
        if (result.framed !== 'mobile preview') pictured = true
        if (result.framed === 'mobile preview') mobile = true
        else if (playing && platform === 'desktop' && args.entity === undefined && args.from === undefined && args.lookAt === undefined) desktop = true
      }
      if (tool === 'build' || tool === 'playtest') running = playing
    },
    missing(): Unvalidated[] {
      const gameChanged = game !== undefined && changed
      // a turn that changed only what is in the scene (models, looks, places) leaves the screen UI and the code as
      // they were: it needs the build its changes call for and a look at them, not a desktop playtest
      const played = gameChanged && code
      return [
        ...gameChanged && unbuilt ? ['a clean build after the last change' as const] : [],
        // a phone check that failed this turn is owed its repair, whatever the turn changed
        ...(played || ui || gameChanged && layoutNeeded === PASS_LAYOUT) && layoutNeeded !== undefined ? [layoutNeeded] : [],
        ...played && !desktop ? ['a desktop picture of the running game' as const] : [],
        ...played && delivery && !delivery.verified() ? [ORDER_CHECK] : [],
        ...noPhonePicture && !mobile ? [PHONE_PICTURE] : [],
        ...gameChanged && !played && !pictured ? [SCENE_PICTURE] : []
      ]
    },
    /** Whether the game was left running, by this turn's calls or an earlier turn's. */
    playing(): boolean { return running },
    /** The last picture showed stand-ins for models still building: not the changed scene. */
    standIns(): void { pictured = false },
    /** Why something missing cannot be had this turn; undefined while another try can still give it. */
    cannot(name: Unvalidated): string | undefined {
      if (name === ORDER_CHECK && delivery?.retried()) return 'no delivery was verified after the retry'
      if (name === UPDATED_LAYOUT && layoutChecks >= 2) return 'the UI changed after the final phone measurement'
      if (name === PASS_LAYOUT && layoutChecks >= 2) return 'the phone check still has no passing result after the recheck'
      return name === PHONE_PICTURE ? noPhonePicture : undefined
    },
    /** The files this turn wrote and those written since the last clean build, which the next build's scene check is given. */
    written(): string[] { return [...new Set([...turnWrites, ...unbuiltWrites])] }
  }
}

export function validationPrompt(missing: Unvalidated[], playing = false): string {
  if (missing.includes(ORDER_CHECK)) {
    const other = missing.filter(name => name !== ORDER_CHECK).map(name => HOW[name])
    return (other.length ? 'First complete the remaining checks in order: ' + other.join('; ') + '. ' : '') +
      'The kitchen LOOP CHECK has no verified delivery on the current build. ' + ORDER_INSTRUCTIONS +
      ' If it failed, use the observed failure for one batch of fixes, rebuild, remeasure changed UI and retry once. ' +
      'Do not repeat a repair already tried. Stop and report any missing evidence.'
  }
  return `Still missing for this turn's changes: ${missing.map(name => `${name} (${HOW[name]})`).join('; ')}. ` +
    'Do only that now, once each, and send the game no input: this is validation recovery, not play, so do not start or repeat a LOOP CHECK. ' +
    (missing.some((name) => IN_PLAY.has(name))
      ? 'Then stop the game (playtest stop) in a message of its own, ' +
        'fix what the checks, the pictures and any errors or serverErrors playtest start answered show in one batch, build again if you edited, ' +
        (missing.includes(PHONE_LAYOUT) ? 'recheck the phone layout once if it failed, ' : '') +
        'stop the game again after any recheck, and reply. '
      : (playing ? 'Return to edit mode first (playtest stop). ' : '') +
        'Fix what they show in one batch; if you changed anything, build again when it calls for one and look at it again; then reply. ') +
    'Nothing asks again: what is still missing is named to the creator as not done.'
}
