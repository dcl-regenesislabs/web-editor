import { describe, expect, it } from 'vitest'
import { HUD_ART, capWidth, faceSpot, fillSpot, gaugeSpot, isClock, medalOf, plaqueHeight, plaqueSpot } from '../../runtime-modules/pure/hudArt'

describe('the drawn pieces of play', () => {
  it('fills a bar from nothing to its whole channel, and never past it', () => {
    const full = fillSpot(300, 40, 1)!
    expect(fillSpot(300, 40, 0)).toBeNull()
    expect(fillSpot(300, 40, Number.NaN)).toBeNull()
    expect(fillSpot(300, 40, 3)).toEqual(full)
    expect(full.left * 2 + full.width).toBe(300)
    expect(fillSpot(300, 40, 0.5)!.width).toBe(Math.round(full.width / 2))
    expect(fillSpot(300, 40, 0.001)!.width).toBe(full.height)
    expect(fillSpot(600, 40, 1)!.left).toBe(full.left)
  })

  it('keeps a bar\'s ends apart however short it is', () => {
    for (const width of [10, 41, 300]) expect(capWidth('bar', width, 40) * 2).toBeLessThanOrEqual(width)
  })

  it('draws a shaped bar past its rim the same on every side, its ends apart', () => {
    for (const width of [20, 120, 340]) {
      const { spot, end } = gaugeSpot(width, 44)
      expect(spot.left).toBe(spot.top)
      expect(spot.left).toBeLessThan(0)
      expect(spot.width + 2 * spot.left).toBe(width)
      expect(end * 2).toBeLessThanOrEqual(spot.width)
    }
  })

  it('puts words inside a plaque, and its picture past it on every side', () => {
    for (const piece of ['timer', 'clock', 'award'] as const) {
      const height = plaqueHeight(piece, 240)
      const face = faceSpot(piece, 240, height)
      expect(face.left + face.width).toBeLessThan(240)
      expect(face.top + face.height).toBeLessThan(height)
      const spot = plaqueSpot(piece, 240)
      expect(spot.width / spot.height).toBeCloseTo((HUD_ART[piece].width + 2 * HUD_ART[piece].grow) / (HUD_ART[piece].height + 2 * HUD_ART[piece].grow), 1)
    }
  })

  it('knows a clock from other values, and the first three places', () => {
    for (const clock of ['0:09', '12:34', '1:02:03', '1:23.4', '--:--']) expect(isClock(clock), clock).toBe(true)
    for (const other of ['12', '3 / 8', 'Lobby', '1:2', '']) expect(isClock(other), other).toBe(false)
    expect([1, 2, 3, 4, 0].map(medalOf)).toEqual(['gold', 'silver', 'bronze', null, null])
  })
})
