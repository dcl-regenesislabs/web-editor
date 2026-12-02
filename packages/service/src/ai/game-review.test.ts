import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
const image = { mimeType: 'image/jpeg', image: 'test-image' }

it('distinguishes actual runtime review from compilation, idle state and a phone-shaped desktop', () => {
  const review = gameReview()
  review.skill('game-feel/SKILL.md')
  review.begin()
  const saw = (tool: string, args: Record<string, unknown>, result: unknown) => review.saw(tool, args, JSON.stringify(result))
  saw('scene_request', { request: { type: 'outline' } }, { lines: [] })
  expect(review.missing()).toEqual([])
  saw('write_file', { path: 'src/scripts/Puzzle.ts' }, { ok: true })
  saw('build', {}, { ok: true, run: { errors: [], serverErrors: [] } })
  saw('playtest', { action: 'status' }, { playing: true, platform: 'mobile', game: { changed: { clock: { before: 1, after: 2 } } } })
  saw('view', {}, image)
  saw('mobile_check', {}, { passed: false, issues: [{ rule: 'overlap' }] })
  expect(review.missing()).toHaveLength(4)
  saw('playtest', { action: 'steps' }, { ok: true, playing: true, platform: 'desktop', errors: [], serverErrors: [],
    steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'puzzle.solved', ok: true }], view: image })
  saw('view', { target: 'mobile' }, { ...image, framed: 'mobile preview' })
  saw('mobile_check', {}, { passed: true })
  expect(review.missing()).toEqual([])
  saw('scene_request', { request: [{ type: 'inspect' }, { type: 'buildModel', into: 'Door' }] }, { results: [] })
  expect(review.missing()).toHaveLength(5)
})

it('does not turn failed or missing action outcomes into a review pass', () => {
  const review = gameReview()
  review.skill('game-feel/SKILL.md')
  review.saw('edit_file', {}, '{}')
  review.saw('playtest', { action: 'steps' }, JSON.stringify({ ok: false, steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'won', ok: false }] }))
  expect(review.missing()).toContain('a played action with observed state changes or a checked outcome')
  review.begin()
  expect(review.missing()).toEqual([])
})

function reviewedGame() {
  const review = gameReview()
  review.skill('game-feel/SKILL.md')
  review.saw('write_file', { path: 'src/game.ts' }, '{"ok":true}')
  review.saw('build', {}, '{"ok":true}')
  review.saw('playtest', { action: 'steps' }, JSON.stringify({ ok: true, playing: true, platform: 'desktop',
    steps: [{ action: 'input', ok: true }, { action: 'waitFor', path: 'won', ok: true }], view: image }))
  review.saw('view', { target: 'mobile' }, JSON.stringify({ ...image, framed: 'mobile preview' }))
  review.saw('mobile_check', {}, '{"passed":true}')
  expect(review.missing()).toEqual([])
  return review
}

it.each([
  { type: 'check' },
  { type: 'readThumbnail' },
  { type: 'batch', requests: [{ type: 'outline' }, { type: 'inspect' }, { type: 'check' }] }
])('preserves completed review through read-only scene request %j', (request) => {
  const review = reviewedGame()
  review.saw('scene_request', { request }, '{}')
  expect(review.missing()).toEqual([])
})

it('invalidates evidence when an edit returns an unreadable result after possible partial changes', () => {
  const review = reviewedGame()
  review.saw('scene_request', { request: { type: 'batch', requests: [{ type: 'inspect' }, { type: 'move', entity: 'Door' }] } }, 'Connection lost')
  expect(review.missing()).toHaveLength(5)
})

it('does not count a mobile preview image as desktop evidence during a desktop playtest', () => {
  const review = reviewedGame()
  review.saw('edit_file', {}, '{}')
  review.saw('build', {}, '{"ok":true}')
  review.saw('playtest', { action: 'steps' }, JSON.stringify({
    ok: true, playing: true, platform: 'desktop', view: { ...image, framed: 'mobile preview' },
    steps: [{ action: 'input', ok: true }, { action: 'waitFor', ok: true, path: 'won' }]
  }))
  expect(review.status().desktop).toBe(false)
  expect(review.missing()).toContain('the desktop gameplay camera with its HUD visible')
})

it('reports the phone view and the phone layout pass in its status, and when a change clears them', () => {
  const review = gameReview()
  review.skill('game-feel/SKILL.md')
  review.begin()
  const saw = (tool: string, args: Record<string, unknown>, result: unknown) => review.saw(tool, args, JSON.stringify(result))
  saw('write_file', { path: 'src/scripts/Hud.tsx' }, { ok: true })
  saw('build', {}, { ok: true })
  expect(review.status()).toMatchObject({ mobileView: false, mobileLayout: false })
  saw('view', { target: 'mobile' }, { ...image, framed: 'mobile preview' })
  saw('mobile_check', {}, { passed: true })
  expect(review.status()).toMatchObject({ mobileView: true, mobileLayout: true })
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.status()).toMatchObject({ mobileView: false, mobileLayout: true })
  saw('edit_file', { path: 'src/scripts/Hud.tsx' }, { ok: true })
  expect(review.status()).toMatchObject({ mobileView: false, mobileLayout: false })
})
