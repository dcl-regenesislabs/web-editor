import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { avatarTemplate } from '@ui/avatar-animations/bake'
import { sampleAvatar } from '@ui/three/avatar-motion'
import { actionChecks } from './action-checks'
import { reviewScripts } from './motion-evidence'

function motionEvidence(files: ReadonlyMap<string, Uint8Array>, plannedActions?: unknown, plannedAvatarClips?: unknown, modelBuilds?: unknown) {
  return reviewScripts(files, { reviewMotion: true, plannedActions, plannedAvatarClips, modelBuilds }).avatarMotion!
}

it('flags stationary input that still lets the player jog through a throw', () => {
  const check = (options: string) => motionEvidence(new Map([['src/scripts/Delivery.ts', new TextEncoder().encode(
    "InputModifier.createOrReplace(engine.PlayerEntity,{mode:{$case:'standard',standard:{" + options + "}}})"
  )]])).issues
  const partial = 'disableWalk:true,disableRun:true'
  expect(check(partial)).toEqual([expect.stringContaining('disableJog')])
  expect(check(partial + ',disableJog:true')).toEqual([])
  expect(check(partial + ',disableAll:true')).toEqual([])
  expect(check('...limits,' + partial)).toEqual([])
})

function scene(...scripts: Array<Record<string, unknown>>) {
  const data = Object.fromEntries(
    scripts.map(({ kind = 'task-point', ...values }, i) => {
      const params = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]))
      const row = { path: 'custom/part/scripts/' + kind + '.ts', layout: JSON.stringify({ params }) }
      return [512 + i, { json: { value: [row] } }]
    })
  )
  const names = Object.fromEntries(scripts.map((spec, i) => [512 + i, { json: { value: spec.name ?? 'Point ' + i } }]))
  const doc = {
    components: [
      { name: 'asset-packs::Script', data },
      { name: 'core-schema::Name', data: names }
    ]
  }
  return new Map<string, Uint8Array>([['assets/scene/main.composite', new TextEncoder().encode(JSON.stringify(doc))]])
}

it('checks each held action against the configured clip, permission and actual tracks', () => {
  const held = { kind: 'work-station', mode: 'hold to work' }
  const files = scene({ ...held, workAnimation: 'chop' }, { ...held, mode: 'timed' })
  const clip = 'custom/part/emotes/Chop_emote.glb'
  expect(actionChecks(files, false)).toMatchObject({ held: 1, issueCount: 2 })
  files.set(clip, new Uint8Array(100))
  expect(actionChecks(files, true)).toMatchObject({ issueCount: 1 })
  files.set(clip, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  expect(actionChecks(files, true)).toMatchObject({ held: 1, issueCount: 0 })
  const oriented = scene({ ...held, workAnimation: 'chop', faceWork: true })
  oriented.set(clip, files.get(clip)!)
  const permissions = ['ALLOW_TO_TRIGGER_AVATAR_EMOTE']
  const declare = () => oriented.set('scene.json', new TextEncoder().encode(JSON.stringify({ requiredPermissions: permissions })))
  expect(motionEvidence(declare()).actions.issues).toEqual([expect.stringContaining('ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE')])
  permissions.push('ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE')
  expect(motionEvidence(declare()).actions.issueCount).toBe(0)
  const disabled = scene(held)
  disabled.set(clip, files.get(clip)!)
  expect(actionChecks(disabled, true).issues?.[0]).toContain('no station motion')
})

it('finds unseeded cycles, insufficient one-time rewards and mismatched owners regardless of placement order', () => {
  const a = { requires: 'Ink', cost: 2, gives: 'Map' }
  const b = { requires: 'MAP', gives: 'Ink' }
  const seed = { gives: 'ink' }
  const check = (...rows: Array<Record<string, unknown>>) => actionChecks(scene(a, b, ...rows), null).issueCount
  expect(check()).toBe(2)
  expect(check(seed)).toBe(2)
  expect(check(seed, { ...seed, shared: true })).toBe(2)
  expect(check(seed, seed)).toBe(0)
  expect(check({ ...seed, once: false })).toBe(0)
  expect(check({ ...seed, amount: 2 })).toBe(0)
  expect(check({ ...seed, amount: 0 })).toBe(3)
})

it('distinguishes mandatory spending from alternative routes and reusable unlocks', () => {
  const seed = { gives: 'key' }
  const exchange = { requires: 'key', spend: true, gives: 'stamp', once: false }
  const finish = { requires: 'stamp', cost: 2 }
  const check = (...tasks: Record<string, unknown>[]) => actionChecks(scene(...tasks), null)
  expect(check(seed, exchange, finish).issues).toEqual([expect.stringContaining('#514')])
  expect(check(seed, seed, exchange, finish).issueCount).toBe(0)
  expect(check(seed, { ...exchange, spend: false }, finish).issueCount).toBe(0)
  expect(check(seed, exchange, { ...exchange, gives: 'ticket' }).issueCount).toBe(0)
})

it('rejects prerequisites across scopes, loops and rewards from incompatible choices', () => {
  const check = (...points: Record<string, unknown>[]) => actionChecks(scene(...points), null)
  const start = { name: 'Harbour', once: false }
  const left = { name: 'Sail', after: ' harbour ', choice: 'Travel', gives: 'Pass' }
  const right = { name: 'Fly', after: 'Harbour', choice: 'travel', gives: 'Pass' }
  const goal = { name: 'Enter', requires: 'Pass' }
  expect(check(goal, left, right, start).issueCount).toBe(0)
  expect(check(start, left, right, { ...goal, cost: 2 }).issues).toEqual([expect.stringContaining('#515')])
  expect(check(start, left, { ...right, choice: '' }, { ...goal, cost: 2 }).issueCount).toBe(0)
  expect(check(start, { ...left, shared: true }).issues?.[0]).toContain('same scope')
  expect(check({ ...start, after: 'Sail' }, left).issueCount).toBe(2)
  expect(check(start, { ...start, name: ' harbour ' }).issues?.[0]).toContain('duplicate')
})

it('finds a stranded choice even when every point is reachable somewhere', () => {
  const north = { name: 'North', choice: 'direction', gives: 'Key' }
  const south = { name: 'South', choice: 'direction', gives: 'Lens' }
  const exit = { name: 'Escape', requires: 'Key', finish: true }
  const teamWin = { name: 'Team goal', shared: true, finish: true }
  const check = (...rows: Record<string, unknown>[]) => actionChecks(scene(north, south, teamWin, ...rows), null)
  expect(check().issueCount).toBe(0)
  expect(check(exit).issues).toEqual([expect.stringContaining('#513 cannot lead to a finish')])
  expect(check(exit, { name: 'Signal', after: 'South', finish: true }).issueCount).toBe(0)
  expect(check(exit, { name: 'Trade', requires: 'Lens', gives: 'Key' }).issueCount).toBe(0)
})

it('reports the sequence of individually viable decisions that jointly strand the player', () => {
  const check = (...extra: Record<string, unknown>[]) =>
    actionChecks(
      scene(
        { choice: 'crew', gives: 'Sail' },
        { choice: 'crew', gives: 'Engine' },
        { choice: 'power', gives: 'Wind' },
        { choice: 'power', gives: 'Fuel' },
        { finish: true, after: 'Point 0', requires: 'Wind' },
        { finish: true, after: 'Point 1', requires: 'Fuel' },
        ...extra
      ),
      null
    ).issues
  expect(check()).toEqual([expect.stringContaining('#512 → #515')])
  expect(check({ requires: 'Wind', gives: 'Fuel' }, { requires: 'Fuel', gives: 'Wind' })).toEqual([])
})

it('finds an optional purchase that consumes the only fare and accepts a renewable source', () => {
  const check = (once: boolean) =>
    actionChecks(
      scene({ gives: 'Ticket', once }, { requires: 'Ticket', spend: true }, { finish: true, requires: 'Ticket' }),
      null
    ).issues
  expect(check(true)).toEqual([expect.stringContaining('#512 → #513')])
  expect(check(false)).toEqual([])
})

it('separates replay unlocks from post-victory spending', () => {
  const win = { name: 'Begin', finish: true, requires: 'Token' }
  const spend = { requires: 'Token', spend: true }
  const check = (...points: Record<string, unknown>[]) =>
    actionChecks(scene({ gives: 'Token' }, ...points), null).issues
  expect(check(win, { ...spend, after: 'Begin' })).toEqual([])
  expect(check({ ...win, replayVerb: 'Retry' }, { ...spend, afterWin: 'Begin' })).toEqual([
    expect.stringContaining('#512 → #513 → replay → #512 → #514')
  ])
})

it('models the first accessible win and starts each new run with empty pockets', () => {
  const finish = { name: 'Summit', finish: true, replayVerb: 'Go again', gives: 'Ice' }
  const detour = { name: 'Cave', afterWin: ' summit ', gives: 'Gem' }
  const check = (...rows: Record<string, unknown>[]) => actionChecks(scene(...rows), null).issues
  expect(check(detour, finish, { requires: 'Gem' })).toEqual([])
  expect(check(detour, finish, { requires: 'Ice' })).toEqual([expect.stringContaining('#514')])
  expect(check(detour, { ...finish, requires: 'Gem' })).toHaveLength(2)
  expect(check(detour, { ...finish, shared: true })).toEqual([expect.stringContaining('same scope')])
  expect(check(detour, { ...finish, replayVerb: '' })).toEqual([expect.stringContaining('replayVerb')])
  expect(check({ ...finish, finish: false })).toEqual([expect.stringContaining('finish enabled')])
  expect(check({ ...finish, afterWin: 'Summit' })).toEqual([expect.stringContaining('earlier win')])
})

it('shows the writer immediate wins, later unlocks and which scopes exceed the search budget', () => {
  const points = scene(
    { name: 'Gate', finish: true, replayVerb: 'Replay' },
    { afterWin: 'Gate', gives: 'Feather' },
    { requires: 'Feather', finish: true },
    ...Array.from({ length: 17 }, () => ({ shared: true }))
  )
  expect(actionChecks(points, null)).toMatchObject({
    progress: { endings: ['#512', '#512 → replay → #513 → #514'], limited: ['team'] },
    issueCount: 0
  })
})

it('marks condensed repeatable sources in example routes', () => {
  const points = scene({ gives: 'Water', once: false }, { requires: 'Water', cost: 3, finish: true })
  expect(actionChecks(points, null)).toMatchObject({
    progress: { endings: ['#512 (repeat as needed) → #513'], limited: [] },
    issueCount: 0
  })
})

it('keeps the resource check when a growing balance exceeds the state budget', () => {
  const points = scene(
    { gives: 'Seed' },
    { requires: 'Seed', spend: true, gives: 'Seed', amount: 2, once: false },
    { requires: 'Missing', finish: true }
  )
  expect(actionChecks(points, null)).toMatchObject({
    progress: { endings: [], limited: ['player'] },
    issues: [expect.stringContaining('player/missing')]
  })
})

it.each([
  { kind: 'task-point', successClip: 'Chop_Avatar' },
  { kind: 'work-station', mode: 'timed', workClip: 'Chop_Avatar' }
])('checks $kind against the exact moving clip on its single direct child', spec => {
  const files = scene(spec)
  const path = 'assets/scene/main.composite'
  const doc = JSON.parse(new TextDecoder().decode(files.get(path)))
  const check = () => {
    files.set(path, new TextEncoder().encode(JSON.stringify(doc)))
    return actionChecks(files, null)
  }
  const data: Record<string, unknown> = { 514: { json: { src: 'models/action.glb' } } }
  doc.components.push({ name: 'core::GltfContainer', data })
  expect(check().issues?.[0]).toContain('direct GLB child')
  doc.components.push({
    name: 'core::Transform',
    data: { 514: { json: { parent: 512 } }, 515: { json: { parent: 512 } } }
  })
  expect(check().issues?.[0]).toContain('moving clip named Chop_Avatar')
  files.set('models/action.glb', readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  expect(check().issueCount).toBe(0)
  data[515] = data[514]
  expect(check().issues?.[0]).toContain('direct GLB child')
})

it('distinguishes missing equipment motion from a configured avatar emote', () => {
  const files = scene({ kind: 'work-station', mode: 'hold to work', workAnimation: 'chop' })
  files.set('custom/part/emotes/Chop_emote.glb', readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  const path = 'assets/scene/main.composite'
  const doc = JSON.parse(new TextDecoder().decode(files.get(path)))
  doc.components.push({ name: 'core::GltfContainer', data: { 513: { json: { src: 'models/gear.glb' } } } })
  doc.components.push({ name: 'core::Transform', data: { 513: { json: { parent: 512 } } } })
  files.set(path, new TextEncoder().encode(JSON.stringify(doc)))
  expect(actionChecks(files, true).issues).toEqual([expect.stringContaining('no workClip')])
})

it('reports target and actual moving clip evidence without rejecting runtime-only actors', () => {
  const actions = [
    { id: 'open', target: 'Bell', clip: 'Ring' },
    { id: 'escape', target: 'Wildlife' }
  ]
  const doc = {
    components: [
      { name: 'core-schema::Name', data: { 512: { json: { value: 'Bell' } } } },
      { name: 'core::GltfContainer', data: { 512: { json: { src: 'models/bell.glb' } } } }
    ]
  }
  const files = new Map([['assets/scene/main.composite', new TextEncoder().encode(JSON.stringify(doc))]])
  const result = motionEvidence(files, actions).actions
  expect(result.planned).toEqual([
    { action: 'open', target: 'found', clip: 'Ring', animated: false },
    { action: 'escape', target: 'unconfirmed' }
  ])
  expect(result.issues).toEqual([expect.stringContaining('Ring')])
})

it('blocks missing or swapped work motions on the named station and resource node', () => {
  const files = scene(
    { kind: 'work-station', name: 'Prep', mode: 'hold to work', workAnimation: 'stir' },
    { kind: 'resource-node', name: 'Vein' }
  )
  files.set('scene.json', new TextEncoder().encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  files.set('custom/part/emotes/Stir_emote.glb', readFileSync(new URL('../../../kit/animations/Stir_emote.glb', import.meta.url)))
  const planned = [{ id: 'cut', target: 'Prep', avatar: 'chop' }, { id: 'dig', target: 'Vein', avatar: 'mine' }]
  expect(motionEvidence(files, planned).blockers).toEqual([expect.stringContaining('cut'), expect.stringContaining('dig')])
  files.set('custom/part/emotes/Mine_emote.glb', readFileSync(new URL('../../../kit/prefabs/resource-node/emotes/Mine_emote.glb', import.meta.url)))
  const stir = { ...planned[0], avatar: 'stir' }
  expect(motionEvidence(files, [stir, planned[1]]).blockers).toEqual([])
  expect(motionEvidence(files, [{ ...stir, clip: 'Mix' }]).blockers).toEqual([expect.stringContaining('workClip Mix')])
})

it('requires a real moving clip and matching action, loop, mask and cleanup calls, ignoring comments and unrelated references', () => {
  const path = 'animations/Chop_emote.glb'
  const files = scene()
  const encoder = new TextEncoder()
  const build = () => motionEvidence(files, [{ id: 'prep', avatar: 'clip' }], [{ action: 'prep', path, playback: 'emote', loop: true, upperBody: true }])
  const script = (id: string, upper: boolean) => files.set('src/scripts/Work.ts', encoder.encode(
    "import { playAction, stopAction } from './runtime/avatarAction'\n" +
    "const spare = '" + path + "' // playAction('prep','" + path + "',true,true)\n" +
    "playAction('" + id + "','" + path + "',true," + upper + "); stopAction('" + id + "')"))
  script('other', true)
  files.set(path, new Uint8Array(4))
  expect(build().blockers).toEqual([expect.stringContaining('cannot read'), expect.stringContaining('playAction'),
    expect.stringContaining('stopAction'), expect.stringContaining('ALLOW_TO_TRIGGER_AVATAR_EMOTE')])
  files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  files.set(path, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  script('prep', false)
  expect(build().blockers).toEqual([expect.stringContaining('playAction')])
  script('prep', true)
  expect(build()).toMatchObject({ blockers: [], issues: [], stop: true, directPlayback: true })
})

it('traces movement clips to the player and checks release even in a separate cleanup function', () => {
  const files = scene()
  const path = 'animations/Chop_emote.glb'
  files.set(path, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  const encoder = new TextEncoder()
  const start = 'AvatarMovement.createOrReplace(engine.PlayerEntity, { animation: { src } })'
  const end = 'AvatarMovement.deleteFrom(engine.PlayerEntity)'
  const check = (code: string, cleanup = end, mode?: 'control' | 'cycle') => {
    files.set('src/scripts/Ride.ts', encoder.encode(`const src = '${path}'\n${code}`))
    files.set('src/scripts/Reset.ts', encoder.encode('export function reset() { ' + cleanup + '\n}'))
    const motion = { action: 'ride', path, playback: 'movement', control: mode === 'control', cycle: mode === 'cycle' }
    return motionEvidence(files, [{ id: 'ride', avatar: 'clip' }], [motion]).blockers
  }
  expect(check('// ' + start)).toEqual([expect.stringContaining('AvatarMovement')])
  expect(check(start.replace('engine.PlayerEntity', 'npc'))).toHaveLength(1)
  expect(check(start.replace('src }', 'src: "other.glb" }'))).toHaveLength(1)
  expect(check(start, '// ' + end)).toEqual([expect.stringContaining('deleteFrom')])
  expect(check(start, 'AvatarMovement.deleteFrom(npc)')).toHaveLength(1)
  expect(check(start)).toEqual([])
  for (const mode of ['control', 'cycle'] as const) {
    expect(check(start, end, mode)).toEqual([expect.stringContaining('playbackTime')])
    expect(check(start.replace('src }', 'src, playbackTime: 0 }'), end, mode)).toHaveLength(1)
    expect(check(start.replace('{ src }', 'turn ? { src } : { src: "other.glb", playbackTime: f.playbackTime }'), end, mode)).toHaveLength(1)
    expect(check(start.replace('src }', 'src, playbackTime: f.playbackTime }'), end, mode)).toEqual([])
  }
  const hide = 'AvatarModifierArea.create(zone, {modifiers: [AvatarModifierType.AMT_HIDE_AVATARS]})'
  expect(check(start + '\n' + hide)).toEqual([expect.stringContaining('AMT_HIDE_AVATARS')])
  expect(check(start + '\n' + hide.replace('modifiers:', 'excludeIds: [playerId], modifiers:'))).toEqual([])
  expect(check(start + '\n// ' + hide)).toEqual([])
  expect(check('const player = engine.PlayerEntity; AvatarMovement.getMutable(player).animation = { src }')).toEqual([])
  const table = 'const clips = { air: src, idle: "other.glb" } as const\n'
  expect(check(table + start.replace('{ src }', '{ src: clips.air }'))).toEqual([])
  expect(check(table + start.replace('{ src }', '{ src: clips.idle }'))).toHaveLength(1)
  expect(check(table + start.replace('{ src }', '{ src: clips["air"] }'))).toEqual([])
  const keyed = (expression: string) => check(table + 'const pose: keyof typeof clips = ' + expression + '\n' +
    start.replace('{ src }', '{ src: clips[pose] }'))
  expect(keyed('jump ? "air" : "idle"')).toEqual([])
  expect(keyed('"idle"')).toHaveLength(1)
  expect(keyed('currentAction()')).toHaveLength(1)
  expect(keyed('currentAction()\nfunction currentAction() { if (jump) return "air"; return "idle" }')).toEqual([])
  expect(keyed('currentAction()\nfunction currentAction() { function unused() { return "air" } return "idle" }')).toHaveLength(1)
  const phase = (active: string) => check(table + `
    class Pilot {
      phase: 'air' | 'idle' | 'done'
      tick() {
        const key = this.phase === '${active}' ? this.phase : 'idle'
        ${start.replace('{ src }', '{ src: clips[key] }')}
      }
    }`)
  expect(phase('air')).toEqual([])
  expect(phase('idle')).toHaveLength(1)
  expect(keyed('state.phase\ndeclare const state: { phase: "air" | "idle" }')).toHaveLength(1)
  const spread = (pose: string, override = '') => check(`
    const clips = { air: { src, loop: true }, idle: { src: 'other.glb' } }
    function play(clip: keyof typeof clips) {
      ${start.replace('{ src }', `{ ...clips[clip], speed: 1 ${override} }`)}
    }
    play(${pose})`)
  expect(spread('jump ? "air" : "idle"')).toEqual([])
  expect(spread('"idle"')).toHaveLength(1)
  expect(spread('"air"', ', src: "other.glb"')).toHaveLength(1)
  expect(check('const choose = () => src\n' + start.replace('{ src }', '{ src: choose() }'))).toEqual([])
  expect(check(`
    class Rider {
      drive(src: string) { ${start} }
      tick(air: boolean) {
        let pose = 'other.glb'
        if (air) pose = src
        this.drive(pose)
      }
    }`)).toEqual([])
  expect(check('function ride() { const src = "other.glb"; ' + start + ' }')).toHaveLength(1)
})

it('resolves nested namespace imports of the shared action helper only', () => {
  const files = scene()
  const path = 'animations/Chop_emote.glb'
  files.set(path, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  const encoder = new TextEncoder()
  files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  const check = (from: string) => {
    files.set('src/scripts/game/Work.ts', encoder.encode(`
      import * as motion from '${from}'
      motion.playAction('cut', '${path}', true)
      motion.stopAction('cut')`))
    return motionEvidence(files, [{ id: 'cut', avatar: 'clip' }], [{ action: 'cut', path, playback: 'emote', loop: true }]).blockers
  }
  expect(check('../runtime/avatarAction')).toEqual([])
  expect(check('./runtime/avatarAction')).toHaveLength(2)
})

it('finds clip references after interpolated strings in the action controller', () => {
  const files = scene()
  const path = 'animations/Chop_emote.glb'
  const encoder = new TextEncoder()
  files.set(path, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  files.set('src/scripts/Work.ts', encoder.encode([
    "import { playAction, stopAction } from './runtime/avatarAction'",
    'const label = (n: number) => `Combo ${n}`',
    `playAction('chop', '${path}', false, false)`,
    "stopAction('chop')"
  ].join('\n')))
  const result = motionEvidence(files, [{ id: 'chop', avatar: 'clip' }], [{ action: 'chop', path, playback: 'emote', loop: false }])
  expect(result).toMatchObject({ blockers: [], issues: [] })
})

it('accepts a new wrist-targeted gesture baked on the real avatar rig', () => {
  const rig = avatarTemplate(readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  const code = `
    plant()
    pose(0, { RightReach: { at: [-.2, 1.25, .23] } })
    pose(.4, { RightReach: { at: [-.2, 1.35, .4] } })
    pose(.8, { RightReach: { at: [-.2, 1.25, .23] } })
  `
  const clip = rig.exportClip('press', sampleAvatar(code, rig.nodes).samples, false)
  const path = 'animations/press_emote.glb'
  const files = scene()
  files.set(path, clip.bytes)
  const encoder = new TextEncoder()
  files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  files.set('src/scripts/Press.ts', encoder.encode(`
    import { playAction as start, stopAction } from './runtime/avatarAction'
    export function press() { start('press', '${path}', false, false) }
    export function release() { stopAction('press') }
  `))
  expect(motionEvidence(files, [{ id: 'press', avatar: 'clip' }],
    [{ action: 'press', path, playback: 'emote', loop: false }]).blockers).toEqual([])
})

it('keeps avatar checks active while the matching station model is still building', () => {
  const files = scene({ kind: 'work-station', name: 'Board', mode: 'hold to work', workAnimation: 'chop', workClip: 'Slice' })
  files.set('scene.json', new TextEncoder().encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  const planned = [{ id: 'cut', target: 'Board', avatar: 'chop', clip: 'Slice' }]
  const check = (building: string[]) => motionEvidence(files, planned, undefined, { building })
  expect(check(['Board']).blockers).toEqual([expect.stringContaining('chop avatar motion')])
  files.set('custom/part/emotes/Chop_emote.glb', readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  expect(check(['Board'])).toMatchObject({ blockers: [], actions: { issueCount: 0, planned: [{ animated: 'pending' }] } })
  expect(check([]).blockers).toEqual([expect.stringContaining('workClip Slice')])
})

it('reports a planned clip as pending while its model, or the model on its child, is still building', () => {
  const composite = {
    version: 1, components: [
      { name: 'core-schema::Name', data: { 512: { json: { value: 'Mill' } }, 513: { json: { value: 'Mill visual' } } } },
      { name: 'core::Transform', data: { 512: { json: { parent: 0 } }, 513: { json: { parent: 512 } } } }
    ]
  }
  const files = new Map([['assets/scene/main.composite', new TextEncoder().encode(JSON.stringify(composite))]])
  const check = (building: string[]) =>
    actionChecks(files, null, false, [{ id: 'grind', target: 'Mill', clip: 'Turn' }], { started: true, building })
  for (const name of ['Mill', 'mill visual', '513']) {
    expect(check([name])).toMatchObject({ issueCount: 0, planned: [{ action: 'grind', animated: 'pending' }] })
  }
  for (const building of [[], ['Stove']]) {
    expect(check(building)).toMatchObject({ issues: [expect.stringContaining('needs the moving clip Turn')], planned: [{ animated: false }] })
  }
})

it('accepts a planned swing driven by the held tool runtime instead of its own emote calls', () => {
  const path = 'animations/Chop_emote.glb'
  const files = scene()
  const encoder = new TextEncoder()
  files.set('scene.json', encoder.encode('{"requiredPermissions":["ALLOW_TO_TRIGGER_AVATAR_EMOTE"]}'))
  files.set(path, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  const review = (source: string) => {
    files.set('src/scripts/Work.ts', encoder.encode(source))
    return motionEvidence(files, [{ id: 'cut', avatar: 'clip' }], [{ action: 'cut', path, playback: 'emote', loop: false, upperBody: true, swing: 'slash' }])
  }
  expect(review("import { gripTool } from './runtime/hand'").blockers).toEqual([expect.stringContaining('createHeldTool')])
  expect(review("import { createHeldTool } from './runtime/heldTool'\nconst sword = createHeldTool(visual, sceneDesign.heldTools.Sword, .9)"))
    .toMatchObject({ blockers: [], issues: [], stop: true, directPlayback: true })
})
