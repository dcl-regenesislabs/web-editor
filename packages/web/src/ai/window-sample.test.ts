import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchWindow } from './window-sample'

let frame: (() => void) | null
let tab: EventTarget & { visibilityState: string; hasFocus: () => boolean }
let view: EventTarget

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] })
  frame = null
  tab = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => true })
  view = new EventTarget()
  vi.stubGlobal('document', tab)
  vi.stubGlobal('window', view)
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => { frame = draw; return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => { frame = null })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function draw(times: number, everyMs: number): void {
  for (let i = 0; i < times; i++) {
    vi.advanceTimersByTime(everyMs)
    frame?.()
  }
}

it('tells a covered window from one that draws, though the browser calls both visible', () => {
  const drawing = watchWindow()
  draw(100, 20)
  expect(drawing()).toEqual({ visibility: 'visible', focus: 'focused', ms: 2000, frames: 100, maxGapMs: 20 })
  tab.hasFocus = () => false
  const covered = watchWindow()
  draw(2, 1000)
  expect(covered()).toEqual({ visibility: 'visible', focus: 'unfocused', ms: 2000, frames: 2, maxGapMs: 1000 })
})

it('counts the time since the last frame, so a window that stopped drawing shows its whole gap', () => {
  tab.visibilityState = 'hidden'
  const finish = watchWindow()
  vi.advanceTimersByTime(3000)
  expect(finish()).toEqual({ visibility: 'hidden', focus: 'focused', ms: 3000, frames: 0, maxGapMs: 3000 })
})

it('says when visibility or focus changed on the way, and stops watching once finished', () => {
  const finish = watchWindow()
  draw(30, 20)
  tab.dispatchEvent(new Event('visibilitychange'))
  view.dispatchEvent(new Event('blur'))
  expect(finish()).toMatchObject({ visibility: 'mixed', focus: 'mixed', frames: 30 })
  expect(frame).toBe(null)
})

it('answers nothing for a call too short to tell, or where there is no window', () => {
  const short = watchWindow()
  draw(5, 20)
  expect(short()).toBeUndefined()
  vi.unstubAllGlobals()
  expect(watchWindow()()).toBeUndefined()
})
