import { describe, expect, it } from 'vitest'
import { benchTable, pairedSummary, summarizeReleases, summarizeRun } from './bench.ts'
import type { StepRecord, TurnRecord } from './session-log.ts'

function step(n: number, tool: string, ok = true): StepRecord {
  return { n, tool, thinkMs: 100, toolMs: 50, ok, chars: 10 }
}

function turn(steps: StepRecord[], over: Partial<TurnRecord> = {}): TurnRecord {
  return {
    turnId: 't', projectId: 'p', conversation: 'c', startedAt: '', endedAt: '', ms: 60_000, outcome: 'completed',
    prompt: 'make a game', steps, toolCalls: steps.length, failedToolCalls: steps.filter((s) => !s.ok).length,
    builds: 0, failedBuilds: 0,
    usage: { cost: 1, tokens: { input: 0, output: 1000, cacheRead: 100_000, cacheWrite: 0 }, calls: 10, unreported: 0 },
    ...over
  }
}

describe('the assistant benchmark', () => {
  it('weights elapsed time by duration and never credits shorter incomplete runs', () => {
    const run = { verified: true, ms: 100, usefulMs: 25, cost: 1 }
    const result = pairedSummary([
      { id: 'short', control: run, variant: { ...run, ms: 50 } },
      { id: 'long', control: { ...run, ms: 900 }, variant: { ...run, ms: 1000 } },
      { id: 'failed', control: run, variant: { ms: 10, verified: false, usefulMs: null, cost: null } }
    ])
    expect(result.all.variant).toEqual({ verified: 2, ms: 1060, medianMs: 50, usefulMs: null, cost: null })
    expect(result.matched).toMatchObject({ pairs: 2, wins: 1, savedMs: -50, savedPercent: -5, variant: { medianMs: 525 } })
  })

  it('rejects duplicate pairs and inconsistent milestones, and leaves missing comparisons empty', () => {
    const run = { verified: false, ms: 100, usefulMs: null, cost: 0 }
    const pair = { id: 'one', control: run, variant: run }
    expect(pairedSummary([pair]).matched).toBeNull()
    expect(() => pairedSummary([pair, pair])).toThrow('repeated')
    expect(() => pairedSummary([{ ...pair, variant: { ...run, verified: true } }])).toThrow('Invalid')
    expect(() => pairedSummary([{ ...pair, variant: { ...run, usefulMs: 101 } }])).toThrow('Invalid')
  })

  it('counts the plan turn before the one that built', () => {
    const run = summarizeRun({ release: 'v1', name: 'a', turns: [
      turn([step(1, 'read_file')]),
      turn([step(1, 'write_file'), step(2, 'build'), step(3, 'playtest'), step(4, 'mobile_check'), step(5, 'playtest', false)])
    ] })
    expect(run).toMatchObject({ turnsToBuild: 1, minutes: 2, calls: 20, cost: 2, toolCalls: 6, failedToolCalls: 1, playtests: 2, mobileChecks: 1 })
  })

  it('reports a release by the spread of its runs', () => {
    const one = summarizeRun({ release: 'v1', name: 'a', turns: [turn([step(1, 'build')])] })
    const two = summarizeRun({ release: 'v1', name: 'b', turns: [turn([step(1, 'build')], { ms: 180_000 })] })
    const next = summarizeRun({ release: 'v2', name: 'c', turns: [turn([step(1, 'build')])] })
    const [v1, v2] = summarizeReleases([one, two, next])
    expect(v1.runs).toBe(2)
    expect(v1.minutes).toEqual({ mean: 2, min: 1, max: 3 })
    expect(v2.minutes).toEqual({ mean: 1, min: 1, max: 1 })
    const table = benchTable([v1, v2])
    expect(table).toContain('| v1 (2 runs) | v2 (1 runs) |')
    expect(table).toContain('| minutes | 2.0 (1.0–3.0) | 1.0 |')
  })
})
