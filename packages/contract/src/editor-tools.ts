// The tools that act on the editor and the running scene, as the assistant is offered them: one
// description and one result shape per tool.

// not assistant.ts's: the service loads contract files directly, and only their types may cross
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export const EDITOR_TOOLS = ['list_files', 'search_files', 'read_file', 'edit_file', 'write_file', 'scene_request', 'asset_request', 'build', 'view', 'playtest', 'ui_layout', 'mobile_check'] as const
export type EditorToolName = (typeof EDITOR_TOOLS)[number]
export const ASSET_ACTIONS = ['inspect_model', 'search_prefabs', 'import_prefab', 'search_animations', 'import_animation'] as const
export const PLAYTEST_KEYS = ['W', 'A', 'S', 'D', 'Space', 'Shift', 'E', 'F', '1', '2', '3', '4'] as const

export function isEditorTool(name: string): name is EditorToolName {
  return (EDITOR_TOOLS as readonly string[]).includes(name)
}

// What a view of the mobile preview answers when no retry in the same turn can give the picture.
export const MOBILE_VIEW_UNSUPPORTED = 'This editor does not support mobile preview captures.'
export const MOBILE_VIEW_CANNOT_OPEN = 'The mobile preview could not open. Check Preview → As a phone.'

const point = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }, required: ['x', 'y', 'z'] }
const touchPoint = { type: 'object', properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 } }, required: ['x', 'y'] }

// one playtest action's arguments, sent alone or as one of steps
const playtestAction = {
  platform: { type: 'string', enum: ['desktop', 'mobile'] },
  keys: { type: 'array', items: { type: 'string', enum: PLAYTEST_KEYS }, minItems: 1, maxItems: 4 },
  durationMs: { type: 'number', minimum: 0 },
  waitFor: { type: 'string' },
  to: point,
  entity: { type: 'string' },
  button: { type: 'string' },
  within: { type: 'number', minimum: 0.5, maximum: 10 },
  timeoutMs: { type: 'number', minimum: 0, maximum: 60000 },
  x: { type: 'number', minimum: 0, maximum: 1 },
  y: { type: 'number', minimum: 0, maximum: 1 }
}

export const EDITOR_TOOL_SCHEMAS: Record<EditorToolName, Record<string, unknown>> = {
  list_files: {
    type: 'object',
    properties: { kind: { type: 'string', enum: ['models', 'images', 'sounds', 'videos', 'data', 'code'] }, match: { type: 'string' } }
  },
  search_files: {
    type: 'object',
    properties: { query: { type: 'string' }, regex: { type: 'boolean' }, match: { type: 'string' } },
    required: ['query']
  },
  read_file: {
    type: 'object',
    properties: { path: { type: 'string' }, offset: { type: 'integer', minimum: 1 }, limit: { type: 'integer', minimum: 1 }, query: { type: 'string' }, regex: { type: 'boolean' } },
    required: ['path']
  },
  edit_file: {
    type: 'object',
    properties: { path: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' }, all: { type: 'boolean' } },
    required: ['path', 'old', 'new']
  },
  write_file: {
    type: 'object',
    properties: { path: { type: 'string' }, content: { type: 'string' }, revision: { type: ['string', 'null'] } },
    required: ['path', 'content', 'revision']
  },
  scene_request: {
    type: 'object',
    properties: { request: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'], additionalProperties: true } },
    required: ['request']
  },
  asset_request: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: [...ASSET_ACTIONS] },
      query: { type: 'string' }, offset: { type: 'integer', minimum: 0 }, path: { type: 'string' }, ref: { type: 'string' }
    },
    required: ['action']
  },
  build: { type: 'object', properties: {} },
  view: {
    type: 'object',
    properties: {
      target: { type: 'string', enum: ['editor', 'mobile'] },
      openIfClosed: { type: 'boolean', description: 'Open the mobile preview when it is closed.' },
      entity: { type: 'string' }, from: point, lookAt: point
    }
  },
  playtest: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['start', 'stop', 'status', 'input', 'wait', 'walk', 'click', 'steps', 'touch'] },
      touches: { type: 'array', minItems: 1, maxItems: 2, items: { ...touchPoint, properties: { ...touchPoint.properties, moveTo: touchPoint } } },
      ...playtestAction,
      steps: {
        type: 'array', maxItems: 20,
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['start', 'stop', 'input', 'wait', 'walk', 'click', 'waitFor'] },
            ...playtestAction,
            hud: { type: 'string' }, path: { type: 'string' }, equals: {}, changes: { type: 'boolean' }, exists: { type: 'boolean' },
            observe: { type: 'boolean' }
          },
          required: ['action']
        }
      },
      view: { type: 'boolean' },
      path: { type: 'string' }
    },
    required: ['action']
  },
  ui_layout: { type: 'object', properties: {} },
  mobile_check: { type: 'object', properties: {} }
}

export const EDITOR_TOOL_DESCRIPTIONS: Record<EditorToolName, string> = {
  list_files: 'List the project\'s files, optionally only one kind (models, images, sounds, videos, data, code) and those whose path contains match. read_file opens code and data; models, images, sounds and videos are referenced by path.',
  search_files: 'Search the project\'s code and data files for query (case-insensitive text, or a regular expression with regex), optionally only paths containing match. Answers path:line: text for up to 100 hits and the total.',
  read_file: 'Read a project file and its revision. Missing files have a null revision. Whole by default; for a long file read lines offset..offset+limit (1-based), or only the lines matching query, each numbered.',
  edit_file: 'Change part of an existing source file: replace the exact text old (unique in the file, or every one with all) with new. Needs no revision; fails when old is not there exactly once.',
  write_file: 'Create a source file (revision null), or replace one you read whole, only if its revision still matches.',
  asset_request: 'Search prefabs or avatar animations, import an exact returned ref without placing an entity, or inspect a local model for dimensions, pivot, animation names, colliders and dependencies. search_animations searches the explorer\'s built-in emotes (played by id with triggerEmote, nothing to import) and a catalog of clips; import_animation verifies a clip\'s bytes and returns a local _emote.glb path for triggerSceneEmote. Existing different files are never overwritten. Search results have nextOffset.',
  scene_request: 'Inspect or change the live scene using the editor actions documented in the system prompt.',
  build: 'Compile and run the project once. Return compiler diagnostics, runtime errors and the scene check\'s blockers and warnings (on the web, also the mobile preview status); does not publish it.',
  playtest: 'Starts and stops the running game, and plays it. A turn that builds or changes a game starts it for its two pictures and stops it (steps with start alone and view true starts it and returns the desktop gameplay picture in one call); a turn that created a goal-based game also runs the system prompt\'s one LOOP CHECK script in that play. The errors and serverErrors start answers are fixed in that turn\'s one batch of fixes. Play otherwise, with the actions below, only when the creator\'s own message asks for a test or reports a problem, to reproduce that. For actual mobile controls, use action touch after opening and inspecting view target mobile: touches is one or two {x,y,moveTo?:{x,y}} contacts in 0–1 fractions of that canvas. Each starts at x/y, optionally moves to moveTo, then holds until durationMs (default 150, maximum 5000) and releases. Use moveTo for joystick or camera dragging. view:true returns two frames during holds of at least 500 ms and one after release; duringTouch is true only when capture completed inside the input interval. Inspect visible responses and motion; dispatch alone proves no outcome. This is a separate actual-mobile action, not a step and not a desktop game-state check. Closing, minimizing, reloading or cancellation requests release. Otherwise it runs the game with the real player controller and UI. start reloads the client scene at spawn and plays, as on desktop or, with platform mobile, as on a 1600×720 phone (the scene is told it runs on mobile, gets the mobile interactable area, and the viewport becomes phone-shaped) until stop; stop restores edit mode on desktop and discards client runtime changes. After input, walking or a click in a playtest you started, stop also restarts the local multiplayer server for all preview players. Saved records survive. A client reload keeps the round. For a reset check, use the game\'s own control first. status reports player world position, camera rotation and its horizontal forward (W) / right (D) world directions (null when unavailable or vertical), HUD text and runtime errors, and in a scene that uses the game module, game: game.state as this client holds it (round, now and the server life apart; long values cut and marked), changed (the state paths that moved, with before and after: since the action for input, wait, walk and click, since the previous result for status; paths that differ in one key, such as the x of every mover, are one entry like movers.*.x with paths, how many moved, and example, the one that moved most; at most 12 entries, the rest counted) and requests (the last few game.request calls from this client, each with its reply or refused reason; new marks those made during the action). A stateful mechanic shows in its state outcome or request reply; movement can work without changing game.state and shows in the motion observations. input holds one to four keys from W/A/S/D, Space, Shift, E/F and 1–4 for durationMs (default 300, capped at 5000 with a note), then releases them even on cancellation. Standalone input with view:true returns two staggered frames during holds of at least 500 ms and one after release (shorter holds return only the released frame); a frame whose picture would not fit the result keeps its timing and a note. inputInterval and frame requestedAtMs/receivedAtMs/duringInput identify captures inside the key hold. Capture errors do not replay input. A held key may outlast active work: inspect visible motion and its outcome. In steps, view:true returns only the final gameplay image. A failed check after a click with no immediate state change or observed request includes the camera unless view:false. Movement-key input returns motion sampled about every 100 ms through the hold and 300 ms after release: from/to, delta, minY/maxY, samples and durationMs; unavailable marks incomplete observations. These measure displacement, not successful jumps, safe landings or the cause of motion. Step ok means the action ran, even if delta is zero. Successful walk steps report their ending position. Movement is relative to the gameplay camera; ["W","Space"] tests a forward jump and ["W","A","Space","Shift"] tests a sprinting diagonal jump. These are desktop keyboard events, not proof of mobile touch controls, and with waitFor first waits (up to 15 s) for HUD text containing it, for presses inside a short window; wait advances time for durationMs (default 1000, capped at 60000 with a note); walk uses the controller towards to in world metres, on the ground only. walk with entity instead of to walks straight at that entity (a name from the outline) and succeeds within `within` m of it (default 1.5), reporting distance. For a world object click with entity (unique name of the clickable object or collider from the outline) in the same steps as walk. It aims through the live camera and reports aimedAt. Obstruction and range still apply. For a HUD click use button with the exact visible label or unique elementId. The editor measures it when the step runs. Use x/y fractions of the current viewport for unnamed targets. Confirm the outcome with waitFor. With path (a game.state path such as movers or movers.3), game adds read: that value with far more of it than state shows, or exists false. Does not grant progress. steps runs up to 20 of these actions in one call, in order, within 180 s, and stops at the first that fails (ok false, failedStep, error; the rest skipped); start may be the first step and stop the last. Each step reports ok, ms, and the changed and requests since the step before it (the game is read after every step unless it has observe false); input and click report hudChangedAfterMs, the first HUD change after the press (null when none came within 1 s). The result adds game, changed since before the first step with every request of the run and its reply or refused reason, then position, HUD and errors, and a picture with view true. A step waitFor waits up to timeoutMs (default 10000, at most 60000) for game.state at path to equals a value, to change (changes true) or to exist (exists true or false), or for hud text: use it instead of a fixed wait. Follow walk, input or click with waitFor on the earned state path with changes:true. A path wait reports changedFromBaseline against the previous observation (before the action when immediately following walk, input or click). False means the final value matches the baseline. Null means no baseline was available. Inspect completed steps before repeating a scored action. This example starts at a serving counter that increments kitchen.served.\n' +
    '{"action":"steps","steps":[{"action":"input","keys":["E"],"observe":false},{"action":"waitFor","path":"kitchen.served","changes":true}]}',
  ui_layout: 'Measure the screen UI as the engine laid it out right now, for the layout checks of the scene-ui skill (L1–L8). It is no part of validating a turn\'s changes, which mobile_check does: use it for one screen the creator asks about. Needs a running playtest: start it with platform mobile to measure the phone layout. Changes nothing and measures only what is on screen: mobile_check opens every modal itself. Returns the platform, the canvas the scene was told (width, height, interactableArea, in canvas units), every visible UI node that has an elementId (entity, parent, elementId, draw order, rect [x, y, w, h] in canvas units from the top-left, pointer when it takes presses, text, fontSize, visibleRect when clipped; nodes without one are only counted, so name every node you need to check) and a picture of the editor view it measured, also while a mobile preview is open. Native touch controls are not drawn. When nothing can be measured it returns measured false, unmeasurable (no-ui, no-element-ids or explorer-has-no-layout-feedback), why and instead, with the picture: that is not a pass, do what instead says.',
  mobile_check: 'Check the screen UI on a phone, the same way every time: plays the scene as on a 1600×720 phone (it restarts a playtest if none runs as mobile), measures the HUD as it looks during play (every modal closed, the touch buttons the scene declares shown), opens every modal placed with addHudItem and measures it, and applies the layout rules (L1–L5, L8, overlapping HUD items; L2 against the native buttons the scene left visible, which the HUD never sits on; L3 presses at least 80 and L4 text at least 20 in scene units), the HUD budget (H2-coverage: the HUD covers at most 25% of the phone screen; H3-centre: no HUD item sits in the middle third of the screen; H5-edge: every HUD slot keeps to a screen edge), W1-window-open (a window covers the screen only while it is open) and the touch-button rules (C1, C2: the native buttons a phone shows against the input actions the code reads; C3-key-letter: text that tells a phone player to press E, F or 1–4) in code, and U1-unmeasured: text or press targets with no elementId, which the rules could not check. Returns passed, issues (rule, state, node, detail), the buttons used and visible, and each state with whether it passed. Only a state with an issue comes with a picture, of the editor view the rules measured (at most four; pictures names the states without one); a state that passed has none, and view target mobile pictures the phone runtime. When nothing can be measured, a setup issue says why and what to do instead. Leaves the mobile playtest running: playtest stop before editing and before the reply. Run it once after the turn\'s changes to screen UI, HUD, menus or player input. Its issues are fixed in the turn\'s one batch of fixes, which in a game turn comes after the two pictures, and it runs once more after that batch if the first check failed or the batch changed the measured UI or input.',
  view: 'A picture of the scene. As is; or framed on entity (an id or unique name); or from a world position `from` looking at `lookAt`, in metres (16 per parcel), for a plan view from above, a facade or a close-up. During a desktop playtest, target editor with no entity or camera is the gameplay camera with its HUD. target mobile pictures the open mobile preview instead (openIfClosed opens it and waits for its loading screen to go), with its touch controls, from the player camera (no entity, from or lookAt); with no target or camera arguments an embedded mobile preview is pictured. A phone picture that shows the loading screen instead of the game is taken once more, and only then.'
}

// ---- how long the editor works on a call before it answers with an error instead ----

// A cold build starts the 16 MB bundler and installs the project's packages before it compiles, then reloads the
// scene and waits up to ~20 s for it to come back: about a minute on a slow connection. Four is generous and still
// ends a stuck one long before the turn would.
const BUILD_DEADLINE_MS = 4 * 60_000
// The slowest scene requests are a sceneSettings that moves the parcels (a build, then up to 90 s for the preview to
// load them) and a 200-request batch of prefab imports.
const SCENE_REQUEST_DEADLINE_MS = 4 * 60_000
// playtest: what each action may take, as packages/ui/src/ai/playtest.ts bounds it. start and stop reload the scene,
// which first waits for a pending rebuild.
const RESTART_MS = 2 * 60_000
const PROBE_MS = 8_000
const STEPS_MS = 180_000
const VIEW_MS = 45_000
const PLAYTEST_MARGIN_MS = 30_000

function within(value: unknown, fallback: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(value, max) : fallback
}

function playtestActionMs(raw: unknown): number {
  if (!object(raw)) return 0
  switch (raw.action) {
    case 'start': case 'stop': return RESTART_MS
    case 'input': return within(raw.durationMs, 300, 5000) + (raw.waitFor === undefined ? 0 : 15_000) + (raw.view === true ? VIEW_MS : 0) + 1000
    case 'wait': return within(raw.durationMs, 1000, 60_000)
    case 'walk': return raw.entity === undefined ? 10_000 : within(raw.timeoutMs, 10_000, 20_000)
    case 'click': return 2000
    case 'waitFor': return within(raw.timeoutMs, 10_000, 60_000)
    default: return 0
  }
}

// A steps run starts no step after STEPS_MS, but the one that started last runs to its own end.
function playtestDeadlineMs(args: Record<string, unknown>): number {
  if (args.action === 'touch') return 10_000 + (args.view === true ? 30_000 : 0) + PLAYTEST_MARGIN_MS
  if (args.action !== 'steps' || !Array.isArray(args.steps)) return playtestActionMs(args) + 2 * PROBE_MS + PLAYTEST_MARGIN_MS
  const steps = args.steps.slice(0, 20).map(playtestActionMs)
  const chain = steps.reduce((sum, ms) => sum + ms + PROBE_MS, 0)
  return Math.min(chain, STEPS_MS + Math.max(0, ...steps) + PROBE_MS) + PROBE_MS + (args.view === true ? VIEW_MS : 0) + PLAYTEST_MARGIN_MS
}

/** How long the editor works on a call before it answers with an error; undefined for a tool without a deadline. */
export function editorToolDeadlineMs(tool: EditorToolName, args: Record<string, unknown>): number | undefined {
  if (tool === 'build') return BUILD_DEADLINE_MS
  if (tool === 'scene_request') return SCENE_REQUEST_DEADLINE_MS
  if (tool === 'playtest') return playtestDeadlineMs(args)
  return undefined
}

const DEADLINE_SUBJECT: Partial<Record<EditorToolName, string>> = { build: 'The build', scene_request: 'The scene request', playtest: 'The playtest' }

// what the model reads when a call ran out of time: why it may have, and what to do next
export function editorToolTimeoutMessage(tool: EditorToolName, ms: number, cause: string): string {
  const next = tool === 'scene_request'
    ? 'A batch may have applied part of its requests: check with outline what landed before sending any of it again.'
    : 'Try again once, or carry on and tell the creator what is left.'
  return `${DEADLINE_SUBJECT[tool] ?? 'The tool'} did not answer within ${Math.round(ms / 1000)} s; ${cause}. ${next}`
}

export type EditorToolContent =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: 'image/jpeg'; data: string }

export interface ModelPreview {
  mimeType: 'image/jpeg'
  image: string
  width: number
  height: number
}

export const MODEL_PREVIEW_OMITTED = 'Preview omitted.'

export function modelPreviewLimit(used: { images: number; characters: number } = { images: 0, characters: 0 }, maxCharacters = 400_000): (value: unknown) => value is ModelPreview {
  let { images, characters } = used
  return (value): value is ModelPreview => {
    if (!object(value) || value.mimeType !== 'image/jpeg' || typeof value.image !== 'string' || value.image.length === 0 ||
      typeof value.width !== 'number' || !Number.isInteger(value.width) || value.width <= 0 ||
      typeof value.height !== 'number' || !Number.isInteger(value.height) || value.height <= 0 ||
      images >= 4 || characters + value.image.length > maxCharacters) return false
    images++
    characters += value.image.length
    return true
  }
}

/** What one tool result may hold, pictures included: the editor refuses to send more. */
export const EDITOR_RESULT_MAX_CHARS = 500_000
// leaves the result's text 50,000 under that; three phone frames were 394,000 to 411,000 in a recorded run
const RESULT_PICTURE_CHARS = 450_000

/** The pictures a phone check or one input's frames may carry: the editor leaves out what this refuses, so the result fits. */
export function resultPictureLimit(): (value: unknown) => value is ModelPreview {
  return modelPreviewLimit(undefined, RESULT_PICTURE_CHARS)
}

const PICTURE_TOOLS: readonly EditorToolName[] = ['view', 'playtest', 'ui_layout', 'mobile_check']

// The call ran: a touch was sent, a playtest still runs. Said first, so the model reads the outcome instead of repeating it.
export function editorResultTooLarge(tool: EditorToolName, chars: number): string {
  const count = (n: number): string => n.toLocaleString('en-US')
  const next = PICTURE_TOOLS.includes(tool)
    ? 'Its pictures fill it: read the outcome with playtest status or one view instead of repeating the call.'
    : 'Ask for a smaller part: a narrower match or query, an offset and limit, or fewer requests in one batch.'
  return `${tool} ran, but its result was not returned: it is ${count(chars)} characters and one result may hold ${count(EDITOR_RESULT_MAX_CHARS)}. ${next}`
}

function picture(value: unknown): string {
  if (!object(value) || typeof value.image !== 'string' || value.mimeType !== 'image/jpeg') throw new Error('The editor sent no picture.')
  return value.image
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

export function unconfirmedClick(answer: Record<string, unknown>): boolean {
  if (answer.ok !== false || !Array.isArray(answer.steps)) return false
  const click = answer.steps[answer.steps.length - 2]
  const wait = answer.steps[answer.steps.length - 1]
  return object(click) && click.action === 'click' && click.ok === true &&
    object(click.changed) && Object.keys(click.changed).length === 0 && click.requests === undefined &&
    object(wait) && wait.action === 'waitFor' && wait.ok === false &&
    wait.requests === undefined && object(wait.changed)
}

// What the model reads from a tool's JSON answer: pictures as images, not as base64 text.
export function editorToolContent(name: EditorToolName, text: string): EditorToolContent[] {
  if (name === 'scene_request') {
    const images: EditorToolContent[] = []
    const acceptPreview = modelPreviewLimit()
    let stripped = false
    const extract = (value: unknown): unknown => {
      if (!object(value)) return value
      const { preview, ...result } = value
      if (preview !== undefined) {
        stripped = true
        if (acceptPreview(preview)) {
          const caption = Array.isArray(result.models) ? 'Catalog thumbnails. Compare the labelled models before choosing.'
            : `Exported model ${String(result.path ?? result.script ?? '')}: three studio views. A labelled pose row, when present, samples one exported clip.`
          images.push({ type: 'text', text: caption },
            { type: 'image', mimeType: 'image/jpeg', data: preview.image })
        } else result.previewNote = MODEL_PREVIEW_OMITTED
      }
      if (Array.isArray(result.results)) result.results = result.results.map((item: unknown) => object(item) ? { ...item, result: extract(item.result) } : item)
      return result
    }
    const result = extract(JSON.parse(text))
    return [...images, { type: 'text', text: stripped ? JSON.stringify(result) : text }]
  }
  if (name !== 'view' && name !== 'ui_layout' && name !== 'mobile_check' && name !== 'playtest') return [{ type: 'text', text }]
  const answer: unknown = JSON.parse(text)
  if (!object(answer)) throw new Error('The editor sent no answer.')
  if (name === 'playtest') {
    if (Array.isArray(answer.frames)) {
      const accept = resultPictureLimit()
      const content: EditorToolContent[] = []
      const frames = answer.frames.filter(object).map(({ view, ...frame }) => {
        const imageIncluded = accept(view)
        const mobile = answer.platform === 'mobile-runtime'
        const during = mobile ? frame.duringTouch === true : frame.duringInput === true
        if (imageIncluded) content.push({ type: 'text', text: `${mobile ? 'Mobile' : 'Desktop'} frame captured ${during ? 'during' : 'outside'} the ${mobile ? 'touch' : 'key'} hold.` },
          { type: 'image', mimeType: 'image/jpeg', data: view.image })
        return { ...frame, captured: object(view), imageIncluded, ...(object(view) ? { width: view.width, height: view.height } : {}) }
      })
      return [...content, { type: 'text', text: JSON.stringify({ ...answer, frames }) }]
    }
    const { view, ...run } = answer
    const content: EditorToolContent[] = []
    if (object(view)) content.push({ type: 'image', mimeType: 'image/jpeg', data: picture(view) })
    if (object(view) && Array.isArray(run.steps) && run.steps.some(step => object(step) && (step.action === 'walk' || step.action === 'click')) &&
      typeof view.width === 'number' && Number.isSafeInteger(view.width) && view.width > 0 &&
      typeof view.height === 'number' && Number.isSafeInteger(view.height) && view.height > 0) {
      content.push({ type: 'text', text: `Current camera ${view.width} × ${view.height} px. For clicks use x = pixels from left / ${view.width}, y = pixels from top / ${view.height}. Below center means y > 0.5. Aim at a visible, unobstructed part.` })
    }
    content.push({ type: 'text', text: object(view) ? JSON.stringify(run) : text })
    if (unconfirmedClick(answer)) content.push({
      type: 'text',
      text: 'The requested outcome was not confirmed. A changing HUD or background activity alone cannot confirm a click. Walking changes the camera. Locate the target in the latest image and check eligibility. For a world target check overlapping colliders and whether the nearest pointer surface owns the handler before retrying. Avoid guessing coordinates or changing working rules. If unconfirmed, report the failed action and leave the cause open.'
    })
    return content
  }
  if (name === 'mobile_check') {
    const states = Array.isArray(answer.states) ? answer.states.filter(object) : []
    // a state that passed has no picture, so each picture says which state it shows; an editor page loaded before
    // that still sends one for every state
    const pictures = states.filter((s) => s.view !== undefined).flatMap((s): EditorToolContent[] => [
      { type: 'text', text: `Phone layout of state "${String(s.state)}"${s.passed === false ? ', which has issues' : ''}.` },
      { type: 'image', mimeType: 'image/jpeg', data: picture(s.view) }
    ])
    const report = { ...answer, states: states.map(({ view: _view, ...rest }) => rest) }
    return [...pictures, { type: 'text', text: JSON.stringify(report) }]
  }
  if (name === 'ui_layout') {
    const { view, ...layout } = answer
    return [{ type: 'image', mimeType: 'image/jpeg', data: picture(view) }, { type: 'text', text: JSON.stringify(layout) }]
  }
  const framed = typeof answer.framed === 'string' ? ` framed on "${answer.framed}"` : ''
  const comparison = answer.comparison
  if (object(comparison) && Array.isArray(comparison.changedPercent) && comparison.changedPercent.length === 3 &&
    comparison.changedPercent.every(n => typeof n === 'number' && n >= 0 && n <= 100) && typeof comparison.elapsedMs === 'number') {
    const frames: EditorToolContent[] = [{ type: 'image', mimeType: 'image/jpeg', data: picture(answer) }]
    const fits = resultPictureLimit()
    if (fits(answer) && fits(comparison.later)) frames.push({ type: 'image', mimeType: 'image/jpeg', data: comparison.later.image })
    const evidence = frames.length === 2 ? 'Compare the subject across both frames.' : 'Only the first frame fits.'
    return [...frames, { type: 'text', text: `Play${framed}. Frames sampled ${comparison.elapsedMs} ms apart. Changed pixels by third (left, center, right) in percent: ${comparison.changedPercent.join(', ')}. ${evidence} Camera, avatar and lighting changes do not confirm animation. If unclear, inspect the moving part closer.` }]
  }
  return [
    { type: 'image', mimeType: 'image/jpeg', data: picture(answer) },
    { type: 'text', text: `The scene from the creator's camera${framed}, ${String(answer.width)}×${String(answer.height)}.` }
  ]
}
