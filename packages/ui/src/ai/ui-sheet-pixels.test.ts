import { describe, expect, it } from 'vitest'
import { clearBackdrop, evenSides, findPiece, finishPiece, hiddenButton, placeProblem, rimColor, SHEET, SHEET_ZONES, type Pixels } from './ui-sheet-pixels'

type Rgb = [number, number, number]
const MAGENTA: Rgb = [255, 0, 255]
const GREEN: Rgb = [10, 70, 40]
const WHITE: Rgb = [250, 250, 250]
const GOLD: Rgb = [230, 180, 50]

function blank(width: number, height: number, color: Rgb): Pixels {
  const pixels = { data: new Uint8ClampedArray(width * height * 4), width, height }
  fill(pixels, 0, 0, width, height, color)
  return pixels
}
function fill({ data, width }: Pixels, x: number, y: number, w: number, h: number, color: Rgb): void {
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) data.set([...color, 255], (row * width + col) * 4)
}
const at = ({ data, width }: Pixels, x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)]

describe('a drawn UI sheet', () => {
  it('clears the magenta and its light on the edges, and leaves the art', () => {
    const sheet = blank(40, 40, MAGENTA)
    fill(sheet, 10, 10, 20, 20, GREEN)
    fill(sheet, 10, 10, 1, 20, [200, 120, 200])
    clearBackdrop(sheet)
    expect(at(sheet, 2, 2)[3]).toBe(0)
    expect(at(sheet, 20, 20)).toEqual([...GREEN, 255])
    const edge = at(sheet, 10, 20)
    expect(Math.min(edge[0], edge[2])).toBeLessThanOrEqual(edge[1])
  })

  it('keeps a neon pink inside a piece, and clears a hole through one', () => {
    const PINK: Rgb = [255, 40, 220]
    const sheet = blank(60, 60, MAGENTA)
    fill(sheet, 10, 10, 40, 40, GREEN)
    fill(sheet, 14, 14, 32, 14, PINK)
    fill(sheet, 20, 34, 10, 10, MAGENTA)
    clearBackdrop(sheet)
    expect(at(sheet, 30, 20)).toEqual([...PINK, 255])
    expect(at(sheet, 25, 39)[3]).toBe(0)
    expect(at(sheet, 2, 2)[3]).toBe(0)
  })

  it('finds a piece the model drew a few pixels off, and says when it is missing, spilling or the wrong size', () => {
    const zone = SHEET_ZONES.button
    const sheet = blank(SHEET.width, SHEET.height, MAGENTA)
    fill(sheet, zone.x + 6, zone.y - 5, zone.w - 8, zone.h, GOLD)
    clearBackdrop(sheet)
    const box = findPiece(sheet, zone)
    expect(box).toEqual({ x: zone.x + 6, y: zone.y - 5, w: zone.w - 8, h: zone.h, spills: false })
    expect(placeProblem('button', box)).toBeNull()
    expect(placeProblem('chip', findPiece(sheet, SHEET_ZONES.chip))).toContain('missing')
    expect(placeProblem('button', { ...zone, w: 200, spills: false })).toContain('200x128')
    expect(placeProblem('button', { ...zone, spills: true })).toContain('spills')
  })

  it('takes an ornament out of a stretching side and keeps a faint pattern', () => {
    const [width, height] = SHEET_ZONES.frame.out
    const frame = blank(width, height, GREEN)
    for (let y = 0; y < height; y += 20) fill(frame, 0, y, width, 10, [14, 78, 46])
    fill(frame, 0, 0, width, 12, WHITE)
    fill(frame, 155, 0, 10, 12, GOLD)
    evenSides(frame, SHEET_ZONES.frame.slices!)
    expect(at(frame, 160, 5)).toEqual([...WHITE, 255])
    expect(at(frame, 20, 125)).not.toEqual(at(frame, 20, 135))
  })

  it('names what text cannot sit on, and measures the colours the kit needs', () => {
    const [width, height] = SHEET_ZONES.frame.out
    const frame = blank(width, height, WHITE)
    fill(frame, 14, 14, width - 28, height - 28, GREEN)
    expect(finishPiece('frame', frame, '#FFFFFF')).toEqual({ problems: [], color: '#0A4628' })
    expect(finishPiece('frame', frame, '#0A3020').problems).toEqual([expect.stringContaining('much lighter')])
    expect(rimColor(frame)).toBe('#FAFAFA')
    const busy = blank(width, height, GREEN)
    for (let y = 0; y < height; y += 8) for (let x = 0; x < width; x += 8) fill(busy, x, y, 4, 4, [60, 160, 90])
    expect(finishPiece('frame', busy, '#FFFFFF').problems.join()).toContain('too busy')
    const button = blank(...SHEET_ZONES.button.out, GOLD)
    expect(finishPiece('button', button, '#FFFFFF').problems).toEqual([])
    expect(hiddenButton('#0A4628', '#E6B432')).toBeNull()
    expect(hiddenButton('#023F0D', '#023E0D')).toContain('the panel\'s colour')
  })
})
