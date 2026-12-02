import { isDeepStrictEqual } from 'node:util'
import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import { PLAYTEST_CHECKS } from '../../../contract/src/editor-tools.ts'

export const GAME_CHECKS = PLAYTEST_CHECKS
export const FIRST_LOOP_CHECKS = GAME_CHECKS.filter(name => name !== 'completion')
export type GameCheck = typeof GAME_CHECKS[number]
type Condition = { hud: string } | { path: string; equals: unknown } | { path: string; exists: boolean }
type Outcome = Condition | { path: string; changes: true }
interface Check { action: string; before: Condition; outcome: Outcome }
export interface GamePlan {
  loop: string
  controls: string
  camera: string
  style: string
  feedback: string
  coreModels: string[]
  setting?: string[]
  checks: Record<GameCheck, Check>
}
export const MAX_SETTING = 3

const sentence = Type.String({ minLength: 1, maxLength: 1000 })
const condition = Type.Union([
  Type.Object({ hud: sentence }),
  Type.Object({ path: sentence, equals: Type.Unknown() }),
  Type.Object({ path: sentence, exists: Type.Boolean() })
])
const check = Type.Object({ action: sentence, before: condition,
  outcome: Type.Union([condition, Type.Object({ path: sentence, changes: Type.Literal(true) })]) })
export const GAME_PLAN_SCHEMA = Type.Object({
  loop: sentence, controls: sentence, camera: sentence, style: sentence, feedback: sentence,
  coreModels: Type.Array(Type.String({ minLength: 1, maxLength: 100 }), { uniqueItems: true }),
  // no maxItems or uniqueItems: parseGamePlan refuses those, and says what to do instead
  setting: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 100 }), {
    description: 'Up to three target entity names for the place itself: its ground, its edge, one tall or overhead piece. None may also be in coreModels.'
  })),
  checks: Type.Object({ success: check, rejection: check, restart: check, completion: check })
})
export const GAME_PLAN_DESCRIPTION = 'Set the playable checkpoint before building a new game or substantially redesigning one. ' +
  'Describe one representative loop, controls, camera, visual style and feedback. For sustained manual work, name the worker motion and tool contact; for automatic processes, name the mechanism or material that moves. ' +
  'coreModels lists exact target entity names for functional models needed to play that loop; use [] when prefabs or readable stand-ins suffice. ' +
  'setting optionally lists up to three exact target entity names for the place the game happens in, so the first play is not on bare ground: its ground, its edge (one target can run along every side) and one tall or overhead piece. ' +
  'Their models may be built with the core models. Make each an empty visual entity built with collisions "none", with the ground and wall colliders on separate entities, so its model lands as look only and clears no passed check. ' +
  'For first-loop success, rejection and restart, and full-game completion, describe the player action, its required before state and a distinct observable outcome: a game.state path with equals or exists, ' +
  'or specific HUD text (outcome also accepts changes:true). These are test intentions, not evidence. Run each with playtest action steps and check set to its name: ' +
  'waitFor matching before, then input/click/walk, then waitFor matching outcome. Inspect the desktop gameplay camera. ' +
  'A long check can span bounded steps calls with the same check name on the same running playtest. inProgress reports retained evidence; continue toward the original outcome without replacing its baseline with partial progress. ' +
  'Other model targets wait until the three first-loop checks and that view pass after a build; completion is required at final review. ' +
  'Replanning clears behavioral and view evidence but preserves a current build. Finish all requested content. Code edits and scene changes that can alter play clear the passed checks: build and repeat them. ' +
  'A change of look only (a model answered with lookOnly:true or reported as look only; Material, MeshRenderer or TextShape on an existing entity) and a build with nothing new to compile keep them and need only new views. ' +
  'Do not use it for a static scene or an isolated visual edit.'

export const GAME_PLAN_RULE = `For a new game or substantial redesign, call plan_game before implementation. Infer its brief from the creator's
request: one representative loop, controls, camera, style and visible feedback. Declare first-loop success, rejection/retry and restart
outcomes, plus completion of the full requested objective. For a three-token course, completion means all three tokens and the finish,
not the first pickup. For an endless game, name a representative complete round or cycle and its observable end state.
Name only the functional model targets needed for the first loop in coreModels. In setting, name up to three targets that make
the place the game happens in, so the first play is not on bare ground: the ground, the edge (one target can run along every side)
and one tall or overhead piece. Commission them with the core models. Each is an empty visual entity built with collisions:"none",
with the ground and wall colliders on separate entities, so its model lands as look only and clears no passed check.
After a build, exercise each check with playtest action:"steps", check:"success"|"rejection"|"restart"|"completion": use real input/click/walk followed
by waitFor matching its declared outcome. Start those steps with waitFor matching its declared before state, so a pre-existing value
cannot masquerade as success. For long checks, keep the same check name across bounded steps calls on the same running playtest.
inProgress retains the original observed baseline and input; finish with the declared outcome. Status and view are allowed between
chunks. Edits, builds, start/stop, failures, platform changes, other checks or unlabelled input discard partial evidence.
Use meaningful HUD text when game.state is unavailable. Inspect view during desktop play with the gameplay camera.
A changes:true wait immediately after input or click compares with the state before that press. Walking tests ground traversal;
use actual jump/action input for those mechanics. Model generation outside coreModels and setting (decorative sets, extra levels,
variants, a fourth piece of the place) waits for the first three checks and that view, not full completion. A genuinely missing
functional target or setting piece can be added by revising plan_game, which clears behavioral/view evidence
but retains a current build. Once the loop works, expand to the full request and refine the art before the final checks:
the look review that ends the turn only reports, so fix nothing then. Final review requires all four checks
after the latest change that can alter play: a code edit, or a scene change to a transform, parent, collider, script, scene settings
(sceneSettings) or the set of entities. Those clear the build and every passed check. A change of look only keeps the build, the passed checks and the
phone layout pass, and needs only new desktop and mobile views: a model whose answer says lookOnly:true or whose build report
says "look only" (its target kept its place, size and colliders, and the model collides with nothing), or Material, MeshRenderer
or TextShape set or removed on an existing entity. A build with nothing new to compile keeps them too; a failed build or an unclean playtest clears them. The Playable
checkpoint in each build, playtest and view result lists what still stands, the phone view (mobileView) and the phone layout pass
(mobileLayout) included: do not repeat a check it reports as passed, and do not report as held what it shows as false.
Passing this checkpoint proves test coverage, not animation quality, good art, mobile input or fun.`

function text(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0 && value.length <= 1000 }
function targets(value: unknown): value is string[] { return Array.isArray(value) && value.every(name => text(name) && name.length <= 100) }

export function parseGamePlan(value: unknown): GamePlan {
  if (!object(value) || !['loop', 'controls', 'camera', 'style', 'feedback'].every(key => text(value[key])) ||
    !targets(value.coreModels) ||
    new Set(value.coreModels).size !== value.coreModels.length || !object(value.checks)) throw new Error('Give the loop, controls, camera, style, feedback, coreModels and four checks.')
  const { coreModels, setting } = value
  if (setting !== undefined) {
    if (!targets(setting)) throw new Error('setting is a list of up to three target entity names.')
    if (setting.length > MAX_SETTING) throw new Error(`setting names at most three pieces of the place (its ground, its edge, one tall or overhead piece) and got ${setting.length}. ` +
      'One target can be the whole edge. Other scenery waits for the first-loop checks.')
    const repeated = setting.find((name, index) => setting.indexOf(name) !== index)
    if (repeated !== undefined) throw new Error(`setting repeats ${repeated}; name each piece once.`)
    const core = setting.find(name => coreModels.includes(name))
    if (core !== undefined) throw new Error(`${core} is in both coreModels and setting; name a target in one of them.`)
  }
  for (const name of GAME_CHECKS) {
    const item = value.checks[name]
    if (!object(item) || !text(item.action)) throw new Error(`${name} needs a player action, before state and observable outcome.`)
    for (const field of ['before', 'outcome']) {
      const outcome = item[field]
      if (!object(outcome)) throw new Error(`${name} needs ${field}.`)
      const keys = Object.keys(outcome)
      const hud = keys.length === 1 && text(outcome.hud)
      const state = keys.length === 2 && text(outcome.path) &&
        (keys.includes('equals') || field === 'outcome' && outcome.changes === true || typeof outcome.exists === 'boolean')
      if (!hud && !state) throw new Error(`${name} ${field} needs hud, or path with exactly one of equals or exists (outcome also allows changes:true).`)
    }
    if (isDeepStrictEqual(item.before, item.outcome)) throw new Error(`${name} needs a distinct outcome so unchanged state cannot pass the action.`)
  }
  return value as unknown as GamePlan
}

export function gameCheck(value: unknown): value is GameCheck { return GAME_CHECKS.some(name => value === name) }

export function restoredGamePlan(entries: unknown[]): GamePlan | null {
  let plan: GamePlan | null = null
  for (const entry of entries) {
    if (!object(entry) || !object(entry.message)) continue
    const message = entry.message
    if (message.role !== 'toolResult' || message.toolName !== 'plan_game' || message.isError === true || !Array.isArray(message.content)) continue
    for (const block of message.content) {
      if (!object(block) || block.type !== 'text' || typeof block.text !== 'string') continue
      try {
        const saved: unknown = JSON.parse(block.text)
        if (object(saved)) plan = parseGamePlan(saved.plan)
      } catch { continue }
    }
  }
  return plan
}

export interface GameCheckProgress { ready: boolean; input: boolean; calls: number; steps: number }
export function gameCheckEvidence(plan: GamePlan, name: GameCheck, args: Record<string, unknown>, result: Record<string, unknown>, previous?: GameCheckProgress): {
  reason: string | null; progress?: GameCheckProgress
} {
  if (args.action !== 'steps' || !Array.isArray(args.steps) || args.steps.length === 0) return { reason: 'Use action steps with the declared starting state, player input and outcome in order.' }
  if (result.ok !== true || !Array.isArray(result.steps) || result.steps.length !== args.steps.length) return { reason: 'The sequence did not return successful step evidence.' }
  for (let index = 0; index < args.steps.length; index++) {
    const step = args.steps[index], observed = result.steps[index]
    if (!object(step) || !object(observed) || observed.ok !== true || observed.action !== step.action) return { reason: `Step ${index + 1} lacks a matching successful result.` }
  }
  const { before, outcome } = plan.checks[name]
  const matches = (step: Record<string, unknown>, expected: Outcome) => step.action === 'waitFor' &&
    Object.entries(expected).every(([key, value]) => isDeepStrictEqual(step[key], value))
  const progress: GameCheckProgress = { ready: previous?.ready ?? false, input: previous?.input ?? false, calls: (previous?.calls ?? 0) + 1, steps: previous?.steps ?? 0 }
  for (const step of args.steps.filter(object)) {
    progress.steps++
    if (step.action === 'start' || step.action === 'stop') {
      progress.ready = progress.input = false
      progress.calls = 1
      progress.steps = 0
    }
    if (matches(step, before)) {
      progress.ready = true
      progress.input = false
      progress.calls = 1
      progress.steps = 1
    }
    if (progress.ready && (step.action === 'input' || step.action === 'click' || step.action === 'walk')) progress.input = true
    if (progress.input && matches(step, outcome)) return { reason: null, progress }
  }
  if (!progress.ready) return { reason: 'Missing waitFor matching the declared starting state; a different baseline does not count.' }
  return { progress, reason: !progress.input ? 'Missing player input (input, click or walk) after the declared starting state.'
    : 'Missing waitFor matching the declared outcome after player input.' }
}

export function modelTargets(request: unknown): string[] {
  if (!object(request)) return []
  if (request.type === 'batch' && Array.isArray(request.requests)) return request.requests.flatMap(modelTargets)
  if (request.type !== 'buildModel') return []
  return [typeof request.into === 'string' ? request.into : typeof request.name === 'string' ? request.name : 'unnamed model']
}
