import { expect, it } from 'vitest'
import { MOBILE_VIEW_CANNOT_OPEN } from '../../../contract/src/editor-tools.ts'
import { gameReview, loadedClean, validationPrompt } from './game-review.ts'

const image = { mimeType: 'image/jpeg', image: 'test-image' }
const BUILD = 'a clean build after the last change'
const LAYOUT = 'the phone layout check'
const PASS_LAYOUT = 'a passing phone layout check'
const UPDATED_LAYOUT = 'a phone check of the updated layout'
const DESKTOP = 'a desktop picture of the running game'
const PHONE = 'a phone picture of the running game'
const SCENE = 'a picture of the changed scene'
const BUILT = { ok: true, run: { errors: [], serverErrors: [] } }

function watched(game = true) {
  const review = gameReview()
  if (game) review.skill('game-feel/SKILL.md')
  review.begin()
  const saw = (tool: string, args: Record<string, unknown>, result: unknown, failure?: string) => review.saw(tool, args, typeof result === 'string' ? result : JSON.stringify(result), failure)
  return { review, saw }
}

/** A game whose turn built clean, ran the phone check and took a desktop picture. */
function validated() {
  const turn = watched()
  turn.saw('write_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  turn.saw('build', {}, BUILT)
  turn.saw('mobile_check', {}, { passed: true })
  turn.saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop', errors: [], serverErrors: [] })
  turn.saw('view', { target: 'editor' }, image)
  expect(turn.review.missing()).toEqual([])
  return turn
}

it('asks a changed game for a clean build, a passing phone check and a desktop picture, and for nothing that takes play', () => {
  const { review, saw } = watched()
  saw('scene_request', { request: { type: 'outline' } }, { lines: [] })
  expect(review.missing()).toEqual([])
  saw('write_file', { path: 'src/scripts/Puzzle.ts' }, { ok: true })
  expect(review.missing()).toEqual([BUILD, LAYOUT, DESKTOP])
  saw('build', {}, BUILT)
  saw('mobile_check', {}, { passed: true, issues: [] })
  saw('playtest', { action: 'steps', steps: [{ action: 'start' }], view: true },
    { ok: true, playing: true, platform: 'desktop', errors: [], serverErrors: [], steps: [{ action: 'start', ok: true }], view: image })
  expect(review.missing()).toEqual([])
})

it('checks the updated phone layout after a successful HUD edit and keeps the desktop picture', () => {
  const { review, saw } = validated()
  saw('edit_file', { path: 'src/scripts/Hud.tsx', old: 'fontSize: 12', new: 'fontSize: 20' }, { revision: 'r2' })
  expect(review.missing()).toEqual([BUILD, UPDATED_LAYOUT])
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([UPDATED_LAYOUT])
  saw('mobile_check', {}, { passed: true, issues: [] })
  expect(review.missing()).toEqual([])
})

it('keeps the measured layout across unrelated or unsuccessful edits', () => {
  const { review, saw } = validated()
  const hud = { path: 'src/scripts/Hud.tsx', old: 'fontSize: 12', new: 'fontSize: 20' }
  saw('edit_file', hud, { ok: false, error: 'old text not found' })
  saw('edit_file', hud, '', 'Connection lost')
  saw('edit_file', { path: 'src/scripts/rounds.ts', old: 'rounds = 3', new: 'rounds = 5' }, { revision: 'r2' })
  expect(review.missing()).toEqual([BUILD])
})

it.each([
  ['a fall check', { old: '    if (!this.fallen', new: '    if (!this.armed) { if (t.position.y > this.fallHeight + 1) this.armed = true; return }\n    if (!this.fallen' }],
  ['a teleport on restart', { old: "      void game.request('reiniciar')", new: "      void movePlayerTo({ newRelativePosition: Vector3.create(32, 0.1, 12) })\n      void game.request('reiniciar')" }],
  ['an import', { old: "import { isMobile } from '@dcl/sdk/platform'", new: "import { isMobile } from '@dcl/sdk/platform'\nimport { Vector3 } from '@dcl/sdk/math'" }],
  ['a reset method', { old: '  private armed = false', new: '  private armed = false\n  private reset() { this.armed = false; this.fallen = false }' }]
])('keeps the measured layout across a logic edit in a .tsx file: %s', (_name, edit) => {
  const { review, saw } = validated()
  saw('edit_file', { path: 'src/scripts/Parkour.tsx', ...edit }, { revision: 'r2' })
  expect(review.missing()).toEqual([BUILD])
})

it.each([
  ['JSX', { old: '<HudChip label="Coins" value={n} />', new: '<HudChip label="Monedas" value={n} />' }],
  ['a label attribute', { old: 'label="Click or E: shoot"', new: 'label="Shoot (or click)"' }],
  ['a compact HUD field removed', { old: "      scoreLabel: 'Monedas',\n", new: '' }],
  ['a style value', { old: 'margin: { top: 8 }', new: 'margin: { top: 16 }' }],
  ['a bare number, its style out of view', { old: '120', new: '320' }],
  ['a bare boolean', { old: 'false', new: 'true' }],
  ['a spaced attribute', { old: 'label = "Coins"', new: 'label = "Collected coins"' }],
  ['a caption kept in a const', { old: "const caption = 'Collect all'", new: "const caption = 'Collect all ten coins'" }],
  ['a conditional render', { old: 'showPanel &&', new: '!showPanel &&' }],
  ['a width kept in a const', { old: 'const panelWidth = 120', new: 'const panelWidth = 320' }],
  ['a flag kept in a const', { old: 'const showPanel = false', new: 'const showPanel = true' }],
  ['a size per platform', { old: 'return isMobile ? 12 : 24', new: 'return isMobile ? 32 : 48' }],
  ['a field', { old: 'this.width = 120', new: 'this.width = 320' }],
  ['a negated early return', { old: 'if (showPanel) return null', new: 'if (!showPanel) return null' }],
  ['two captions swapped', { old: "const a = 'Start'; const b = 'Stop'", new: "const a = 'Stop'; const b = 'Start'" }],
  ['an early return added', { old: '  render() {', new: '  render() {\n    if (!this.showHud) return null' }],
  ['an early return removed', { old: '    if (!this.showHud) return null\n', new: '' }],
  ['a guard per platform added', { old: '  panel() {', new: '  panel() {\n    if (isMobile()) return null' }],
  ['a render helper deleted', { old: '  bar() {\n    return panel(this.n)\n  }\n', new: '' }],
  ['an early return\'s condition changed', { old: 'if (show) return null', new: 'if (show && ready) return null' }],
  ['a return of a piece added', { old: '  render() {', new: '  render() {\n    if (paused) return panel(this.n)' }]
])('checks the updated phone layout after a UI edit in a .tsx file: %s', (_name, edit) => {
  const { review, saw } = validated()
  saw('edit_file', { path: 'src/scripts/Hud.tsx', ...edit }, { revision: 'r2' })
  expect(review.missing()).toEqual([BUILD, UPDATED_LAYOUT])
})

it('counts a whole .tsx write as UI, whatever its text', () => {
  const { review, saw } = validated()
  saw('write_file', { path: 'src/scripts/Parkour.tsx', content: 'export class Parkour { private armed = false }' }, { ok: true })
  expect(review.missing()).toEqual([BUILD, UPDATED_LAYOUT])
})

it('keeps the per-turn check budget when input changes after two measurements', () => {
  const { review, saw } = validated()
  const edit = { path: 'src/scripts/Control.ts', old: 'declareTouchButtons([])', new: 'reset()' }
  saw('edit_file', edit, { revision: 'r2' })
  expect(review.cannot(UPDATED_LAYOUT)).toBeUndefined()
  saw('mobile_check', {}, { passed: true })
  saw('edit_file', edit, { revision: 'r3' })
  expect(review.missing()).toContain(UPDATED_LAYOUT)
  expect(review.cannot(UPDATED_LAYOUT)).toBeDefined()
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

it('starts each turn without the phone check and the desktop picture of the one before, and keeps what is still unbuilt', () => {
  const { review, saw } = validated()
  review.begin()
  expect(review.missing()).toEqual([])
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  expect(review.missing()).toEqual([SCENE])
  saw('edit_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'TextShape' } }, { ok: true })
  expect(review.missing()).toEqual([BUILD, LAYOUT, DESKTOP])
})

it('plays an art turn whose build first runs an earlier turn\'s code, until a build is clean', () => {
  const { review, saw } = validated()
  review.begin()
  saw('edit_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  saw('build', {}, { ok: true, run: { errors: [], serverErrors: [], check: { notRun: true, playing: true } } })
  expect(review.missing()).toEqual([BUILD, LAYOUT, DESKTOP])
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([LAYOUT, DESKTOP])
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

it('counts a phone check only when the editor answered it, and a picture only of the game running where it claims to', () => {
  const { review, saw } = watched()
  saw('write_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  saw('build', {}, BUILT)
  saw('view', { target: 'editor' }, image)
  saw('playtest', { action: 'start', platform: 'mobile' }, { playing: true, platform: 'mobile' })
  saw('view', { target: 'editor' }, image)
  saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop' })
  saw('view', { entity: 'Radio' }, image)
  saw('playtest', { action: 'steps', steps: [{ action: 'start' }], view: true }, { ok: true, playing: true, platform: 'desktop', view: { ...image, framed: 'mobile preview' } })
  expect(review.missing()).toEqual([LAYOUT, DESKTOP])
  saw('mobile_check', {}, { passed: true, issues: [] })
  expect(review.missing()).toEqual([DESKTOP])
  saw('view', { target: 'editor' }, image)
  expect(review.missing()).toEqual([DESKTOP])
  saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop' })
  // a build returns the scene to edit mode
  saw('build', {}, BUILT)
  saw('view', { target: 'editor' }, image)
  expect(review.missing()).toEqual([DESKTOP])
  saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop' })
  saw('view', { target: 'editor' }, image)
  saw('view', {}, { ...image, framed: 'mobile preview' })
  expect(review.missing()).toEqual([])
})

it('reports an attempted mobile capture failure without ever asking for a capture in recovery', () => {
  const { review, saw } = watched()
  saw('write_file', { path: 'src/scripts/Game.ts' }, { ok: true })
  saw('view', { target: 'mobile', openIfClosed: true }, '', 'The mobile preview is still loading. Retry when it is ready.')
  expect(review.missing()).toContain(PHONE)
  expect(review.cannot(PHONE)).toBe('the requested mobile capture failed')
  saw('view', { target: 'mobile', openIfClosed: true }, '', MOBILE_VIEW_CANNOT_OPEN)
  expect(review.missing()).toContain(PHONE)
  expect(review.cannot(PHONE)).toBe('the mobile preview could not open')
  expect(review.cannot(DESKTOP)).toBeUndefined()
  // the next turn's preview may open
  review.begin()
  expect(review.cannot(PHONE)).toBeUndefined()
})

it('asks a turn that changed screen UI or player input for the phone check alone, when no game is being built', () => {
  const { review, saw } = watched(false)
  saw('write_file', { path: 'src/scripts/Door.ts', content: 'export class Door {}' }, { ok: true })
  saw('write_file', { path: 'src/scripts/runtime/hudLayout.tsx', content: 'export {}' }, { ok: true })
  expect(review.missing()).toEqual([])
  saw('edit_file', { path: 'src/scripts/Door.ts', old: 'open()', new: 'if (inputSystem.isTriggered(InputAction.IA_PRIMARY)) open()' }, { revision: 'r2' })
  expect(review.missing()).toEqual([LAYOUT])
  saw('mobile_check', {}, { passed: false, issues: [{ rule: 'C1' }] })
  saw('write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("left", () => null)' }, { ok: true })
  expect(review.missing()).toEqual([UPDATED_LAYOUT])
  saw('mobile_check', {}, { passed: true, issues: [] })
  expect(review.missing()).toEqual([])
  review.begin()
  saw('write_file', { path: 'src/scripts/hud.tsx', content: 'addHudItem("right", () => null)' }, { ok: true })
  expect(review.missing()).toEqual([LAYOUT])
})

it.each([
  { response: { passed: false, issues: [{ rule: 'L1', state: 'hud', detail: 'off screen' }] } },
  { response: { passed: false, issues: [{ rule: 'setup', state: 'hud', detail: 'no layout feedback' }] } },
  { response: { error: 'Preview unavailable' } },
  { response: '' }
])('requires a passing phone verdict after $response and requests at most one recheck', ({ response }) => {
  const { review, saw } = watched(false)
  saw('write_file', { path: 'src/scripts/Hud.tsx' }, { ok: true })
  saw('mobile_check', {}, response)
  expect(review.missing()).toEqual([PASS_LAYOUT])
  expect(review.cannot(PASS_LAYOUT)).toBeUndefined()
  saw('mobile_check', {}, response)
  expect(review.missing()).toEqual([PASS_LAYOUT])
  expect(review.cannot(PASS_LAYOUT)).toBeDefined()
  review.begin()
  saw('write_file', { path: 'src/scripts/Hud.tsx' }, { ok: true })
  expect(review.missing()).toEqual([LAYOUT])
})

it('looks at a turn that changed only the scene, and plays a turn that changed the code', () => {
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
  expect(review.missing()).toEqual([BUILD, LAYOUT, DESKTOP])
})

it('asks a scene-only recovery for no play and no stop', () => {
  expect(validationPrompt([BUILD, SCENE])).not.toContain('playtest stop')
  expect(validationPrompt([BUILD, SCENE], true)).toContain('playtest stop')
  expect(validationPrompt([BUILD, DESKTOP])).toContain('playtest stop')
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
])('plays a turn whose only change is $change, which changes what the game does', ({ request }) => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request }, { ok: true })
  expect(review.missing()).toEqual(expect.arrayContaining([LAYOUT, DESKTOP]))
})

it.each([
  { answer: { id: '512', model: 'models/crate.glb', replacedPrimitive: true } },
  { answer: { results: [{ ok: true }, { id: '512', also: [{ into: 'Crate 2', id: '513', replacedPrimitive: true }] }] } }
])('plays a turn whose model landed on a primitive, which loses its collider and size', ({ answer }) => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request: { type: 'buildModel', into: 'Crate' } }, answer)
  expect(review.missing()).toEqual(expect.arrayContaining([LAYOUT, DESKTOP]))
})

it('keeps a phone check that failed in a scene-only turn owed, and counts neither the phone preview nor stand-ins as its picture', () => {
  const { review, saw } = validated()
  review.begin()
  saw('scene_request', { request: { type: 'setComponent', to: 'Sign', component: 'Material' } }, { ok: true })
  saw('mobile_check', {}, { passed: false, issues: [{ rule: 'L5' }] })
  saw('view', { target: 'mobile', openIfClosed: true }, { ...image, framed: 'mobile preview' })
  expect(review.missing()).toEqual(['a passing phone layout check', SCENE])
  saw('view', { entity: 'Sign' }, image)
  review.standIns()
  expect(review.missing()).toEqual(['a passing phone layout check', SCENE])
})

it('counts a build the playing scene held back as not loaded', () => {
  expect(loadedClean(JSON.stringify(BUILT))).toBe(true)
  expect(loadedClean(JSON.stringify({ ok: true, run: { errors: [], serverErrors: [], check: { notRun: true, playing: true } } }))).toBe(false)
  expect(loadedClean('not json')).toBe(false)
})

it('knows a game an earlier turn left running, until a call stops it', () => {
  const { review, saw } = watched()
  saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop' })
  review.begin()
  saw('scene_request', { request: { type: 'buildModel', into: 'Tower' } }, { ok: true })
  expect(review.playing()).toBe(true)
  saw('playtest', { action: 'stop' }, { playing: false })
  expect(review.playing()).toBe(false)
})

it('updates the review after an edit stops the assistant test', () => {
  const { review, saw } = watched()
  saw('playtest', { action: 'start' }, { playing: true, platform: 'desktop' })
  saw('scene_request', { request: { type: 'setComponent' } }, { stoppedPlay: { ok: false } })
  expect(review.playing()).toBe(true)
  saw('scene_request', { request: { type: 'setComponent' } }, { stoppedPlay: { ok: true } })
  expect(review.playing()).toBe(false)
})

function kitchenTurn() {
  const { review, saw } = watched()
  review.plan(true)
  saw('write_file', { path: 'src/scripts/Kitchen.ts' }, { ok: true })
  saw('build', {}, BUILT)
  saw('mobile_check', {}, { passed: true })
  const baseline = { orders: [{ id: 'sample-ticket' }], served: 0, score: 0 }
  const served = { orders: [], served: 1, score: 20, lastServedId: 'sample-ticket' }
  const game = (value: unknown, round = 1) => ({ round: { id: round }, read: { path: 'kitchen', value } })
  const play = { playing: true, platform: 'desktop', ok: true }
  const start = () => saw('playtest', { action: 'steps', steps: [{ action: 'start' }] }, { ...play, view: image, game: game(baseline) })
  const deliver = (overrides = {}, result = {}) => saw('playtest', { action: 'steps', steps: [{ action: 'input', keys: ['E'] }] },
    { ...play, game: game({ ...served, ...overrides }), ...result })
  start()
  return { review, saw, start, deliver, served, game, play, baseline }
}

const ORDER = 'a scored kitchen delivery'
it('checks one live order across playtest calls, keeps the proof after Stop and only emits numeric metrics', () => {
  const { review, saw, deliver, baseline, play } = kitchenTurn()
  expect(review.missing()).toEqual([ORDER])
  expect(validationPrompt(review.missing())).toContain('kitchen.served')
  expect(validationPrompt(review.missing())).not.toContain('send the game no input')
  saw('playtest', { action: 'walk' }, { ...play, game: { round: { id: 1 }, state: { kitchen: baseline } } })
  deliver()
  saw('playtest', { action: 'stop' }, { playing: false })
  expect(review.missing()).toEqual([])
  expect(review.deliveryMetrics()).toEqual({
    'kitchen.required': 1, 'kitchen.baselines': 1, 'kitchen.attempts': 1, 'kitchen.failedCalls': 0,
    'kitchen.revised': 0, 'kitchen.retried': 0,
    'kitchen.verified': 1, 'kitchen.firstServedMs': expect.any(Number)
  })
  review.begin()
  saw('edit_file', { path: 'src/scripts/Other.ts' }, { ok: true })
  expect(review.missing()).not.toContain(ORDER)
  expect(review.deliveryMetrics()).toEqual({})
})

it.each([
  { served: 0 }, { score: 0 }, { orders: [{ id: 'sample-ticket' }] }, { lastServedId: 'other' }, { lastServedId: null }
])('rejects incomplete delivery evidence %o', patch => {
  const { review, deliver } = kitchenTurn()
  deliver(patch)
  expect(review.missing()).toEqual([ORDER])
  expect(review.deliveryMetrics()).not.toHaveProperty(['kitchen.firstServedMs'])
})

it('rejects passive, failed, mobile, cross-round and cross-build evidence', () => {
  for (const scenario of ['passive', 'failed', 'mobile', 'round', 'build', 'restart']) {
    const { review, saw, deliver, play, game, served } = kitchenTurn()
    if (scenario === 'passive' || scenario === 'restart') {
      saw('playtest', { action: scenario === 'restart' ? 'start' : 'status' }, { ...play, game: game(served) })
    } else {
      if (scenario === 'build') saw('build', {}, BUILT)
      deliver({}, scenario === 'failed' ? { ok: false } : scenario === 'mobile' ? { platform: 'mobile' }
        : scenario === 'round' ? { game: game(served, 2) } : {})
    }
    expect(review.missing(), scenario).toEqual([ORDER])
  }
})

it('requires fresh delivery evidence after a repair and preserves time to the first success', () => {
  const { review, saw, deliver, start } = kitchenTurn()
  deliver()
  const first = review.deliveryMetrics()['kitchen.firstServedMs']
  saw('edit_file', { path: 'src/scripts/Kitchen.ts' }, { ok: true })
  saw('build', {}, BUILT)
  expect(review.missing()).toEqual([ORDER])
  start()
  deliver()
  expect(review.missing()).toEqual([])
  expect(review.deliveryMetrics()).toMatchObject({ 'kitchen.attempts': 2, 'kitchen.revised': 1, 'kitchen.firstServedMs': first })
})

it('separates looking at a ticket from attempting it and does not request a third play after a failed repair', () => {
  const { review, saw, deliver, start } = kitchenTurn()
  expect(review.deliveryMetrics()).toMatchObject({ 'kitchen.baselines': 1, 'kitchen.attempts': 0 })
  deliver({ score: 0 })
  expect(review.cannot(ORDER)).toBeUndefined()
  saw('edit_file', { path: 'src/scripts/Kitchen.ts' }, { ok: true })
  saw('build', {}, BUILT)
  start()
  deliver({ served: 0 })
  expect(review.missing()).toContain(ORDER)
  expect(review.cannot(ORDER)).toContain('retry')
})
