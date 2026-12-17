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
  it('flags an ignored position and look broadcast but accepts named or dynamic listeners', async () => {
    const { run, files, encoder } = setup()
    const header = "import { game } from './runtime/game'\n"
    files.set('src/scripts/Server.ts', encoder.encode(header + "game.broadcast('hit', { pos, look: target }, player)"))
    const review = async (source: string) => {
      files.set('src/scripts/Client.ts', encoder.encode(header + source))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    expect(await review("game.onBroadcast('win', celebrate)")).toEqual([expect.stringMatching(/Server.ts:2.*hit.*publishTransfer/)])
    expect(await review("game.onBroadcast('hit', move)")).toBeUndefined()
    expect(await review('game.onBroadcast(eventName, move)')).toBeUndefined()
  })

  it('flags incompatible rescue event coordinates across generated modules', async () => {
    const { run, files, encoder } = setup()
    const header = "import { game as g } from './runtime/game'\n"
    const send = (payload: string) => files.set('src/scripts/RiverServer.ts', encoder.encode(header +
      "g.broadcast('rescue', " + payload + ", player)"))
    const check = async (fields: string) => {
      files.set('src/scripts/RiverClient.ts', encoder.encode(header +
        "g.onBroadcast<unknown>('rescue', data => { if (valid(data)) { " + fields + " } })"))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    send('{ x: p.x, y: p.y, z: p.z, reason }')
    const receiver = 'if (isVec(data.to)) move(data.to); else if (isVec(data.position)) move(data.position)'
    expect(await check(receiver)).toEqual([expect.stringMatching(/RiverClient.ts:2.*rescue.*RiverServer.ts:2/)])
    expect(await check('move({x:data.x,y:data.y,z:data.z})')).toBeUndefined()
    expect(await check('if (isVec(data)) move(data); else if (data.to) move(data.to)')).toBeUndefined()
    send('{ to: p, reason }')
    expect(await check(receiver)).toBeUndefined()
    send('{ ...payload, reason }')
    expect(await check(receiver)).toBeUndefined()
  })

  it('spots a sweep checked on only one axis without warning on client motion alone', async () => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/Weather.ts'
    const header = "import { sweepAt as wall } from './runtime/pure/sweep'\nimport { game as round } from './runtime/game'\n"
    const check = async (code: string) => {
      files.set(path, encoder.encode(header + code))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    const sample = 'const s = active ? wall(storm, now) : null\n'
    const player = 'const p = round.positionOf(id)\n'
    expect(await check(sample + player + 'if (s && p.z < s.position.z + 2) catchRunner(id) // s.hits(p)'))
      .toEqual([expect.stringContaining(path + ':3')])
    expect(await check(sample + player + 'if (s?.hits(p)) catchRunner(id)')).toBeUndefined()
    expect(await check(sample + 'if (s) draw(s.position)')).toBeUndefined()
    expect(await check(player + 'if (p) draw(p)')).toBeUndefined()
  })

  it('spots a timed trap sampled alongside player positions without checking its contact', async () => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/Hazards.ts'
    const review = async (body: string) => {
      files.set(path, encoder.encode("import { trapAt as pose } from './runtime/pure/trap'\nimport { game } from './runtime/game'\n" + body))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    const sample = 'const weight = pose(spec, now)\n'
    const player = 'const feet = game.positionOf(id)\n'
    expect(await review(sample + player + 'if (near(feet, spec.origin)) hurt(id) // weight.hits(feet)'))
      .toEqual([expect.stringContaining(path + ':3')])
    expect(await review(sample + player + 'if (weight?.hits(feet)) hurt(id)')).toBeUndefined()
    expect(await review("import { trapContacts as collisions } from './runtime/pure/trap'\n" +
      sample + player + 'for (const hit of collisions(traps, now, players, position)) hurt(hit.player)')).toBeUndefined()
    expect(await review(sample + 'draw(weight)')).toBeUndefined()
  })

  it('reports bypassed entry and payout predicates in a round without matching comments or unrelated files', async () => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/RaceServer.ts'
    const review = async (source: string) => {
      files.set(path, encoder.encode(source))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    const header = "import { arenaRound as begin } from './runtime/pure/arenaRound'\n"
    const payout = 'winners = winners.filter(p => eligible.has(p) || true)'
    expect(await review(header + 'begin(ids, get, pos => pos.z > 4 || true)\n' + payout))
      .toEqual([expect.stringContaining(path + ':2'), expect.stringContaining(path + ':3')])
    expect(await review(payout)).toBeUndefined()
    expect(await review(header + 'begin(ids, get, start, p => track(p) || exit(p)) // ' + payout)).toBeUndefined()
    expect(await review(header + 'const example = "' + payout + '"')).toBeUndefined()
  })

  it('flags a panel ID passed as the slot of a kit HUD without guessing dynamic slots', async () => {
    const { run, files, encoder } = setup()
    const path = 'src/scripts/Map.tsx'
    const warnings = async (source: string) => {
      files.set(path, encoder.encode(source))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.hudWarnings
    }
    const header = "import { addHudItem as show } from './runtime/hudLayout'\n"
    expect(await warnings(header + "show('map-hud', () => <Map />)")).toEqual([expect.stringContaining(path + ':2')])
    expect(await warnings(header + "show('left', draw); show(slot, draw); // show('unknown',draw)")).toBeUndefined()
    expect(await warnings("import { addHudItem } from './custom'\naddHudItem('panel', render)")).toBeUndefined()
  })
  it('detects a modal that hides its own preview without flagging nested helpers or regular panels', async () => {
    const { run, files, encoder } = setup()
    const warnings = async (body: string) => {
      files.set('src/scripts/Results.tsx', encoder.encode("import { addHudItem as show } from './runtime/hudLayout'\n" + body))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.hudWarnings
    }
    expect(await warnings("show('modal', () => { if (!run || run.songs.length < 5) return null; return <Result /> })"))
      .toEqual([expect.stringContaining('open:')])
    expect(await warnings("show('modal', () => (won ? <Result /> : null))")).toEqual([expect.stringContaining('modal')])
    expect(await warnings("show('top', () => won ? <Result /> : null)")).toBeUndefined()
    expect(await warnings("show('modal', () => { const find = () => { return null }; return <Result /> }, {open: () => won})")).toBeUndefined()
  })
  it('reviews billboarded feedback while leaving ordinary scene signs alone', async () => {
    const { run, files, encoder } = setup()
    const warnings = async (body: string) => {
      const source = "import { TextShape as Text, Billboard } from '@dcl/sdk/ecs'\n" + body
      files.set('src/scripts/Client.ts', encoder.encode(source))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.scriptWarnings
    }
    expect(await warnings("Billboard.create(note, {}); Text.getMutable(note).text = feedback"))
      .toEqual([expect.stringContaining('native pointer')])
    expect(await warnings("Billboard.create(note, {}); Text.getMutable(board).text = time")).toBeUndefined()
    expect(await warnings("Text.create(sign, { text: 'West' }); Billboard.create(sign, {})")).toBeUndefined()
  })
  it('flags decorative font symbols in kit HUDs and preserves localized text and comments', async () => {
    const { run, files, encoder } = setup()
    const warnings = async (body: string) => {
      const source = "import { addHudItem } from './runtime/hudLayout'\n" + body
      files.set('src/scripts/Map.tsx', encoder.encode(source))
      return JSON.parse(await run('build', { reviewMotion: true })).avatarMotion.hudWarnings
    }
    expect(await warnings("const route = { icon: '☾' }; addHudItem('top', render)")).toEqual([expect.stringContaining('empty boxes')])
    expect(await warnings("const name = '月 · Árbol'; addHudItem('top', render) // ☾")).toBeUndefined()
    expect(await warnings("const icon = '❦'; addHudItem('missing', render)")).toEqual([expect.stringContaining('unknown slot')])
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

  it('supplies the JSX factory for a new HUD even when only a later phase renders JSX', async () => {
    const { run, files, written } = setup()
    const path = 'src/scripts/Score.tsx'
    const content = "import { HudChip } from '../runtime/hudKit'\nexport const score = (show: boolean) => show ? <HudChip value='1' /> : null"
    const result = JSON.parse(await run('write_file', { path, revision: null, content }))
    const expected = "import ReactEcs from '@dcl/sdk/react-ecs'\n" + content.replace('../runtime/', './runtime/')
    expect(written).toHaveBeenCalledWith(path, expected)
    expect(new TextDecoder().decode(files.get(path))).toBe(expected)
    await run('write_file', { path, revision: result.revision, content })
    expect(new TextDecoder().decode(files.get(path))).toBe(content)
  })

  it.each([
    "import ReactEcs from '@dcl/sdk/react-ecs'\nconst view = <Menu />",
    "const ReactEcs = myFactory\nconst view = <Card />",
    "const msg = '<Card />' // <Card />",
    "/** @jsx custom.render */\nconst view = <Menu />"
  ])('leaves TSX with an explicit factory or no JSX alone: %s', async content => {
    const { run, written } = setup()
    const path = 'src/scripts/Score.tsx'
    await run('write_file', { path, revision: null, content })
    expect(written).toHaveBeenCalledWith(path, content)
  })

  it('respects an alternative project JSX factory when creating scripts', async () => {
    const { run, written, files, encoder } = setup()
    files.set('tsconfig.json', encoder.encode('{"compilerOptions":{"jsxFactory":"h"}}'))
    const path = 'src/scripts/Other.tsx'
    const content = 'const menu = <Menu />'
    await run('write_file', { path, revision: null, content })
    expect(written).toHaveBeenCalledWith(path, content)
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
