import { isModelScriptPath, object } from '../../../contract/src/assistant.ts'
import type { EditorToolContent } from '../../../contract/src/editor-tools.ts'
import { MODEL_LOOK_ONLY } from '../../../contract/src/model-placement.ts'
import { gameCheckEvidence, FIRST_LOOP_CHECKS, GAME_CHECKS, MAX_SETTING, gameCheck, parseGamePlan, type GameCheck, type GameCheckProgress, type GamePlan } from './game-plan.ts'

const READ_SCENE = new Set(['outline', 'inspect', 'check', 'readThumbnail', 'findModels', 'findIcons', 'findSounds'])
// no collider, script, parameter or position among them: writing or removing one changes how an entity looks
const LOOK_COMPONENTS = new Set(['Material', 'MeshRenderer', 'TextShape'])
type Effect = 'none' | 'look' | 'behaviour'
const worst = (effects: Effect[]): Effect => effects.includes('behaviour') ? 'behaviour' : effects.includes('look') ? 'look' : 'none'

// A model's effect is the editor's to say (MODEL_LOOK_ONLY): only it knows whether the target lost a collider or moved.
function sceneEffect(request: unknown, answer: unknown, shared?: unknown): Effect {
  if (typeof request === 'string') {
    try { return sceneEffect(JSON.parse(request), answer) } catch { return 'none' }
  }
  if (Array.isArray(request)) return worst(request.map(item => sceneEffect(item, undefined)))
  if (!object(request) || typeof request.type !== 'string' || READ_SCENE.has(request.type)) return 'none'
  const type = request.type
  if (type === 'batch' && Array.isArray(request.requests)) {
    const results = object(answer) && Array.isArray(answer.results) ? answer.results : []
    const same = object(answer) && object(answer.same) ? answer.same : {}
    return worst(request.requests.map((item, index) => {
      const outcome: unknown = results[index]
      return sceneEffect(item, object(outcome) && outcome.ok === true ? outcome.result ?? {} : undefined, object(item) && typeof item.type === 'string' ? same[item.type] : undefined)
    }))
  }
  if (type === 'setComponent' || type === 'removeComponent') return typeof request.component === 'string' && LOOK_COMPONENTS.has(request.component) ? 'look' : 'behaviour'
  if (type !== 'buildModel' && type !== 'placeModel' || !object(answer)) return 'behaviour'
  return (MODEL_LOOK_ONLY in answer ? answer[MODEL_LOOK_ONLY] : object(shared) && shared[MODEL_LOOK_ONLY]) === true ? 'look' : 'behaviour'
}
function clean(result: Record<string, unknown>): boolean {
  return result.ok !== false && !result.error && ['errors', 'serverErrors'].every((key) => !Array.isArray(result[key]) || result[key].length === 0)
}
function failedCheck(args: Record<string, unknown>, result: Record<string, unknown>): boolean {
  if (args.action !== 'steps' || !gameCheck(args.check) || result.ok !== false || !Array.isArray(result.steps) ||
    !['errors', 'serverErrors'].every(key => Array.isArray(result[key]) && result[key].length === 0)) return false
  const last: unknown = result.steps.at(-1)
  return object(last) && last.ok === false && last.step === result.failedStep && result.failedStep === result.steps.length
}
function picture(value: unknown): value is { image: string; mimeType: string; framed?: unknown } {
  return object(value) && typeof value.image === 'string' && value.image.length > 0 && value.image.length <= 2_000_000 && value.mimeType === 'image/jpeg'
}
function actionEvidence(args: Record<string, unknown>, result: Record<string, unknown>): boolean {
  if (args.action === 'steps' && Array.isArray(result.steps)) {
    const action = result.steps.some((step) => object(step) && step.ok === true && (step.action === 'input' || step.action === 'click'))
    const firstInput = result.steps.findIndex((step) => object(step) && step.ok === true && (step.action === 'input' || step.action === 'click'))
    const assertion = result.steps.some((step, index) => index > firstInput && object(step) && step.ok === true && step.action === 'waitFor' && typeof step.path === 'string')
    return result.ok === true && action && assertion
  }
  if (args.action !== 'input' && args.action !== 'click') return false
  return object(result.game) && object(result.game.changed) && Object.keys(result.game.changed).length > 0
}

// Tracks review coverage, never a score for visual quality or fun.
export function gameReview() {
  let enabled = false
  let changed = false
  let built = false
  // code or behaviour changed, or a prefab or animation was imported, since the last clean build
  let unbuilt = true
  let action = false
  let desktop = false
  let mobile = false
  let layout = false
  let playing = false
  let platform = ''
  let desktopView: Extract<EditorToolContent, { type: 'image' }> | undefined
  let mobileView: Extract<EditorToolContent, { type: 'image' }> | undefined
  let presentationRequested = false
  let plan: GamePlan | null = null
  let expanded = false
  let inProgress: (GameCheckProgress & { name: GameCheck; platform: string }) | undefined
  let lastCheck: { name: GameCheck; recorded: boolean; reason?: string; evidence?: { calls: number; steps: number }; before: GamePlan['checks'][GameCheck]['before']; outcome: GamePlan['checks'][GameCheck]['outcome'] } | undefined
  const checks = new Set<GameCheck>()
  // the pictures are evidence of the look; what was played is not
  function clearLook(): void {
    desktop = mobile = presentationRequested = false
    desktopView = mobileView = undefined
    inProgress = undefined
    lastCheck = undefined
  }
  function clearReview(): void {
    clearLook()
    action = layout = false
    checks.clear()
  }
  function invalidate(): void { built = false; clearReview() }
  function reviewImage(value: { image: string; mimeType: string }): Extract<EditorToolContent, { type: 'image' }> | undefined {
    return value.mimeType === 'image/jpeg' && value.image.length <= 2_000_000
      ? { type: 'image', mimeType: 'image/jpeg', data: value.image } : undefined
  }
  return {
    begin(): void { changed = false; unbuilt = true; invalidate(); playing = false; platform = '' },
    skill(path: string): void { if (path.startsWith('game-feel/')) enabled = true },
    plan(value: unknown): void {
      const next = parseGamePlan(value)
      plan = next
      enabled = true
      expanded = false
      clearReview()
    },
    status() {
      return { active: plan !== null, stage: expanded ? 'expansion' : 'first loop', checks: Object.fromEntries(GAME_CHECKS.map(name => [name, checks.has(name)])), desktop, built,
        ...lastCheck ? { lastCheck } : {}, ...inProgress ? { inProgress } : {} }
    },
    models(targets: string[]): void {
      if (plan === null || expanded) return
      const setting = plan.setting ?? []
      const planned = new Set([...plan.coreModels, ...setting])
      const outside = targets.filter(target => !planned.has(target))
      if (outside.length === 0) return
      const free = MAX_SETTING - setting.length
      const missing = [...FIRST_LOOP_CHECKS.filter(name => !checks.has(name)), ...desktop ? [] : ['desktop gameplay view'], ...built ? [] : ['build']]
      throw new Error(`Model expansion waits for the playable checkpoint: ${missing.join(', ')}. Deferred targets: ${outside.join(', ')}. ` +
        (setting.length > 0 ? `The plan's setting is ${setting.join(', ')}: those exact names build now. ` : '') +
        'Build and test the declared loop first. Revising plan_game clears the passed checks: do it only for a functional model genuinely missing from that loop' +
        (free > 0 ? `, or to name in setting a piece of the place itself (its ground, its edge, one tall or overhead piece; ${free} of ${MAX_SETTING} free)` : '') +
        '. Decorative sets, extra levels and variants wait: do not relabel them as core or setting.')
    },
    saw(tool: string, args: Record<string, unknown>, text: string): void {
      let result: unknown
      try { result = JSON.parse(text) } catch { result = undefined }
      // a model script reaches the scene only through the buildModel that follows it
      const effect: Effect = tool === 'write_file' || tool === 'edit_file' ? (isModelScriptPath(args.path) ? 'none' : 'behaviour')
        : tool === 'scene_request' ? sceneEffect(args.request, result) : 'none'
      if (effect !== 'none') changed = true
      if (effect === 'behaviour') { unbuilt = true; invalidate() }
      if (effect === 'look') clearLook()
      if (tool === 'asset_request' && (args.action === 'import_prefab' || args.action === 'import_animation')) unbuilt = true
      if (tool === 'build') {
        const ok = object(result) && result.ok === true && (!object(result.run) || clean(result.run))
        // the scene reloads either way; what it played before still stands only if the same code compiled again
        if (ok && !unbuilt) clearLook()
        else invalidate()
        built = ok
        if (ok) unbuilt = false
        else expanded = false
        if (object(result)) playing = false
      }
      if (tool === 'mobile_check') inProgress = undefined
      if (tool === 'playtest') {
        lastCheck = undefined
        if (args.action !== 'status' && (args.action !== 'steps' || args.check !== inProgress?.name)) inProgress = undefined
      }
      if (!object(result)) { if (tool === 'playtest') inProgress = undefined; return }
      if (tool === 'mobile_check') { layout = result.passed === true; playing = true; platform = 'mobile' }
      if (tool === 'playtest') {
        playing = result.playing === true
        platform = typeof result.platform === 'string' ? result.platform : ''
        const lastStep: unknown = Array.isArray(args.steps) ? args.steps.at(-1) : undefined
        const stopsAfterSteps = args.action === 'steps' && object(lastStep) && lastStep.action === 'stop'
        if (!playing && !stopsAfterSteps || !clean(result) || platform !== inProgress?.platform) inProgress = undefined
        if (clean(result) && actionEvidence(args, result)) action = true
        if (plan !== null && gameCheck(args.check)) {
          checks.delete(args.check)
          const { reason, progress } = !built ? { reason: 'A successful build after the latest edits is required.' }
            : !clean(result) ? { reason: 'The playtest returned a failure or runtime errors; resolve them before repeating this check.' }
              : gameCheckEvidence(plan, args.check, args, result, inProgress)
          if (reason === null) checks.add(args.check)
          inProgress = reason !== null && progress !== undefined && playing && (platform === 'desktop' || platform === 'mobile')
            ? { ...progress, name: args.check, platform } : undefined
          const { before, outcome } = plan.checks[args.check]
          lastCheck = { name: args.check, recorded: reason === null,
            ...reason === null ? {} : { reason: reason + (inProgress ? ` Continue with action steps and check ${args.check} on the same running playtest.` : '') },
            ...progress ? { evidence: { calls: progress.calls, steps: progress.steps } } : {}, before, outcome }
        }
        if (!clean(result)) {
          action = false
          if (!failedCheck(args, result)) checks.clear()
          expanded = false
        }
        if (clean(result) && playing && platform === 'desktop' && picture(result.view) && result.view.framed !== 'mobile preview') {
          desktop = true
          desktopView = built ? reviewImage(result.view) : undefined
        }
      }
      if (tool === 'view' && picture(result)) {
        if (result.framed === 'mobile preview') {
          mobile = true
          mobileView = built ? reviewImage(result) : undefined
        } else if (playing && platform === 'desktop' && args.entity === undefined && args.from === undefined && args.lookAt === undefined) {
          desktop = true
          desktopView = built ? reviewImage(result) : undefined
        }
      }
      if (plan !== null && built && desktop && FIRST_LOOP_CHECKS.every(name => checks.has(name))) expanded = true
    },
    presentation() {
      if (!enabled || !changed || !built || presentationRequested || desktopView === undefined || mobileView === undefined) return null
      presentationRequested = true
      return { prompt: GAME_PRESENTATION_PROMPT, images: [desktopView, mobileView] }
    },
    presentationPending(): boolean { return enabled && changed && built && desktop && mobile && !presentationRequested },
    missing(): string[] {
      if (!enabled || !changed) return []
      return [
        ...built ? [] : ['a successful build after the latest edits'],
        ...plan === null ? (action ? [] : ['a played action with observed state changes or a checked outcome'])
          : GAME_CHECKS.filter(name => !checks.has(name)).map(name => `the declared ${name} check through player input and its expected outcome`),
        ...desktop ? [] : ['the desktop gameplay camera with its HUD visible'],
        ...mobile ? [] : ['the actual mobile runtime view'],
        ...layout ? [] : ['a passing mobile layout check']
      ]
    }
  }
}

export const GAME_PRESENTATION_PROMPT = 'Review the assembled game before finishing. The final two attached images are, in order, the latest desktop gameplay-camera capture ' +
  'and the latest actual mobile-runtime capture, both after the latest build. These are evidence to inspect, not a visual pass. ' +
  'If a result window or another overlay hides gameplay, close it with player input and capture the playable scene again. ' +
  'Inspect camera framing, action-target size and HUD occlusion on both screens; visible worker/tool/target contact and feedback; ' +
  'and coherent materials, silhouettes, grounding and surface repetition. Name concrete visible locations for defects. ' +
  'Choose up to three consequential defects that are actually present, fix them with the existing scene tools, and compare the same gameplay views again. ' +
  'Prioritize reading and playing the core interaction over decorative expansion. Do not add detail that remains invisible at gameplay distance. ' +
  'A still cannot prove animation or a working loop: inspect active and released action frames and use real controls for the complete loop in each runtime. ' +
  'Do not treat a passing layout check as proof of readable composition. A fix to looks alone (a model answered with lookOnly:true or reported as look only; Material, MeshRenderer or TextShape) ' +
  'keeps the passed behavior checks and needs only the same views again; repeat the checks after any other change. ' +
  'If visible defects or required evidence remain unresolved, report them and call the result a prototype instead of offering more content as the next step. ' +
  'Do not invent defects, infer unseen effects from code, award a quality score, or claim that this review guarantees good art or fun.'

export function gameReviewPrompt(missing: string[]): string {
  return `The changed game still lacks review evidence: ${missing.join('; ')}. Complete the missing checks using the existing tools; evidence not listed still stands, so do not repeat it. ` +
    'Use playtest steps with input/click/walk and waitFor on the intended outcome; idle time and status alone do not play a game. ' +
    'For a long check, repeat its check name across bounded steps calls on the same running playtest; inProgress retains the observed starting state and input. Do not weaken the original baseline to the last delivery. ' +
    'The completion check must cover the full requested objective, not just the first successful action. ' +
    'Inspect view with target editor during a desktop playtest, and view with target mobile and openIfClosed true for the actual mobile runtime. ' +
    'Evaluate your action contract: first success, motion while active, interruption, rejection/retry and restart. ' +
    'Fix the failed loop before adding content. These tool checks establish review coverage, not good art or fun. ' +
    'If the tools cannot provide evidence, report the specific limitation and call the result a prototype.'
}
