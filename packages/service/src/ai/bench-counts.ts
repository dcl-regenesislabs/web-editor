// What a recorded turn did, counted from its two files (turns.jsonl and session.jsonl, as /admin/ serves them): the
// numbers a change to the assistant is judged by (docs/ASSISTANT-BENCHMARK.md). bench.ts compares releases on the turn
// records alone; every milestone here needs the transcript too.
import type { TurnRecord } from './session-log.ts'

export interface TurnCounts {
  /** Position in the recording, from 1. */
  turn: number
  /** The first turn that changed the scene or wrote a file; a plan question before it and follow-ups after it are not. */
  building: boolean
  outcome: string
  seconds: number
  /** The first request that put, moved or removed something in the scene and succeeded. */
  firstSceneChangeS: number | null
  /** Recorded at the first text delta when the turn has it; else the end of the first reply holding text, an upper bound. */
  firstTextS: number | null
  firstTextRecorded: boolean
  /** The first playtest result of the turn whose game state holds a scoring counter above zero. */
  firstScoredS: number | null
  /** Refused: answered with an error instead of a result (a rule on the steps, or a limit). Counted in failed too. */
  playScripts: { run: number; failed: number; refused: number }
  /** firstPassed is null when the turn ran none; the rules are those of its first failed check. */
  phoneChecks: { run: number; failed: number; firstPassed: boolean | null; firstFailureRules: string[] }
  /** Writers is what the turn was billed beyond its own transcript: the parallel model writers' replies; reviewer is the code review's. */
  output: { total: number; coordinator: number; compaction: number; writers: number; reviewer: number }
  /**
   * The code review beside the turn: answeredS from the turn's start; endWaitS what the turn's end waited for it, and sentBack
   * whether it sent the assistant back to decide; found, applied, kept and skipped count findings, not questions.
   */
  review: {
    outcome: string; seconds: number | null; answeredS: number | null; endWaitS: number | null; sentBack: boolean
    found: number; applied: number; kept: number; skipped: number; rules: string[]
  } | null
  pictures: { view: number; playtest: number; phone: number }
  compactions: number
  /** Findings of the turn's last scene check, its own call's or a build's; null when it ran none. */
  left: { blockers: number; warnings: number } | null
}

export interface CountOptions {
  /** Names of the game-state counters that mean the loop was completed, per prompt; any depth, any case. */
  scored?: readonly string[]
}

export const DEFAULT_SCORED: readonly string[] = ['served']
const FILE_WRITES = new Set(['write_file', 'edit_file'])
const SCENE_CHANGES = new Set(['createEntity', 'placePrefab', 'placeModel', 'buildModel', 'optimizeModel', 'move', 'setComponent',
  'removeComponent', 'deleteEntity', 'setParams', 'attachScript'])

type Json = Record<string, unknown>

const record = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const number = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : 0

/** Lines that do not parse are skipped: a crash can cut the last one short. */
export function parseJsonLines(text: string): unknown[] {
  const entries: unknown[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try { entries.push(JSON.parse(line)) } catch { /* partial line */ }
  }
  return entries
}

function parsed(text: string): Json | null {
  try {
    const value: unknown = JSON.parse(text)
    return record(value) ? value : null
  } catch { return null }
}

/** A run's turns: turns.jsonl as the service writes it, or the `{ turns }` that /admin/ answers. */
export function parseTurns(text: string): TurnRecord[] {
  const whole = parsed(text)
  return (whole !== null && Array.isArray(whole.turns) ? whole.turns : parseJsonLines(text)) as TurnRecord[]
}

/** Whether a game state holds one of the named counters above zero, at any depth. */
export function scoredIn(state: unknown, names: ReadonlySet<string>): boolean {
  if (Array.isArray(state)) return state.some((item) => scoredIn(item, names))
  if (!record(state)) return false
  return Object.entries(state).some(([key, value]) =>
    (typeof value === 'number' && value > 0 && names.has(key.toLowerCase())) || scoredIn(value, names))
}

// the tool's own answer: a model builds report or the code review's notes can follow it as text parts of their own
const answerOf = (content: Json[]): Json | null =>
  content.filter((part) => part.type === 'text').map((part) => parsed(String(part.text))).find((answer) => answer !== null) ?? null

function reviewOf(review: unknown): TurnCounts['review'] {
  if (!record(review)) return null
  const found = list(review.findings).filter(record).filter((finding) => typeof finding.id === 'string' && finding.id.startsWith('F'))
  const ms = typeof review.ms === 'number' ? review.ms : null
  return {
    outcome: String(review.outcome), seconds: ms === null ? null : ms / 1000,
    answeredS: ms === null || typeof review.startedMs !== 'number' ? null : (review.startedMs + ms) / 1000,
    endWaitS: typeof review.endWaitMs === 'number' ? review.endWaitMs / 1000 : null, sentBack: review.sentBack === true,
    found: found.length, applied: found.filter((finding) => finding.state === 'applied').length,
    kept: found.filter((finding) => finding.kept === true).length, skipped: found.filter((finding) => finding.state === 'skipped').length,
    rules: [...new Set(found.map((finding) => String(finding.rule)))]
  }
}

function findings(check: unknown): { blockers: number; warnings: number } | null {
  if (!record(check) || !Array.isArray(check.findings)) return null
  const levels = check.findings.map((finding) => record(finding) ? finding.level : undefined)
  return { blockers: levels.filter((level) => level === 'blocker').length, warnings: levels.filter((level) => level === 'warning').length }
}

// a build answers its scene check already sorted, at most 20 of each
function builtFindings(run: unknown): { blockers: number; warnings: number } | null {
  const check = record(run) ? run.check : undefined
  if (!record(check) || !Array.isArray(check.blockers) || !Array.isArray(check.warnings)) return null
  return { blockers: check.blockers.length, warnings: check.warnings.length }
}

interface Call { name: string; request: Json | null; scripted: boolean }

function countTurn(turn: TurnRecord, index: number, entries: Json[], scored: ReadonlySet<string>): { counts: TurnCounts; wrote: boolean } {
  const started = Date.parse(turn.startedAt)
  const at = (entry: Json): number => (Date.parse(String(entry.timestamp)) - started) / 1000
  const counts: TurnCounts = {
    turn: index + 1, building: false, outcome: turn.outcome, seconds: turn.ms / 1000,
    firstSceneChangeS: null, firstTextS: null, firstTextRecorded: false, firstScoredS: null,
    playScripts: { run: 0, failed: 0, refused: 0 },
    phoneChecks: { run: 0, failed: 0, firstPassed: null, firstFailureRules: [] },
    output: { total: number(turn.usage?.tokens?.output), coordinator: 0, compaction: 0, writers: 0, reviewer: number(turn.review?.usage?.output) },
    review: reviewOf(turn.review),
    pictures: { view: 0, playtest: 0, phone: 0 },
    compactions: 0, left: null
  }
  const calls = new Map<string, Call>()
  let wrote = false
  for (const entry of entries) {
    if (entry.type === 'compaction') {
      counts.compactions++
      counts.output.compaction += record(entry.usage) ? number(entry.usage.output) : 0
      continue
    }
    const message = entry.type === 'message' && record(entry.message) ? entry.message : null
    if (message === null) continue
    const content = list(message.content).filter(record)
    if (message.role === 'assistant') {
      counts.output.coordinator += record(message.usage) ? number(message.usage.output) : 0
      for (const part of content) {
        if (part.type === 'text' && typeof part.text === 'string' && part.text.trim() !== '') counts.firstTextS ??= at(entry)
        if (part.type !== 'toolCall' || typeof part.id !== 'string') continue
        const args = record(part.arguments) ? part.arguments : {}
        calls.set(part.id, { name: String(part.name), request: record(args.request) ? args.request : null, scripted: Array.isArray(args.steps) })
      }
      continue
    }
    if (message.role !== 'toolResult') continue
    const call = calls.get(String(message.toolCallId))
    if (call === undefined) continue
    const failed = message.isError === true
    const images = content.filter((part) => part.type === 'image').length
    const result = answerOf(content)
    if (FILE_WRITES.has(call.name) && !failed) wrote = true
    if (call.name === 'view') counts.pictures.view += images
    if (call.name === 'build' && !failed) counts.left = builtFindings(result?.run) ?? counts.left
    if (call.name === 'playtest') {
      counts.pictures.playtest += images
      if (call.scripted) {
        counts.playScripts.run++
        if (failed) counts.playScripts.refused++
        if (failed || result?.ok === false) counts.playScripts.failed++
      }
      if (record(result?.game) && scoredIn(result.game.state, scored)) counts.firstScoredS ??= at(entry)
    }
    if (call.name === 'mobile_check') {
      counts.pictures.phone += images
      const passed = !failed && result?.passed === true
      if (counts.phoneChecks.run++ === 0) counts.phoneChecks.firstPassed = passed
      if (!passed && counts.phoneChecks.failed++ === 0) {
        const rules = list(result?.issues).map((issue) => record(issue) && typeof issue.rule === 'string' ? issue.rule : '')
        counts.phoneChecks.firstFailureRules = [...new Set(rules.filter((rule) => rule !== ''))]
      }
    }
    if (call.name === 'scene_request' && call.request !== null && !failed) {
      const batch = call.request.type === 'batch'
      const items = batch ? list(call.request.requests) : [call.request]
      const answers = batch ? list(result?.results) : [{ ok: true, result }]
      items.forEach((item, i) => {
        const type = record(item) ? item.type : undefined
        const answer = answers[i]
        if (!record(answer) || answer.ok !== true) return
        if (typeof type === 'string' && SCENE_CHANGES.has(type)) counts.firstSceneChangeS ??= at(entry)
        if (type === 'check') counts.left = findings(answer.result) ?? counts.left
      })
    }
  }
  if (typeof turn.firstTextMs === 'number') {
    counts.firstTextS = turn.firstTextMs / 1000
    counts.firstTextRecorded = true
  }
  counts.output.writers = Math.max(0, counts.output.total - counts.output.coordinator - counts.output.compaction - counts.output.reviewer)
  return { counts, wrote: wrote || counts.firstSceneChangeS !== null }
}

/** One row per turn of a recording. A transcript entry belongs to the turn it was written during. */
export function countRecording(turns: TurnRecord[], transcript: unknown[], options: CountOptions = {}): TurnCounts[] {
  const scored = new Set((options.scored ?? DEFAULT_SCORED).map((name) => name.toLowerCase()))
  const starts = turns.map((turn) => Date.parse(turn.startedAt))
  const perTurn: Json[][] = turns.map(() => [])
  for (const entry of transcript) {
    if (!record(entry)) continue
    const time = Date.parse(String(entry.timestamp))
    let owner = -1
    starts.forEach((start, i) => { if (time >= start) owner = i })
    if (owner !== -1) perTurn[owner].push(entry)
  }
  const counted = turns.map((turn, i) => countTurn(turn, i, perTurn[i], scored))
  const first = counted.findIndex((turn) => turn.wrote)
  return counted.map(({ counts }, i) => ({ ...counts, building: i === first }))
}

export interface CountedRun { name: string; turns: TurnCounts[] }

const seconds = (value: number | null): string => value === null ? 'never' : value.toFixed(0)
const reviewed = (review: TurnCounts['review']): string => review === null ? '-' : review.outcome === 'not_run' ? 'not run'
  : `${review.outcome}${review.answeredS === null ? '' : ` at ${review.answeredS.toFixed(0)} s`}: ${review.found} found, ${review.applied} applied ` +
    `(${review.kept} kept), ${review.skipped} skipped${review.endWaitS === null ? '' : `; waited ${review.endWaitS.toFixed(0)} s at the end`}` +
    `${review.sentBack ? '; sent back' : ''}${review.rules.length > 0 ? `; ${review.rules.join(' ')}` : ''}`
const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function reached(label: string, values: Array<number | null>): string {
  const hit = values.filter((value): value is number => value !== null)
  const never = values.length - hit.length
  if (hit.length === 0) return `${label}: never in ${values.length}`
  return `${label}: ${seconds(Math.min(...hit))} to ${seconds(Math.max(...hit))} s, median ${seconds(median(hit))} s of the ${hit.length} that reached it; never in ${never} of ${values.length}`
}

/** A markdown table, one row per turn, and the totals over the building turns: the figures a round is quoted by. */
export function countsTable(runs: CountedRun[]): string {
  const head = ['Run', 'Turn', 'Outcome', 'Turn s', 'First scene change s', 'First text s', 'First scored s', 'Play scripts failed (refused)',
    'Phone checks failed', 'First phone failure', 'Output tokens', 'Coordinator', 'Writers', 'Reviewer', 'Summaries', 'Pictures view/play/phone', 'Compactions',
    'Warnings left', 'Code review']
  const rows = runs.flatMap((run) => run.turns.map((turn) => [
    run.name, `${turn.turn}${turn.building ? ' (build)' : ''}`, turn.outcome, turn.seconds.toFixed(0), seconds(turn.firstSceneChangeS),
    turn.firstTextS === null ? 'never' : `${turn.firstTextRecorded ? '' : '≤'}${turn.firstTextS.toFixed(0)}`, seconds(turn.firstScoredS),
    `${turn.playScripts.failed} of ${turn.playScripts.run} (${turn.playScripts.refused})`,
    `${turn.phoneChecks.failed} of ${turn.phoneChecks.run}`, turn.phoneChecks.firstFailureRules.join(' ') || '-',
    turn.output.total, turn.output.coordinator, turn.output.writers, turn.output.reviewer, turn.output.compaction,
    `${turn.pictures.view}/${turn.pictures.playtest}/${turn.pictures.phone}`, turn.compactions,
    turn.left === null ? 'no check' : `${turn.left.warnings}${turn.left.blockers > 0 ? ` (+${turn.left.blockers} blockers)` : ''}`, reviewed(turn.review)
  ].map(String)))
  const table = [head, head.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')
  const builds = runs.flatMap((run) => run.turns.filter((turn) => turn.building))
  if (builds.length === 0) return table
  const sum = (pick: (turn: TurnCounts) => number) => builds.reduce((total, turn) => total + pick(turn), 0)
  const checked = builds.filter((turn) => turn.phoneChecks.firstPassed !== null)
  const totals = [
    `Building turns: ${builds.length}`,
    reached('First scene change', builds.map((turn) => turn.firstSceneChangeS)),
    reached('First scored', builds.map((turn) => turn.firstScoredS)),
    `Play scripts failed: ${sum((turn) => turn.playScripts.failed)} of ${sum((turn) => turn.playScripts.run)} (${sum((turn) => turn.playScripts.refused)} refused)`,
    `Phone checks failed: ${sum((turn) => turn.phoneChecks.failed)} of ${sum((turn) => turn.phoneChecks.run)}; the first check passed in ${checked.filter((turn) => turn.phoneChecks.firstPassed === true).length} of ${checked.length}`
  ]
  const reviews = builds.flatMap((turn) => turn.review === null ? [] : [turn.review])
  if (reviews.length > 0) {
    const total = (pick: (review: NonNullable<TurnCounts['review']>) => number) => reviews.reduce((all, review) => all + pick(review), 0)
    totals.push(`Code reviews done: ${reviews.filter((review) => review.outcome === 'done').length} of ${reviews.length}; ${total((review) => review.found)} found, ` +
      `${total((review) => review.applied)} applied (${total((review) => review.kept)} kept), ${total((review) => review.skipped)} skipped; ` +
      `${seconds(total((review) => review.endWaitS ?? 0))} s waited at turn ends; sent back in ${reviews.filter((review) => review.sentBack).length} of ${reviews.length}`)
  }
  return `${table}\n\n${totals.map((line) => `- ${line}`).join('\n')}`
}
