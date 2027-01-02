import { expect, it } from 'vitest'
import { balanceNote, bindingIssue, type Bindings } from './design-bindings.ts'
import { checkDesign, designOf, modelAssignment } from './game-plan.ts'
import { checkAssignments, planDraft } from './prefab-plan.ts'

const race = {
  work: 'mine', sale: 'sell', payout: 5, goal: 50, workSeconds: 5, tripSeconds: 8,
  upgrade: { buy: 'buy', grants: 'Iron', price: 5, workSeconds: 2.5, detourSeconds: 0 }
}
const bindings: Bindings = {
  owner: 'server', starter: 'Wood', targets: ['Wood', 'Iron', 'Vein', 'Market', 'Forge'],
  actions: [
    { id: 'mine', target: 'Vein', via: 'resource-node', tool: 'Wood', input: 'hold', motion: 'strike',
      contact: 'chips', result: 'ore', clip: 'Split', cancel: 'out of reach' },
    { id: 'sell', target: 'Market', via: 'Rules', input: 'tap', result: 'exchange ore' },
    { id: 'buy', target: 'Forge', via: 'Rules', input: 'tap', result: 'replace tool' }
  ],
  race
}

const island = {
  game: 'Tropical race', look: 'Weathered timber', place: 'Reef', screen: 'Balance', firstTenSeconds: 'Shore',
  loop: 'Choose a route', feedback: 'Chips', session: 'Race', content: 'Forge', bindings,
  footprint: { width: 128, depth: 96 }, assumptions: ['Banked coins survive a knockout']
}

it('shares the requested framing across controllers, art and edits without forcing a camera on other games', () => {
  const framing = 'Track the archer over the left shoulder through the entire turn.'
  const first = designOf({ ...island, framing })!
  const draft = planDraft(undefined, () => first)
  const second = designOf(draft.prepare({ revise: first.revision, screen: 'Bonus' }))!
  for (const plan of [first, second]) {
    expect(plan.place).toContain(framing)
    expect(plan.text).toContain(framing)
  }
  const overhead = designOf(planDraft(undefined, () => second).prepare({ revise: second.revision, framing: 'Show the whole field from above.' }))!
  expect(overhead.text).not.toContain(framing)
  expect(overhead.place).toContain('Show the whole field from above.')
  expect(designOf(island)?.place).toBe(island.place)
})

it('keeps names and placements together when the creator adds another objective', () => {
  const markers = ['Dew', 'Thorn', 'Mist'].map((name, i) => ({ name, at: [8 + i, 2, 9], optional: false }))
  const rails = [[19, 21, 19, 43], [19, 43, 23, 47]]
  const plan = planDraft().prepare({ ...island, settings: { reach: 3.4, markers, rails } })
  const first = designOf(plan)!
  const draft = planDraft(undefined, () => first)
  const more = [...markers, { name: 'Ember', at: [40, 2, 24], optional: false }]
  const revised = draft.prepare({ revise: first.revision, settings: { markers: more } })
  const next = designOf(revised)!
  expect(next.source?.settings).toEqual({ reach: 3.4, markers: more, rails })
  expect(first.source?.settings).toEqual({ reach: 3.4, markers, rails })
  expect(next.text).toContain(JSON.stringify(more))
  expect(modelAssignment({ into: 'Glow', brief: 'Lamp' }, next).brief).toContain(JSON.stringify(more))
  for (const key of ['prototype', 'constructor', 'bad-key']) {
    const invalid = { ...island, settings: { markers: [{ [key]: 'oops' }] } }
    expect(() => checkDesign(invalid, designOf(invalid)!)).toThrow('identifiers')
  }
})

it('rejects a collapsed course before dispatch and keeps the geometry out of writer prompts', () => {
  const points = [[8, 11, 3], [32, 8, 24, 6], [55, 1, 60]]
  const plan = { ...island, course: { points, width: 6 } }
  const design = designOf(plan)!
  expect(() => checkDesign(plan, design)).not.toThrow()
  expect(design.text).not.toContain(JSON.stringify(points))
  expect(design.source?.course).toEqual(plan.course)
  const invalid = { ...island, course: { points: [points[0], [11, 6, 7], [11, 12, 7]], width: 6 } }
  expect(() => checkDesign(invalid, designOf(invalid)!)).toThrow(/points 2 and 3.*horizontal separation.*Y is height/)
})

it('shares one revised price across scripts and HUD without reordering art or changing the initial plan', () => {
  const first = designOf(island)!
  const draft = planDraft(undefined, () => first)
  expect(checkDesign(island, first)).toMatch(/130 s.*118 s/)
  const change = { revise: first.revision, bindings: { race: { upgrade: { price: 15 } } } }
  const next = designOf(draft.prepare(change))!
  expect(next.revision).not.toBe(first.revision)
  expect(next.text).toContain('"price":15')
  expect(next.text).not.toContain('"price":5,')
  expect(next.text).toContain('Banked coins survive')
  expect(checkDesign(next.source!, next)).toMatch(/144 s.*No time advantage/)
  expect(first.text).toContain('"price":5')
  expect(() => draft.prepare({ ...change, revise: next.revision })).toThrow('Stale')
  expect(() => draft.prepare({ ...change, modules: {} })).toThrow('without jobs')
  draft.reject(change)
  expect(() => draft.prepare({ retry: true, modules: {} })).toThrow('without jobs')
})

it('passes only the relevant physical action and exact exported clip to each artist', () => {
  const design = designOf(island)!
  const spec = (into: string) => modelAssignment({ into, brief: 'carved' }, design)
  expect(spec('Wood').brief).toContain('strike')
  expect(spec('Wood').brief).not.toMatch(/price|Banked/)
  expect(spec('Iron').brief).toContain('strike')
  expect(spec('Iron').brief).not.toContain('Wood')
  expect(spec('Vein')).toMatchObject({ requiredClips: ['Split'], autoplay: false })
  expect(spec('Scenery')).toEqual({ into: 'Scenery', brief: 'carved' })
})

it('separates the player from equipment and leaves unbound art and existing actions alone', () => {
  const avatarClips = [{ action: 'mine', playback: 'emote', path: 'animations/work_emote.glb' }]
  const design = designOf({ ...island, avatarClips })!
  const gear = modelAssignment({ into: 'Wood', brief: 'Equipment' }, design)
  expect(gear.brief).toContain('without a body')
  expect(gear.brief).not.toContain('_emote.glb')
  expect(modelAssignment({ into: 'Vein', brief: 'Vein' }, design).brief).not.toContain('without a body')
  expect(modelAssignment({ into: 'Iron', brief: 'Upgrade' }, design).brief).toContain('without a body')
  expect(modelAssignment({ into: 'Market', brief: 'Stand' }, design).brief).not.toContain('without a body')
  expect(design.text).toContain(avatarClips[0].path)
  const draft = planDraft(undefined, () => design)
  expect(() => draft.prepare({ ...island, avatarClips })).toThrow('editor supplies')
  expect(designOf(draft.prepare({ revise: design.revision, screen: 'Score' }))?.text).toContain(avatarClips[0].path)
})

it('rejects unresolved dependencies, a mismatched gesture, persistent upgrade and unreachable payouts', () => {
  expect(bindingIssue(bindings)).toBeUndefined()
  expect(bindingIssue({ ...bindings, starter: undefined })).toContain('starter')
  expect(bindingIssue({ ...bindings, targets: bindings.targets.slice(0, 3) })).toContain('Market')
  const replace = (id: string, props: Partial<Bindings['actions'][number]>) =>
    bindingIssue({ ...bindings, actions: bindings.actions.map(a => a.id === id ? { ...a, ...props } : a) })
  const hint = replace('mine', { avatar: 'walk', motion: undefined, contact: undefined })
  expect(hint).toMatch(/mine.*motion.*contact.*avatarMotions/)
  expect(replace('mine', { motion: 'robot' })).toContain('work motion')
  expect(replace('buy', { via: 'builtin:shop' })).toContain('persists')
  expect(bindingIssue({ ...bindings, race: { ...race, maxTrips: 9 } })).toContain('cannot reach')
  expect(balanceNote({ ...race, maxTrips: 10 })).toContain('unreachable')
})

it.each([
  ['Cooperative repair', 'server', 'Generator', 'restore the whole team’s lights'],
  ['Rescue journey', 'local', 'Beacon', 'open the ridge route to the next survivor'],
  ['Quiet garden', 'local', 'Pond', 'reveal a reflection']
])('accepts %s without imposing an economy or a campaign', (game, owner, target, result) => {
  const action = { id: 'interact', via: 'script', input: 'tap', target, result }
  const plan = planDraft().prepare({
    game, look: 'Morning light', place: target, firstTenSeconds: 'Approach ' + target, feedback: result,
    screen: 'World cues', loop: result, session: 'Open', content: target, footprint: { width: 48, depth: 32 },
    bindings: { owner, targets: [target], actions: [action] }
  })
  const design = designOf(plan)!
  expect(checkDesign(design.source!, design)).toBe('')
  expect(design.text).toContain(result)
  expect(design.text).not.toContain('price')
})

it('keeps dependencies separate and out of the reusable design', () => {
  const pending = { ...island, defer: { models: 'Waiting for land' } }
  expect(() => checkAssignments(pending)).toThrow('defer.modules')
  const jobs = { ...pending, modules: { files: [{ path: 'src/scripts/Rules.ts' }] } }
  expect(() => checkAssignments(jobs)).not.toThrow()
  expect(designOf(jobs)?.revision).toBe(designOf(island)?.revision)
})

it('keeps an avatar in control unless the game intentionally runs without one', () => {
  const defer = { models: 'Existing props', modules: 'Already scripted' }
  const drive = { id: 'drive', avatar: 'ui', input: 'Hold W' }
  const other = [{ id: 'spill', avatar: 'world' }, { id: 'retry', avatar: 'ui' }]
  const plan = { bindings: { actions: [drive, ...other] }, defer }
  expect(() => checkAssignments(plan)).toThrow('avatarMotions')
  expect(() => checkAssignments({ ...plan, bindings: { actions: [{ ...drive, avatar: 'clip' }, ...other] } })).not.toThrow()
  expect(() => checkAssignments({ bindings: { actions: other }, defer: { ...defer, avatar: 'Spectator simulation' } })).not.toThrow()
})

it('assigns surroundings to a real model or keeps a deliberate existing setting', () => {
  const prop = { into: 'Compass', brief: 'Brass dial' }
  const draft = { ...island, models: [prop], defer: { modules: 'Kit behavior' } }
  expect(() => checkAssignments(draft)).toThrow('surroundings')
  expect(() => checkAssignments({ ...draft, models: [{ ...prop, role: 'background' }] })).not.toThrow()
  expect(() => checkAssignments({ ...draft, defer: { ...draft.defer, surroundings: 'Existing harbor' } })).not.toThrow()

  const quay = { into: 'Quay', brief: 'Stepped quayside', surroundings: true }
  const plan = { ...draft, models: [prop, quay] }
  expect(() => checkAssignments(plan)).not.toThrow()
  const design = designOf(plan)
  expect(modelAssignment(quay, design).brief).toContain('Frame the play space')
  expect(modelAssignment(prop, design).brief).toBe(prop.brief)
})

it('keeps the intended view and action binding when refining a model by id', () => {
  const source = {
    models: [{ into: 'Glass Dome', role: 'background', view: 'play', placePrefab: { name: 'Cover' } }],
    bindings: { actions: [{ id: 'lift', target: 'Cover', clip: 'Open' }] }
  }
  const update = { into: '512', script: 'models/src/glass-dome.js', brief: 'Round the edge' }
  expect(modelAssignment(update, { source })).toMatchObject({ role: 'interactive', view: 'play', requiredClips: ['Open'] })
})

it('reports actual route distance independently of surrounding scenery', () => {
  const areas = [{ name: 'Trailhead', x: 5, z: 5, height: 0 }, { name: 'Falls', x: 35, z: 45, height: 0 }]
  const clearing = { ...island, areas: [{ ...areas[0], x: 40, z: 40, radius: 19 }] }
  expect(checkDesign(clearing, designOf(clearing)!)).toContain('Single area diameter 38 m, about 3.8 s')
  const route = { ...island, areas }
  expect(checkDesign(route, designOf(route)!)).toContain('50 m, about 5 s at 10 m/s')
})

it('reports shortcuts without dictating a world shape, area count or minimum distance', () => {
  const check = (...positions: number[]) => {
    const areas = positions.map(x => ({
      name: String(x), x, z: 50, radius: 10, height: 0, landmark: 'Spire', introduces: 'Climbing', gate: '', mood: 'Storm'
    }))
    const plan = planDraft().prepare({ ...island, singleView: true, footprint: { width: 512, depth: 256 }, areas })
    const design = designOf(plan)!
    return checkDesign(design.source!, design)
  }
  expect(check()).not.toContain('Direct gap')
  expect(check(20)).toContain('Single area diameter 20 m')
  expect(check(20, 60)).toContain('farthest area: 20 m')
  expect(check(20, 120, 40)).toContain('farthest area: 80 m')
  expect(check(20, 60, 140, 490)).toContain('farthest area: 450 m')
})

it('accepts open areas without retrying the route for empty gate fields', () => {
  const area = { x: 32, z: 32, radius: 10, height: 20, name: 'Port', landmark: 'Dock', introduces: 'Board the ferry', mood: 'Mist' }
  const plan = planDraft().prepare({ ...island, areas: [area] })
  expect(designOf(plan)?.text).toContain('Gate: none')
})

it('allows custom geometry beyond the dimensions of one terrain helper', () => {
  const plan = planDraft().prepare({
    ...island, footprint: { width: 800, depth: 560 },
    areas: [{ name: 'Caldera', x: 400, z: 280, radius: 220, height: 120, landmark: 'Crown', introduces: 'Gliding', gate: '', mood: 'Ash' }]
  })
  const design = designOf(plan)!
  expect(checkDesign(design.source!, design)).toContain('Single area diameter 440 m')
})

it('requires a new game to connect its change of strategy to a real action and preserves older plans', () => {
  const first = designOf(island)!
  expect(() => checkDesign(island, first, true)).toThrow('Include playthrough')
  expect(() => checkDesign(island, first)).not.toThrow()
  const playthrough = {
    shortcut: 'Keep returning to the nearest vein.',
    change: 'When the vein goes dark, follow the glowing reef for a bigger load or wait for the local refill.',
    mastery: 'Start the return while the tide still exposes the reef.',
    action: 'mine', defeat: false
  }
  const plan = { ...island, playthrough }
  const design = designOf(plan)!
  expect(checkDesign(plan, design, true)).toContain('130 s')
  expect(design.text).toContain(playthrough.shortcut)
  expect(design.text).toContain(playthrough.change)
  expect(modelAssignment({ into: 'Vein', brief: 'Ore' }, design).brief).toContain(playthrough.change)
  expect(modelAssignment({ into: 'Market', brief: 'Shop' }, design).brief).not.toContain(playthrough.change)
  const draft = planDraft(undefined, () => design)
  const stale = designOf(draft.prepare({ revise: design.revision, playthrough: { action: 'dig' } }))!
  expect(() => checkDesign(stale.source!, stale)).toThrow('action ID')
  const repeated = { ...plan, playthrough: { ...playthrough, change: playthrough.shortcut.toUpperCase() } }
  expect(() => checkDesign(repeated, designOf(repeated)!, true)).toThrow('different decision')
})

it('requires an explicit loss rule on new games and a body reaction for lethal hazards', () => {
  const play = { shortcut: 'Rush', change: 'Dodge', mastery: 'Time it', action: 'mine' }
  const plan = { ...island, playthrough: play }
  const design = designOf(plan)!
  expect(() => checkDesign(plan, design)).not.toThrow()
  expect(() => checkDesign(plan, design, true)).toThrow('playthrough.defeat')
  const playthrough = { ...play, defeat: { action: 'fall', respawn: 'checkpoint' } }
  const hit = { ...plan, playthrough }
  expect(() => checkDesign(hit, design, true)).toThrow('fall')
  const reaction = (avatar: string) => ({
    ...hit, bindings: { ...island.bindings, actions: [...island.bindings.actions, {
      id: 'fall', avatar, input: 'Impact', via: 'Pilot', target: island.bindings.targets[0], result: 'Fall'
    }] }
  })
  expect(() => checkDesign(reaction('world'), design, true)).toThrow('avatar:clip')
  expect(() => checkDesign(reaction('clip'), design, true)).not.toThrow()
  const mounted = { ...reaction('clip'), settings: { ejectSpeed: 6 } }
  expect(() => checkDesign({ ...mounted, playthrough: { ...play, defeat: false } }, design, true)).toThrow('ejectSpeed')
  expect(() => checkDesign(mounted, design, true)).not.toThrow()
})

it('refuses an area above what a published scene of the footprint shows', () => {
  const tower = (height: number, footprint = { width: 64, depth: 64 }) => {
    const plan = { ...island, footprint, areas: [{ name: 'Summit', x: 32, z: 32, radius: 8, height, landmark: 'Spire', introduces: 'Climb', mood: 'Wind' }] }
    return () => checkDesign(plan, designOf(plan)!)
  }
  // 16 parcels: 20 × log2(17) = 81.75 m
  expect(tower(81)).not.toThrow()
  expect(tower(82)).toThrow('Summit stands at 82 m, over the 81.75 m')
  expect(tower(82, { width: 128, depth: 128 })).not.toThrow()
})
