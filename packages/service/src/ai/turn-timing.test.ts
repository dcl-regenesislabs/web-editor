import { expect, it } from 'vitest'
import { phaseOf, timingLine, turnTiming, type CoordinatorTally } from './turn-timing.ts'

function clock() {
  let at = 1000
  return { now: () => at, advance: (ms: number) => { at += ms } }
}

it('splits a turn at its first clean build and adds up waits and checks by tool', async () => {
  const time = clock()
  let tally: CoordinatorTally = { calls: 4, input: 10, output: 20, cacheRead: 300, cacheWrite: 5 }
  const timing = turnTiming(() => tally, time.now)
  timing.begin()
  tally = { ...tally, calls: 6, cacheRead: 900 }
  time.advance(2000)
  timing.ran('build', 400, false)
  time.advance(1000)
  timing.ran('build', 300, true)
  timing.ran('build', 200, true)
  let release = () => {}
  const art = timing.wait('view:art', new Promise<void>((resolve) => { release = resolve }))
  time.advance(5000)
  release()
  await art
  await timing.wait('view:modules', undefined)
  timing.ran('view', 50, false)
  timing.followUp(false)
  timing.followUp(true)
  tally = { ...tally, calls: 9, cacheRead: 1500 }
  const taken = timing.take()
  expect(taken).toEqual({
    ms: 8000, firstCleanBuildMs: 3000, moduleWaitWallMs: 0, waits: { 'view:art': 5000 }, followUps: 2, sentBack: 1, phases: {},
    checks: { build: { count: 3, ms: 900 }, view: { count: 1, ms: 50 } },
    coordinator: { calls: 5, input: 0, output: 0, cacheRead: 1200, cacheWrite: 0 },
    beforeCleanBuild: { calls: 2, input: 0, output: 0, cacheRead: 600, cacheWrite: 0 }
  })
  expect(timing.take()).toBeUndefined()
  expect(timingLine(taken!)).toBe('first_clean_build_ms=3000 wait_art_ms=5000 wait_modules_ms=0 wait_reply_ms=0 checks_ms=950 ' +
    'coordinator_calls=5 coordinator_cache_read=1200 follow_ups=2 sent_back=1 phases=none')
})

it('counts concurrent module waits once and excludes other tools and idle gaps', async () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  let release = () => {}
  const first = timing.wait('scene_request:modules', new Promise<void>(resolve => { release = resolve }))
  time.advance(100)
  const second = timing.wait('build:modules', Promise.resolve())
  time.advance(200)
  await second
  time.advance(50)
  release()
  await first
  const art = timing.wait('view:art', Promise.resolve())
  time.advance(70)
  await art
  time.advance(30)
  const failed = timing.wait('build:modules', Promise.reject(new Error('failed')))
  time.advance(10)
  await expect(failed).rejects.toThrow('failed')
  expect(timing.take()).toMatchObject({
    moduleWaitWallMs: 360, waits: { 'scene_request:modules': 350, 'build:modules': 210, 'view:art': 70 }
  })
})

it('clips pending module waits at turn end and isolates their late completion', async () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  const wait = timing.wait('build:modules', Promise.resolve())
  time.advance(120)
  const first = timing.take()
  timing.begin()
  time.advance(80)
  await wait
  expect(first).toMatchObject({ moduleWaitWallMs: 120, waits: {} })
  expect(timing.take()).toMatchObject({ moduleWaitWallMs: 0, waits: {} })
})

it('reports no clean build for a turn without one, and counts a wait that failed', async () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  timing.ran('scene_request', 10, false)
  const failed = timing.wait('reply', Promise.resolve().then(() => { time.advance(700); throw new Error('aborted') }))
  await expect(failed).rejects.toThrow('aborted')
  const taken = timing.take()
  expect(taken).toMatchObject({ waits: { reply: 700 }, checks: {} })
  expect(taken).not.toHaveProperty('firstCleanBuildMs')
  expect(timingLine(taken!)).toContain('first_clean_build_ms=none')
})

it('names each coordinator call by what it asked for and where the turn stood', () => {
  const before = { clean: false, recovering: false }
  const after = { clean: true, recovering: false }
  const build = { name: 'build', arguments: {} }
  expect(phaseOf([], after)).toBe('reply')
  expect(phaseOf([build], before)).toBe('build')
  expect(phaseOf([build], { clean: true, recovering: true })).toBe('recovery')
  expect(phaseOf([{ name: 'edit_file', arguments: { path: 'src/scripts/Game.ts' } }, build], after)).toBe('repair')
  expect(phaseOf([{ name: 'scene_request', arguments: { request: { type: 'setComponent', entity: '512', component: 'Material' } } }], after)).toBe('repair')
  expect(phaseOf([{ name: 'scene_request', arguments: { request: { type: 'inspect', entity: '512' } } }], after)).toBe('checks')
  expect(phaseOf([{ name: 'playtest', arguments: { action: 'steps', steps: [{ action: 'start' }], view: true } }], after)).toBe('checks')
  expect(phaseOf([{ name: 'playtest', arguments: { action: 'steps', steps: [{ action: 'walk', to: [4, 0, 4] }, { action: 'waitFor', path: 'game.state' }] } }], after)).toBe('loopCheck')
})

it('gives each call the time from its start to the next call\'s start, tools included, and the last one until the turn is taken', () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  timing.calling()
  time.advance(1000)
  timing.called([{ name: 'build', arguments: {} }], { output: 10, cacheRead: 100 })
  time.advance(4000)
  timing.ran('build', 4000, true)
  timing.calling()
  time.advance(500)
  timing.called([{ name: 'playtest', arguments: { action: 'steps', steps: [{ action: 'wait', ms: 2000 }] } }], { output: 5, cacheRead: 200 })
  time.advance(3000)
  timing.recover()
  timing.calling()
  time.advance(200)
  timing.called([{ name: 'mobile_check', arguments: {} }], { output: 2, cacheRead: 300 })
  time.advance(800)
  timing.calling()
  time.advance(100)
  timing.called([], { output: 1, cacheRead: 400 })
  expect(timing.take()?.phases).toEqual({
    build: { calls: 1, ms: 5000, output: 10, cacheRead: 100 },
    loopCheck: { calls: 1, ms: 3500, output: 5, cacheRead: 200 },
    recovery: { calls: 1, ms: 1000, output: 2, cacheRead: 300 },
    reply: { calls: 1, ms: 100, output: 1, cacheRead: 400 }
  })
})

it('reads a plan alone as no repair, a lone wait as a scripted play, and keeps a call the turn ended during', () => {
  const after = { clean: true, recovering: false }
  expect(phaseOf([{ name: 'plan_game', arguments: { game: 'Coins' } }], after)).toBe('checks')
  expect(phaseOf([{ name: 'plan_game', arguments: { game: 'Coins', models: [] } }], after)).toBe('repair')
  expect(phaseOf([{ name: 'playtest', arguments: { action: 'start', steps: [{ action: 'wait' }] } }], after)).toBe('checks')
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  timing.calling()
  time.advance(700)
  expect(timing.take()?.phases).toEqual({ unfinished: { calls: 1, ms: 700, output: 0, cacheRead: 0 } })
})

it('counts a call that ended in an error as unfinished, whatever it asked for', () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  timing.calling()
  time.advance(900)
  timing.called([], { output: 0, cacheRead: 50 }, true)
  expect(timing.take()?.phases).toEqual({ unfinished: { calls: 1, ms: 900, output: 0, cacheRead: 50 } })
})

it('measures the first targeted picture once per turn and leaves absent pictures missing', () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  time.advance(700)
  timing.entityPicture()
  time.advance(900)
  timing.entityPicture()
  expect(timing.take()?.firstEntityPictureMs).toBe(700)
  timing.begin()
  expect(timing.take()?.firstEntityPictureMs).toBeUndefined()
})

it('starts the model queue clock at the turn and keeps only the first accepted model', () => {
  const time = clock()
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), time.now)
  timing.begin()
  time.advance(500)
  timing.modelQueued()
  time.advance(300)
  timing.modelQueued()
  expect(timing.take()?.firstModelQueuedMs).toBe(500)
  timing.begin()
  expect(timing.take()?.firstModelQueuedMs).toBeUndefined()
})
