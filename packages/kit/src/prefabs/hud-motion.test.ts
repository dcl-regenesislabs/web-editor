import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BAR, barMotion, dropIn, hop, medalIn, shimmer } from '../../runtime-modules/pure/uiMotion'
import { WindowMotion, WindowMotionEnd, barShown, countedValue, raisedFor } from '../../runtime-modules/uiMotion'

describe('the motion of the drawn HUD', () => {
  it('drops a hit at once, and keeps what was lost behind it before it drains', () => {
    const hit = { from: 0.8, to: 0.3, trail: 0.8, hit: true }
    expect(barMotion(hit, 0)).toEqual({ share: 0.8, trail: 0.8, flash: 1 })
    expect(barMotion(hit, 0.2).share).toBeCloseTo(0.3)
    expect(barMotion(hit, 0.2).trail).toBe(0.8)
    const end = barMotion(hit, BAR.hold + BAR.drain)
    expect(end.share).toBeCloseTo(0.3)
    expect(end.trail).toBeCloseTo(0.3)
    expect(end.flash).toBe(0)
  })

  it('has a coin leave its place and come back to it', () => {
    expect([hop(-1), hop(0), hop(0.55), hop(999)]).toEqual([0, 0, 0, 0])
    expect(hop(0.17)).toBeGreaterThan(hop(0.45))
    for (let t = 0; t < 0.6; t += 0.01) expect(hop(t)).toBeGreaterThanOrEqual(0)
  })

  it('brings the medals in from the third to the first, and leaves them whole', () => {
    expect([1, 2, 3].map((rank) => medalIn(0.4, rank) > 0)).toEqual([false, false, true])
    expect([1, 2, 3].map((rank) => medalIn(999, rank))).toEqual([1, 1, 1])
  })

  it('starts a banner off its place and lands it there', () => {
    expect(dropIn(0)).toBeCloseTo(1)
    expect(dropIn(9)).toBe(0)
  })

  it('spaces glints as asked', () => {
    expect(shimmer(5.35, 5)).toBeCloseTo(0.5)
    expect(shimmer(3, 5)).toBeNull()
  })
})

describe('a bar over time', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000) })
  afterEach(() => { vi.useRealTimers() })

  it('stands still the first time, slides to a change and never leaves 0 to 1', () => {
    expect(barShown('a', 0.7)).toEqual({ share: 0.7, trail: 0.7, flash: 0 })
    expect(barShown('a', 5).share).toBeCloseTo(0.7)
    vi.advanceTimersByTime(1000)
    expect(barShown('a', 5).share).toBe(1)
    expect(barShown('b', Number.NaN).share).toBe(0)
  })

  it('takes a second hit from where the first left it', () => {
    barShown('c', 0.9)
    barShown('c', 0.6)
    vi.advanceTimersByTime(200)
    const second = barShown('c', 0.2)
    expect(second.share).toBeCloseTo(0.6)
    expect(second.trail).toBeCloseTo(0.9)
  })

  it('follows a countdown closely without a flash on every frame', () => {
    let share = 1
    barShown('d', share)
    for (let frame = 0; frame < 60; frame++) {
      vi.advanceTimersByTime(16)
      share -= 0.002
      const shown = barShown('d', share)
      expect(shown.flash).toBe(0)
      expect(Math.abs(shown.share - share)).toBeLessThan(0.02)
    }
  })

  it('tells a value that went up from one that went down or is no number', () => {
    countedValue('gold', '10')
    expect(raisedFor('gold')).toBeGreaterThan(100)
    countedValue('gold', '20')
    expect(raisedFor('gold')).toBe(0)
    vi.advanceTimersByTime(1000)
    countedValue('gold', '5')
    expect(raisedFor('gold')).toBeGreaterThan(100)
    countedValue('time', '0:09')
    countedValue('time', '0:08')
    expect(raisedFor('time')).toBeGreaterThan(100)
  })

  it('is settled while the mobile check measures its window', () => {
    barShown('e', 0.9)
    WindowMotion({ leaving: null, still: true })
    expect(barShown('e', 0.2)).toEqual({ share: 0.2, trail: 0.2, flash: 0 })
    WindowMotionEnd()
  })
})
