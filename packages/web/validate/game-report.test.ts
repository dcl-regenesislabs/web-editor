import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('separates a slow clean launch from missing, stale and failed evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'game-report-'))
  const steps = [{ action: 'click', x: 0.42, y: 0.5 }, { action: 'waitFor', path: 'cargo', changes: true }]
  const miss = {
    name: 'playtest', args: { action: 'steps', steps }, startedMs: 250000, durationMs: 6200,
    result: { ok: false, steps: [
      { step: 1, action: 'click', ok: true, changed: {}, hudChangedAfterMs: null },
      { step: 2, action: 'waitFor', ok: false, changed: {}, ms: 4010 }
    ], view: { image: 'view-3.jpg' } }
  }
  const turn = { kind: 'game', totalMs: 500000, tools: [miss] }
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
      'assistant skill read path=game-feel/SKILL.md role=coordinator revision=1 chars=300',
      'assistant gameplay role=script revision=2 skill=game-feel/techniques.md ms=0.13 sections=work,social chars=340',
      'assistant gameplay role=art revision=2 sections=none chars=0',
      'assistant coordinator ms=5100 output=400 tools=1 wait_ms=1000',
      'assistant coordinator ms=700 output=30 tools=0 wait_ms=600'
    ].join('\n'))
    const script = fileURLToPath(new URL('./game-report.mjs', import.meta.url))
    const { runs } = JSON.parse(execFileSync(process.execPath, [script, ...folders], { encoding: 'utf8' }))
    expect(runs[0].postTurnPlay).toMatchObject({ launched: true, seconds: 502, withinEightMinutes: false })
    expect(runs[0].counts).toMatchObject({ unconfirmedClicks: 1, unconfirmedClickImages: 1, passedStateAssertions: 0 })
    expect(runs[0].activityMs).toMatchObject({ playtest: 6200, unconfirmedClickWaits: 4010 })
    expect(runs[0].plans).toEqual([{ revision: 2, moments: 3, elapsedMs: 14000 }])
    expect(runs[0].coordinatorReads).toHaveLength(1)
    expect(runs[0].activityMs.coordinator).toBe(5800)
    expect(runs[0].deliveries[0]).toMatchObject({ role: 'script', sections: 'work,social', revision: 2, ms: 0.13 })
    expect(runs[0].deliveries[1]).toMatchObject({ role: 'art', chars: 0 })
    expect(runs[1].postTurnPlay).toBeNull()
    for (const run of runs.slice(2)) expect(run.postTurnPlay.launched).toBe(false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
