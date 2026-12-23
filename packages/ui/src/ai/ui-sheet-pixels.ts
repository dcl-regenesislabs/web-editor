// The pixels of a UI style sheet an image model drew over our layout template (ui-sheet.ts): the magenta backdrop
// taken out, each piece found and its stretching strips evened, and what makes a piece unusable named.
import { UI_STYLE_SLICES, contrastOf, hexColor, hexOf, type UiSlices } from '../../../kit/runtime-modules/pure/uiTheme'

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }
export type SheetPiece = 'frame' | 'title' | 'button' | 'secondary' | 'chip' | 'close' | 'emblem'
export interface Zone extends Box { out: [number, number]; slices?: UiSlices; round?: true }

export const SHEET = { width: 1536, height: 1024 }
/** Where each piece goes on the sheet, and the size of the picture it becomes (the built-in styles' sizes). */
export const SHEET_ZONES: Record<SheetPiece, Zone> = {
  frame: { x: 64, y: 64, w: 800, h: 700, out: [320, 280], slices: UI_STYLE_SLICES.frame },
  title: { x: 64, y: 824, w: 800, h: 137, out: [536, 92], slices: UI_STYLE_SLICES.title },
  button: { x: 960, y: 64, w: 480, h: 128, out: [300, 80], slices: UI_STYLE_SLICES.button },
  secondary: { x: 960, y: 256, w: 480, h: 128, out: [300, 80], slices: UI_STYLE_SLICES.secondary },
  chip: { x: 960, y: 448, w: 480, h: 136, out: [240, 68], slices: UI_STYLE_SLICES.chip },
  close: { x: 960, y: 648, w: 160, h: 160, out: [96, 96], round: true },
  emblem: { x: 1184, y: 648, w: 288, h: 288, out: [192, 192], round: true }
}
const NAMES: Record<SheetPiece, string> = {
  frame: 'window', title: 'title banner', button: 'main button', secondary: 'second button', chip: 'counter chip', close: 'close button', emblem: 'emblem'
}
const ZONE_MARGIN = 28
const SPILL_REACH = 4
const MAX_DRIFT = 0.2
// a colour step on a stretched line past which it is an ornament, not a faint pattern such as mown stripes
const ORNAMENT_STEP = 36
const MAX_UNEVEN = 45
const MAX_CENTRE_NOISE = 16
const MIN_TEXT_CONTRAST = 4.5
// how magenta a pixel is: the backdrop's own, a hole through a piece, and the least an edge blended with either has
const BACKDROP = 0.6
const HOLE = 0.93
const TINGED = 0.3
const EDGE_REACH = 2

// The backdrop: magenta reached from the sheet's edge, and what is pure magenta inside a piece (a hole through it).
// Any other pink inside a piece is its own colour, such as a neon button's face, and stays.
function backdropOf(magenta: Float32Array, width: number, height: number): Uint8Array {
  const found = new Uint8Array(magenta.length)
  const queue: number[] = []
  const visit = (at: number) => {
    if (found[at] === 1 || magenta[at] <= BACKDROP) return
    found[at] = 1
    queue.push(at)
  }
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1) }
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    const x = at % width
    if (x > 0) visit(at - 1)
    if (x < width - 1) visit(at + 1)
    if (at >= width) visit(at - width)
    if (at < magenta.length - width) visit(at + width)
  }
  for (let at = 0; at < magenta.length; at++) if (magenta[at] > HOLE) found[at] = 1
  return found
}

/** Makes the magenta backdrop transparent, in place, and takes its light off the pieces' edges. */
export function clearBackdrop({ data, width, height }: Pixels): void {
  const magenta = new Float32Array(width * height)
  for (let at = 0; at < magenta.length; at++) magenta[at] = Math.max(0, Math.min(data[at * 4], data[at * 4 + 2]) - data[at * 4 + 1]) / 255
  const backdrop = backdropOf(magenta, width, height)
  const beside = (at: number) => {
    const x = at % width
    const y = (at - x) / width
    for (let row = Math.max(0, y - EDGE_REACH); row <= Math.min(height - 1, y + EDGE_REACH); row++) {
      for (let col = Math.max(0, x - EDGE_REACH); col <= Math.min(width - 1, x + EDGE_REACH); col++) if (backdrop[row * width + col] === 1) return true
    }
    return false
  }
  for (let at = 0; at < magenta.length; at++) {
    const i = at * 4
    const tinged = magenta[at] >= TINGED && (backdrop[at] === 1 || beside(at))
    const alpha = !tinged ? 1 : magenta[at] > 0.85 ? 0 : 1 - (magenta[at] - TINGED) / 0.55
    if (alpha > 0 && alpha < 1) {
      data[i] = (data[i] - 255 * (1 - alpha)) / alpha
      data[i + 1] = data[i + 1] / alpha
      data[i + 2] = (data[i + 2] - 255 * (1 - alpha)) / alpha
    }
    data[i + 3] = alpha * 255
  }
  const clear = (at: number) => data[at * 4 + 3] < 128
  const near = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x
    if (!clear(at)) continue
    const inside = (x === 0 || clear(at - 1)) && (x === width - 1 || clear(at + 1)) && (y === 0 || clear(at - width)) && (y === height - 1 || clear(at + width))
    if (inside) continue
    for (let row = Math.max(0, y - SPILL_REACH); row <= Math.min(height - 1, y + SPILL_REACH); row++) {
      near.fill(1, row * width + Math.max(0, x - SPILL_REACH), row * width + Math.min(width, x + SPILL_REACH + 1))
    }
  }
  for (let at = 0; at < near.length; at++) {
    const spill = near[at] === 0 ? 0 : Math.min(data[at * 4], data[at * 4 + 2]) - data[at * 4 + 1]
    if (spill <= 0) continue
    data[at * 4] -= spill
    data[at * 4 + 2] -= spill
  }
}

/** The box of what was drawn in a zone (a model may miss it by a few pixels), or null for an empty one. */
export function findPiece({ data, width, height }: Pixels, zone: Box): (Box & { spills: boolean }) | null {
  const x0 = Math.max(0, zone.x - ZONE_MARGIN)
  const y0 = Math.max(0, zone.y - ZONE_MARGIN)
  const w = Math.min(width, zone.x + zone.w + ZONE_MARGIN) - x0
  const h = Math.min(height, zone.y + zone.h + ZONE_MARGIN) - y0
  const cols = new Uint32Array(w)
  const rows = new Uint32Array(h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[((y0 + y) * width + x0 + x) * 4 + 3] <= 128) continue
    cols[x]++
    rows[y]++
  }
  const span = (counts: Uint32Array): [number, number] | null => {
    const first = counts.findIndex((count) => count >= 3)
    if (first === -1) return null
    let last = counts.length - 1
    while (counts[last] < 3) last--
    return [first, last + 1]
  }
  const across = span(cols)
  const down = span(rows)
  if (across === null || down === null) return null
  const [left, right] = across
  const [top, bottom] = down
  return { x: x0 + left, y: y0 + top, w: right - left, h: bottom - top, spills: left === 0 || top === 0 || right === w || bottom === h }
}

/** Replaces the lines of a nine-slice's stretching sides that carry an ornament by their median, blended into the
 *  corners, so nothing smears when a window is wide. Returns how ornate the sides were. */
export function evenSides({ data, width, height }: Pixels, slices: UiSlices): number {
  const x0 = Math.round(width * slices.left)
  const x1 = width - Math.round(width * slices.right)
  const y0 = Math.round(height * slices.top)
  const y1 = height - Math.round(height * slices.bottom)
  const uneven: number[] = []
  const even = (from: number, to: number, index: (along: number) => number) => {
    const length = to - from
    const median = [0, 1, 2, 3].map((channel) => {
      const values: number[] = []
      for (let along = from; along < to; along++) values.push(data[index(along) + channel])
      return values.sort((a, b) => a - b)[length >> 1]
    })
    let total = 0
    let peak = 0
    for (let along = from; along < to; along++) for (let channel = 0; channel < 4; channel++) {
      const off = Math.abs(data[index(along) + channel] - median[channel])
      total += off
      peak = Math.max(peak, off)
    }
    uneven.push(total / (length * 4))
    if (peak < ORNAMENT_STEP) return
    const ramp = Math.min(14, length / 4)
    for (let along = from; along < to; along++) {
      const share = Math.min(1, Math.min(along - from, to - 1 - along) / ramp)
      for (let channel = 0; channel < 4; channel++) data[index(along) + channel] = data[index(along) + channel] * (1 - share) + median[channel] * share
    }
  }
  const banded = slices.top > 0
  if (x1 > x0) for (let y = 0; y < height; y++) if (!banded || y < y0 || y >= y1) even(x0, x1, (x) => (y * width + x) * 4)
  // a button's middle is a tenth of its height: it hardly stretches
  if (banded && y1 - y0 > height * 0.25) for (let x = 0; x < width; x++) if (x < x0 || x >= x1) even(y0, y1, (y) => (y * width + x) * 4)
  // the worst tenth of the lines aside: one scratch is no ornament
  return uneven.sort((a, b) => a - b)[Math.floor(uneven.length * 0.9)] ?? 0
}

interface Area { color: string; noise: number; clear: number }
function areaOf({ data, width }: Pixels, box: Box): Area {
  const sum = [0, 0, 0]
  const light: number[] = []
  let clear = 0
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    const i = (y * width + x) * 4
    for (let channel = 0; channel < 3; channel++) sum[channel] += data[i + channel]
    if (data[i + 3] < 250) clear++
    light.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
  }
  const mean = light.reduce((a, b) => a + b, 0) / light.length
  const [r, g, b] = sum.map((channel) => channel / light.length / 255)
  return { color: hexOf({ r, g, b, a: 1 }), clear: clear / light.length, noise: Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length) }
}

function middle({ width, height }: Pixels, across: number, down: number): Box {
  const w = Math.max(1, Math.round(width * across))
  const h = Math.max(1, Math.round(height * down))
  return { x: (width - w) >> 1, y: (height - h) >> 1, w, h }
}

/** What is wrong with where a piece was drawn, as an instruction for the next drawing. */
export function placeProblem(piece: SheetPiece, box: ReturnType<typeof findPiece>): string | null {
  const zone = SHEET_ZONES[piece]
  if (box === null) return `The ${NAMES[piece]} is missing from its place.`
  if (box.spills) return `The ${NAMES[piece]} spills out of its place: keep flat magenta all round it.`
  const drift = Math.max(Math.abs(box.w - zone.w) / zone.w, Math.abs(box.h - zone.h) / zone.h)
  return drift > MAX_DRIFT && piece !== 'emblem' ? `The ${NAMES[piece]} is ${box.w}x${box.h}, not ${zone.w}x${zone.h}: fill its grey shape exactly.` : null
}

/** Evens a cut piece's sides, in place, and names what keeps it from being used with text in `text`. */
export function finishPiece(piece: SheetPiece, picture: Pixels, text: string): { problems: string[]; color: string } {
  const zone = SHEET_ZONES[piece]
  const problems: string[] = []
  if (zone.slices !== undefined && evenSides(picture, zone.slices) > MAX_UNEVEN) {
    problems.push(`The ${NAMES[piece]}'s sides carry ornaments in their middle: keep every ornament in the corners and the sides plain.`)
  }
  const face = areaOf(picture, piece === 'frame' ? middle(picture, 0.4, 0.4) : middle(picture, 0.5, 0.3))
  if (piece === 'close' || piece === 'emblem') return { problems, color: face.color }
  if (face.clear > 0.02) problems.push(`The ${NAMES[piece]}'s middle is see-through: it must be solid.`)
  if (piece === 'frame' && face.noise > MAX_CENTRE_NOISE) problems.push('The window\'s middle is too busy for text: make it one calm surface, any pattern very faint.')
  // the main button's text is black or white, whichever reads: one of the two always passes
  if (piece !== 'button' && contrastOf(hexColor(text), hexColor(face.color)) < MIN_TEXT_CONTRAST) {
    const pale = contrastOf(hexColor(text), hexColor('#000000')) > contrastOf(hexColor(text), hexColor('#FFFFFF'))
    problems.push(`Text in ${text} does not read on the ${NAMES[piece]}: make its whole middle much ${pale ? 'darker' : 'lighter'}.`)
  }
  return { problems, color: face.color }
}

/** A main button in the panel's colour does not look like one. */
export function hiddenButton(panel: string, button: string): string | null {
  const a = hexColor(panel)
  const b = hexColor(button)
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) < 0.35 ? 'The main button\'s face is the panel\'s colour: fill its whole face, not only its border, with the bright button colour.' : null
}

/** The window border's colour, taken half way down its left side. */
export function rimColor(frame: Pixels): string {
  return areaOf(frame, { x: Math.round(frame.width * 0.01), y: Math.round(frame.height * 0.45), w: Math.max(1, Math.round(frame.width * 0.015)), h: Math.max(1, Math.round(frame.height * 0.1)) }).color
}
