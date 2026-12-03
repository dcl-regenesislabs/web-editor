import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
import type { GamePlan } from './game-plan.ts'

const check = { action: 'Collect and deliver', before: { path: 'served', equals: 0 }, outcome: { path: 'results', exists: true } }
const plan: GamePlan = {
  loop: 'Deliver orders in a round', controls: 'E interact', camera: 'Overhead',
  style: 'Warm kitchen', feedback: 'Hands and utensils move', coreModels: [],
  checks: { success: check, rejection: check, restart: check, completion: check }
}
function setup() {
  const review = gameReview()
  review.plan(plan)
  review.saw('build', {}, '{"ok":true}')
  return review
}
function run(review: ReturnType<typeof gameReview>, steps: object[]) {
  review.saw('playtest', { action: 'steps', check: 'completion', steps }, JSON.stringify({
    ok: true, errors: [], serverErrors: [], steps: steps.map(step => ({ ...step, ok: true }))
  }))
}
const valid = [{ action: 'waitFor', ...check.before }, { action: 'input', keys: ['E'] }, { action: 'waitFor', ...check.outcome }]

it('explains a successful sequence that used a different baseline from its declared check', () => {
  const review = setup()
  run(review, [{ action: 'waitFor', path: 'results', exists: false }, ...valid.slice(1)])
  expect(review.status()).toMatchObject({ checks: { completion: false }, lastCheck: {
    name: 'completion', recorded: false, reason: expect.stringContaining('starting state'),
    before: check.before, outcome: check.outcome
  } })
  run(review, valid)
  expect(review.status()).toMatchObject({ checks: { completion: true }, lastCheck: { name: 'completion', recorded: true } })
  expect(review.status()).not.toHaveProperty('lastCheck.reason')
})

it.each([
  { steps: [valid[0], valid[2]], reason: 'player input' },
  { steps: [valid[0], valid[1], { action: 'waitFor', path: 'clock', changes: true }], reason: 'outcome' },
  { steps: [valid[1], valid[0], valid[2]], reason: 'player input' }
])('identifies missing ordered evidence: $reason', ({ steps, reason }) => {
  const review = setup()
  run(review, steps)
  expect(review.status()).toMatchObject({ checks: { completion: false }, lastCheck: { reason: expect.stringContaining(reason) } })
})

it('requires a current build even when the ordered assertions pass', () => {
  const review = setup()
  review.saw('edit_file', {}, '{}')
  run(review, valid)
  expect(review.status()).toMatchObject({ lastCheck: { recorded: false, reason: expect.stringContaining('build') } })
})

it.each(['edit', 'build', 'plan', 'begin', 'status'])('clears stale check feedback after %s', (operation) => {
  const review = setup()
  run(review, valid.slice(1))
  if (operation === 'plan') review.plan(plan)
  else if (operation === 'begin') review.begin()
  else if (operation === 'edit') review.saw('write_file', {}, '{}')
  else if (operation === 'build') review.saw('build', {}, '{"ok":true}')
  else review.saw('playtest', { action: 'status' }, '{}')
  expect(review.status()).not.toHaveProperty('lastCheck')
})
