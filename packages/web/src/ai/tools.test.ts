import { describe, expect, it, vi } from 'vitest'
import type { BrowserToolName } from '@dcl-editor/contract'
import type { FileReads } from '@ui/ai/file-tools'
import { createBrowserTools, sameBytes } from './tools'

function setup() {
  const encoder = new TextEncoder()
  const files = new Map<string, Uint8Array>([['src/scripts/Door.ts', encoder.encode('original')], ['.env.local', encoder.encode('secret')]])
  const scene = vi.fn(async () => ({ attached: ['src/scripts/Door.ts'] }))
  const view = vi.fn(async (request: { entity: string | null }) => ({ mimeType: 'image/jpeg', image: 'AAAA', width: 2, height: 1, framed: request.entity }))
  const written = vi.fn(async (_path: string, _content: string) => {})
  const execute = createBrowserTools({
    files: () => files,
    write: async (path, bytes, expected, signal) => {
      signal.throwIfAborted()
      if (!sameBytes(files.get(path), expected)) throw new Error('This file changed.')
      files.set(path, bytes)
    },
    scene,
    view,
    written,
    build: async () => ({ ok: true, diagnostics: [] })
  })
  const run = (tool: BrowserToolName, args: Record<string, unknown> = {}, signal = new AbortController().signal) =>
    execute({ kind: 'call', turnId: 'turn', callId: crypto.randomUUID(), tool, args }, signal)
  return { files, run, encoder, scene, view, written }
}

describe('assistant browser tools', () => {
  it('catches missing shared values before a new game tries to spawn the player', async () => {
    const { run, files, encoder } = setup()
    const file = 'src/scripts/Curling.ts'
    const design = 'src/scripts/sceneDesign.ts'
    files.set(design, encoder.encode('export const sceneDesign = { "settings": { "start": [4, 5] } }'))
    files.set(file, encoder.encode(`import { sceneDesign as design } from './sceneDesign'
function restart() { return design.world.spawn }
function local(design) { return design.world.spawn }
const [x,z] = design.settings.start`))
    const result = JSON.parse(await run('build', { reviewMotion: true, written: [file] }))
    expect(result.sdkErrors).toEqual([expect.stringMatching(/Curling\.ts:2.*design\.world.*settings/)])
    files.set(design, encoder.encode('export const sceneDesign = { world: { spawn: [4, 5] }, settings: { end: [1, 2] } }'))
    const edit = JSON.parse(await run('build', { reviewMotion: true, written: [design] }))
    expect(edit.sdkErrors).toEqual([expect.stringMatching(/design\.settings\.start.*end/)])
  })

  it('flags a collision handler disabled by an uncalled SDK guard', async () => {
    const { run, files, encoder } = setup()
    const file = 'src/scripts/Collapse.ts'
    files.set(file, encoder.encode(`import { isServer as server } from '@dcl/sdk/network'
function hit() { if (server || !ready()) return false }
function reset() { if (!server) restore() }
function step(server: boolean) { if (server) return }
function draw() { if (server()) return }
const callback = server`))
    const result = JSON.parse(await run('build', { reviewMotion: true, written: [file] }))
    expect(result.sdkErrors).toEqual([
      expect.stringMatching(/Collapse\.ts:2.*server\(\)/),
      expect.stringMatching(/Collapse\.ts:3.*server\(\)/)
    ])
  })

  it('catches an invalid SDK math call behind an unpressed action without flagging local methods', async () => {
    const { run, files, encoder } = setup()
    const file = 'src/scripts/Follow.ts'
    const check = async (name: string) => {
      files.set(file, encoder.encode(`import { Quaternion as Q } from '@dcl/sdk/math'
function follow() { if (moving) Q.${name}(start, end, t) }
function local(Q) { Q.Slerp(); Q.inverse(rotation) }
Q.optionalExtension?.()
const note = "Q.Slerp(start, end, t)"`))
      return JSON.parse(await run('build', { reviewMotion: true, written: [file] })).sdkErrors
    }
    expect(await check('Slerp')).toEqual([expect.stringMatching(/Follow\.ts:2.*Q\.slerp/)])
    expect(JSON.parse(await run('build', { reviewMotion: true, written: [] })).sdkErrors).toBeUndefined()
    expect(await check('inverse')).toEqual([expect.stringContaining('Q.inverse')])
    expect(await check('slerp')).toBeUndefined()
  })

  it('catches passing an entire player query row to a component in an idle multiplayer branch', async () => {
    const { run, files, encoder } = setup()
    const file = 'src/scripts/Players.ts'
    const check = async (binding: string) => {
      files.set(file, encoder.encode(`import { engine as scene, PlayerIdentityData as Identity } from '@dcl/sdk/ecs'
for (const ${binding} of scene.getEntitiesWith(Identity)) {
  Identity.get(entity).address
}
for (const row of scene.getEntitiesWith(Identity)) Identity.get(row[0])
function local(scene) {
  for (const entity of scene.getEntitiesWith(Identity)) Identity.get(entity)
}`))
      return JSON.parse(await run('build', { reviewMotion: true, written: [file] })).sdkErrors
    }
    expect(await check('entity')).toEqual([expect.stringMatching(/Players\.ts:3.*\[entity\]/)])
    expect(await check('[entity]')).toBeUndefined()
  })

  it('catches an idle controller reading the wrong Name field, including SDK aliases', async () => {
    const { run, files, encoder } = setup()
    const file = 'src/scripts/Freight.ts'
    const check = async (field: string) => {
      files.set(file, encoder.encode(`import { Name as Label, Transform, engine as scene } from '@dcl/sdk/ecs'
for (const [id, tr, tag] of scene.getEntitiesWith(Transform, Label)) {
  if (tag.${field} === "Slide") bind(id)
}
const label = Label.getOrNull(receiver)
if (label?.${field} === "Receiver") start()
const ready = Label.get(balloon).${field} === "Balloon"
function other(scene, Label) {
  for (const [id, tag] of scene.getEntitiesWith(Label)) use(tag.name)
}
function show(tag) { return tag.name }
const player = { name: "Alex" }
use(player.name)`))
      return JSON.parse(await run('build', { reviewMotion: true, written: [file] })).sdkErrors
    }
    expect(await check('name')).toEqual([
      expect.stringMatching(/Freight.ts:3.*value/),
      expect.stringMatching(/Freight.ts:6.*value/),
      expect.stringMatching(/Freight.ts:7.*value/)
    ])
    expect(await check('value')).toBeUndefined()
  })

  it('identifies aimed primary actions that need a near-player check in Play', async () => {
    const { run, files, encoder } = setup()
    const build = async () => JSON.parse(await run('build', { reviewMotion: true }))
    const path = 'src/scripts/Door.ts'
    const aimed = 'pointerEventsSystem.onPointerDown({ entity: door, opts: { button: InputAction.IA_PRIMARY } }, open)'
    files.set(path, encoder.encode(aimed))
    files.set('src/scripts/runtime/prompts.ts', encoder.encode('addInteractions(() => [])'))
    expect((await build()).avatarMotion.aimedActions).toEqual([path])
    files.set(path, encoder.encode(aimed + '\naddInteractions(() => [nearby])'))
    expect((await build()).avatarMotion.aimedActions).toEqual([])
    files.set(path, encoder.encode(aimed.replace('IA_PRIMARY', 'IA_POINTER')))
    expect((await build()).avatarMotion.aimedActions).toEqual([])
  })

  it('flags a hidden avatar or unwired riding clip even when a model is animated', async () => {
    const { run, files, encoder } = setup()
    const path = 'animations/balance-emote_emote.glb'
    const file = 'src/scripts/Balance.ts'
    const review = async () => JSON.parse(await run('build', {
      reviewMotion: true, plannedAvatarClips: [{ path, playback: 'movement' }]
    })).avatarMotion.issues
    files.set(file, encoder.encode('hide(AvatarModifierType.AMT_HIDE_AVATARS); Animator.create(body, {})'))
    const ordinary = JSON.parse(await run('build', { reviewMotion: true, plannedActions: [{ id: 'ride' }] }))
    expect(ordinary.avatarMotion.issues).toEqual([expect.stringContaining('AMT_HIDE_AVATARS')])
    expect(await review()).toEqual([expect.stringContaining('Missing avatar file'), expect.stringContaining('movement'), expect.stringContaining('AMT_HIDE_AVATARS')])
    files.set(path, new Uint8Array())
    files.set(file, encoder.encode('// "' + path + '"\nAvatarMovement.createOrReplace(engine.PlayerEntity, {animation:{src}})'))
    expect(await review()).toEqual([expect.stringContaining('No script reference')])
    files.set(file, encoder.encode('AvatarMovement.createOrReplace(engine.PlayerEntity, {animation:{src:"' + path + '"}})'))
    expect(await review()).toEqual([])
  })

  it('distinguishes movement clips from actions requiring emote permission', async () => {
    const { run, files, encoder } = setup()
    files.set('scene.json', encoder.encode('{}'))
    const ride = 'AvatarMovement.createOrReplace(engine.PlayerEntity, { animation: {src:path} })'
    files.set('src/scripts/Ride.ts', encoder.encode(ride))
    const review = async () => JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.review
    expect(await review()).toContain('AvatarMovement')
    files.set('src/scripts/Ride.ts', encoder.encode(ride + '\ntriggerSceneEmote({src:path})'))
    expect(await review()).toContain('ALLOW_TO_TRIGGER_AVATAR_EMOTE')
  })

  it('reports missing body motion even when the prop moves and the runtime contains unused animation helpers', async () => {
    const { run, files, encoder } = setup()
    files.set('scene.json', encoder.encode('{}'))
    files.set('src/scripts/Workshop.ts', encoder.encode('Transform.getMutable(tool).rotation = rotation'))
    files.set('src/scripts/runtime/carry.ts', encoder.encode('triggerSceneEmote({ src, loop: true })'))
    expect(JSON.parse(await run('build'))).not.toHaveProperty('avatarMotion')
    const build = async () => JSON.parse(await run('build', { reviewMotion: true }))
    expect(await build()).toMatchObject({ ok: true, avatarMotion: { permission: false, directPlayback: false, bundled: 0 } })
    files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
    files.set('custom/part/emotes/Task_emote.glb', new Uint8Array())
    files.set('src/scripts/Workshop.ts', encoder.encode('on ? triggerSceneEmote({ src, loop: true }) : stopEmote({})'))
    expect(await build()).toMatchObject({ avatarMotion: { permission: true, directPlayback: true, stop: true, bundled: 1 } })
  })

  it.each(['hudLayout', 'hudLayout.ts', 'hudLayout.tsx'])('resolves the touch API from %s', async (name) => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/runtime/' + name
    expect(JSON.parse(await run('read_file', { path, query: 'declareTouchButtons' })).total).toBeGreaterThan(0)
    files.set('src/scripts/runtime/hudLayout.tsx', encoder.encode('local HUD'))
    expect(JSON.parse(await run('read_file', { path })).content).toBe('local HUD')
  })

  it('exposes round transactions to writers before any script or prefab is placed', async () => {
    const { run, files } = setup()
    const path = 'src/scripts/runtime/pure/roundTrade.ts'
    const { content } = JSON.parse(await run('read_file', { path }))
    for (const name of ['gather', 'sell', 'buyLevel']) expect(content).toContain('export function ' + name)
    expect(files.has(path)).toBe(false)
  })

  it('can study a runtime API before importing it without materializing or editing the module', async () => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/runtime/game.ts'
    const result = JSON.parse(await run('read_file', { path, query: 'positionOf' }))
    expect(result.total).toBeGreaterThan(0)
    expect(files.has(path)).toBe(false)
    expect(JSON.parse(await run('list_files', { match: 'runtime' }))).toEqual([])
    await expect(run('write_file', { path, content: 'replace', revision: result.revision })).rejects.toThrow('source files')
    files.set(path, encoder.encode('local copy'))
    expect(JSON.parse(await run('read_file', { path })).content).toBe('local copy')
    expect(JSON.parse(await run('read_file', { path: 'src/scripts/runtime/nonexistent.ts' })).content).toBeNull()
  })

  it('lets a later turn of the same conversation write a file an earlier one read', async () => {
    const files = new Map<string, Uint8Array>([['src/scripts/Door.ts', new TextEncoder().encode('original')]])
    const project = {
      files: () => files, scene: vi.fn(), view: vi.fn(), build: vi.fn(),
      write: async (path: string, bytes: Uint8Array, expected: Uint8Array | null) => {
        if (!sameBytes(files.get(path), expected)) throw new Error('This file changed.')
        files.set(path, bytes)
      }
    }
    const turn = (execute: ReturnType<typeof createBrowserTools>, tool: BrowserToolName, args: Record<string, unknown>) =>
      execute({ kind: 'call', turnId: 'turn', callId: crypto.randomUUID(), tool, args }, new AbortController().signal)
    const reads: FileReads = new Map()
    const { revision } = JSON.parse(await turn(createBrowserTools(project, reads), 'read_file', { path: 'src/scripts/Door.ts' }))
    await turn(createBrowserTools(project, reads), 'write_file', { path: 'src/scripts/Door.ts', revision, content: 'next turn' })
    expect(new TextDecoder().decode(files.get('src/scripts/Door.ts'))).toBe('next turn')
    // a new chat holds none of the old reads
    await expect(turn(createBrowserTools(project), 'write_file', { path: 'src/scripts/Door.ts', revision, content: 'stale' })).rejects.toThrow('Read')
  })

  it('rejects an edit when the creator changed the file after the read', async () => {
    const { run, files, encoder } = setup()
    const { revision } = JSON.parse(await run('read_file', { path: 'src/scripts/Door.ts' }))
    files.set('src/scripts/Door.ts', encoder.encode('creator edit'))
    await expect(run('write_file', { path: 'src/scripts/Door.ts', revision, content: 'assistant edit' })).rejects.toThrow('changed')
    expect(new TextDecoder().decode(files.get('src/scripts/Door.ts'))).toBe('creator edit')
    const fresh = JSON.parse(await run('read_file', { path: 'src/scripts/Door.ts' }))
    await run('write_file', { path: 'src/scripts/Door.ts', revision: fresh.revision, content: 'merged edit' })
    expect(new TextDecoder().decode(files.get('src/scripts/Door.ts'))).toBe('merged edit')
  })

  it('repairs misplaced runtime imports only in fresh top-level scripts with an unambiguous kit module', async () => {
    const { run, files, written, encoder } = setup()
    files.set('src/runtime/game.ts', encoder.encode('export const game = {}'))
    const content = [
      "import { game } from '../runtime/game'",
      "import { onStation } from '../runtime/carry'",
      "import { mountCompactHud } from '../runtime/hudKit'",
      "import { unknown } from '../runtime/unknown'",
      "const prose = \"import { onStation } from '../runtime/carry'\"",
      "// import { mountCompactHud } from '../runtime/hudKit'"
    ].join('\n')
    const path = 'src/scripts/Orders.tsx'
    const result = JSON.parse(await run('write_file', { path, revision: null, content }))
    const corrected = content.replace('../runtime/carry', './runtime/carry').replace('../runtime/hudKit', './runtime/hudKit')
    expect(written).toHaveBeenCalledWith(path, corrected)
    expect(new TextDecoder().decode(files.get(path))).toBe(corrected)
    await run('write_file', { path, revision: result.revision, content })
    expect(new TextDecoder().decode(files.get(path))).toBe(content)
  })

  it('creates files without replacing existing files and requires a read before overwriting', async () => {
    const { run } = setup()
    await expect(run('write_file', { path: 'src/scripts/Door.ts', revision: null, content: 'replacement' })).rejects.toThrow('changed')
    await expect(run('write_file', { path: 'src/scripts/Door.ts', revision: 'invented', content: '' })).rejects.toThrow('Read')
    await expect(run('write_file', { path: 'src/scripts/New.ts', revision: null, content: 'new' })).resolves.toContain('"created":true')
  })

  it('searches readable files by text or pattern, never secrets', async () => {
    const { run, files, encoder } = setup()
    files.set('src/index.ts', encoder.encode('import { engine } from "@dcl/sdk/ecs"\nexport function main() {\n  engine.addSystem(spin)\n}'))
    files.set('.env.local', encoder.encode('original secret'))
    expect(JSON.parse(await run('search_files', { query: 'ORIGINAL' }))).toEqual({ hits: ['src/scripts/Door.ts:1: original'], total: 1 })
    expect(JSON.parse(await run('search_files', { query: 'add\\w+\\(', regex: true, match: 'index' })).hits).toEqual(['src/index.ts:3: engine.addSystem(spin)'])
    await expect(run('search_files', { query: '(', regex: true })).rejects.toThrow('regular expression')
  })

  it('reads a range or the matching lines, numbered, and then edits only by exact text', async () => {
    const { run, files, encoder, written } = setup()
    files.set('src/scripts/Long.ts', encoder.encode('one\ntwo\nthree\nfour two'))
    expect(JSON.parse(await run('read_file', { path: 'src/scripts/Long.ts', offset: 2, limit: 2 }))).toMatchObject({ totalLines: 4, lines: '2| two\n3| three' })
    const partial = JSON.parse(await run('read_file', { path: 'src/scripts/Long.ts', query: 'two' }))
    expect(partial).toMatchObject({ matches: ['2| two', '4| four two'], total: 2 })
    // a whole-file write after a partial read would drop what was not seen
    await expect(run('write_file', { path: 'src/scripts/Long.ts', revision: partial.revision, content: 'x' })).rejects.toThrow('edit_file')
    await expect(run('edit_file', { path: 'src/scripts/Long.ts', old: 'two', new: '2' })).rejects.toThrow('2 times')
    await expect(run('edit_file', { path: 'src/scripts/Long.ts', old: 'five', new: '5' })).rejects.toThrow('not found')
    expect(JSON.parse(await run('edit_file', { path: 'src/scripts/Long.ts', old: 'four two', new: 'four 2' }))).toMatchObject({ replaced: 1 })
    expect(JSON.parse(await run('edit_file', { path: 'src/scripts/Long.ts', old: 'o', new: '0', all: true }))).toMatchObject({ replaced: 3 })
    expect(new TextDecoder().decode(files.get('src/scripts/Long.ts'))).toBe('0ne\ntw0\nthree\nf0ur 2')
    expect(written).toHaveBeenLastCalledWith('src/scripts/Long.ts', '0ne\ntw0\nthree\nf0ur 2')
    await expect(run('edit_file', { path: 'src/scripts/Missing.ts', old: 'a', new: 'b' })).rejects.toThrow('write_file')
    await expect(run('edit_file', { path: '.env.local', old: 'secret', new: 'x' })).rejects.toThrow()
  })

  it('lets the assistant replace a file it wrote after looking at part of it, but not once the creator changed it', async () => {
    const { files, run, encoder } = setup()
    await run('write_file', { path: 'src/scripts/Hud.tsx', revision: null, content: 'one\ntwo\nthree' })
    const looked = JSON.parse(await run('read_file', { path: 'src/scripts/Hud.tsx', query: 'two' }))
    await expect(run('write_file', { path: 'src/scripts/Hud.tsx', revision: looked.revision, content: 'one\n2\nthree' })).resolves.toContain('"created":false')

    files.set('src/scripts/Hud.tsx', encoder.encode('one\n2\nthree\nthe creator added this'))
    const again = JSON.parse(await run('read_file', { path: 'src/scripts/Hud.tsx', query: 'three' }))
    await expect(run('write_file', { path: 'src/scripts/Hud.tsx', revision: again.revision, content: 'x' })).rejects.toThrow('edit_file')
  })

  it('preserves a creator line after an assistant patch and partial reread', async () => {
    const { files, run, encoder } = setup()
    const path = 'src/scripts/Door.ts'
    await run('read_file', { path })
    files.set(path, encoder.encode('original\ncreator addition'))
    await run('edit_file', { path, old: 'original', new: 'changed' })
    const looked = JSON.parse(await run('read_file', { path, query: 'changed' }))
    await expect(run('write_file', { path, revision: looked.revision, content: 'changed again' })).rejects.toThrow('edit_file')
    expect(new TextDecoder().decode(files.get(path))).toContain('creator addition')
  })

  // a new script runs nowhere until the model attaches it: the selection is often not where it belongs
  it('leaves a newly created script unattached', async () => {
    const { run, written } = setup()
    expect(JSON.parse(await run('write_file', { path: 'src/scripts/Lamp.ts', revision: null, content: 'v1' }))).toEqual({ path: 'src/scripts/Lamp.ts', revision: expect.any(String), created: true })
    expect(written).toHaveBeenCalledWith('src/scripts/Lamp.ts', 'v1')
  })

  it('does not expose secrets, traversal, generated runtime, or direct composite writes', async () => {
    const { run } = setup()
    expect(JSON.parse(await run('list_files'))).toEqual(['src/scripts/Door.ts'])
    for (const path of ['.env', '.env.local', 'src/.env.production', '../secret.ts', '/root.ts', 'src\\secret.ts', '.auth.json']) {
      await expect(run('read_file', { path })).rejects.toThrow('path')
    }
    for (const path of ['main.composite', 'assets/scene/main.composite', 'src/scripts/runtime/game.ts']) {
      await expect(run('write_file', { path, revision: null, content: '' })).rejects.toThrow()
    }
  })

  it('cancels before a scene action and returns build results from the browser', async () => {
    const { run, scene } = setup()
    const controller = new AbortController()
    controller.abort()
    await expect(run('scene_request', { request: { type: 'inspect' } }, controller.signal)).rejects.toThrow()
    expect(scene).not.toHaveBeenCalled()
    expect(JSON.parse(await run('build'))).toEqual({ ok: true, diagnostics: [] })
  })

  it('takes a scene request the model sent as JSON text', async () => {
    const { run, scene } = setup()
    await run('scene_request', { request: '{"type":"inspect"}' })
    expect(scene).toHaveBeenCalledWith({ type: 'inspect' }, expect.anything())
  })

  it('lists one kind of file, narrowed by a match, and never secrets or dependencies', async () => {
    const { run, files, encoder } = setup()
    for (const path of ['models/tower.glb', 'models/gate.glb', 'assets/images/brick.png', 'assets/data/manifest.json', 'node_modules/x/m.glb']) {
      files.set(path, encoder.encode('x'))
    }
    expect(JSON.parse(await run('list_files', { kind: 'models' }))).toEqual(['models/gate.glb', 'models/tower.glb'])
    expect(JSON.parse(await run('list_files', { kind: 'models', match: 'TOW' }))).toEqual(['models/tower.glb'])
    expect(JSON.parse(await run('list_files', { kind: 'data' }))).toEqual(['assets/data/manifest.json'])
    expect(JSON.parse(await run('list_files'))).toEqual([
      'assets/data/manifest.json', 'assets/images/brick.png', 'models/gate.glb', 'models/tower.glb', 'src/scripts/Door.ts'
    ])
  })

  it('answers a view with the picture, framed on the named entity', async () => {
    const { run, view } = setup()
    expect(JSON.parse(await run('view', { entity: 'Door' }))).toEqual({ mimeType: 'image/jpeg', image: 'AAAA', width: 2, height: 1, framed: 'Door' })
    expect(JSON.parse(await run('view', { entity: '  ', from: { x: 8, y: 20, z: 8 }, lookAt: { x: 8, y: 'up', z: 8 } }))).toMatchObject({ framed: null })
    expect(view).toHaveBeenLastCalledWith({ entity: null, from: { x: 8, y: 20, z: 8 }, lookAt: null }, expect.any(AbortSignal))
  })

  it('routes mobile pictures explicitly and rejects unknown capture targets', async () => {
    const { run, view } = setup()
    await run('view', { target: 'mobile' })
    expect(view).toHaveBeenCalledWith({ target: 'mobile', entity: null, from: null, lookAt: null }, expect.any(AbortSignal))
    await run('view', { target: 'mobile', openIfClosed: true })
    expect(view).toHaveBeenLastCalledWith({ target: 'mobile', openIfClosed: true, entity: null, from: null, lookAt: null }, expect.any(AbortSignal))
    await expect(run('view', { target: 'unknown' })).rejects.toThrow('target')
    expect(view).toHaveBeenCalledTimes(2)
  })
})
