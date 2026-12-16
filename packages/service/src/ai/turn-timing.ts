/** The coordinator's model calls and tokens at one moment of the conversation. */
export interface CoordinatorTally { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number }

/** Where a turn's wall time went and what the coordinator spent on it. Shape and timing only, never content.
 *  Times run from the agent's prompt, after the connection started the turn and restored the conversation. */
export interface TurnTiming {
  ms: number
  /** From the turn's start to the first build that compiled, ran without errors and passed the scene check. */
  firstCleanBuildMs?: number
  /** The coordinator's replies alone; the turn's usage minus this is what the writers and compaction spent. */
  coordinator: CoordinatorTally
  /** The coordinator's share until the first clean build. */
  beforeCleanBuild?: CoordinatorTally
  /** ms a tool stood waiting before it ran: `<tool>:art` on model builds, `<tool>:modules` on game modules;
   *  `reply` is the wait for both before the assistant was sent back or the turn could end. */
  waits: Record<string, number>
  /** How often each check ran and for how long: the art and module waits excluded, the editor's tool queue included. */
  checks: Record<string, { count: number; ms: number }>
  /** Messages the service sent the assistant after it stopped, as attempted: reports, validation recovery, review questions. */
  followUps: number
  /** Of those, the ones that asked for missing validation or a review answer. */
  sentBack: number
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
  let base = NONE
  let clean: { ms: number; at: CoordinatorTally } | undefined
  let waits: Record<string, number> = {}
  let checks: TurnTiming['checks'] = {}
  let followUps = 0
  let sentBack = 0
  return {
    begin(): void {
      started = now()
      base = tally()
      clean = undefined
      waits = {}
      checks = {}
      followUps = sentBack = 0
    },
    async wait(key: string, pending: Promise<unknown> | undefined): Promise<void> {
      if (pending === undefined) return
      const from = now()
      try {
        await pending
      } finally {
        const ms = now() - from
        if (ms > 0) waits[key] = (waits[key] ?? 0) + ms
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
      const timing: TurnTiming = {
        ms: now() - started, coordinator: minus(tally(), base), waits, checks, followUps, sentBack,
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
    `coordinator_cache_read=${timing.coordinator.cacheRead} follow_ups=${timing.followUps} sent_back=${timing.sentBack}`
}
