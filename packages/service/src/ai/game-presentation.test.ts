import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'

const image = (image: string) => ({ image, mimeType: 'image/jpeg' })
function setup() {
  const review = gameReview()
  review.skill('game-feel/SKILL.md')
  const saw = (tool: string, args: Record<string, unknown>, value: unknown) => review.saw(tool, args, JSON.stringify(value))
  saw('write_file', {}, { ok: true })
  saw('build', {}, { ok: true })
  saw('playtest', { action: 'status' }, { playing: true, platform: 'desktop' })
  return { review, saw }
}

it('replays the current gameplay cameras together once, without substituting a studio close-up or layout screenshot', () => {
  const { review, saw } = setup()
  saw('view', { target: 'editor' }, image('desktop-gameplay'))
  saw('view', { entity: 'Radio' }, image('studio-closeup'))
  saw('mobile_check', {}, { passed: true, states: [{ view: image('phone-shaped-desktop') }] })
  expect(review.presentation()).toBeNull()
  saw('view', { target: 'mobile' }, { ...image('native-mobile'), framed: 'mobile preview' })
  expect(review.presentationPending()).toBe(true)
  const presentation = review.presentation()
  expect(presentation?.images.map(value => value.data)).toEqual(['desktop-gameplay', 'native-mobile'])
  expect(presentation?.prompt).toContain('fix them with the existing scene tools')
  expect(review.presentationPending()).toBe(false)
  expect(review.presentation()).toBeNull()
})

it.each(['edit_file', 'build'])('requires new captures after %s, including when its result is unreadable', tool => {
  const { review, saw } = setup()
  saw('view', {}, image('before-desktop'))
  saw('view', {}, { ...image('before-mobile'), framed: 'mobile preview' })
  expect(review.presentation()).not.toBeNull()
  review.saw(tool, {}, 'Connection lost')
  expect(review.presentation()).toBeNull()
  saw('view', {}, { ...image('unbuilt-mobile'), framed: 'mobile preview' })
  saw('build', {}, { ok: true })
  saw('playtest', { action: 'steps' }, { playing: true, platform: 'desktop', ok: true, view: image('after-desktop') })
  expect(review.presentation()).toBeNull()
  saw('view', { target: 'mobile' }, { ...image('after-mobile'), framed: 'mobile preview' })
  expect(review.presentation()?.images.map(value => value.data)).toEqual(['after-desktop', 'after-mobile'])
})

it('does not request visual work for an unchanged game or reuse previous-turn captures', () => {
  const { review, saw } = setup()
  saw('view', {}, image('desktop'))
  saw('view', {}, { ...image('mobile'), framed: 'mobile preview' })
  review.begin()
  expect(review.presentation()).toBeNull()
  expect(review.presentationPending()).toBe(false)
})

it('does not carry a failed playtest picture into the visual review', () => {
  const { review, saw } = setup()
  saw('playtest', { action: 'steps' }, { playing: true, platform: 'desktop', ok: false, view: image('failed') })
  saw('view', {}, { ...image('native-mobile'), framed: 'mobile preview' })
  expect(review.presentation()).toBeNull()
})
