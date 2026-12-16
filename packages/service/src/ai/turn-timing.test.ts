import { expect, it } from 'vitest'
import { timingLine, turnTiming, type CoordinatorTally } from './turn-timing.ts'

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
    ms: 8000, firstCleanBuildMs: 3000, waits: { 'view:art': 5000 }, followUps: 2, sentBack: 1,
    checks: { build: { count: 3, ms: 900 }, view: { count: 1, ms: 50 } },
    coordinator: { calls: 5, input: 0, output: 0, cacheRead: 1200, cacheWrite: 0 },
    beforeCleanBuild: { calls: 2, input: 0, output: 0, cacheRead: 600, cacheWrite: 0 }
  })
  expect(timing.take()).toBeUndefined()
  expect(timingLine(taken!)).toBe('first_clean_build_ms=3000 wait_art_ms=5000 wait_modules_ms=0 wait_reply_ms=0 checks_ms=950 ' +
    'coordinator_calls=5 coordinator_cache_read=1200 follow_ups=2 sent_back=1')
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
