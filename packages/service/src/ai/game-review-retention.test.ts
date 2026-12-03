import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
import type { GameCheck, GamePlan } from './game-plan.ts'

const plan: GamePlan = {
  loop: 'Unlock the exit', controls: 'E use, click retry', camera: 'Third person',
  style: 'Brass and stone', feedback: 'The lock turns', coreModels: ['Key', 'Door'],
  checks: {
    success: { action: 'Unlock', before: { path: 'unlocked', equals: false }, outcome: { path: 'unlocked', equals: true } },
    rejection: { action: 'Use wrong key', before: { path: 'rejected', equals: false }, outcome: { path: 'rejected', equals: true } },
    restart: { action: 'Retry', before: { path: 'attempt', equals: 1 }, outcome: { path: 'attempt', equals: 2 } },
    completion: { action: 'Exit', before: { path: 'escaped', equals: false }, outcome: { path: 'escaped', equals: true } }
  }
}

function exercise(review: ReturnType<typeof gameReview>, name: GameCheck, pass = true, extra: Record<string, unknown> = {}) {
  const steps = [{ action: 'waitFor', ...plan.checks[name].before }, { action: 'input' }, { action: 'waitFor', ...plan.checks[name].outcome }]
  review.saw('playtest', { action: 'steps', check: name, steps }, JSON.stringify({
    playing: true, platform: 'desktop', ok: pass, errors: [], serverErrors: [],
    ...pass ? {} : { failedStep: 3, error: 'The declared outcome was not reached' },
    steps: steps.map((step, index) => ({ step: index + 1, action: step.action, ok: index < 2 || pass })), ...extra
  }))
}

function checkpoint() {
  const review = gameReview()
  review.begin()
  review.plan(plan)
  review.saw('write_file', {}, '{}')
  review.saw('build', {}, '{"ok":true}')
  for (const name of ['success', 'rejection', 'restart'] as const) exercise(review, name)
  review.saw('view', {}, '{"image":"fixture","mimeType":"image/jpeg"}')
  review.saw('view', { target: 'mobile' }, '{"image":"fixture","mimeType":"image/jpeg","framed":"mobile preview"}')
  review.saw('mobile_check', {}, '{"passed":true}')
  return review
}

it('retains independent checks after a failed completion, while still requiring completion', () => {
  const review = checkpoint()
  exercise(review, 'completion', false)
  expect(review.status().checks).toEqual({ success: true, rejection: true, restart: true, completion: false })
  expect(review.missing()).toEqual(['the declared completion check through player input and its expected outcome'])
  expect(() => review.models(['Skyline'])).not.toThrow()
  exercise(review, 'completion')
  expect(review.missing()).toEqual([])
})

it('invalidates a failed repeat of one check and relocks expansion', () => {
  const review = checkpoint()
  exercise(review, 'success', false)
  expect(review.status().checks).toEqual({ success: false, rejection: true, restart: true, completion: false })
  expect(() => review.models(['Skyline'])).toThrow('success')
})

it.each(['errors', 'serverErrors'])('invalidates all gameplay checks when a named failure has %s', (field) => {
  const review = checkpoint()
  exercise(review, 'completion', false, { [field]: ['runtime crashed'] })
  expect(review.status().checks).toEqual({ success: false, rejection: false, restart: false, completion: false })
})

it.each([
  { error: 'Connection lost' },
  { failedStep: 3, errors: [], serverErrors: [], steps: [] },
  { failedStep: 1, errors: [], steps: [{ step: 1, action: 'input', ok: false }] }
])('invalidates all gameplay checks after an incomplete failure result: %j', (result) => {
  const review = checkpoint()
  review.saw('playtest', { action: 'steps', check: 'completion' }, JSON.stringify({ ok: false, ...result }))
  expect(review.status().checks.success).toBe(false)
})

it('keeps conservative invalidation for an unlabelled failed sequence', () => {
  const review = checkpoint()
  review.saw('playtest', { action: 'steps' }, JSON.stringify({
    ok: false, failedStep: 1, errors: [], serverErrors: [], steps: [{ step: 1, action: 'input', ok: false }]
  }))
  expect(review.status().checks.success).toBe(false)
})
