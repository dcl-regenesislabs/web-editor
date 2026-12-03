import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
import type { GamePlan } from './game-plan.ts'

const check = { action: 'Return every radio and finish the shift', before: { path: 'shop.served', equals: 0 }, outcome: { path: 'shop.result', equals: 'won' } }
const plan: GamePlan = {
  loop: 'Collect, repair and return radios', controls: 'E interact, F repair', camera: 'Overhead',
  style: 'Retro workshop', feedback: 'Hands and tools repair the radio', coreModels: [],
  checks: { success: check, rejection: check, restart: check, completion: check }
}
const before = { action: 'waitFor', ...check.before }
const input = { action: 'input', keys: ['E'] }
const outcome = { action: 'waitFor', ...check.outcome }
function setup() {
  const review = gameReview()
  review.begin()
  review.plan(plan)
  review.saw('build', {}, '{"ok":true}')
  return review
}
function run(review: ReturnType<typeof gameReview>, steps: object[], options: { check?: string; platform?: string; ok?: boolean } = {}) {
  review.saw('playtest', { action: 'steps', check: options.check ?? 'completion', steps }, JSON.stringify({
    playing: true, platform: options.platform ?? 'desktop', ok: options.ok ?? true,
    errors: [], serverErrors: [], steps: steps.map(step => ({ ...step, ok: true }))
  }))
}

it('keeps the original zero-progress baseline across bounded calls until the full objective is observed', () => {
  const review = setup()
  run(review, [before, input])
  expect(review.status()).toMatchObject({ checks: { completion: false }, inProgress: { name: 'completion', calls: 1, input: true } })
  review.saw('view', {}, '{"image":"desktop","mimeType":"image/jpeg"}')
  review.saw('playtest', { action: 'status' }, '{"playing":true,"platform":"desktop"}')
  run(review, Array.from({ length: 20 }, () => input))
  expect(review.status().checks.completion).toBe(false)
  run(review, [input, outcome])
  expect(review.status()).toMatchObject({ checks: { completion: true }, lastCheck: {
    recorded: true, before: check.before, outcome: check.outcome, evidence: { calls: 3, steps: 24 }
  } })
  expect(review.status()).not.toHaveProperty('inProgress')
  run(review, [outcome])
  expect(review.status().checks.completion).toBe(false)
})

it('does not turn split idle waits into input, and resets input when a new baseline is asserted', () => {
  const review = setup()
  run(review, [before])
  run(review, [{ action: 'wait', durationMs: 1000 }, outcome])
  expect(review.status().checks.completion).toBe(false)
  run(review, [input, before, outcome])
  expect(review.status().checks.completion).toBe(false)
  run(review, [input, outcome])
  expect(review.status().checks.completion).toBe(true)
})

it.each(['edit', 'build', 'plan', 'begin', 'stop', 'start', 'unlabelled-input', 'other-check', 'mobile-layout', 'failed', 'unreadable', 'platform'])
('does not join completion evidence across %s', interruption => {
  const review = setup()
  run(review, [before, input])
  switch (interruption) {
    case 'edit': review.saw('edit_file', {}, '{}'); review.saw('build', {}, '{"ok":true}'); break
    case 'build': review.saw('build', {}, '{"ok":true}'); break
    case 'plan': review.plan(plan); break
    case 'begin': review.begin(); review.saw('build', {}, '{"ok":true}'); break
    case 'mobile-layout': review.saw('mobile_check', {}, '{"passed":true}'); break
    case 'failed': run(review, [input], { ok: false }); break
    case 'unreadable': review.saw('playtest', { action: 'steps', check: 'completion' }, 'Connection lost'); break
    case 'platform': run(review, [input], { platform: 'mobile' }); break
    case 'other-check': run(review, [input], { check: 'success' }); break
    case 'unlabelled-input': review.saw('playtest', { action: 'input' }, '{"playing":true,"platform":"desktop"}'); break
    default: review.saw('playtest', { action: interruption }, '{"playing":true,"platform":"desktop"}')
  }
  run(review, [outcome])
  expect(review.status().checks.completion).toBe(false)
})

it('restarts evidence when a later chunk begins with start, even if the platform is unchanged', () => {
  const review = setup()
  run(review, [before, input])
  run(review, [{ action: 'start' }, outcome])
  expect(review.status().checks.completion).toBe(false)
  run(review, [before, input])
  run(review, [{ action: 'start' }, before, input, outcome])
  expect(review.status()).toMatchObject({ checks: { completion: true }, lastCheck: { evidence: { calls: 1 } } })
})

it('does not retain a prefix from a mismatched or incomplete step report', () => {
  const review = setup()
  run(review, [before, input])
  review.saw('playtest', { action: 'steps', check: 'completion', steps: [input] }, JSON.stringify({
    ok: true, playing: true, platform: 'desktop', steps: []
  }))
  run(review, [outcome])
  expect(review.status().checks.completion).toBe(false)
})

it('counts the outcome observed before stopping at the end of a final chunk', () => {
  const review = setup()
  run(review, [before, input])
  const steps = [outcome, { action: 'stop' }]
  review.saw('playtest', { action: 'steps', check: 'completion', steps }, JSON.stringify({
    ok: true, playing: false, platform: 'desktop', steps: steps.map(step => ({ ...step, ok: true }))
  }))
  expect(review.status()).toMatchObject({ checks: { completion: true }, lastCheck: { evidence: { calls: 2 } } })
  expect(review.status()).not.toHaveProperty('inProgress')
})
