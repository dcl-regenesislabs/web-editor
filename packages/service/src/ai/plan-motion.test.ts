import { expect, it, vi } from 'vitest'
import { checkMotions, bakeMotions } from './plan-motion.ts'
import { designOf, gamePlanReceipt, modelAssignment } from './game-plan.ts'
import { expandLayout } from './prefab-plan.ts'

const prep = { id: 'slice', target: 'Board', via: 'work-station', input: 'hold', result: 'slices', avatar: 'chop',
  motion: 'knife stroke', contact: 'hand at 1 m', feedback: 'tap on impact', cancel: 'release', clip: 'Slice' }
const clip = { action: 'slice', name: 'Slice', playback: 'emote', ref: 'editor:chop', loop: true }
const build = { game: 'Prep game', firstTenSeconds: 'reach board', loop: 'prepare vegetables', feedback: 'crunch', session: 'round', content: 'orders', screen: 'score', footprint: { width: 32, depth: 32 }, modules: {}, place: 'counter', look: 'wood', bindings: { actions: [prep] } }
const script = { ...build, bindings: { actions: [{ ...prep, via: 'Prep', avatar: 'clip' }] } }

it('rejects the race that animated a stand-in rider and accepts a board under the player', () => {
  const actions = ['carve', 'tuck', 'slide'].map(id => ({ id, target: 'Reef', via: 'Coast', avatar: 'native', clip: id }))
  const course = { width: 6, points: [[8, 3, 2], [8, 0, 28]] }
  const race = { ...build, course, bindings: { actions, targets: ['Reef', 'Rival'] } }
  expect(() => checkMotions(race, true)).toThrow('locomotion')
  const locomotion = { gear: 'Reef', actions: actions.map(a => a.id) }
  const bindings = { ...race.bindings, locomotion }
  expect(() => checkMotions({ ...race, bindings }, true)).toThrow('carve')
  const avatarMotions = actions.map(({ id }) => ({ action: id, name: id, playback: 'movement', loop: true, code: 'plant();pose(0,{});pose(1,{})' }))
  const plan = { ...race, avatarMotions, bindings: { ...bindings, actions: actions.map(({ id, target, via }) =>
    ({ id, target, via, avatar: 'clip', contact: 'soles planted', motion: id, feedback: 'lean', cancel: 'release' })) } }
  expect(() => checkMotions({ ...plan, avatarMotions: avatarMotions.map(m => m.action === 'tuck' ? { ...m, playback: 'emote' } : m) }, true)).toThrow('tuck')
  const extra = { ...avatarMotions[0], name: 'Other', playback: 'emote' }
  expect(() => checkMotions({ ...plan, avatarMotions: [...avatarMotions, extra] }, true)).toThrow('carve')
  expect(() => checkMotions(plan, true)).not.toThrow()
  const saved = avatarMotions.map(({ action, playback }) => ({ action, playback, path: action + '_emote.glb' }))
  expect(() => checkMotions({ bindings: plan.bindings, revise: 'old' }, false, saved)).not.toThrow()
  expect(() => checkMotions({ bindings: plan.bindings, revise: 'old' }, false, saved.slice(1))).toThrow('carve')
  expect(() => checkMotions({ ...plan, bindings: { ...plan.bindings, targets: ['Rival'] } }, true)).toThrow('Reef')
  const design = designOf({ ...plan, avatarClips: saved })!
  const brief = (into: string) => modelAssignment({ into, brief: 'Race' }, design).brief
  expect(brief('Reef')).toContain('equipment alone')
  expect(brief('Rival')).not.toContain('equipment alone')
  const other = designOf({ ...plan, bindings: { ...plan.bindings, locomotion: { ...locomotion, gear: 'Deck' } } })!
  expect(modelAssignment({ into: 'Deck', brief: 'Deck' }, other).brief).toContain('soles planted')
})

it('keeps ordinary travel, remote controls and saved designs independent of ride clips', () => {
  const actions = [{ id: 'start', avatar: 'native' }]
  for (const locomotion of ['onFoot', 'remote']) {
    expect(() => checkMotions({ bindings: { actions, locomotion } }, true)).not.toThrow()
  }
  expect(() => checkMotions({ bindings: { actions }, revise: 'v1' })).not.toThrow()
  const draft = { bindings: { actions: [{ id: 'jump' }], locomotion: { actions: ['jump'] } } }
  expect(() => checkMotions(draft)).not.toThrow()
  expect(() => checkMotions(draft, true)).toThrow('jump')
})

it('requires a decision on every build action before dispatch without changing planning-only drafts', () => {
  const plan = (fields: Record<string, unknown>) => ({ ...build, bindings: { actions: [{ ...prep, ...fields }] } })
  expect(() => checkMotions(plan({ avatar: undefined }))).toThrow('explicit avatar')
  expect(() => checkMotions(plan({ avatar: 'native', tool: 'Knife' }))).toThrow('physical work')
  expect(() => checkMotions(plan({ cancel: undefined }))).toThrow('cancel')
  expect(() => checkMotions(plan({ via: 'Rules' }))).toThrow('work-station')
  expect(() => checkMotions(script)).toThrow('avatarMotions')
  expect(() => checkMotions({ ...build, avatarMotions: [clip] })).toThrow('conflicting')
  expect(() => checkMotions({ ...script, avatarMotions: [{ ...clip, code: 'pose(0,{})' }] })).toThrow('exactly one')
  expect(() => checkMotions({ ...script, avatarMotions: [{ ...clip, playback: 'movement', upperBody: true }] })).toThrow('upperBody')
  expect(() => checkMotions({ bindings: { actions: [prep] } })).not.toThrow()
  expect(() => checkMotions({ ...build, bindings: { actions: [{ id: 'boil', avatar: 'native' }] } })).not.toThrow()
  const other = { ...prep, id: 'dice', avatar: undefined }
  expect(() => checkMotions({ ...build, bindings: { actions: [prep, other] } })).toThrow('dice needs an explicit avatar')
  expect(() => checkMotions({ ...build, bindings: { actions: [prep, { ...other, avatar: 'stir' }] } })).toThrow('different built-in')
})

it('rejects clip actions without a resolved motion even on design-only edits', () => {
  const bindings = { ...script.bindings, locomotion: 'onFoot' }
  expect(() => checkMotions({ bindings })).toThrow('avatarMotions')
  const previous = [{ action: 'slice', path: 'animations/Chop_emote.glb' }]
  expect(() => checkMotions({ bindings, revise: 'v1' }, false, [{ action: 'old' }])).toThrow('full plan')
  expect(() => checkMotions({ bindings }, true, previous)).toThrow('avatarMotions')
  expect(checkMotions({ bindings, revise: 'v1' }, false, previous).avatarClips).toEqual(previous)
  expect(checkMotions({ bindings, avatarMotions: [clip] }, false, previous)).not.toHaveProperty('avatarClips')
})

it('binds built-in work and contact without another animation order, including model placements and copies', () => {
  const design = designOf(build)!
  checkMotions(build)
  const place = { type: 'placePrefab', name: 'Board', slug: 'builtin:work-station' }
  const params = { mode: 'hold to work', workAnimation: 'chop', workClip: 'Slice' }
  expect(expandLayout(place, design)).toEqual({ ...place, params })
  expect(expandLayout({ ...place, copies: [{ name: 'Board' }] }, design)).toMatchObject({ requests: [{ params }] })
  expect(expandLayout({ ...place, name: 'Stove' }, design)).not.toHaveProperty('params')
  const model = modelAssignment({ into: 'Countertop', brief: 'oak', placePrefab: place }, design)
  expect(model).toMatchObject({ placePrefab: { params }, requiredClips: ['Slice'], autoplay: false })
  expect(model.brief).toContain('tap on impact')
  expect(gamePlanReceipt(design)).toContain('ALLOW_TO_TRIGGER_AVATAR_EMOTE')
})

it('imports an exact catalog match before writing the controller and rejects untrusted paths', async () => {
  const plan = { ...script, avatarMotions: [{ ...clip, upperBody: true }] }
  checkMotions(plan)
  const path = 'animations/Chop_emote.glb'
  const call = vi.fn(async () => JSON.stringify({ path, seconds: 0.6 }))
  const resolved = await bakeMotions(plan, call)
  expect(call).toHaveBeenCalledWith('asset_request', expect.objectContaining({ action: 'import_animation', ref: 'editor:chop' }), undefined)
  expect(resolved).toMatchObject({ avatarClips: [{ action: 'slice', path, upperBody: true, seconds: 0.6 }] })
  expect(resolved).not.toHaveProperty('avatarMotions')
  expect(designOf(resolved)?.text).toContain('playAction')
  call.mockResolvedValue(JSON.stringify({ path: 'animations/../Fake_emote.glb', seconds: 0.6 }))
  await expect(bakeMotions(plan, call)).rejects.toThrow('Missing avatar clip')
})
