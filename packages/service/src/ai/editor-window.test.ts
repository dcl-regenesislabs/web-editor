import { expect, it } from 'vitest'
import { slowWindow, windowNote, windowSample } from './editor-window.ts'
import type { StepRecord } from './session-log.ts'

const sample = { visibility: 'visible', focus: 'unfocused', ms: 2000, frames: 2, maxGapMs: 1000 } as const
const step = (window?: StepRecord['window']): StepRecord => ({ n: 1, tool: 'scene_request', thinkMs: 0, toolMs: 2000, ok: true, chars: 2, ...window && { window } })

it('keeps only the known fields of what the page reports', () => {
  expect(windowSample({ ...sample, title: 'My secret scene' })).toEqual(sample)
  expect(windowNote(sample)).toBe(' window=visible/unfocused frames=2 max_gap_ms=1000')
  expect(windowNote(undefined)).toBe('')
})

it.each([
  undefined, null, 'visible', [], {}, { ...sample, visibility: 'covered' }, { ...sample, focus: true }, { ...sample, ms: -1 },
  { ...sample, frames: 1.5 }, { ...sample, maxGapMs: Infinity }, { ...sample, ms: 3_600_001 }, { ...sample, frames: '2' }
])('drops a report it cannot read: %j', (raw) => {
  expect(windowSample(raw)).toBeUndefined()
})

it('adds up the tool time a window that barely drew took, and leaves out one that only froze for a moment', () => {
  const froze = { ...sample, focus: 'focused', ms: 3000, frames: 100, maxGapMs: 1200 } as const
  expect(slowWindow([step(sample), step(froze), step()])).toBe(' window_slow_ms=2000 window_watched_ms=5000')
  expect(slowWindow([step()])).toBe('')
})
