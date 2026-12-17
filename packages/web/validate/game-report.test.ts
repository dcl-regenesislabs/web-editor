import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const gameReport = fileURLToPath(new URL('./game-report.mjs', import.meta.url))
const report = (paths: string[], paired = false) => JSON.parse(execFileSync(process.execPath,
  [gameReport, ...(paired ? ['--compare'] : []), ...paths], { encoding: 'utf8' }))

it('separates a slow clean launch from missing, stale and failed evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'game-report-'))
  const steps = [{ action: 'click', entity: 'Deck' }, { action: 'waitFor', path: 'cargo', changes: true }]
  const miss = {
    name: 'playtest', args: { action: 'steps', steps }, startedMs: 250000, durationMs: 6200,
    result: { ok: false, pointerWarnings: ['Check the invisible box'], steps: [
      { step: 1, action: 'click', aimedAt: { entity: 'Deck', x: 0.42, y: 0.5 }, ok: true, changed: {}, hudChangedAfterMs: null },
      { step: 2, action: 'waitFor', ok: false, changed: {}, ms: 4010 }
    ], view: { image: 'view-3.jpg' } }
  }
  const turn = { kind: 'game', totalMs: 500000, tools: [
    miss,
    { name: 'view', args: { target: 'editor' }, durationMs: 900 },
    { name: 'view', args: { target: 'mobile' }, durationMs: 1200, error: 'Preview unavailable' },
    { name: 'view', args: {}, durationMs: 21000, result: { framed: 'mobile preview', image: 'phone.jpg' } }
  ] }
  const play = { playing: true, errors: [], serverErrors: [] }
  const capture = { assistantMs: turn.totalMs, sendToPlayMs: 502000, play }
  try {
    const trial = async (name: string, summary?: unknown, failure?: string) => {
      const path = join(root, name)
      await mkdir(path)
      await writeFile(join(path, 'turn.json'), JSON.stringify({ ...turn, failure }))
      if (summary) await writeFile(join(path, 'summary.json'), JSON.stringify(summary))
      return path
    }
    const folders = await Promise.all([
      trial('clean', capture),
      trial('missing'),
      trial('stale', { ...capture, assistantMs: 100 }),
      trial('failed', capture, 'Interrupted'),
      trial('server', { ...capture, play: { ...play, serverErrors: ['Script failed'] } })
    ])
    await writeFile(join(folders[0], 'metrics.log'), [
      'assistant design revision=2 moments=3 elapsed_ms=14000',
      'assistant campaign routes=0',
      'assistant campaign routes=2',
      'assistant skill read path=game-feel/SKILL.md role=coordinator revision=1 chars=300',
      'assistant gameplay role=script revision=2 skill=game-feel/techniques.md ms=0.13 sections=work,social chars=340 compact=social',
      'assistant gameplay role=art revision=2 sections=none chars=0',
      'assistant module index=1 wait_ms=3 writer_ms=500 chars=420 output=100 side=Client',
      'assistant module index=0 wait_ms=5 writer_ms=700 chars=800 output=202 side=Server',
      'assistant module index=2 failed=true elapsed_ms=398',
      'assistant modules chars=250 count=4 created=3 ms=735',
      'assistant runtime source_chars=42000 sent_chars=15000',
      'assistant runtime source_chars=700 sent_chars=700',
      'assistant module index=0 wait_ms=1 writer_ms=30 chars=22 output=11',
      'assistant coordinator ms=5100 output=400 tools=1 wait_ms=1000',
      'assistant coordinator ms=700 output=30 tools=0 wait_ms=600'
    ].join('\n'))
    const { runs, delivery } = report(folders)
    expect(delivery).toEqual({ attempts: 5, launched: 1, underSevenMinutes: 0, withinEightMinutes: 0 })
    expect(runs[0].postTurnPlay).toMatchObject({ launched: true, seconds: 502, underSevenMinutes: false })
    expect(runs[0].counts).toMatchObject({ projectedClicks: 1, unconfirmedClicks: 1, unconfirmedClickImages: 1, passedStateAssertions: 0 })
    expect(runs[0].counts).toMatchObject({ playObservationsWithPointerWarnings: 1, mobileRuntimeImages: 1 })
    expect(runs[0].activityMs).toMatchObject({ playtest: 6200, unconfirmedClickWaits: 4010, views: 23100, phoneViews: 22200 })
    expect(runs[0].seconds.launchOverhead).toBe(2)
    for (const run of runs.slice(1)) expect(run.seconds.launchOverhead).toBeNull()
    expect(runs[0].plans).toEqual([{ revision: 2, moments: 3, elapsedMs: 14000 }])
    expect(runs[0].campaign).toEqual({ plannedRoutes: [0, 2], checksByBuild: [], goalsByBuild: [] })
    expect(runs[1].campaign).toEqual({ plannedRoutes: [], checksByBuild: [], goalsByBuild: [] })
    expect(runs[0].coordinatorReads).toHaveLength(1)
    expect(runs[0].activityMs.coordinator).toBe(5800)
    expect(runs[0].activityMs.scriptBatches).toBe(735)
    expect(runs[0].runtimeReferences).toEqual({ sourceChars: 42700, excerptChars: 15700 })
    expect(runs[1].runtimeReferences).toEqual({ sourceChars: null, excerptChars: null })
    expect(runs[0].counts.failedScriptJobs).toBe(1)
    expect(runs[0].scriptWriters).toEqual([
      { index: 1, side: 'Client', waitMs: 3, writerMs: 500, characters: 420, outputTokens: 100 },
      { index: 0, side: 'Server', waitMs: 5, writerMs: 700, characters: 800, outputTokens: 202 },
      { index: 0, side: 'whole', waitMs: 1, writerMs: 30, characters: 22, outputTokens: 11 }
    ])
    expect(runs[1].scriptWriters).toEqual([])
    expect(runs[0].deliveries[0]).toMatchObject({ role: 'script', sections: 'work,social', compact: 'social', revision: 2, ms: 0.13 })
    expect(runs[0].deliveries[1]).toMatchObject({ role: 'art', chars: 0 })
    expect(runs[1].postTurnPlay).toBeNull()
    for (const run of runs.slice(2)) expect(run.postTurnPlay.launched).toBe(false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps a returned assignment separate from a score that was already zero', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'game-reset-'))
  try {
    const steps = [{ action: 'waitFor', path: 'score', equals: 0 }, { action: 'wait' }]
    const results = [
      { ok: true, changedFromBaseline: false, otherReturn: { path: 'holder', returnedToBeforeStep: 3 } },
      { ok: true, otherReturn: { path: 'holder', stillAtBaseline: true } }
    ]
    const tools = [{ name: 'playtest', args: { action: 'steps', steps }, result: { ok: true, steps: results } }]
    await writeFile(join(folder, 'turn.json'), JSON.stringify({ kind: 'game', tools, totalMs: 7000 }))
    const { runs } = report([folder])
    expect(runs[0].counts).toMatchObject({
      observedReturns: 0, returnsRechecked: 0, unchangedStateAssertions: 1,
      otherPathsReturned: 1, otherPathsHeld: 1, otherPathsLost: 0
    })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

it('distinguishes early builds with pending models from completed builds and late repairs', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'game-builds-'))
  try {
    const build = (startedMs: number, building?: string[], ok = true) => ({
      name: 'build', args: { modelBuilds: { building } }, startedMs, durationMs: 200, result: { ok }
    })
    const tools = [
      build(1000, ['Bridge']), build(2000, [], false), build(3000),
      build(4000, []), build(5000, []), build(6000, [], false)
    ]
    await writeFile(join(folder, 'turn.json'), JSON.stringify({ kind: 'game', tools, totalMs: 7000 }))
    const { runs } = report([folder])
    expect(runs[0].seconds).toMatchObject({ firstCleanBuild: 1.2, firstCleanBuildWithoutPendingModels: 4.2, lastCleanBuild: 5.2 })
    expect(runs[0].counts.cleanBuildsWithPendingModels).toBe(1)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})

type Trial = (variant: string, pair: string, elapsed?: number) => Promise<string>

async function withTrials(check: (trial: Trial) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'game-pairs-'))
  try {
    const trial = async (variant: string, pair: string, elapsed?: number) => {
      const folder = join(root, variant + pair)
      await mkdir(folder)
      const steps = [{ action: 'waitFor', path: 'score', equals: 0 }, { action: 'wait' }]
      const results = [{ ok: true, returnedToBeforeStep: 1 }, { ok: true, stillAtBaseline: false }]
      const tools = [{ name: 'playtest', args: { action: 'steps', steps }, result: { ok: true, steps: results } }]
      const turn = { kind: 'game', variant, model: 'model', effort: 'medium', totalMs: 1000, prompt: 'Plan a crossing', tools,
        failure: elapsed ? undefined : 'Interrupted', usage: { calls: 4, tokens: { input: 50 } } }
      await writeFile(join(folder, 'turn.json'), JSON.stringify(turn))
      await writeFile(join(folder, 'trial.json'), JSON.stringify({ pair, runtime: 'desktop', revision: variant }))
      if (elapsed) await writeFile(join(folder, 'summary.json'), JSON.stringify({
        assistantMs: 1000, sendToPlayMs: elapsed, play: { playing: true, errors: [], serverErrors: [] }
      }))
      return folder
    }
    await check(trial)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function pairedTrials(trial: Trial) {
  return Promise.all([trial('B', 'one'), trial('A', 'one', 2000), trial('A', 'two', 4000), trial('B', 'two', 5000)])
}

it('counts delivery at the seven and eight minute boundaries', () =>
  withTrials(async trial => {
    const single = await Promise.all([trial('A', 'early', 419999), trial('A', 'boundary', 420000), trial('A', 'late', 420001),
      trial('A', 'eight', 480000), trial('A', 'later', 480001)])
    const current = report(single)
    expect(current.comparison).toBeUndefined()
    expect(current.delivery).toEqual({ attempts: 5, launched: 5, underSevenMinutes: 1, withinEightMinutes: 4 })
    expect(current.runs[0].postTurnPlay.underSevenMinutes).toBe(true)
    expect(current.runs[1].postTurnPlay.underSevenMinutes).toBe(false)
    expect(current.runs[3].postTurnPlay.withinEightMinutes).toBe(true)
    expect(current.runs[4].postTurnPlay.withinEightMinutes).toBe(false)
  }))

it('keeps failures when summarizing paired attempts', () =>
  withTrials(async trial => {
    const { comparison, runs } = report(await pairedTrials(trial), true)
    expect(comparison.arms).toMatchObject([
      { arm: 'A', medianLaunchSeconds: 3, attempts: 2, launched: 2 },
      { arm: 'B', medianLaunchSeconds: 5, attempts: 2, launched: 1, calls: 8, inputTokens: 100 }
    ])
    expect(comparison.pairs[0].seconds).toEqual([2, null])
    expect(runs[0].counts).toMatchObject({ observedReturns: 1, returnsRechecked: 1, returnsLost: 1 })
  }))

it.each([
  ['missing arm', 'Missing'],
  ['different runtime', 'settings differ'],
  ['different revision', 'Multiple revisions'],
  ['different prompt', 'identical text-only prompts']
])('rejects an invalid comparison with a %s', (reason, message) =>
  withTrials(async trial => {
    const folders = await pairedTrials(trial)
    const first = folders[0]
    if (reason === 'missing arm') folders.shift()
    if (reason === 'different runtime' || reason === 'different revision') {
      await writeFile(join(first, 'trial.json'), JSON.stringify({
        pair: 'one', runtime: reason === 'different runtime' ? 'mobile' : 'desktop',
        revision: reason === 'different revision' ? 'C' : 'B'
      }))
    }
    if (reason === 'different prompt') await writeFile(join(first, 'turn.json'), JSON.stringify({
      kind: 'game', tools: [], variant: 'B', model: 'model', effort: 'medium', prompt: 'Different game', totalMs: 500
    }))
    expect(report(folders, true).comparison.issue).toContain(message)
  }))

it('separates changed state from a satisfied condition and incomplete older evidence', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'game-observations-'))
  try {
    const args = [{ equals: 1 }, { equals: 0 }, { equals: 0 }, { changes: true }, { changes: true }]
    const steps = args.map(condition => ({ action: 'waitFor', path: 'score', ...condition }))
    const outcomes = [true, false, undefined, undefined, undefined].map((changedFromBaseline, index) =>
      ({ action: 'waitFor', ok: index !== 4, changedFromBaseline }))
    const goals = { checked: ['winsByTiming', 'winsByPosition', 'winsByMastery'], similar: ['winsByTiming', 'winsByPosition'] }
    const repaired = { checked: ['winsByTiming', 'winsByPosition'], similar: [] }
    const routes = { advances: false, selects: true, updates: true, readsRoute: true, missingFinale: true }
    const tools = [
      { name: 'build', result: { ok: true, avatarMotion: { routes, goals } } },
      { name: 'build', result: { ok: false, avatarMotion: { routes, goals } } },
      { name: 'build', result: { ok: true } },
      { name: 'build', result: { ok: true, avatarMotion: { goals: repaired } } },
      { name: 'build', result: { ok: true, avatarMotion: { goals: { checked: [2], similar: [] } } } },
      { name: 'playtest', args: { action: 'steps', steps }, result: { ok: false, steps: outcomes } }
    ]
    await writeFile(join(folder, 'turn.json'), JSON.stringify({ kind: 'game', tools, totalMs: 10000 }))
    const { runs } = report([folder])
    expect(runs[0].campaign.checksByBuild).toEqual([routes, null, null, null, null])
    expect(runs[0].campaign.goalsByBuild).toEqual([goals, null, null, repaired, null])
    expect(runs[0].counts).toMatchObject({
      passedStateAssertions: 4, changedStateAssertions: 2, unchangedStateAssertions: 1, unknownStateAssertions: 1
    })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
