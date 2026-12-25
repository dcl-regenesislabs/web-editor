import { expect, it } from 'vitest'
import { changesProject, changesScene, gameReview, loadedClean, validationPrompt } from './game-review.ts'

const image = { mimeType: 'image/jpeg', image: 'test-image' }
const BUILD = 'a clean build after the last change'
const SCENE = 'a picture of the changed scene'
const BUILT = { ok: true, run: { errors: [], serverErrors: [] } }

function watched(game = true) {
  const review = gameReview()
  if (game) review.skill('game-feel/SKILL.md')
  review.begin()
  const saw = (tool: string, args: Record<string, unknown>, result: unknown) => review.saw(tool, args, typeof result === 'string' ? result : JSON.stringify(result))
  return { review, saw }
}

function validated() {
  const turn = watched()
  turn.saw('write_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  turn.saw('build', {}, BUILT)
  expect(turn.review.missing()).toEqual([])
  return turn
}

it('requires a fix when a dormant action calls an invalid SDK method', () => {
  const turn = watched()
  turn.saw('write_file', { path: 'src/scripts/Follow.ts' }, { ok: true })
  turn.saw('build', {}, { ...BUILT, sdkErrors: ['Follow.ts:2 use Quaternion.slerp'] })
  expect(turn.review.missing()).toEqual([BUILD])
  turn.saw('build', {}, BUILT)
  expect(turn.review.missing()).toEqual([])
})

it('counts saved drawings and applied review fixes as project changes', () => {
  expect(changesProject('draw_ui_style', {})).toBe(true)
  expect(changesProject('make_sounds', {})).toBe(true)
  expect(changesProject('apply_review', { apply: ['F1'] })).toBe(true)
  expect(changesProject('apply_review', { skip: [{ id: 'F1', why: 'Already fixed' }] })).toBe(false)
})

it('records file-only emotes without requesting a picture or build of an unchanged scene', () => {
  const { review, saw } = watched()
  const clip = { type: 'buildModel', avatar: true, name: 'Reach' }
  const request = { type: 'batch', requests: [clip, { type: 'outline' }] }
  expect(changesProject('scene_request', { request })).toBe(true)
  expect(changesScene(request)).toBe(false)
  saw('scene_request', { request }, {})
  expect(review.missing()).toEqual([])
  saw('scene_request', { request: { type: 'batch', requests: [clip, { type: 'buildModel', name: 'Desk' }] } }, {})
  expect(review.missing()).toEqual([BUILD, SCENE])
  saw('write_file', { path: 'src/scripts/Reach.ts' }, {})
  expect(review.missing()).toEqual([BUILD])
})

it('requests a build for game HUD edits and ends in edit mode', () => {
  const { review, saw } = watched()
  saw('write_file', { path: 'src/Hud.tsx' }, { ok: true })
  expect(review.missing()).toEqual([BUILD])
  expect(validationPrompt(review.missing())).not.toMatch(/playtest|mobile|phone/i)
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([])
})

it('counts a build clean only when the scene check it ran found no blocker, whatever its warnings, and when the check could not run', () => {
  const { review, saw } = validated()
  const checked = (check: unknown) => ({ ok: true, run: { errors: [], serverErrors: [], check } })
  saw('edit_file', { path: 'src/scripts/Game.ts', old: 'export {}', new: 'export const round = 1' }, { revision: 'r2' })
  saw('build', {}, checked({ blockers: [{ title: 'Game.ts runs on no entity', detail: 'Attach it to the entity that should run it.' }], warnings: [] }))
  expect(review.missing()).toEqual([BUILD])
  saw('build', {}, checked({ blockers: [], warnings: [{ title: 'The scene is still called "My Scene"', detail: 'Rename the scene.' }] }))
  expect(review.missing()).toEqual([])
  saw('edit_file', { path: 'src/scripts/Game.ts', old: 'round = 1', new: 'round = 2' }, { revision: 'r3' })
  saw('build', {}, checked({ notRun: 'The project files could not be read.' }))
  expect(review.missing()).toEqual([])
})

it('leaves the verdict of the build before standing when the playing scene kept a build\'s check from running', () => {
  const { review, saw } = validated()
  const checked = (check: unknown, errors: string[] = []) => ({ ok: true, run: { errors, serverErrors: [], check } })
  const playing = checked({ notRun: 'The scene is playing. Run playtest stop, then build again.', playing: true })
  saw('edit_file', { path: 'src/scripts/Game.ts', old: 'round = 1', new: 'round = 2' }, { revision: 'r2' })
  saw('build', {}, checked({ blockers: [{ title: 'Game.ts runs on no entity', detail: 'Attach it.' }], warnings: [] }))
  saw('build', {}, playing)
  expect(review.missing()).toEqual([BUILD])
  expect(review.written()).toEqual(['src/scripts/Game.ts'])
  saw('build', {}, checked({ blockers: [], warnings: [] }))
  saw('build', {}, playing)
  expect(review.missing()).toEqual([])
  saw('build', {}, checked({ notRun: 'The scene is playing. Run playtest stop, then build again.', playing: true }, ['Door is not defined']))
  expect(review.missing()).toEqual([BUILD])
})

it('names the files this turn wrote after a clean build too, and an earlier turn\'s only while unbuilt', () => {
  const { review, saw } = watched()
  saw('write_file', { path: 'src/scripts/Door.ts', content: 'export {}' }, { ok: true })
  saw('build', {}, BUILT)
  // the script could still lose its entity before the turn's last build
  expect(review.written()).toEqual(['src/scripts/Door.ts'])
  review.begin()
  expect(review.written()).toEqual([])
})

it('names the files written since the last clean build, whichever turn wrote them, until a build is clean', () => {
  const { review, saw } = watched()
  saw('write_file', { path: 'src/scripts/Game.ts', content: 'export {}' }, { ok: true })
  saw('edit_file', { path: 'src/scripts/Hud.tsx', old: 'left', new: 'right' }, { revision: 'r2' })
  saw('build', {}, { ok: true, run: { errors: [], serverErrors: [], check: { blockers: [{ title: 'Game.ts runs on no entity', detail: 'Attach it.' }], warnings: [] } } })
  review.begin()
  expect(review.written()).toEqual(['src/scripts/Game.ts', 'src/scripts/Hud.tsx'])
  saw('build', {}, BUILT)
  expect(review.written()).toEqual([])
})

it('starts each turn without the pictures of the one before, and keeps what is still unbuilt', () => {
  const { review, saw } = validated()
  review.begin()
  expect(review.missing()).toEqual([])
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.missing()).toEqual([SCENE])
  saw('edit_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'TextShape' } }, { ok: true })
  expect(review.missing()).toEqual([BUILD])
})

it('requires a build for an art turn whose build first runs an earlier turn\'s code, until a build is clean', () => {
  const { review, saw } = validated()
  review.begin()
  saw('edit_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  saw('build', {}, { ok: true, run: { errors: [], serverErrors: [], check: { notRun: true, playing: true } } })
  expect(review.missing()).toEqual([BUILD])
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([])
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.missing()).toEqual([SCENE])
})

it.each([
  { change: 'a read', request: { type: 'batch', requests: [{ type: 'outline' }, { type: 'inspect' }, { type: 'check' }] }, answer: {} },
  { change: 'a new material', request: { type: 'setComponent', to: 'Door', component: 'Material', patch: {} }, answer: 'Connection lost' },
  { change: 'a removed stand-in renderer', request: { type: 'removeComponent', to: 'Door Box', component: 'MeshRenderer' }, answer: { id: '514' } },
  { change: 'a batch of looks', answer: { results: [{ ok: true }, { ok: true }] },
    request: { type: 'batch', requests: [{ type: 'setComponent', to: 'Sign', component: 'Material', patch: {} }, { type: 'setComponent', to: 'Sign', component: 'TextShape', patch: { text: 'Exit' } }] } }
])('leaves the clean build standing through $change, which gives a build nothing new to run', ({ request, answer }) => {
  const { review, saw } = validated()
  saw('scene_request', { request }, answer)
  saw('write_file', { path: 'models/src/door.js', content: 'root.clear()', revision: 'r1' }, { revision: 'r2' })
  expect(review.missing()).toEqual([])
})

it.each([
  { change: 'a moved entity', tool: 'scene_request', args: { request: { type: 'setComponent', to: 'Door', component: 'Transform', patch: { position: { x: 16, y: 0, z: 16 } } } }, answer: { id: '514' } },
  { change: 'a removed collider', tool: 'scene_request', args: { request: { type: 'removeComponent', to: 'Door', component: 'MeshCollider' } }, answer: { id: '514' } },
  { change: 'a batch that may have applied part of an edit', tool: 'scene_request', args: { request: { type: 'batch', requests: [{ type: 'inspect' }, { type: 'move', entity: 'Door' }] } }, answer: 'Connection lost' },
  // a landing can take a stand-in's collider and size with its renderer
  { change: 'a model that lands on its stand-in', tool: 'scene_request', args: { request: { type: 'buildModel', into: 'Door', code: 'root.clear()' } }, answer: { id: '512', model: 'models/door-1a2b.glb' } },
  { change: 'a catalog model whose answer was lost', tool: 'scene_request', args: { request: { type: 'placeModel', id: 'crate', name: 'Crate' } }, answer: 'Connection lost' },
  { change: 'a batch of a model and a look', tool: 'scene_request', answer: { results: [{ ok: true, result: { id: '520' } }, { ok: true }] },
    args: { request: { type: 'batch', requests: [{ type: 'buildModel', into: 'Key', code: 'root.clear()' }, { type: 'setComponent', to: 'Sign', component: 'TextShape', patch: { text: 'Exit' } }] } } },
  { change: 'game code beside the model scripts', tool: 'write_file', args: { path: 'src/scripts/door-look.js', content: 'export {}', revision: 'r1' }, answer: { revision: 'r2' } },
  { change: 'an edit whose answer was lost', tool: 'edit_file', args: { path: 'src/scripts/Game.ts' }, answer: '' },
  { change: 'an imported prefab', tool: 'asset_request', args: { action: 'import_prefab', ref: 'builtin:door' }, answer: { folder: 'custom/door' } },
  { change: 'an imported animation', tool: 'asset_request', args: { action: 'import_animation', ref: 'hammer' }, answer: { path: 'animations/hammer_emote.glb' } }
])('asks for a new build, and only for that, after $change', ({ tool, args, answer }) => {
  const { review, saw } = validated()
  saw('asset_request', { action: 'search_prefabs', query: 'door' }, { prefabs: [] })
  expect(review.missing()).toEqual([])
  saw(tool, args, answer)
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.missing()).toEqual([BUILD])
})

it('looks at a turn that changed only the scene, and requires a build for a turn that changed the code', () => {
  const { review, saw } = validated()
  review.begin()
  saw('write_file', { path: 'models/src/terrain.js', content: 'root.clear()' }, { revision: 'r2' })
  saw('scene_request', { request: { type: 'buildModel', into: 'Terrain', script: 'models/src/terrain.js' } }, { id: '512', model: 'models/terrain-1a.glb' })
  expect(review.missing()).toEqual([BUILD, SCENE])
  saw('view', { from: { x: 1, y: 2, z: 3 }, lookAt: { x: 4, y: 1, z: 6 } }, image)
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([])
  // a picture from before the scene changed again shows none of it
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.missing()).toEqual([SCENE])
  saw('edit_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  expect(review.missing()).toEqual([BUILD])
})

it.each([
  { change: 'a prefab whose params change', request: { type: 'setParams', entity: 'Leaderboard', params: { display: '2D UI' } } },
  { change: 'a script attached', request: { type: 'attachScript', entity: 'Door', script: 'src/scripts/Door.ts' } },
  { change: 'a removed collider', request: { type: 'removeComponent', to: 'Door', component: 'MeshCollider' } },
  { change: 'a model that sets its collisions', request: { type: 'buildModel', into: 'Floor', collisions: 'none' } },
  { change: 'a model that moves what it replaces', request: { type: 'placeModel', id: 'crate', into: 'Crate', position: { x: 4, y: 0, z: 4 } } },
  { change: 'a model fitted to a height', request: { type: 'placeModel', id: 'crate', into: 'Crate', height: 5 } },
  { change: 'a model fitted near spawn', request: { type: 'buildModel', into: 'Statue', nearSpawn: true } },
  { change: 'a batch of a model and a move', request: { type: 'batch', requests: [{ type: 'buildModel', into: 'Key' }, { type: 'setComponent', to: 'Key', component: 'Transform', patch: {} }] } }
])('requires a build for a turn whose only change is $change, which changes what the game does', ({ request }) => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request }, { ok: true })
  expect(review.missing()).toEqual([BUILD])
})

it.each([
  { answer: { id: '512', model: 'models/crate.glb', replacedPrimitive: true } },
  { answer: { results: [{ ok: true }, { id: '512', also: [{ into: 'Crate 2', id: '513', replacedPrimitive: true }] }] } }
])('requires a build for a turn whose model landed on a primitive, which loses its collider and size', ({ answer }) => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request: { type: 'buildModel', into: 'Crate' } }, answer)
  expect(review.missing()).toEqual([BUILD])
})

it('rejects stand-ins and mobile pictures for scene-only edits', () => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  saw('view', { target: 'mobile', openIfClosed: true }, { ...image, framed: 'mobile preview' })
  expect(review.missing()).toEqual([SCENE])
  saw('view', { entity: 'Sign' }, image)
  review.standIns()
  expect(review.missing()).toEqual([SCENE])
})

it('counts a build the playing scene held back as not loaded', () => {
  expect(loadedClean(JSON.stringify(BUILT))).toBe(true)
  expect(loadedClean(JSON.stringify({ ok: true, run: { errors: [], serverErrors: [], check: { notRun: true, playing: true } } }))).toBe(false)
  expect(loadedClean('not json')).toBe(false)
})

it('keeps a compiled game in the repair pass until the planned avatar actions are bound', () => {
  const { saw, review } = watched()
  saw('write_file', { path: 'src/scripts/Work.ts' }, { ok: true })
  saw('build', {}, { ...BUILT, avatarMotion: { blockers: ['missing chop'] } })
  expect(review.missing()).toEqual([BUILD])
  saw('build', {}, { ...BUILT, avatarMotion: { blockers: [], issues: ['check contact'] } })
  expect(review.missing()).toEqual([])
})
