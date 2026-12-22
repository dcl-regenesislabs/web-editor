import { object } from '../../../contract/src/assistant.ts'
import type { WindowSample } from '../../../contract/src/assistant.ts'
import type { StepRecord } from './session-log.ts'

const VISIBILITY = ['visible', 'hidden', 'mixed'] as const
const FOCUS = ['focused', 'unfocused', 'mixed'] as const
const MAX_MS = 60 * 60_000
// a focused window draws 60 or more; one covered by another is held to about one
const SLOW_FRAMES_PER_SECOND = 10

const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_MS

/** What the browser reported about its window, or nothing when it is not one: it comes from the page. */
export function windowSample(raw: unknown): WindowSample | undefined {
  if (!object(raw)) return undefined
  const visibility = VISIBILITY.find((value) => value === raw.visibility)
  const focus = FOCUS.find((value) => value === raw.focus)
  const { ms, frames, maxGapMs } = raw
  if (visibility === undefined || focus === undefined || !count(ms) || !count(frames) || !count(maxGapMs)) return undefined
  return { visibility, focus, ms, frames, maxGapMs }
}

/** The step log line's part. */
export function windowNote(sample: WindowSample | undefined): string {
  return sample === undefined ? '' : ` window=${sample.visibility}/${sample.focus} frames=${sample.frames} max_gap_ms=${sample.maxGapMs}`
}

/** The turn log line's part: the tool time spent with the window drawing under 10 frames a second, of the time it was watched. */
export function slowWindow(steps: StepRecord[]): string {
  let watched = 0
  let slow = 0
  for (const { window: sample } of steps) {
    if (sample === undefined) continue
    watched += sample.ms
    if (sample.frames * 1000 < SLOW_FRAMES_PER_SECOND * sample.ms) slow += sample.ms
  }
  return watched === 0 ? '' : ` window_slow_ms=${slow} window_watched_ms=${watched}`
}
