import { expect, it, vi } from 'vitest'
import { checkMotions, bakeMotions } from './plan-motion.ts'
import { designOf, gamePlanReceipt, modelAssignment } from './game-plan.ts'
import { runtimeBrief } from './scene-design.ts'
import { expandLayout } from './prefab-plan.ts'
import { encodeSceneDesign, readSceneDesign } from '../../../contract/src/scene-design.ts'

const prep = { id: 'slice', target: 'Board', via: 'work-station', input: 'hold', result: 'slices', avatar: 'chop',
  motion: 'knife stroke', contact: 'hand at 1 m', feedback: 'tap on impact', cancel: 'release', clip: 'Slice' }
const clip = { action: 'slice', name: 'Slice', playback: 'emote', ref: 'editor:chop', loop: true }
const build = { game: 'Prep game', firstTenSeconds: 'reach board', loop: 'prepare vegetables', feedback: 'crunch', session: 'round', content: 'orders', screen: 'score', footprint: { width: 32, depth: 32 }, modules: {}, place: 'counter', look: 'wood', bindings: { actions: [prep] } }
const script = { ...build, bindings: { actions: [{ ...prep, via: 'Prep', avatar: 'clip' }] } }

it('defaults physical actions to the player across games, with or without equipment or a course', () => {
  const actions = ['balance', 'throw', 'pick'].map(id => ({
    id, via: 'Controller', target: 'Zone', input: 'play', result: 'points',
    contact: 'contact at impact', motion: id, feedback: 'sound', cancel: 'release'
  }))
  const bindings = { actions, targets: ['Board', 'Zone'] }
  const jobs = actions.map(({ id }, i) => ({ action: id, name: id, playback: i === 0 ? 'movement' : 'emote',
    ...(i === 1 ? { upperBody: true } : {}), loop: i === 0, code: 'pose(0,{});pose(1,{})' }))
  for (const { id } of actions) {
    expect(() => checkMotions({ bindings, avatarMotions: jobs.filter(m => m.action !== id) }, true)).toThrow(id + ' needs avatarMotions')
  }
  const plan = checkMotions({ ...build, bindings, avatarMotions: jobs }, true)
  expect(plan.bindings).toMatchObject({ actions: actions.map(({ id }) => ({ id, avatar: 'clip' })) })
  expect(actions[0]).not.toHaveProperty('avatar')
  const equipped = { ...bindings, actions: [{ ...actions[0], tool: 'Board' }, ...actions.slice(1)] }
  const saved = jobs.map(({ action, playback }) => ({ action, playback, path: action + '_emote.glb' }))
  const design = designOf({ ...checkMotions({ ...plan, bindings: equipped }, true), avatarClips: saved })!
  const brief = (into: string) => modelAssignment({ into, brief: 'Game' }, design).brief
  expect(brief('Board')).toContain('equipment alone')
  expect(brief('Board')).toContain('contact at impact')
  expect(brief('Rival')).not.toContain('equipment alone')
})

it('rejects the stand-in rider plan and a prop-only pickup in a new game', () => {
  const race = ['carve', 'tuck', 'slide'].map(id => ({ id, target: 'Reef', via: 'Coast', avatar: 'native', clip: id }))
  expect(() => checkMotions({ ...build, bindings: { actions: race } }, true)).toThrow('carve')
  const action = { id: 'take', target: 'Rock', via: 'Controller', clip: 'Lift' }
  expect(() => checkMotions({ bindings: { actions: [action] } }, true)).toThrow('take needs avatarMotions')
  for (const avatar of ['walk', 'ui', 'world']) {
    const check = (fields: Record<string, unknown>) => checkMotions({ bindings: { actions: [{ id: 'x', avatar, ...fields }] } }, true)
    expect(() => check({})).not.toThrow()
    expect(() => check({ contact: 'wrist' })).toThrow('physical')
    expect(() => check({ tool: 'Rock' })).toThrow('physical')
  }
  expect(() => checkMotions({ bindings: { actions: race }, revise: 'v1' })).not.toThrow()
  expect(() => checkMotions({ bindings: { actions: [action] } })).not.toThrow()
})

it('checks player actions before dispatch without changing planning-only drafts', () => {
  const plan = (fields: Record<string, unknown>) => ({ ...build, bindings: { actions: [{ ...prep, ...fields }] } })
  expect(() => checkMotions(plan({ avatar: undefined }))).toThrow('avatarMotions')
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
  expect(() => checkMotions({ ...build, bindings: { actions: [prep, other] } })).toThrow('dice needs avatarMotions')
  expect(() => checkMotions({ ...build, bindings: { actions: [prep, { ...other, avatar: 'stir' }] } })).toThrow('different built-in')
})

it('rejects clip actions without a resolved motion even on design-only edits', () => {
  const { bindings } = script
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

it('retains clips through art and rule edits but requires replacements for changed poses and new physical actions', () => {
  const action = script.bindings.actions[0]
  const previous = [{ action: action.id, path: 'animations/slice_emote.glb' }]
  const edit = (changes: Record<string, unknown>, extra: Record<string, unknown> = {}) => checkMotions({
    revise: 'base', bindings: { actions: [{ ...action, ...changes }] }, ...extra
  }, false, previous, { prior: script.bindings })
  expect(edit({ result: 'more points' }).avatarClips).toEqual(previous)
  expect(edit({ feedback: 'flour puff' }).avatarClips).toEqual(previous)
  expect(() => edit({ feedback: undefined, cancel: undefined })).toThrow('slice needs feedback, cancel')
  for (const changes of [{ motion: 'kneel' }, { contact: 'floor' }, { tool: 'Axe' }, { avatar: undefined, id: 'throw' }]) {
    expect(() => edit(changes)).toThrow(/avatarMotions/)
  }
  const changed = edit({ motion: 'kneel' }, { avatarMotions: [{ ...clip, ref: 'editor:kneel' }] })
  expect(changed.avatarClips).toBeUndefined()
  expect(changed.avatarMotions).toBeDefined()
  const proposal = { bindings: { actions: [{ ...action, motion: 'kneel' }] }, avatarClips: previous }
  expect(checkMotions(proposal, false, previous, { prior: script.bindings, planningOnly: true })).not.toHaveProperty('avatarClips')
})

it('reports missing fields for all player actions in one correction', () => {
  const actions = [
    { ...prep, feedback: undefined },
    { ...prep, id: 'lift', cancel: undefined, contact: undefined }
  ]
  expect(() => checkMotions({ ...build, bindings: { actions } }, true))
    .toThrow('slice needs feedback. lift needs contact, cancel.')
})

it('shares a reversible control across the generated clip, prop, script and later edits', async () => {
  const control = { axis: [1,0,0], range: [-.12,.12],
    grips: [{ at: [.22,1.18,.42], axis: [0,1,0], back: [1,0,0] }] }
  const job = { ...clip, ref: undefined, loop: false, playback: 'movement', control }
  const plan = checkMotions({ ...script, avatarMotions: [job] })
  const call = vi.fn(async () => JSON.stringify({ path: 'animations/Slide_emote.glb', seconds: 2 }))
  const baked = await bakeMotions(plan, call)
  expect(call).toHaveBeenCalledWith('scene_request', expect.objectContaining({
    request: expect.objectContaining({ code: 'const control = makeControl(' + JSON.stringify(control) + ');\ncontrol.poses()' })
  }), undefined)
  expect(readSceneDesign(encodeSceneDesign(plan))).toEqual({ controls: { slice: control } })
  const edited = checkMotions({ ...script, revise: 'later' }, false, baked.avatarClips, { prior: script.bindings })
  expect(encodeSceneDesign(edited)).toBe(encodeSceneDesign(plan))
  const design = designOf(baked)
  const controller = runtimeBrief('control.ts', design?.source)
  expect(controller).toContain('station.sample(value')
  expect(controller).toContain('f.applyTo(movingEntity)')
  expect(controller).toContain('station.view(neutralFeet,headingDegrees,field')
  expect(design?.text).not.toContain(JSON.stringify(control))
  expect(modelAssignment({ into: 'Board', brief: 'Equipment' }, design).brief).toContain(JSON.stringify(control))
  expect(modelAssignment({ into: 'Counter', brief: 'Furniture' }, design).brief).not.toContain(JSON.stringify(control))
  for (const bad of [{ ref: 'editor:chop' }, { playback: 'emote' }, { loop: true }, { stroke: {} }]) {
    expect(() => checkMotions({ ...script, avatarMotions: [{ ...job, ...bad }] })).toThrow(/continuous control/)
  }
  expect(() => checkMotions({ ...script, avatarMotions: [job, { ...job, name: 'Other' }] })).toThrow(/unique/)
  call.mockResolvedValue(JSON.stringify({ path: 'animations/Slide_emote.glb', seconds: .4 }))
  await expect(bakeMotions(plan, call)).rejects.toThrow(/whole range/)
})

it('shares a stroke from the pose job through baking, controller generation and edits', async () => {
  const stroke = { axis: [0,-1,0], keys: [[0,0],[.3,.1],[.7,0]], contact: .3 }
  const job = { ...clip, ref: undefined, loop: false, stroke, code: 'stroke.poses((t,f)=>pose(t,{}))' }
  const plan = checkMotions({ ...script, avatarMotions: [job] })
  const call = vi.fn(async () => JSON.stringify({ path: 'animations/Stamp_emote.glb', seconds: .7 }))
  const baked = await bakeMotions(plan, call)
  expect(call).toHaveBeenCalledWith('scene_request', expect.objectContaining({
    request: expect.objectContaining({ code: expect.stringContaining('makeStroke(' + JSON.stringify(stroke) + ')') })
  }), undefined)
  expect(readSceneDesign(encodeSceneDesign(plan))).toEqual({ strokes: { slice: stroke } })
  const edited = checkMotions({ ...script, revise: 'later' }, false, baked.avatarClips, { prior: script.bindings })
  expect(encodeSceneDesign(edited)).toBe(encodeSceneDesign(plan))
  expect(runtimeBrief('avatarAction.ts', baked)).toContain('lever.advance(dt)')
  expect(designOf(baked)?.text).not.toContain(JSON.stringify(stroke))
  const model = (into: string) => modelAssignment({ into, brief: 'Equipment' }, designOf(baked)).brief
  expect(model('Board')).toContain(JSON.stringify(stroke))
  expect(model('Counter')).not.toContain(JSON.stringify(stroke))
  expect(() => checkMotions({ ...script, avatarMotions: [{ ...job, loop: true }] })).toThrow(/non-looping/)
  call.mockResolvedValue(JSON.stringify({ path: 'animations/Stamp_emote.glb', seconds: .4 }))
  await expect(bakeMotions(plan, call)).rejects.toThrow(/whole stroke/)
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
  const usage = runtimeBrief('avatarAction.ts', resolved)
  expect(usage).toContain('playAction')
  expect(usage).toContain('AvatarMask.AM_UPPER_BODY')
  expect(usage).not.toContain('makeStroke')
  call.mockResolvedValue(JSON.stringify({ path: 'animations/../Fake_emote.glb', seconds: 0.6 }))
  await expect(bakeMotions(plan, call)).rejects.toThrow('Missing avatar clip')
})
