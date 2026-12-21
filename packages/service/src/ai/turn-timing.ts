import type { Measurements } from './measurements.ts'
import { changesScene } from './game-review.ts'

/** What one coordinator call was for, from its tool calls and where the turn stood:
 *  `build` until the first clean build; after it `loopCheck` (a playtest with steps beyond start and stop),
 *  `repair` (anything that writes files, the scene or art), `checks` (the rest); `recovery` once the service asked
 *  for missing validation; `reply` for a call that asked for no tool; `unfinished` for one the turn ended during. */
export type Phase = 'build' | 'loopCheck' | 'repair' | 'checks' | 'recovery' | 'reply' | 'unfinished'
export interface PhaseSpend { calls: number; ms: number; output: number; cacheRead: number }
export interface ToolCallShape { name: string; arguments: unknown }

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const WRITES = new Set(['write_file', 'edit_file', 'build_models', 'write_modules'])
function writes(call: ToolCallShape): boolean {
  const args = record(call.arguments) ? call.arguments : {}
  if (WRITES.has(call.name)) return true
  // a plan alone writes nothing; one that starts modules or models does
  if (call.name === 'plan_game') return args.modules !== undefined || args.models !== undefined
  if (call.name === 'asset_request') return args.action === 'import_prefab' || args.action === 'import_animation'
  return call.name === 'scene_request' && changesScene(args.request)
}
function loopCheck(call: ToolCallShape): boolean {
  const args = record(call.arguments) ? call.arguments : {}
  // a proxy: a scripted play beyond start and stop, which is what a LOOP CHECK is
  return call.name === 'playtest' && args.action === 'steps' && Array.isArray(args.steps) &&
    args.steps.some((step) => !record(step) || (step.action !== 'start' && step.action !== 'stop'))
}

export function phaseOf(calls: ToolCallShape[], state: { clean: boolean; recovering: boolean }): Phase {
  if (calls.length === 0) return 'reply'
  if (state.recovering) return 'recovery'
  if (!state.clean) return 'build'
  if (calls.some(writes)) return 'repair'
  return calls.some(loopCheck) ? 'loopCheck' : 'checks'
}

/** The coordinator's model calls and tokens at one moment of the conversation. */
export interface CoordinatorTally { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number }

/** Where a turn's wall time went and what the coordinator spent on it. Shape and timing only, never content.
 *  Times run from the agent's prompt, after the connection started the turn and restored the conversation. */
export interface TurnTiming {
  measurements?: Measurements
  ms: number
  /** From the turn's start to the first build that compiled, ran without errors and passed the scene check. */
  firstCleanBuildMs?: number
  /** First image returned by a named scene view, before appending studio images. */
  firstEntityPictureMs?: number
  /** First model accepted into the writer queue after placement. */
  firstModelQueuedMs?: number
  /** The coordinator's replies alone; the turn's usage minus this is what the writers and compaction spent. */
  coordinator: CoordinatorTally
  /** The coordinator's share until the first clean build. */
  beforeCleanBuild?: CoordinatorTally
  /** ms a tool stood waiting before it ran: `<tool>:art` on model builds, `<tool>:modules` on game modules;
   *  `reply` is the wait for both before the assistant was sent back or the turn could end. */
  waits: Record<string, number>
  /** Elapsed time with at least one tool waiting for game modules. Absent on older turns. */
  moduleWaitWallMs?: number
  /** How often each check ran and for how long: the art and module waits excluded, the editor's tool queue included, a
   *  failed or timed-out call counted. Calls of one message run in parallel, so the sum can exceed the turn's `ms`. The
   *  record's `steps` stay the authority on each call; this groups them as the service saw them. */
  checks: Record<string, { count: number; ms: number }>
  /** Messages the service sent the assistant after it stopped, as attempted: reports, validation recovery, review questions. */
  followUps: number
  /** Of those, the ones that asked for missing validation or a review answer. */
  sentBack: number
  /** Each coordinator call's phase, with the wall time from its request to the next call's request: its tools, and any
   *  follow-up or compaction before the next call, included. */
  phases: Partial<Record<Phase, PhaseSpend>>
}

const CHECKS = new Set(['build', 'mobile_check', 'playtest', 'view'])
const NONE: CoordinatorTally = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const minus = (a: CoordinatorTally, b: CoordinatorTally): CoordinatorTally => ({
  calls: a.calls - b.calls, input: a.input - b.input, output: a.output - b.output,
  cacheRead: a.cacheRead - b.cacheRead, cacheWrite: a.cacheWrite - b.cacheWrite
})

/** Collects one turn's timing; `tally` reads the coordinator's running totals. */
export function turnTiming(tally: () => CoordinatorTally, now: () => number = Date.now) {
  let started: number | undefined
  let firstEntityPictureMs: number | undefined
  let firstModelQueuedMs: number | undefined
  let base = NONE
  let clean: { ms: number; at: CoordinatorTally } | undefined
  let waits: Record<string, number> = {}
  let moduleWait = { active: 0, since: 0, ms: 0 }
  let checks: TurnTiming['checks'] = {}
  let followUps = 0
  let sentBack = 0
  let phases: TurnTiming['phases'] = {}
  let recovering = false
  let open: { phase: Phase; from: number } | undefined
  const close = () => {
    if (open === undefined) return
    const spend = phases[open.phase] ??= { calls: 0, ms: 0, output: 0, cacheRead: 0 }
    spend.ms += now() - open.from
    open = undefined
  }
  let callStart: number | undefined
  return {
    begin(): void {
      started = now()
      firstEntityPictureMs = undefined
      firstModelQueuedMs = undefined
      base = tally()
      clean = undefined
      waits = {}
      moduleWait = { active: 0, since: 0, ms: 0 }
      checks = {}
      followUps = sentBack = 0
      phases = {}
      recovering = false
      open = callStart = undefined
    },
    modelQueued() {
      if (started !== undefined) firstModelQueuedMs ??= now() - started
    },
    entityPicture() {
      if (started !== undefined) firstEntityPictureMs ??= now() - started
    },
    /** The agent is about to ask the model: the previous call's phase ends here. */
    calling(): void {
      close()
      callStart = now()
    },
    /** A coordinator call ended with these tool calls and this usage; `failed` when it ended in an error or was aborted. */
    called(calls: ToolCallShape[], usage: { output: number; cacheRead: number }, failed = false): void {
      if (started === undefined) return
      // a failed call asked for nothing it got, and its time may hold the provider's retries
      const phase = failed ? 'unfinished' : phaseOf(calls, { clean: clean !== undefined, recovering })
      const spend = phases[phase] ??= { calls: 0, ms: 0, output: 0, cacheRead: 0 }
      spend.calls++
      spend.output += usage.output
      spend.cacheRead += usage.cacheRead
      open = { phase, from: callStart ?? now() }
      callStart = undefined
    },
    /** The service asked for missing validation: what follows is recovery. */
    recover(): void { recovering = true },
    async wait(key: string, pending: Promise<unknown> | undefined): Promise<void> {
      if (pending === undefined) return
      const from = now()
      const owner = waits
      const group = key.endsWith(':modules') ? moduleWait : undefined
      if (group && group.active++ === 0) group.since = from
      try {
        await pending
      } finally {
        const to = now()
        if (group && --group.active === 0) group.ms += Math.max(0, to - group.since)
        if (to > from) owner[key] = (owner[key] ?? 0) + to - from
      }
    },
    /** A tool the coordinator ran; `cleanBuild` says whether it was a build that came back clean. */
    ran(tool: string, ms: number, cleanBuild: boolean): void {
      if (CHECKS.has(tool)) {
        const entry = checks[tool] ??= { count: 0, ms: 0 }
        entry.count++
        entry.ms += ms
      }
      if (cleanBuild && clean === undefined && started !== undefined) clean = { ms: now() - started, at: tally() }
    },
    followUp(asked: boolean): void {
      followUps++
      if (asked) sentBack++
    },
    /** The turn since `begin`, once. */
    take(): TurnTiming | undefined {
      if (started === undefined) return undefined
      close()
      if (callStart !== undefined) {
        const spend = phases.unfinished ??= { calls: 0, ms: 0, output: 0, cacheRead: 0 }
        spend.calls++
        spend.ms += now() - callStart
        callStart = undefined
      }
      const end = now()
      const timing: TurnTiming = {
        ms: end - started, coordinator: minus(tally(), base), waits: { ...waits }, checks, followUps, sentBack, phases,
        moduleWaitWallMs: moduleWait.ms + (moduleWait.active ? Math.max(0, end - moduleWait.since) : 0),
        ...firstEntityPictureMs === undefined ? {} : { firstEntityPictureMs },
        ...firstModelQueuedMs === undefined ? {} : { firstModelQueuedMs },
        ...clean === undefined ? {} : { firstCleanBuildMs: clean.ms, beforeCleanBuild: minus(clean.at, base) }
      }
      started = undefined
      return timing
    }
  }
}

/** The turn log's summary: totals only, the session log keeps the breakdown. */
export function timingLine(timing: TurnTiming): string {
  const waited = (suffix: string) => Object.entries(timing.waits).reduce((sum, [key, ms]) => key.endsWith(suffix) ? sum + ms : sum, 0)
  const checked = Object.values(timing.checks).reduce((sum, check) => sum + check.ms, 0)
  return `first_clean_build_ms=${timing.firstCleanBuildMs ?? 'none'} wait_art_ms=${waited(':art')} wait_modules_ms=${waited(':modules')} ` +
    `wait_reply_ms=${timing.waits.reply ?? 0} checks_ms=${checked} coordinator_calls=${timing.coordinator.calls} ` +
    `coordinator_cache_read=${timing.coordinator.cacheRead} follow_ups=${timing.followUps} sent_back=${timing.sentBack}` +
    ` phases=${Object.entries(timing.phases).map(([phase, spend]) => `${phase}:${spend.calls}/${spend.ms}ms`).join(',') || 'none'}`
}
