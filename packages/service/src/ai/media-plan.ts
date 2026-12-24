import { object } from '../../../contract/src/assistant.ts'
import { codexAccountId } from './images.ts'

// Codex reads its plan history here (codex-rs/backend-client/src/client/plan_history.rs): hundredths of a percent,
// by model, where the live usage reading moves in whole points, too coarse for one image or sound. ChatGPT brings it
// up to date about once a day (data_as_of)
export const PLAN_HISTORY_URL = 'https://chatgpt.com/backend-api/wham/usage/plan_limit_history?days=7'
const WEEK_MINUTES = 7 * 24 * 60
const TIMEOUT_MS = 15_000

export interface MediaPlanView {
  /** Of the weekly allowance of the ChatGPT account images and sounds run on, shared with anything else signed in to it. */
  weeklyPercent: number | null
  resetsAt: string | null
  /** What the plan says it went to, largest first. */
  models: Array<{ model: string; percent: number }>
  /** Use after this is not in the reading yet. */
  asOf: string | null
  /** When ChatGPT last answered. */
  checkedAt: string | null
}

export interface MediaPlan {
  view(): MediaPlanView
  /** Asks ChatGPT again; a failure keeps the last reading. */
  refresh(): Promise<void>
}

export const NO_MEDIA_PLAN: MediaPlanView = { weeklyPercent: null, resetsAt: null, models: [], asOf: null, checkedAt: null }

const percent = (basisPoints: unknown): number | null =>
  typeof basisPoints === 'number' && Number.isFinite(basisPoints) ? Math.round(basisPoints * 100) / 10_000 : null

/** The current week of a plan history answer; null when it has none. */
export function readPlanHistory(answer: unknown, now: number): Omit<MediaPlanView, 'checkedAt'> | null {
  const periods = object(answer) && Array.isArray(answer.periods) ? answer.periods.filter(object) : []
  const week = periods.find((period) => period.window_minutes === WEEK_MINUTES &&
    Date.parse(String(period.starts_at)) <= now && now < Date.parse(String(period.ends_at)))
  if (week === undefined) return null
  const breakdowns = Array.isArray(week.breakdowns) ? week.breakdowns.filter(object) : []
  const rows = breakdowns.find((breakdown) => breakdown.dimension === 'model')?.rows
  const models = (Array.isArray(rows) ? rows.filter(object) : [])
    .map((row) => ({ model: String(row.key), percent: percent(row.basis_points) ?? 0 }))
    .sort((a, b) => b.percent - a.percent)
  const asOf = object(answer) && typeof answer.data_as_of === 'string' ? answer.data_as_of : null
  return { weeklyPercent: percent(week.used_basis_points), resetsAt: new Date(Date.parse(String(week.ends_at))).toISOString(), models, asOf }
}

export function createMediaPlan(options: { token(signal?: AbortSignal): Promise<string>; logError?: (message: string) => void; now?: () => number }): MediaPlan {
  const now = options.now ?? Date.now
  let view = NO_MEDIA_PLAN
  let failing = false
  return {
    view: () => view,
    async refresh() {
      try {
        const signal = AbortSignal.timeout(TIMEOUT_MS)
        const token = await options.token(signal)
        const response = await fetch(PLAN_HISTORY_URL, {
          signal, headers: { authorization: `Bearer ${token}`, 'chatgpt-account-id': codexAccountId(token), originator: 'pi', accept: 'application/json' }
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const reading = readPlanHistory(await response.json(), now())
        if (reading === null) throw new Error('no current week in the answer')
        view = { ...reading, checkedAt: new Date(now()).toISOString() }
        failing = false
      } catch (error) {
        // every five minutes: say it once per outage
        if (!failing) options.logError?.(`The ChatGPT plan reading failed: ${error instanceof Error ? error.message : String(error)}`)
        failing = true
      }
    }
  }
}
