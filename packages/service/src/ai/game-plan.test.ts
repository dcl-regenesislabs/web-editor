import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
import { modelTargets, parseGamePlan, restoredGamePlan, type GameCheck, type GamePlan } from './game-plan.ts'

const plan: GamePlan = {
  loop: 'Carry a key to the matching lock and escape', controls: 'WASD move, E pick up/use, click Retry',
  camera: 'Third person, keep the lock and next goal visible', style: 'Weathered brass and stone',
  feedback: 'Key follows the hand; lock turns and door swings after the correct key', coreModels: ['Key', 'Door'],
  checks: {
    success: { action: 'Use the matching key on the lock', before: { path: 'puzzle.escaped', equals: false }, outcome: { path: 'puzzle.escaped', equals: true } },
    rejection: { action: 'Use the wrong key on the lock', before: { hud: 'Door locked' }, outcome: { hud: 'This key does not fit' } },
    restart: { action: 'Click Retry after escaping', before: { path: 'puzzle.escaped', equals: true }, outcome: { path: 'puzzle.attempt', changes: true } },
    completion: { action: 'Solve every lock and reach the exit', before: { path: 'puzzle.finished', equals: false }, outcome: { path: 'puzzle.finished', equals: true } }
  }
}
const picture = { mimeType: 'image/jpeg', image: 'fixture' }

function setup() {
  const review = gameReview()
  review.begin()
  review.plan(plan)
  review.saw('write_file', {}, '{}')
  review.saw('build', {}, '{"ok":true}')
  return review
}
function exercise(review: ReturnType<typeof gameReview>, name: GameCheck, options: { input?: boolean; pass?: boolean; outcome?: object } = {}) {
  const steps = [
    { action: 'waitFor', ...plan.checks[name].before },
    { action: options.input === false ? 'wait' : name === 'restart' ? 'click' : 'input' },
    { action: 'waitFor', ...options.outcome ?? plan.checks[name].outcome }
  ]
  review.saw('playtest', { action: 'steps', check: name, steps }, JSON.stringify({
    playing: true, platform: 'desktop', ok: options.pass !== false,
    steps: steps.map(step => ({ action: step.action, ok: options.pass !== false })), errors: [], serverErrors: []
  }))
}
function checkpoint(review: ReturnType<typeof gameReview>) {
  for (const name of ['success', 'rejection', 'restart'] as const) exercise(review, name)
  review.saw('view', {}, JSON.stringify(picture))
}

it('permits functional props, then releases expansion only after the three intended actions and gameplay view', () => {
  const review = setup()
  expect(() => review.models(['Key', 'Door'])).not.toThrow()
  expect(() => review.models(['Key', 'Skyline'])).toThrow('Deferred targets: Skyline')
  exercise(review, 'success')
  exercise(review, 'rejection')
  exercise(review, 'restart')
  expect(() => review.models(['Skyline'])).toThrow('desktop gameplay view')
  review.saw('view', { entity: 'Door' }, JSON.stringify(picture))
  expect(() => review.models(['Skyline'])).toThrow()
  review.saw('view', {}, JSON.stringify(picture))
  expect(() => review.models(['Skyline'])).not.toThrow()
  review.saw('view', { target: 'mobile' }, JSON.stringify({ ...picture, framed: 'mobile preview' }))
  review.saw('mobile_check', {}, '{"passed":true}')
  expect(review.missing()).toEqual(['the declared completion check through player input and its expected outcome'])
  exercise(review, 'completion')
  expect(review.missing()).toEqual([])
  review.saw('edit_file', {}, '{}')
  expect(review.status().checks.completion).toBe(false)
})

it('does not mistake a clock tick, idle assertion, failed action or unbuilt result for the declared success', () => {
  const review = setup()
  review.saw('playtest', { action: 'steps', check: 'success', steps: [{ action: 'input' }, { action: 'waitFor', ...plan.checks.success.outcome }] },
    JSON.stringify({ ok: true, playing: true, platform: 'desktop', steps: [{ action: 'input', ok: true }, { action: 'waitFor', ok: true }] }))
  expect(review.status().checks.success).toBe(false)
  exercise(review, 'success', { outcome: { path: 'clock', changes: true } })
  exercise(review, 'rejection', { input: false })
  exercise(review, 'restart', { pass: false })
  expect(review.status().checks).toEqual({ success: false, rejection: false, restart: false, completion: false })
  review.saw('edit_file', {}, 'Connection lost')
  exercise(review, 'success')
  expect(review.status().checks.success).toBe(false)
})

it('keeps expansion possible after the first loop but requires fresh final checks after edits, and relocks after failure', () => {
  const review = setup()
  checkpoint(review)
  review.saw('scene_request', { request: { type: 'buildModel', into: 'Skyline' } }, '{}')
  expect(() => review.models(['Tree'])).not.toThrow()
  expect(review.missing()).toContain('the declared restart check through player input and its expected outcome')
  review.saw('build', {}, '{"ok":false}')
  expect(() => review.models(['Tree'])).toThrow('build')
  review.saw('build', {}, '{"ok":true}')
  checkpoint(review)
  review.saw('playtest', { action: 'steps' }, '{"ok":false,"playing":true,"platform":"desktop"}')
  expect(() => review.models(['Tree'])).toThrow('success, rejection, restart')
})

it('retains the plan across turns, clears its evidence on replanning, and restores intentions without claiming old results', () => {
  const review = setup()
  checkpoint(review)
  review.begin()
  expect(review.status()).toMatchObject({ active: true, stage: 'expansion', checks: { success: false } })
  review.plan({ ...plan, coreModels: [...plan.coreModels, 'Dial'] })
  expect(() => review.models(['Dial'])).not.toThrow()
  expect(() => review.models(['Tree'])).toThrow()
  const restored = restoredGamePlan([
    { message: { role: 'toolResult', toolName: 'plan_game', content: [{ type: 'text', text: JSON.stringify({ plan, stage: 'expansion' }) }] } },
    { message: { role: 'toolResult', toolName: 'plan_game', isError: true, content: [{ type: 'text', text: JSON.stringify({ plan: { ...plan, coreModels: ['Tree'] } }) }] } }
  ])
  expect(restored).toEqual(plan)
  const fresh = gameReview()
  fresh.plan(restored)
  fresh.begin()
  expect(() => fresh.models(['Tree'])).toThrow()
})

it('validates outcome alternatives and finds inline model generation inside batches', () => {
  expect(() => parseGamePlan({ ...plan, checks: { ...plan.checks, success: { action: 'Use key', before: { hud: 'Door locked' }, outcome: { path: 'won', equals: true, changes: true } } } })).toThrow('exactly one')
  expect(() => parseGamePlan({ ...plan, checks: { ...plan.checks, success: { ...plan.checks.success, outcome: plan.checks.success.before } } })).toThrow('distinct outcome')
  expect(modelTargets({ type: 'batch', requests: [{ type: 'inspect' }, { type: 'buildModel', into: 'Key' }, { type: 'buildModel', name: 'Skyline' }] })).toEqual(['Key', 'Skyline'])
  expect(() => gameReview().models(['Skyline'])).not.toThrow()
})

it('refuses a setting of more than three pieces, a repeated piece, and a piece that is also a core model', () => {
  expect(() => parseGamePlan({ ...plan, setting: ['Floor', 'Walls', 'Awning', 'Lamp'] })).toThrow('setting names at most three')
  expect(() => parseGamePlan({ ...plan, setting: ['Floor', 'Floor'] })).toThrow('setting repeats Floor')
  expect(() => parseGamePlan({ ...plan, setting: ['Floor', 'Door'] })).toThrow('Door is in both coreModels and setting')
  expect(() => parseGamePlan({ ...plan, setting: 'Floor' })).toThrow('setting is a list')
  expect(parseGamePlan({ ...plan, setting: ['Floor', 'Walls', 'Awning'] }).setting).toEqual(['Floor', 'Walls', 'Awning'])
})

it('models the plan\'s setting before the first play, still defers other scenery, and keeps a passed check when a setting model lands', () => {
  const placed = { ...plan, setting: ['Floor Look', 'Walls Look', 'Awning'] }
  const review = gameReview()
  review.begin()
  review.plan(placed)
  expect(() => review.models(['Key', 'Floor Look', 'Awning'])).not.toThrow()
  expect(() => review.models(['Floor Look', 'Skyline'])).toThrow('Deferred targets: Skyline. The plan\'s setting is Floor Look, Walls Look, Awning')
  review.saw('write_file', {}, '{}')
  review.saw('build', {}, '{"ok":true}')
  exercise(review, 'success')
  expect(() => review.models(['Walls Look'])).not.toThrow()
  review.saw('scene_request', { request: { type: 'buildModel', into: 'Walls Look', code: 'root.clear()', collisions: 'none' } }, '{"id":"540","lookOnly":true}')
  expect(review.status()).toMatchObject({ built: true, stage: 'first loop', checks: { success: true, rejection: false } })
  expect(() => review.models(['Skyline'])).toThrow('rejection, restart')
  const restored = gameReview()
  restored.plan(restoredGamePlan([{ message: { role: 'toolResult', toolName: 'plan_game', content: [{ type: 'text', text: JSON.stringify({ plan: placed }) }] } }]))
  restored.begin()
  expect(() => restored.models(['Awning'])).not.toThrow()
  expect(() => restored.models(['Skyline'])).toThrow('Deferred targets: Skyline.')
})

it('keeps compilation evidence when only the test plan changes, while requiring new behavioral checks', () => {
  const review = setup()
  checkpoint(review)
  review.plan({ ...plan, coreModels: [...plan.coreModels, 'Dial'] })
  expect(review.status()).toMatchObject({ built: true, desktop: false, stage: 'first loop', checks: { success: false } })
  expect(() => review.models(['Tree'])).toThrow('success, rejection, restart')
  review.saw('edit_file', {}, '{}')
  review.plan(plan)
  expect(review.status().built).toBe(false)
})

it('counts controller walking toward a declared outcome without treating idle observation as input', () => {
  const review = setup()
  const walk = (action: 'walk' | 'wait') => {
    const steps = [{ action: 'waitFor', ...plan.checks.success.before }, { action }, { action: 'waitFor', ...plan.checks.success.outcome }]
    review.saw('playtest', { action: 'steps', check: 'success', steps }, JSON.stringify({
      ok: true, playing: true, platform: 'desktop', steps: steps.map(step => ({ action: step.action, ok: true }))
    }))
  }
  walk('wait')
  expect(review.status().checks.success).toBe(false)
  walk('walk')
  expect(review.status().checks.success).toBe(true)
})
