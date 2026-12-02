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

const ALL = { success: true, rejection: true, restart: true, completion: true }
const NONE = { success: false, rejection: false, restart: false, completion: false }
const PICTURES = ['the desktop gameplay camera with its HUD visible', 'the actual mobile runtime view']
const LAYOUT = 'a passing mobile layout check'
const BUILT = '{"ok":true,"run":{"errors":[],"serverErrors":[]}}'
function reviewed() {
  const review = checkpoint()
  exercise(review, 'completion')
  expect(review.missing()).toEqual([])
  return review
}
const model = (into: string) => ({ type: 'buildModel', into, code: 'root.clear()', collisions: 'none' })
const batch = (...requests: object[]) => ({ type: 'batch', requests })

it.each([
  { change: 'a model landing where the editor says only the look changed',
    look: [model('Door Look'), { id: '520', model: 'models/door-look-1a2b.glb', lookOnly: true }],
    behaviour: [model('Door'), { id: '512', model: 'models/door-1a2b.glb' }] },
  { change: 'a batch whose shared answer is said once',
    look: [batch(model('Key Look'), model('Door Look'), { type: 'removeComponent', to: 'Door Box', component: 'MeshRenderer' }, { type: 'outline' }),
      { results: [{ ok: true, result: { id: '520' } }, { ok: true, result: { id: '521' } }, { ok: true }, { ok: true, result: { lines: [] } }], same: { buildModel: { lookOnly: true } } }],
    behaviour: [batch(model('Key Look'), model('Door')),
      { results: [{ ok: true, result: { id: '520', lookOnly: true } }, { ok: true, result: { id: '512' } }] }] },
  { change: 'a new material',
    look: [{ type: 'setComponent', to: 'Door', component: 'Material', patch: { material: { pbr: { albedoColor: { r: 1, g: 0, b: 0, a: 1 } } } } }, { id: '512', component: 'Material' }],
    behaviour: [{ type: 'setComponent', to: 'Door', component: 'GltfContainer', patch: { src: 'models/door-9f.glb' } }, { id: '512', component: 'GltfContainer' }] },
  { change: 'a recolour whose answer was lost',
    look: [{ type: 'setComponent', to: 'Door', component: 'Material', patch: {} }, 'Connection lost'],
    behaviour: [model('Door Look'), 'Connection lost'] },
  { change: 'a removed stand-in renderer',
    look: [{ type: 'removeComponent', to: 'Door Box', component: 'MeshRenderer' }, { id: '514', component: 'MeshRenderer', components: {} }],
    behaviour: [{ type: 'removeComponent', to: 'Door Box', component: 'MeshCollider' }, { id: '514', component: 'MeshCollider', components: {} }] },
  { change: 'a text label',
    look: [{ type: 'setComponent', to: 'Sign', component: 'TextShape', patch: { text: 'Exit' } }, { id: '530', component: 'TextShape' }],
    behaviour: [{ type: 'setComponent', to: 'Sign', component: 'core-schema::Name', patch: { value: 'Exit Sign' } }, { id: '530', component: 'core-schema::Name' }] },
  { change: 'a stand-in swapped for another shape',
    look: [{ type: 'setComponent', to: 'Door Box', component: 'MeshRenderer', patch: { mesh: { cylinder: {} } } }, { id: '514', component: 'MeshRenderer' }],
    behaviour: [{ type: 'setComponent', to: 'Door Box', component: 'Transform', patch: { position: { x: 16, y: 0, z: 16 } } }, { id: '514', component: 'Transform' }] }
])('keeps the build and every passed check through $change, dropping only the pictures', ({ look, behaviour }) => {
  const review = reviewed()
  const saw = ([request, answer]: Array<object | string>) => review.saw('scene_request', { request }, typeof answer === 'string' ? answer : JSON.stringify(answer))
  saw(look)
  expect(review.status()).toMatchObject({ built: true, desktop: false, stage: 'expansion', checks: ALL })
  expect(review.missing()).toEqual(PICTURES)
  saw(behaviour)
  expect(review.status()).toMatchObject({ built: false, checks: NONE })
})

it('leaves a reviewed game alone while a model script is rewritten, unlike game code', () => {
  const review = reviewed()
  review.saw('write_file', { path: 'models/src/door-look.js', content: 'root.clear()', revision: 'r1' }, '{"revision":"r2"}')
  expect(review.missing()).toEqual([])
  review.saw('write_file', { path: 'src/scripts/door-look.js', content: 'export {}', revision: 'r1' }, '{"revision":"r2"}')
  expect(review.status()).toMatchObject({ built: false, checks: NONE })
})

it('keeps passed checks through a build with nothing new to compile, until a build fails or compiles an edit', () => {
  const review = reviewed()
  review.saw('build', {}, BUILT)
  expect(review.status()).toMatchObject({ built: true, stage: 'expansion', checks: ALL })
  expect(review.missing()).toEqual(PICTURES)
  review.saw('build', {}, '{"ok":true,"run":{"errors":["Door is not defined"],"serverErrors":[]}}')
  expect(review.status()).toMatchObject({ built: false, checks: NONE })
  review.saw('build', {}, BUILT)
  review.saw('edit_file', { path: 'src/ui.tsx', old: 'fontSize: 12', new: 'fontSize: 18' }, '{"revision":"r2"}')
  review.saw('mobile_check', {}, '{"passed":true}')
  expect(review.missing()).not.toContain(LAYOUT)
  review.saw('build', {}, BUILT)
  expect(review.missing()).toContain(LAYOUT)
})

it.each(['import_prefab', 'import_animation'])('keeps passed checks through the build after a look-only change, and clears them when the build compiles what %s brought', (action) => {
  const review = reviewed()
  review.saw('scene_request', { request: model('Door Look') }, '{"id":"520","lookOnly":true}')
  review.saw('build', {}, BUILT)
  expect(review.status()).toMatchObject({ built: true, checks: ALL })
  review.saw('asset_request', { action: 'search_prefabs', query: 'door' }, '{"prefabs":[]}')
  review.saw('build', {}, BUILT)
  expect(review.status().checks).toEqual(ALL)
  review.saw('asset_request', { action, ref: 'builtin:door' }, '{"folder":"custom/door"}')
  review.saw('build', {}, BUILT)
  expect(review.status().checks).toEqual(NONE)
})
