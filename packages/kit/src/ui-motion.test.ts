import { describe, expect, it } from 'vitest'
import { KICK, PRESS, SHIMMER, SLAM, UNFOLD, WINDOW_CLOSE, WINDOW_OPEN, appear, countUp, easeBack, easeOut, kickScale, pressScale, pulse, sectionIn, shimmer, slam, toastIn, unfold, wholeNumber, windowOut, windowScale } from '../runtime-modules/pure/uiMotion'

describe('the UI kit\'s motion', () => {
  it('eases from 0 to 1 and holds there', () => {
    expect([easeOut(-1), easeOut(0), easeOut(1), easeOut(2)]).toEqual([0, 0, 1, 1])
    expect(easeOut(0.5)).toBeGreaterThan(0.5)
    expect(easeBack(0)).toBeCloseTo(0, 6)
    expect(easeBack(1)).toBeCloseTo(1, 6)
    expect(Math.max(...[0.6, 0.7, 0.8, 0.9].map(easeBack))).toBeGreaterThan(1)
    expect(appear(0.1, 0.2)).toBe(0)
    expect(appear(1, 0.2)).toBe(1)
  })

  // a window grows from 90% with a pop past full size, then sits at 1; its content comes in after the panel
  it('opens a window with a pop and its content a beat later, one section after another', () => {
    expect(windowScale(0)).toBeCloseTo(WINDOW_OPEN.from, 6)
    expect(Math.max(...[0.15, 0.2, 0.25].map(windowScale))).toBeGreaterThan(1)
    expect(windowScale(WINDOW_OPEN.grow)).toBeCloseTo(1, 6)
    expect(sectionIn(0, 0)).toEqual({ opacity: 0, offset: WINDOW_OPEN.rise })
    expect(sectionIn(0.15, 1).opacity).toBeLessThan(sectionIn(0.15, 0).opacity)
    expect(sectionIn(2, 3)).toEqual({ opacity: 1, offset: 0 })
    expect(windowOut(0)).toBe(1)
    expect(windowOut(WINDOW_CLOSE)).toBe(0)
  })

  it('dips a pressed button and pops it back', () => {
    expect(pressScale(-0.1)).toBe(1)
    expect(pressScale(PRESS.down)).toBeCloseTo(PRESS.depth, 6)
    expect(Math.max(...[0.15, 0.2, 0.24].map(pressScale))).toBeGreaterThan(1)
    expect(pressScale(PRESS.down + PRESS.up)).toBe(1)
  })

  it('kicks a changed value and counts a number up to it', () => {
    expect(kickScale(0)).toBeCloseTo(KICK.peak, 6)
    expect(kickScale(KICK.seconds)).toBe(1)
    expect(kickScale(KICK.seconds / 2)).toBeLessThan(KICK.peak)
    expect(countUp(40, 50, 0)).toBe(40)
    expect(countUp(40, 50, 0.25)).toBeGreaterThan(40)
    expect(countUp(40, 50, 5)).toBe(50)
    expect(countUp(50, 40, 5)).toBe(40)
    expect([wholeNumber(' 12 '), wholeNumber('-3'), wholeNumber('1:20'), wholeNumber('3/5'), wholeNumber('')]).toEqual([12, -3, null, null, null])
  })

  it('drops a toast in and fades it before it goes', () => {
    expect(toastIn(0, 3)).toEqual({ opacity: 0, offset: 18 })
    expect(toastIn(1, 3)).toEqual({ opacity: 1, offset: 0 })
    expect(toastIn(1, 0.1).opacity).toBeCloseTo(0.4, 6)
    expect(toastIn(1, 0).opacity).toBe(0)
  })

  it('pulses between 0 and 1', () => {
    expect(pulse(0)).toBeCloseTo(0, 6)
    expect(pulse(0.7, 1.4)).toBeCloseTo(1, 6)
  })
  // as a game menu opens: brackets out to the corners first, the panel down behind them, then the content
  it('unfolds a window: brackets across, the panel down, then the content', () => {
    const start = unfold(0)
    expect([start.across, start.down, start.brackets]).toEqual([0, 0, 1])
    expect(start.content).toBeLessThan(0)
    const mid = unfold(UNFOLD.across)
    expect(mid.across).toBe(1)
    expect(mid.down).toBeGreaterThan(0)
    expect(mid.down).toBeLessThan(1)
    const settled = unfold(UNFOLD.content + UNFOLD.fade)
    expect([settled.across, settled.down, settled.brackets]).toEqual([1, 1, 0])
    expect(unfold(UNFOLD.content).content).toBe(0)
  })

  it('lands a title from larger, fading in', () => {
    expect(slam(0)).toEqual({ scale: SLAM.from, opacity: 0 })
    expect(slam(0.1, 0.2)).toEqual({ scale: SLAM.from, opacity: 0 })
    expect(slam(SLAM.seconds)).toEqual({ scale: 1, opacity: 1 })
  })

  it('sweeps a shimmer across, then rests until the next one', () => {
    expect(shimmer(0)).toBe(0)
    expect(shimmer(SHIMMER.cross / 2)).toBeCloseTo(0.5, 6)
    expect(shimmer(SHIMMER.cross + 0.1)).toBeNull()
    expect(shimmer(SHIMMER.every + SHIMMER.cross / 2)).toBeCloseTo(0.5, 6)
    expect(shimmer(-SHIMMER.every + 0.1)).not.toBeNull()
  })
})
