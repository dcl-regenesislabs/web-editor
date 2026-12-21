// The same prompt run several times per release, compared: one run varies too much between model samples to say a
// change helped, so a release is judged on the spread of its runs (docs/ASSISTANT-BENCHMARK.md).
import type { TurnRecord } from './session-log.ts'

export interface GradedRun {
  ms: number
  usefulMs: number | null
  verified: boolean
  cost: number | null
}

export interface BenchPair {
  id: string
  control: GradedRun
  variant: GradedRun
}

// Keep failed attempts in the totals. Compare speed on matched, verified work only.
export function pairedSummary(pairs: BenchPair[]) {
  if (!pairs.length) throw Error('No benchmark pairs')
  const ids = new Set<string>()
  for (const { id, control, variant } of pairs) {
    if (typeof id !== 'string' || !id || ids.has(id)) throw Error('Missing or repeated pair id')
    ids.add(id)
    for (const run of [control, variant]) {
      if (!run || !Number.isSafeInteger(run.ms) || run.ms <= 0 || typeof run.verified !== 'boolean' ||
          (run.cost !== null && (!Number.isFinite(run.cost) || run.cost < 0)) ||
          (run.usefulMs !== null && (!Number.isSafeInteger(run.usefulMs) || run.usefulMs < 0 || run.usefulMs > run.ms)) ||
          (run.verified && run.usefulMs === null)) throw Error('Invalid benchmark result for ' + id)
    }
  }
  const matched = pairs.filter(p => p.control.verified && p.variant.verified)
  function totals(group: BenchPair[], key: 'control' | 'variant') {
    const runs = group.map(pair => pair[key])
    const times = runs.map(r => r.ms).sort((a, b) => a - b)
    const mid = Math.floor(times.length / 2)
    return {
      verified: runs.filter(r => r.verified).length,
      ms: times.reduce((sum, ms) => sum + ms, 0),
      medianMs: times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2,
      usefulMs: runs.every(r => r.usefulMs !== null) ? runs.reduce((sum, r) => sum + (r.usefulMs ?? 0), 0) : null,
      cost: runs.every(r => r.cost !== null) ? runs.reduce((sum, r) => sum + (r.cost ?? 0), 0) : null
    }
  }
  const all = { pairs: pairs.length, control: totals(pairs, 'control'), variant: totals(pairs, 'variant') }
  if (!matched.length) return { all, matched: null }
  const control = totals(matched, 'control')
  const variant = totals(matched, 'variant')
  const savedMs = control.ms - variant.ms
  return {
    all,
    matched: {
      pairs: matched.length, control, variant, savedMs, savedPercent: 100 * savedMs / control.ms,
      wins: matched.filter(p => p.variant.ms < p.control.ms).length
    }
  }
}

export interface BenchRun {
  release: string
  name: string
  turns: TurnRecord[]
}

export interface RunSummary {
  release: string
  name: string
  /** Turns before the one that built: a plan question is one. */
  turnsToBuild: number
  minutes: number
  calls: number
  cost: number
  toolCalls: number
  failedToolCalls: number
  failedBuilds: number
  playtests: number
  mobileChecks: number
  /** Context the model re-read from the cache, the bulk of the cost. */
  cacheReadTokens: number
  outputTokens: number
}

export interface Spread { mean: number; min: number; max: number }

export type ReleaseSummary = { release: string; runs: number } & Record<Exclude<keyof RunSummary, 'release' | 'name'>, Spread>

const BUILDING = new Set(['write_file', 'edit_file', 'scene_request', 'build'])

export function summarizeRun(run: BenchRun): RunSummary {
  const sum = (pick: (turn: TurnRecord) => number) => run.turns.reduce((total, turn) => total + pick(turn), 0)
  const steps = run.turns.flatMap((turn) => turn.steps)
  const building = run.turns.findIndex((turn) => turn.steps.some((step) => BUILDING.has(step.tool)))
  return {
    release: run.release,
    name: run.name,
    turnsToBuild: building === -1 ? run.turns.length : building,
    minutes: sum((turn) => turn.ms) / 60_000,
    calls: sum((turn) => turn.usage?.calls ?? 0),
    cost: sum((turn) => turn.usage?.cost ?? 0),
    toolCalls: sum((turn) => turn.toolCalls),
    failedToolCalls: sum((turn) => turn.failedToolCalls),
    failedBuilds: sum((turn) => turn.failedBuilds),
    playtests: steps.filter((step) => step.tool === 'playtest').length,
    mobileChecks: steps.filter((step) => step.tool === 'mobile_check').length,
    cacheReadTokens: sum((turn) => turn.usage?.tokens?.cacheRead ?? 0),
    outputTokens: sum((turn) => turn.usage?.tokens?.output ?? 0)
  }
}

const METRICS = ['turnsToBuild', 'minutes', 'calls', 'cost', 'toolCalls', 'failedToolCalls', 'failedBuilds', 'playtests',
  'mobileChecks', 'cacheReadTokens', 'outputTokens'] as const

export function summarizeReleases(runs: RunSummary[]): ReleaseSummary[] {
  const releases = [...new Set(runs.map((run) => run.release))]
  return releases.map((release) => {
    const mine = runs.filter((run) => run.release === release)
    const spread = (metric: typeof METRICS[number]): Spread => {
      const values = mine.map((run) => run[metric])
      return { mean: values.reduce((a, b) => a + b, 0) / values.length, min: Math.min(...values), max: Math.max(...values) }
    }
    return { release, runs: mine.length, ...Object.fromEntries(METRICS.map((metric) => [metric, spread(metric)])) } as ReleaseSummary
  })
}

function format(metric: typeof METRICS[number], value: number): string {
  if (metric === 'cost') return value.toFixed(2)
  if (metric === 'minutes') return value.toFixed(1)
  if (metric === 'cacheReadTokens' || metric === 'outputTokens') return `${(value / 1000).toFixed(0)}k`
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/** A markdown table: one row per metric, one column per release, mean with min–max when the runs differ. */
export function benchTable(releases: ReleaseSummary[]): string {
  const head = `| | ${releases.map((release) => `${release.release} (${release.runs} runs)`).join(' | ')} |`
  const rule = `|---|${releases.map(() => '---|').join('')}`
  const rows = METRICS.map((metric) => `| ${metric} | ${releases.map((release) => {
    const { mean, min, max } = release[metric]
    return min === max ? format(metric, mean) : `${format(metric, mean)} (${format(metric, min)}–${format(metric, max)})`
  }).join(' | ')} |`)
  return [head, rule, ...rows].join('\n')
}
