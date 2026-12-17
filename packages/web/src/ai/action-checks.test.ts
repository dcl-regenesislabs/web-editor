import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { actionChecks } from './action-checks'
import { motionEvidence } from './motion-evidence'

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

it('checks SDK bindings against the scene and separates game casts from state reads', () => {
  const files = scene({ name: 'Lift' })
  const source = `import { engine as ecs } from '@dcl/sdk/ecs'
import { game as run } from './runtime/game'
import { arenaRound } from './runtime/pure/arenaRound'
const lift = ecs.getEntityOrNullByName('Lift')
const trap = ecs.getEntityOrNullByName('Trap Door')
const sender = run as unknown as Sender
arenaRound(invited, p => run.positionOf(p), onTrack, onTrack)`
  const path = 'src/scripts/Test.ts'
  files.set(path, new TextEncoder().encode(source))
  const report = motionEvidence(files)
  expect(report.actions.issues).toEqual([expect.stringContaining('Trap Door')])
  expect(report.scriptWarnings).toEqual([expect.stringContaining('game.playerData(player)'), expect.stringContaining('Entry and play')])
  files.set(path, new TextEncoder().encode(source.replace("'Trap Door'", 'generatedName')
    .replace('run as unknown', 'run.state as unknown').replace('onTrack, onTrack', 'inStart, onTrack')))
  expect(motionEvidence(files).actions.issues).toEqual([])
  expect(motionEvidence(files).scriptWarnings).toBeUndefined()
})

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
  { kind: 'task-point', readyClip: 'Chop_Avatar' },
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

it('distinguishes disabled or untextured local weather from a configured traveling emitter', () => {
  const kind = 'ambient-particles'
  const files = scene({ kind, effect: 'rain', followPlayer: true }, { kind, effect: 'snow', density: 0 })
  expect(actionChecks(files, false)).toMatchObject({ issueCount: 1 })
  files.set('custom/part/rain.png', new Uint8Array([1]))
  expect(actionChecks(files, false)).toMatchObject({
    weather: [
      { effect: 'rain', follows: true, enabled: true, texture: true },
      { effect: 'snow', follows: false, enabled: false, texture: false }
    ],
    issueCount: 0
  })
})

it('keeps distinct weather setups after a large group of identical emitters', () => {
  const kind = 'ambient-particles'
  const files = scene(...Array(10).fill({ kind, effect: 'snow' }), { kind, effect: 'rain', drift: 'invalid' },
    { kind, effect: 'rain', followPlayer: true })
  files.set('custom/part/rain.png', new Uint8Array([1]))
  expect(actionChecks(files, false).weather).toMatchObject([
    { effect: 'snow' }, { effect: 'rain', enabled: false }, { effect: 'rain', enabled: true, follows: true }
  ])
})

it('finds mismatched recovery markers without forbidding a circuit or a direct race', () => {
  const kind = 'run-progress'
  const course = { kind, startArea: 'Gate', finishArea: 'Gate', checkpointAreas: 'A, B', checkpointMarkers: '1' }
  expect(actionChecks(scene(course), true)).toMatchObject({ issueCount: 1 })
  expect(actionChecks(scene({ ...course, checkpointMarkers: '1, 2' },
    { kind, checkpointAreas: '', checkpointMarkers: '' }), true)).toMatchObject({
    issueCount: 0, courses: [{ checkpoints: 2 }, { checkpoints: 0 }]
  })
})

it('catches invented player identity and persistence APIs even behind a double cast', () => {
  const files = scene()
  const source = `import { game as session } from './runtime/game'
    const id = (session as unknown as {me?: string}).me
    const store = (session as unknown as {saved?: unknown}).saved
    session.saved.credits = 40`
  const path = 'src/scripts/Yard.ts'
  files.set(path, new TextEncoder().encode(source))
  const warnings = motionEvidence(files).scriptWarnings
  expect(warnings).toContainEqual(expect.stringContaining('PlayerIdentityData.getOrNull'))
  expect(warnings).toContainEqual(expect.stringContaining('game.saved.set'))
  files.set(path, new TextEncoder().encode(`import { game } from './runtime/game'
    const me = game.state.me
    const ui = {me, saved: {}}
    game.onReady(() => game.saved.set('score', game.saved.get('score') ?? 0))`))
  expect(motionEvidence(files).scriptWarnings).toBeUndefined()
})

it('separates imported decision calls from use of an earned ability and ignores comments', () => {
  const facts = (code: string) => motionEvidence(new Map([
    ['src/scripts/Story.ts', new TextEncoder().encode("import { decide as act } from './runtime/pure/decision'\n" + code)]
  ])).decision
  expect(facts('// act().earned')).toEqual({ calls: 0, readsEarned: false })
  expect(facts('const r = act(rule, state)')).toEqual({ calls: 1, readsEarned: false })
  expect(facts('const r = act(rule, state); if (r.state.earned) open()')).toEqual({ calls: 1, readsEarned: true })
})

it('flags a campaign that only retries after winning and leaves dynamic handlers open', () => {
  function check(handler: string) {
    const src = `import { advanceCampaign as advance } from './runtime/pure/campaign'
      advance(state, count, 'win', revision)
      // advance(state, count, 'continue', revision)
      advance(state, count, ${handler}, revision)`
    return motionEvidence(new Map([['src/scripts/Stage.ts', new TextEncoder().encode(src)]])).scriptWarnings
  }
  expect(check("'retry'")).toContainEqual(expect.stringContaining('starts the next stage'))
  expect(check("'continue'")).toBeUndefined()
  expect(check('event')).toBeUndefined()
  const select = (target: string) => motionEvidence(new Map([['src/scripts/Stages.ts', new TextEncoder().encode(`
    import { advanceCampaign, selectStage as enter } from './runtime/pure/campaign'
    advanceCampaign(state, 3, 'win', revision)
    enter(state, 3, ${target}, revision)`)]])).scriptWarnings
  expect(select('0')).toContainEqual(expect.stringContaining('starts the next stage'))
  expect(select('1')).toBeUndefined()
  expect(select('chosen')).toBeUndefined()
})

it('spots a replay request that advances the campaign instead of retrying the active stage', () => {
  const inspect = (event: string, name: string) => motionEvidence(new Map([
    ['src/scripts/Server.ts', new TextEncoder().encode(`
      import { advanceCampaign as step } from './runtime/pure/campaign'
      import { game } from './runtime/game'
      game.onRequest<unknown>('${name}', () => {
        if (campaign.won) {
          const r = step(campaign, STAGES, '${event}', campaign.revision)
          if (r.accepted) campaign = r.state
        }
      })`)]
  ])).scriptWarnings
  expect(inspect('continue', 'restart')).toContainEqual(expect.stringContaining('advances the campaign'))
  expect(inspect('retry', 'restart')).toBeUndefined()
  expect(inspect('continue', 'start')).toBeUndefined()
})

it('warns when campaign attempts can share a result, including across scripts', () => {
  const inspect = (next: string) => motionEvidence(new Map([
    ['src/scripts/Goal.ts', new TextEncoder().encode(`
      import { advanceCampaign as step } from './runtime/pure/campaign'
      import { publishResult as settle } from './runtime/pure/roundResult'
      step(state, 3, 'retry', rev)
      settle(game, player, outcome)`)],
    ['src/scripts/Start.ts', new TextEncoder().encode(`import { game as session } from './runtime/game'
      ${next}`)]
  ])).scriptWarnings
  expect(inspect('// session.newRound()')).toContainEqual(expect.stringContaining('first result'))
  expect(inspect('session.newRound()')).toBeUndefined()
})

it('warns when the restored campaign is immediately forced back to the opening', () => {
  const inspect = (next: string) => motionEvidence(new Map([
    ['src/scripts/Start.ts', new TextEncoder().encode(`
      import { newCampaign as restore } from './runtime/pure/campaign'
      function resume() {
        state = restore(count, saved)
        ${next}
      }`)]
  ])).scriptWarnings
  expect(inspect('state = { ...state, stage: 0 }')).toContainEqual(expect.stringContaining('restored stage'))
  expect(inspect('other = { ...state, stage: 0 }')).toBeUndefined()
  expect(inspect('state = { ...state, revision: 0 }')).toBeUndefined()
})

it('reports a two-stage campaign even when both follow-up checks are called', () => {
  const inspect = (count: string) => motionEvidence(new Map([
    ['src/scripts/Stages.ts', new TextEncoder().encode(`
      import { newCampaign as init, advanceCampaign as step } from './runtime/pure/campaign'
      const campaign = init(${count}, saved)
      if (winsByAdaptation()) {
        if (winsByMastery()) awardBadge()
        step(campaign, ${count}, 'win', campaign.revision)
      }`)]
  ])).routes
  expect(inspect('2')).toHaveProperty('twoStages', true)
  expect(inspect('3')).not.toHaveProperty('twoStages')
  expect(inspect('count')).not.toHaveProperty('twoStages')
})

it('flags replacing a reset with saved progress but permits a real restore or an explicit opening stage', () => {
  const inspect = (next: string, event = 'retry') => motionEvidence(new Map([
    ['src/scripts/Stages.ts', new TextEncoder().encode(`
      import { advanceCampaign as step, newCampaign as restore } from './runtime/pure/campaign'
      let state = restore(count, saved)
      function reset() {
        const r = step(state, count, '${event}', state.revision)
        ${next}
      }`)]
  ])).scriptWarnings
  expect(inspect('state = { ...restore(count, saved), revision: r.state.revision }')).toContainEqual(expect.stringContaining('resumes'))
  expect(inspect('state = restore(count, saved)', 'restart')).toContainEqual(expect.stringContaining('resumes'))
  expect(inspect('state = { ...restore(count, saved), stage: 0 }')).toBeUndefined()
  expect(inspect('other = restore(count, saved)')).toBeUndefined()
  expect(inspect('state = restore(count, 0)')).toBeUndefined()
  expect(inspect('if (r.accepted) state = r.state', 'restart')).toBeUndefined()
})

it('distinguishes route selection from an actual field read and ignores unused imports', () => {
  const facts = (code: string) => motionEvidence(new Map([
    ['src/scripts/Server.ts', new TextEncoder().encode(`
      import { selectRoute as pick, updateRoutes as step } from './runtime/pure/campaign'
      pick(state, labels, name, rev)
      // step(); state.route
      state.route = name`)],
    ['src/scripts/Rules.ts', new TextEncoder().encode(code)]
  ])).routes
  expect(facts('')).toEqual({ advances: false, selects: true, updates: false, readsRoute: false })
  expect(facts(`import { updateRoutes as step } from './runtime/pure/campaign'
    if (state.route === 'West' && arrived) step(state, 'win', rev)`))
    .toEqual({ advances: false, selects: true, updates: true, readsRoute: true })
})

it('records restore calls that omit a possible final challenge, including after a valid setup', () => {
  const inspect = (code: string) => motionEvidence(new Map([
    ['src/scripts/Server.ts', new TextEncoder().encode(`
      import { resumeRoutes as restore } from './runtime/pure/campaign'
      restore(paths, undefined, 'Regatta')
      ${code}`)]
  ])).routes.missingFinale
  expect(inspect('restore(paths, saved)')).toBe(true)
  expect(inspect('restore(paths, saved, undefined)')).toBe(true)
  expect(inspect('restore(paths, saved, label)')).toBeUndefined()
  expect(inspect('restore(...args)')).toBeUndefined()
  expect(inspect('// restore(paths)')).toBeUndefined()
})

it('flags matching win checks after a change of labels, local names or quotas', () => {
  const facts = (body: string) => motionEvidence(new Map([
    ['src/scripts/State.ts', new TextEncoder().encode(`
      function winsByOrder(state) { return state.books.length >= 3 }
      function winsByTiming(r) { ${body} }
      function winsByBudget() { return false }
      // winsByBudget()
    `)],
    ['src/scripts/Game.ts', new TextEncoder().encode('if (winsByOrder(data) || winsByTiming(data)) finish()')]
  ])).goals
  const checked = ['winsByOrder', 'winsByTiming']
  expect(facts('return r.drums.length >= 5')).toEqual({ checked, similar: checked })
  expect(facts('return Math.abs(r.beat - r.now) < 150')).toEqual({ checked, similar: [] })
})

it('flags decision claims that add future work to the clock', () => {
  const checks = (event: string, clock: string) => motionEvidence(new Map([
    ['src/scripts/Server.ts', new TextEncoder().encode(`
      import { decide as step } from './runtime/pure/decision'
      step(rules, state, { type: '${event}' }, player, state.revision, ${clock})`)]
  ])).scriptWarnings
  expect(checks('claim', 'now + rules[pick].work * 1000 + 1')).toContainEqual(expect.stringContaining('claim clock'))
  expect(checks('claim', 'game.now()')).toBeUndefined()
  expect(checks('choose', 'start + elapsed')).toBeUndefined()
})

it('flags an explicitly unclickable placed target, including table-driven bindings', () => {
  const check = (mask: number, collider?: number, direct = false) => {
    const component = (name: string, json: unknown) => ({ name, data: { 513: { json } } })
    const components = [
      component('core-schema::Name', { value: 'Ferry' }),
      component('core::GltfContainer', { src: 'models/ferry.glb', visibleMeshesCollisionMask: mask, invisibleMeshesCollisionMask: 0 })
    ]
    if (collider !== undefined) components.push(component('core::MeshCollider', { collisionMask: collider }))
    const source = `
      import { engine, pointerEventsSystem as clicks } from '@dcl/sdk/ecs'
      const posts = [{ name: 'Ferry' }]
      for (const post of posts) {
        const e = engine.getEntityOrNullByName(${direct ? "'Ferry'" : "post.name"})
        if (!e) continue
        clicks.onPointerDown({entity:e}, () => board())
      }`
    const enc = new TextEncoder()
    return motionEvidence(new Map([
      ['assets/scene/main.composite', enc.encode(JSON.stringify({ components }))],
      ['src/scripts/Board.ts', enc.encode(source)]
    ])).actions
  }
  expect(check(0).issues?.[0]).toContain('"Ferry" has a pointer handler')
  expect(check(2, 2, true).issues?.[0]).toContain('no pointer collision')
  expect(check(1).issueCount).toBe(0)
  expect(check(0, 1).issueCount).toBe(0)
})

it('warns when a script manually overrides route state after trying a selection', () => {
  const inspect = (fallback: string) => motionEvidence(new Map([
    ['src/scripts/Game.ts', new TextEncoder().encode(`
      import {selectRoute as select} from './runtime/pure/campaign'
      const chosen = select(c, names, label, revision)
      if (chosen.accepted) next = chosen.state
      else next = ${fallback}`)]
  ])).scriptWarnings
  expect(inspect('{ ...c, stage: 1, won: false, route: label, revision: revision + 1 }'))
    .toContainEqual(expect.stringContaining('forced route'))
  expect(inspect('c')).toBeUndefined()
})

it('flags immediate feedback after a move without treating a later arrival check as feedback', () => {
  const inspect = (next: string) => motionEvidence(new Map([
    ['src/scripts/Return.tsx', new TextEncoder().encode(`
      import { movePlayerTo as move } from '~system/RestrictedActions'
      function back() {
        move({ newRelativePosition: destination })
        ${next}
      }`)]
  ])).scriptWarnings
  expect(inspect('showToast("Arrived")')).toContainEqual(expect.stringContaining('correct floor'))
  expect(inspect('if (status === "arrived") showToast("Arrived")')).toBeUndefined()
  expect(inspect('')).toBeUndefined()
})

it('spots retries that run even on a failed claim in a generated handler', () => {
  const inspect = (guard: string, retry = 'save(again())') => motionEvidence(new Map([
    ['src/scripts/Server.ts', new TextEncoder().encode(`
      import { decide as step } from './runtime/pure/decision'
      function submit() {
        const result = step(rules, d, {type:'claim'}, p, d.revision, game.now())
        save(result.state)
        ${guard}
        ${retry.replace('again()', "step(rules, result.state, {type:'retry'}, p, result.state.revision, game.now()).state")}
      }`)]
  ])).scriptWarnings
  expect(inspect('if (result.accepted) save(result.state); else save(d); award()'))
    .toContainEqual(expect.stringContaining('rejected claim'))
  expect(inspect('if (!result.accepted) { return result.message }; award()')).toBeUndefined()
  expect(inspect('', 'if (result.accepted) save(again())')).toBeUndefined()
  expect(inspect('', 'result.accepted && save(again())')).toBeUndefined()
  expect(inspect('', 'schedule(() => save(again()))')).toBeUndefined()
})

it('checks resolved refusals separately from transport errors and permits a status-only endpoint', () => {
  const inspect = (type: string, handler: string) => motionEvidence(new Map([
    ['src/scripts/Client.ts', new TextEncoder().encode(`
      import { game as bus } from './runtime/game'
      type Answer = { ok: boolean, reason?: string }
      bus.request<${type}>('upgrade', {}).then(${handler}).catch(err => console.warn(err))
    `)]
  ])).scriptWarnings
  expect(inspect('Answer', '() => { busy = false }')).toContainEqual(expect.stringContaining('refused action'))
  expect(inspect('{ ok: boolean, message: string }', 'function () {}')).toHaveLength(1)
  expect(inspect('Answer', 'r => { if (!r.ok) sayNotice(r.reason) }')).toBeUndefined()
  expect(inspect('Answer', 'onReply')).toBeUndefined()
  expect(inspect('void', '() => { busy = false }')).toBeUndefined()
  expect(inspect('{ ok: true }', '() => end()')).toBeUndefined()
})

it('asks when a stored notice expires if it overrides the phase objective', () => {
  const inspect = (condition: string, field = 'state.phase') => motionEvidence(new Map([
    ['src/scripts/GameHud.tsx', new TextEncoder().encode(`
      import { mountCompactHud } from './runtime/hudKit'
      function objective(state) {
        if (${condition}) return recover(state.toast)
        if (${field} === 'ready' && state.balance) return 'Choose a tool'
        return 'Gather'
      }
      mountCompactHud(() => ({ objective: objective(read()) }))
    `)]
  ])).scriptWarnings
  expect(inspect('state.toast')).toContainEqual(expect.stringContaining('expire'))
  expect(inspect('state.toast && now < state.until')).toBeUndefined()
  expect(inspect('state.toast', 'other.phase')).toBeUndefined()
  expect(inspect('state.balance')).toBeUndefined()
})

it('pairs win methods with calls on this in the same class', () => {
  const inspect = (extra: string) => motionEvidence(new Map([['src/scripts/Shop.ts', new TextEncoder().encode(`
    class Orders {
      private winsBySale() { return this.gold >= 40 }
      private winsByTrade() { return this.sold >= 6 }
      private winsBySpeed() { return this.clock < 4 }
      tick() { return this.winsBySale() || this.winsByTrade() || other.winsBySpeed() }
    }
    class Unrelated { tick() { return this.winsBySpeed() } }
    ${extra}
  `)]])).goals
  const checked = ['winsBySale', 'winsByTrade']
  expect(inspect('')).toEqual({ checked, similar: checked })
  expect(inspect('class Other { winsBySale() { return true } }')).toEqual({ checked, similar: checked })
})

it('checks for abandoned shared inventory without treating earned balances as temporary holds', () => {
  const inspect = (key: string, extra = '') => motionEvidence(new Map([['src/scripts/Work.ts', new TextEncoder().encode(`
    import { game as room } from './runtime/game'
    class Work {
      take(player) {
        this.${key}[player] = { kind: 'part' }
        room.setState({ ${key}: { ...this.${key} } })
      }
      start() { ${extra} }
    }
  `)]])).scriptWarnings
  expect(inspect('holding')).toEqual([expect.stringContaining('onPlayerLeave')])
  expect(inspect('holding', 'room.onPlayerLeave(p => delete this.holding[p])')).toBeUndefined()
  expect(inspect('gold')).toBeUndefined()
})
