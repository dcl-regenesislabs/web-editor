import { describe, expect, it } from 'vitest'
import { thingsOn, vesselLevel } from './living-pixels'
import type { Pixels } from './ui-sheet-pixels'

type Rect = [x: number, y: number, w: number, h: number, color?: [number, number, number]]
function picture(width: number, height: number, rects: Rect[]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (const [x, y, w, h, color] of rects) for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) data.set([...(color ?? [90, 90, 90]), 255], (row * width + col) * 4)
  return { data, width, height }
}

describe('thingsOn', () => {
  it('tells apart the things on a sheet, largest first, by their exact boxes', () => {
    const things = thingsOn(picture(400, 200, [[203, 21, 90, 60], [10, 10, 120, 150]]))
    expect(things.map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual([{ x: 10, y: 10, w: 120, h: 150 }, { x: 203, y: 21, w: 90, h: 60 }])
    expect(things[0].has(20, 20)).toBe(true)
    expect(things[0].has(210, 30)).toBe(false)
  })

  it('keeps a loose bit with the thing beside it and drops one far away', () => {
    const things = thingsOn(picture(400, 200, [[20, 20, 100, 100], [130, 40, 8, 8], [380, 180, 8, 8]]))
    expect(things).toHaveLength(1)
    expect(things[0]).toMatchObject({ x: 20, w: 118 })
  })
})

describe('vesselLevel', () => {
  const glass: Rect = [10, 10, 80, 180]

  it('measures what fills the vessel, however its sides run', () => {
    const steps: Rect[] = Array.from({ length: 100 }, (_, i) => [50 - 10 - Math.floor(i / 5), 60 + i, 20 + 2 * Math.floor(i / 5), 1, [240, 120, 20]])
    const measured = vesselLevel(picture(100, 200, [glass, ...steps]), picture(100, 200, [glass]))
    expect(measured?.level.top).toBeCloseTo(0.3, 2)
    expect(measured?.level.foot).toBeCloseTo(0.795, 2)
    expect(measured?.level.edges[0]).toEqual([0.4, 0.6])
    expect(measured?.level.edges.at(-1)?.[1]).toBeGreaterThan(0.75)
    expect(measured?.color[0]).toBeGreaterThan(200)
  })

  it('reads across a highlight and refuses two pictures that hardly differ', () => {
    const empty = picture(100, 200, [glass])
    const lit = vesselLevel(picture(100, 200, [glass, [20, 40, 60, 60, [240, 120, 20]], [20, 103, 60, 60, [240, 120, 20]]]), empty)
    expect(lit?.level).toMatchObject({ top: 0.2, foot: 0.81 })
    expect(vesselLevel(empty, empty)).toBeNull()
    expect(vesselLevel(picture(100, 200, [glass, [20, 150, 60, 20, [240, 120, 20]]]), empty)).toBeNull()
  })
})
