import { describe, expect, it } from 'vitest'
import { clearBackdrop, dropNeighbours, evenSides, findPiece, finishPiece, fitFace, HUD_ZONES, hiddenButton, hudProblems, placeProblem, rimColor, SHEET, SHEET_ZONES, windowShape, type Box, type Pixels } from './ui-sheet-pixels'

type Rgb = [number, number, number]
const MAGENTA: Rgb = [255, 0, 255]
const GREEN: Rgb = [10, 70, 40]
const WHITE: Rgb = [250, 250, 250]
const GOLD: Rgb = [230, 180, 50]
const FRAME = SHEET_ZONES.Frame.frame!
const BUTTON = SHEET_ZONES.Frame.button!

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
    // a hole darkens toward its edge
    fill(sheet, 20, 34, 10, 2, [215, 10, 215])
    clearBackdrop(sheet)
    expect(at(sheet, 30, 20)).toEqual([...PINK, 255])
    expect(at(sheet, 25, 39)[3]).toBe(0)
    expect(at(sheet, 25, 34)[3]).toBeLessThan(40)
    expect(at(sheet, 2, 2)[3]).toBe(0)
  })

  it('finds a piece the model drew a few pixels off, and says when it is missing, spilling or the wrong size', () => {
    const zone = BUTTON
    const sheet = blank(SHEET.width, SHEET.height, MAGENTA)
    fill(sheet, zone.x + 6, zone.y - 5, zone.w - 8, zone.h, GOLD)
    clearBackdrop(sheet)
    const box = findPiece(sheet, zone)
    expect(box).toEqual({ x: zone.x + 6, y: zone.y - 5, w: zone.w - 8, h: zone.h, spills: false })
    expect(placeProblem('button', zone, box)).toBeNull()
    expect(placeProblem('chip', SHEET_ZONES.Frame.chip!, findPiece(sheet, SHEET_ZONES.Frame.chip!))).toContain('missing')
    // an object of the row below that reaches up beside it is not part of it
    fill(sheet, zone.x + 40, zone.y + zone.h + 6, 30, 40, GOLD)
    expect(findPiece(sheet, zone)).toEqual(box)
    expect(placeProblem('button', zone, { ...zone, w: 200, spills: false })).toContain('200x128')
    expect(placeProblem('button', zone, { ...zone, spills: true })).toContain('spills')
  })

  it('takes an ornament out of a stretching side and keeps a faint pattern', () => {
    const [width, height] = FRAME.out
    const frame = blank(width, height, GREEN)
    for (let y = 0; y < height; y += 20) fill(frame, 0, y, width, 10, [14, 78, 46])
    fill(frame, 0, 0, width, 12, WHITE)
    fill(frame, 155, 0, 10, 12, GOLD)
    evenSides(frame, FRAME.slices!)
    expect(at(frame, 160, 5)).toEqual([...WHITE, 255])
    expect(at(frame, 20, 125)).not.toEqual(at(frame, 20, 135))
  })

  it('names what text cannot sit on, and measures the colours the kit needs', () => {
    const [width, height] = FRAME.out
    const frame = blank(width, height, WHITE)
    fill(frame, 14, 14, width - 28, height - 28, GREEN)
    expect(finishPiece('frame', FRAME, frame, '#FFFFFF')).toEqual({ problems: [], color: '#0A4628' })
    expect(finishPiece('frame', FRAME, frame, '#0A3020').problems).toEqual([expect.stringContaining('much lighter')])
    expect(rimColor(frame)).toBe('#FAFAFA')
    const busy = blank(width, height, GREEN)
    for (let y = 0; y < height; y += 8) for (let x = 0; x < width; x += 8) fill(busy, x, y, 4, 4, [60, 160, 90])
    expect(finishPiece('frame', FRAME, busy, '#FFFFFF').problems.join()).toContain('too busy')
    const button = blank(...BUTTON.out, GOLD)
    expect(finishPiece('button', BUTTON, button, '#FFFFFF').problems).toEqual([])
    expect(hiddenButton('#0A4628', '#E6B432')).toBeNull()
    expect(hiddenButton('#023F0D', '#023E0D')).toContain('the panel\'s colour')
  })

  it('keeps every shape\'s pieces on the sheet and clear of each other, so one is never cut with part of another', () => {
    for (const zones of [...Object.values(SHEET_ZONES), HUD_ZONES]) {
      const boxes = Object.entries(zones)
      const apart = (a: Box, b: Box) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h))
      for (const [name, box] of boxes) {
        expect(box.x + box.w, name).toBeLessThanOrEqual(SHEET.width - 56)
        expect(box.y + box.h, name).toBeLessThanOrEqual(SHEET.height - 56)
        for (const [other, second] of boxes) if (other !== name) expect(apart(box, second), `${name} and ${other}`).toBeGreaterThanOrEqual(56)
      }
    }
    expect(windowShape('Sign')).toBe('Sign')
    expect(windowShape('Hexagon')).toBe('Frame')
  })

  it('checks a shield where its text goes, and lets an object be any size', () => {
    const zone = SHEET_ZONES.Shield.shield!
    const shield = blank(...zone.out, WHITE)
    fill(shield, 60, 60, zone.out[0] - 120, 380, GREEN)
    expect(finishPiece('shield', zone, shield, '#FFFFFF')).toEqual({ problems: [], color: '#0A4628' })
    fill(shield, 60, 300, zone.out[0] - 120, 100, GOLD)
    expect(finishPiece('shield', zone, shield, '#FFFFFF').problems.join()).toContain('shield\'s middle is too busy')
    const left = SHEET_ZONES.Shield.left!
    expect(placeProblem('left', left, { ...left, w: 60, spills: false })).toBeNull()
    expect(placeProblem('left', left, null)).toContain('left object is missing')
  })

  it('keeps what reaches out of a plaque, and clears a neighbour that comes in over its edge', () => {
    const picture = blank(200, 100, GREEN)
    for (let i = 3; i < picture.data.length; i += 4) picture.data[i] = 0
    fill(picture, 20, 20, 160, 60, GREEN)
    fill(picture, 90, 0, 20, 20, GOLD)
    fill(picture, 194, 40, 6, 20, GOLD)
    dropNeighbours(picture, { x: 0, y: 0, w: 160, h: 60, grow: 20 })
    expect(at(picture, 100, 2)).toEqual([...GOLD, 255])
    expect(at(picture, 100, 50)).toEqual([...GREEN, 255])
    expect(at(picture, 197, 50)[3]).toBe(0)
  })

  it('opens a small hole that is not quite magenta, and keeps a large pink face', () => {
    const sheet = blank(200, 100, GREEN)
    fill(sheet, 20, 20, 8, 8, [235, 70, 225])
    fill(sheet, 60, 20, 100, 60, [235, 70, 225])
    clearBackdrop(sheet)
    expect(at(sheet, 24, 24)[3]).toBeLessThan(200)
    expect(at(sheet, 110, 50)[3]).toBe(255)
  })

  it('cuts a clock round the face it was drawn with, and refuses one with a small face', () => {
    const zone = { x: 100, y: 100, w: 200, h: 120, out: [240, 160] as [number, number], grow: 20, face: [0.25, 0.25, 0.25, 0.25] as [number, number, number, number] }
    const sheet = blank(400, 320, GOLD)
    for (let i = 3; i < sheet.data.length; i += 4) sheet.data[i] = 0
    fill(sheet, 110, 120, 200, 120, GREEN)
    fill(sheet, 160, 150, 100, 60, WHITE)
    const cut = fitFace(sheet, zone, { x: 110, y: 120, w: 200, h: 120 })!
    expect(Math.abs(cut.x + cut.w / 2 - 210)).toBeLessThanOrEqual(3)
    expect(Math.abs(cut.y + cut.h / 2 - 180)).toBeLessThanOrEqual(3)
    expect(cut.w / cut.h).toBeCloseTo(240 / 160)
    fill(sheet, 160, 150, 100, 60, GREEN)
    fill(sheet, 175, 160, 70, 42, WHITE)
    expect(fitFace(sheet, zone, { x: 110, y: 120, w: 200, h: 120 })).toBeNull()
  })

  it('names a fill lost in its bar and a medal on a plate', () => {
    const piece = (pixels: Pixels, color: string) => ({ pixels, color })
    const square = blank(60, 80, GOLD)
    const round = blank(60, 80, GOLD)
    for (let y = 0; y < 80; y++) for (let x = 0; x < 60; x++) if (y > 50 && Math.hypot(x - 30, y - 50) > 30) round.data[(y * 60 + x) * 4 + 3] = 0
    const bar = piece(blank(10, 10, GREEN), '#101010')
    expect(hudProblems({ bar, fill: piece(blank(10, 10, GOLD), '#E6B432'), gold: piece(round, '#E6B432') })).toEqual([])
    expect(hudProblems({ bar, fill: piece(blank(10, 10, GREEN), '#181818') })).toEqual([expect.stringContaining('hardly shows')])
    expect(hudProblems({ silver: piece(square, '#CCCCCC') })).toEqual([expect.stringContaining('stands on a plate')])
  })
})
