import { expect, it, vi } from 'vitest'
import { createSkillsComponent } from '../adapters/skills.ts'
import { gameReview } from './game-review.ts'
import { assignMoments, readMoments, routeEstimate, writerGuidance, type Moment } from './gameplay.ts'

it('sends a reviewed excerpt only to the responsible writer and drops stale directions', async () => {
  const library = await createSkillsComponent()
  const read = vi.spyOn(library, 'read')
  const log = { info: vi.fn() }
  const select = writerGuidance(library, log, () => 3)
  const moments = readMoments([
    { kind: 'puzzle', outcome: 'One turn also moves the adjacent wheel', owner: 'Rules.ts', target: 'Wheel' },
    { kind: 'weather', outcome: 'Visible rain', owner: 'Clouds.ts' },
    { kind: 'route', outcome: 'ignored', requested: 'no' },
    { kind: 'bogus' }
  ])
  expect(moments).toHaveLength(2)
  library.read('game-feel/movement.md')
  const job = { role: 'script', name: 'src/scripts/Rules.ts' } as const
  expect(select(job)).toBe('')
  expect(log.info).toHaveBeenCalledWith(expect.stringContaining('revision=3 sections=none'))
  const text = select(job, moments)
  expect(text).toContain('reachable starts')
  expect(text).not.toMatch(/glide|weather/)
  expect(select({ role: 'art', name: 'Wheel' }, moments)).toContain('adjacent wheel')
  expect(select({ role: 'art', name: 'Door' }, moments)).toBe('')
  expect(select(job, moments.slice(1))).toBe('')
  expect(read).toHaveBeenCalledTimes(2)
  expect(JSON.stringify(log.info.mock.calls)).not.toContain('adjacent wheel')
})

it('routes scheduling advice only for timed jobs', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const job = { role: 'script', name: 'Tasks.ts', side: 'Server' } as const
  expect(select({ ...job, runtime: ['pure/taskDeadline.ts'] })).toContain('Queue competing jobs')
  expect(select(job, [{ kind: 'discovery', outcome: 'Open a path' }])).not.toContain('expiry')
})

it('bounds delivery for unrelated mechanics and deduplicates runtime hints', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const all = readMoments(['route', 'work', 'weather', 'encounter', 'social', 'discovery'].map(kind => ({ kind, outcome: 'a'.repeat(140), target: 'A' })))
  const script = select({ role: 'script', name: 'A.ts', runtime: ['runs.ts', 'carry.ts'] }, all, true)
  expect(script.length).toBeLessThanOrEqual(1050)
  expect(script.match(/glide/g)).toHaveLength(1)
  expect(select({ role: 'art', name: 'A' }, all).length).toBeLessThanOrEqual(640)
})

it('reserves a useful instruction for every applicable mechanic even when the HUD and work share a writer', async () => {
  const log = { info: vi.fn() }
  const select = writerGuidance(await createSkillsComponent(), log)
  const moments = readMoments(['work', 'motion', 'social', 'discovery', 'puzzle', 'encounter', 'weather', 'route']
    .map(kind => ({ kind, outcome: 'A visible response', owner: 'Main.tsx' })))
  const guide = select({ role: 'coordinator' }, moments)
  for (const term of ['stationActivity', 'pivots', 'late arrivals', 'destination', 'reachable starts', 'any valid approach',
    'moving weather', 'jump and glide', 'mountCompactHud', 'createItemDisplay']) expect(guide).toContain(term)
  expect(guide.length).toBeLessThanOrEqual(1050)
  expect(log.info).toHaveBeenCalledWith(expect.stringMatching(/compact=.*signals/))
  expect(select({ role: 'script', name: 'Main.tsx' }, moments)).toContain('moving weather')
})

it('delivers shared layout and phone registration to HUD writers without a separate skill read', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const hud = select({ role: 'script', name: 'Score.tsx' })
  expect(hud).toContain('mountCompactHud')
  expect(hud).toContain('onClick:start')
  expect(hud).toContain('addHudItem')
  expect(hud).toContain('left/top/right/bottom/modal')
  expect(hud).toContain('declareTouchButtons')
  expect(hud).toContain('IA_JUMP')
  expect(select({ role: 'script', name: 'Inputs.ts', runtime: ['hudLayout.tsx'] })).toBe(hud)
  expect(select({ role: 'script', name: 'Rules.ts' })).toBe('')
})

it('covers shared roles on both sides of a split job even without a social moment', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const moments = readMoments(['work', 'signals'].map(kind => ({ kind, outcome: 'Operate a lift', owner: 'Lift.ts' })))
  const entry = { role: 'script' as const, name: 'src/scripts/Lift.ts', runtime: ['hudLayout.tsx'] }
  const client = select({ ...entry, side: 'Client' }, moments, true)
  const server = select({ ...entry, side: 'Server' }, moments, true)
  for (const text of [server, client]) {
    expect(text).toContain('late arrivals')
    expect(text).toContain('abandoned roles')
    expect(text).toContain('stationActivity')
    expect(text).toContain('glide')
    expect(text.length).toBeLessThanOrEqual(1050)
  }
  expect(server).not.toContain('addHudItem')
  expect(server).not.toContain('createItemDisplay')
  expect(client).toContain('addHudItem')
  expect(client).toContain('createItemDisplay')
  expect(select({ ...entry, runtime: ['carry.ts'] })).toContain('Wrist +Y')
  expect(select(entry)).not.toContain('createItemDisplay')
  expect(select(entry, moments)).not.toContain('late arrivals')
})

it('keeps route and work advice alongside HUD and display guidance for a single writer', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const work = { kind: 'work' as const, owner: 'Counter.ts', outcome: 'Fill an order' }
  const guide = select({ role: 'coordinator' }, [work], true)
  for (const term of ['glide', 'stationActivity', 'mountCompactHud', 'uiTransform.elementId', 'createItemDisplay']) expect(guide).toContain(term)
  expect(guide.length).toBeLessThanOrEqual(1050)
  expect(select({ role: 'coordinator' }, [{ ...work, kind: 'puzzle' }])).not.toContain('createItemDisplay')
  expect(select({ role: 'coordinator' }, [{ ...work, owner: undefined }])).not.toContain('addHudItem')
})

it('compares travel with a direct descent without pretending either was traversed', () => {
  expect(routeEstimate([])).toBe('')
  const route = routeEstimate([{ x: 0, z: 0, height: 20 }, { x: 30, z: 0, height: 12 }, { x: 30, z: 40, height: 0 }])
  expect(route).toContain('70 m via areas (~7.0 s), 50 m direct (~5.0 s)')
  expect(route).toContain('120 m')
})

it('includes HUD and eligibility warnings only for the current build', () => {
  const review = gameReview()
  review.begin()
  review.plan([{ kind: 'weather', outcome: 'escape the storm' }])
  review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { scriptWarnings: ['RaceServer.ts:3 — || true'], hudWarnings: ['Results.tsx:4 — hidden dialog'] } }))
  expect(review.evidence()).toContain('RaceServer.ts:3')
  expect(review.evidence()).toContain('Results.tsx:4')
  review.saw('edit_file', { path: 'src/scripts/RaceServer.ts' }, '{}')
  expect(review.evidence()).toBe('')
})

it('distinguishes a missing owner, configured weather and unknown custom behavior, invalidating stale results', () => {
  const review = gameReview()
  review.begin()
  const moments: Moment[] = [
    { kind: 'weather', outcome: 'moving snow', requested: true },
    { kind: 'encounter', owner: 'Actors.ts', outcome: 'react to a visitor' }
  ]
  review.plan(moments)
  const build = (scripts: string[], weather?: unknown[]) => review.saw('build', {}, JSON.stringify({
    ok: true, avatarMotion: { scripts, actions: { checked: true, weather } }
  }))
  build(['src/scripts/Audio.ts'])
  expect(review.evidence()).toContain('Unknown in Play: requested weather')
  expect(review.evidence()).toContain('Contradicted assignment')
  review.saw('edit_file', { path: 'src/scripts/Actors.ts' }, '{}')
  expect(review.evidence()).toBe('')
  build(['src/scripts/Actors.ts'], [{ effect: 'snow', enabled: true }])
  expect(review.evidence()).toContain('Observed particle settings')
  expect(review.evidence()).toContain('Visibility and movement unknown')
  expect(review.evidence()).not.toContain('Contradicted')
  review.plan([])
  build([])
  expect(review.evidence()).toBe('')
})

it('checks the planned precipitation independently of audio or unrelated effects', () => {
  const review = gameReview()
  const moment = { kind: 'weather', outcome: 'Rain follows the player', particles: 'rain', requested: true }
  review.plan(readMoments([moment]))
  const check = (...weather: unknown[]) => {
    review.saw('build', {}, JSON.stringify({
      ok: true, avatarMotion: { scripts: ['src/scripts/RainAudio.ts'], actions: { checked: true, weather } }
    }))
    return review.evidence()
  }
  const snow = { effect: 'snow', enabled: true, texture: true }
  const rain = { ...snow, effect: 'rain', follows: true }
  expect(check()).toContain('Sound alone')
  expect(check(snow)).toContain('no rain emitter')
  expect(check(snow, { ...rain, enabled: false }, { ...rain, texture: false })).toContain('Contradicted rain setup')
  expect(check(snow, { ...rain, enabled: false }, rain)).toContain(JSON.stringify(rain))
  expect(review.evidence()).toContain('Visibility and movement unknown')
  review.saw('asset_request', { action: 'import_prefab' }, '{}')
  expect(review.evidence()).toBe('')
  review.plan(readMoments([{ ...moment, particles: undefined }]))
  expect(check()).toContain('Unknown in Play')
  expect(check()).not.toContain('no rain emitter')
})

it('keeps phone measurement guidance even for a busy mixed-purpose entry file', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const moments = readMoments(['weather', 'route', 'encounter', 'puzzle'].map(kind => ({ kind, outcome: 'Change the route' })))
  const text = select({ name: 'Game.tsx', role: 'script' }, moments)
  expect(text).toContain('uiTransform.elementId')
  expect(text.length).toBeLessThanOrEqual(1050)
})

it('resolves a unique behavior or visual alias without guessing between two matching pieces', () => {
  const moment = { kind: 'signals', outcome: 'Show the deposit', owner: 'Ledger', target: 'Desk' }
  const plan = {
    moments: [moment], modules: { files: [{ path: 'src/scripts/Ledger.ts' }] },
    models: [{ into: 'Desk Visual' }]
  }
  expect(assignMoments(plan)[0]).toMatchObject({ owner: 'src/scripts/Ledger.ts', target: 'Desk Visual' })
  const paired = { into: 'Wood', placePrefab: { name: 'Desk' } }
  expect(assignMoments({ ...plan, models: [paired] })[0].target).toBe('Wood')
  expect(assignMoments({ ...plan, models: [paired, ...plan.models] })[0].target).toBe('Desk')
})

it('fits coordination and visible work alongside phone controls in a single entry script', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const moments = readMoments(['work', 'motion', 'social'].map(kind => ({ kind, outcome: 'Operate together', requested: true })))
  const text = select({ role: 'script', name: 'Crew.tsx' }, moments)
  for (const fact of ['stationActivity', 'pivots', 'late arrivals', 'elementId']) expect(text).toContain(fact)
  expect(text.length).toBeLessThanOrEqual(1050)
})

it('gives only the moving model the dimensions and origin of a timed encounter', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const moments = readMoments([
    { kind: 'encounter', trap: 'jet', outcome: 'Warn before eruption', target: 'Plume' },
    { kind: 'encounter', trap: 'swing', outcome: 'Duck the weight', target: 'Hammer' }
  ])
  const art = (name: string) => select({ role: 'art', name }, moments)
  expect(art('Plume')).toContain('base at local origin')
  expect(art('Hammer')).toContain('weight centered at (0,-length,0)')
  expect(art('Frame')).toBe('')
})

it('keeps terrain jets separate from placed models and traveling fronts', () => {
  const moment = { kind: 'encounter', trap: 'jet', rowAt: 'Ridge', outcome: 'Cross the steam' }
  expect(readMoments([moment])).toEqual([moment])
  for (const extra of [{ target: 'Steam' }, { sweep: true }, { rowAt: 3 }, { trap: 'swing' }])
    expect(readMoments([{ ...moment, ...extra }])[0]).not.toHaveProperty('rowAt')
})

it('keeps the requested effect even if a trap hint conflicts with the traveling front', () => {
  const moment = { kind: 'encounter', sweep: true, outcome: 'A wall passes', requested: true }
  expect(readMoments([{ ...moment, trap: 'jet' }])).toEqual([moment])
})

it('only binds earned motion to a dedicated visual and explains its pivot to the artist', async () => {
  const modules = { files: [{ path: 'src/scripts/Quest.ts', split: true }] }
  const moment = { kind: 'discovery', reveal: 'spin', target: 'Beacon', outcome: 'Restore power' }
  const root = { into: 'Beacon', collisions: 'none' }
  const plan = { moments: [moment], modules, models: [root] }
  const select = writerGuidance(await createSkillsComponent())
  const moments = assignMoments(plan)
  const ride = select({ role: 'script', name: 'Lift.ts', side: 'Client' }, [{ kind: 'motion', outcome: 'Ride the lift' }])
  expect(ride).toContain('safe side dock')
  expect(ride).toContain('confirm arrival')
  expect(ride).toContain('personal retry keeps team progress')
  expect(select({ role: 'art', name: 'Beacon' }, moments)).toContain('vertical spin axis')
  for (const change of [{ collisions: 'model' }, { also: [{ into: 'Copy' }] }, { requiredClips: ['Open'] },
    { setSize: [5, 5] }, { placePrefab: { name: 'Relay' } }]) {
    expect(assignMoments({ ...plan, models: [{ ...root, ...change }] })[0].reveal).toBeUndefined()
  }
  expect(assignMoments({ ...plan, modules: undefined })[0].reveal).toBeUndefined()
  expect(assignMoments({ ...plan, moments: [moment, moment] }).every(m => !m.reveal)).toBe(true)
  expect(readMoments([{ ...moment, reveal: 'unknown' }])[0].reveal).toBeUndefined()
})

it('routes departure and recovery advice to single-file shared work games', async () => {
  const select = writerGuidance(await createSkillsComponent())
  const worker = { role: 'script' as const, name: 'Shop.ts', runtime: ['game.ts'] }
  const text = select(worker, [{ kind: 'work', outcome: 'Process a batch' }])
  expect(text).toContain('onPlayerLeave')
  expect(text).toContain('full hands')
  expect(select(worker)).not.toContain('full hands')
  expect(select({ ...worker, runtime: [] }, [{ kind: 'work', outcome: 'Turn a wheel' }])).not.toContain('onPlayerLeave')
})

it('asks for a solo recovery trace only when work uses published holds', () => {
  const review = gameReview()
  const check = (holding: boolean) => {
    review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { publishedHolding: holding } }))
    return review.evidence()
  }
  review.plan([{ kind: 'work', outcome: 'Fire a batch' }])
  expect(check(true)).toContain('every slot full')
  expect(check(false)).not.toContain('every slot full')
  review.plan([{ kind: 'discovery', outcome: 'Find a clue' }])
  expect(check(true)).not.toContain('every slot full')
})
