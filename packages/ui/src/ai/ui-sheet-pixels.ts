// The pixels of a UI style sheet an image model drew over our layout template (ui-sheet.ts): the magenta backdrop
// taken out, each piece found and its stretching strips evened, and what makes a piece unusable named.
import { UI_STYLE_SLICES, UI_WINDOW_SHAPES, contrastOf, hexColor, hexOf, type UiHudPiece, type UiSlices, type UiWindowShape } from '../../../kit/runtime-modules/pure/uiTheme'
import { HUD_ART } from '../../../kit/runtime-modules/pure/hudArt'
import { ROLLER_CAP, SHIELD } from '../../../kit/runtime-modules/pure/windowShape'

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }
export type SheetPiece = 'frame' | 'title' | 'button' | 'secondary' | 'chip' | 'close' | 'emblem' | 'roller' | 'chain' | 'shield' | 'left' | 'right' | UiHudPiece
/** `object`: an object of its own outline, which keeps its proportions; `free`: its size on the sheet may vary;
 *  `worn`: its torn sides stretch as they are; `loose`: its ornaments may reach past its place; `grow`: its picture
 *  is its place and this much round it, whatever was drawn there, so its face is always at the same spot; `face`: the
 *  calm part that text or a bar's fill goes on, shares of the place from its left, top, right and bottom. */
export interface Zone extends Box { out: [number, number]; slices?: UiSlices; round?: true; object?: true; free?: true; worn?: true; loose?: true; grow?: number; face?: [number, number, number, number] }
export type SheetZones = Partial<Record<SheetPiece, Zone>>

export const SHEET = { width: 1536, height: 1024 }
const COMMON: SheetZones = {
  button: { x: 960, y: 64, w: 480, h: 128, out: [300, 80], slices: UI_STYLE_SLICES.button },
  secondary: { x: 960, y: 256, w: 480, h: 128, out: [300, 80], slices: UI_STYLE_SLICES.secondary },
  chip: { x: 960, y: 448, w: 480, h: 136, out: [240, 68], slices: UI_STYLE_SLICES.chip },
  close: { x: 960, y: 648, w: 160, h: 160, out: [96, 96], round: true },
  emblem: { x: 1200, y: 664, w: 256, h: 256, out: [192, 192], round: true, object: true, free: true }
}
const frame = (x: number, y: number, w: number, h: number): Zone => ({ x, y, w, h, out: [320, 280], slices: UI_STYLE_SLICES.frame })
// an object is drawn freely, so its circle is set in from its place
const beside = (x: number, y: number, side: number): Zone => ({ x: x + 10, y: y + 10, w: side - 20, h: side - 20, out: [160, 160], round: true, object: true, free: true })
const TITLE: Zone = { x: 64, y: 824, w: 800, h: 137, out: [536, 92], slices: UI_STYLE_SLICES.title }
const ROLLER_SLICES: UiSlices = { top: 0, right: ROLLER_CAP, bottom: 0, left: ROLLER_CAP }
/** Where each piece of a window shape's sheet goes, and the size of the picture it becomes (the built-in styles' sizes). */
export const SHEET_ZONES: Record<UiWindowShape, SheetZones> = {
  Frame: { frame: frame(64, 64, 560, 490), title: TITLE, ...COMMON, left: beside(688, 64, 176), right: beside(688, 304, 176) },
  Scroll: { frame: { ...frame(64, 232, 560, 490), worn: true }, roller: { x: 64, y: 64, w: 800, h: 104, out: [600, 78], slices: ROLLER_SLICES }, ...COMMON,
    left: beside(688, 232, 176), right: beside(688, 472, 176) },
  Sign: { frame: frame(64, 64, 480, 420), title: TITLE, chain: { x: 672, y: 64, w: 96, h: 560, out: [56, 326], free: true }, ...COMMON,
    left: beside(64, 552, 204), right: beside(340, 552, 204) },
  Shield: { frame: frame(608, 64, 288, 252), title: TITLE, shield: { x: 64, y: 64, w: SHIELD.width, h: SHIELD.height, out: [SHIELD.width, SHIELD.height] }, ...COMMON,
    left: beside(608, 376, 164), right: beside(608, 600, 164) }
}
const cut = (piece: 'bar' | 'fill', x: number, y: number, w: number, h: number): Zone => {
  const { cap, width, height } = HUD_ART[piece]
  return { x, y, w, h, out: [width, height], slices: { top: 0, right: cap, bottom: 0, left: cap } }
}
const mark = (x: number, y: number, w: number, h: number, out: [number, number]): Zone => ({ x, y, w, h, out, object: true, free: true })
const plaque = (piece: 'timer' | 'award', x: number, y: number, w: number, h: number): Zone =>
  ({ x, y, w, h, out: [Math.round((w + 2 * HUD_ART[piece].grow) * 0.85), Math.round((h + 2 * HUD_ART[piece].grow) * 0.85)], free: true, grow: HUD_ART[piece].grow, face: HUD_ART[piece].face })
/** The second sheet: what stays on screen while the game plays. */
export const HUD_ZONES: Record<UiHudPiece, Zone> = {
  bar: { ...cut('bar', 40, 50, 850, 114), face: HUD_ART.bar.face },
  fill: cut('fill', 60, 230, 800, 60),
  timer: plaque('timer', 990, 60, 480, 220),
  coin: { ...mark(60, 380, 180, 180, [160, 160]), round: true },
  life: { ...mark(310, 380, 180, 180, [160, 160]), round: true },
  gold: mark(580, 370, 160, 210, [120, 160]), silver: mark(820, 370, 160, 210, [120, 160]), bronze: mark(1060, 370, 160, 210, [120, 160]),
  award: plaque('award', 60, 690, 840, 270),
  heading: { x: 1020, y: 740, w: 450, h: 118, out: [536, 140], loose: true, slices: UI_STYLE_SLICES.title }
}
export function windowShape(value: unknown): UiWindowShape { return UI_WINDOW_SHAPES.find((shape) => shape === value) ?? 'Frame' }

const NAMES: Record<SheetPiece, string> = {
  frame: 'window', title: 'title banner', button: 'main button', secondary: 'second button', chip: 'counter chip', close: 'close button', emblem: 'emblem',
  roller: 'roller', chain: 'chain', shield: 'shield', left: 'left object', right: 'right object',
  bar: 'health bar\'s frame', fill: 'bar\'s fill', timer: 'timer plaque', coin: 'coin', life: 'health icon', gold: 'gold medal', silver: 'silver medal', bronze: 'bronze medal',
  award: 'win banner', heading: 'title plaque'
}
const ZONE_MARGIN = 28
// an object is cut out whole wherever it reaches; past this it has run into a neighbour
const OBJECT_MARGIN = 90
const SPILL_REACH = 4
const MAX_DRIFT = 0.2
// a colour step on a stretched line past which it is an ornament, not a faint pattern such as mown stripes
const ORNAMENT_STEP = 36
const MAX_UNEVEN = 45
const MAX_CENTRE_NOISE = 16
const MIN_TEXT_CONTRAST = 4.5
// how magenta a pixel is: the backdrop's own, a hole through a piece and what surrounds it, and the least an edge blended with either has
const BACKDROP = 0.6
const HOLE = 0.86
const HOLE_EDGE = 0.75
const TINGED = 0.3
const EDGE_REACH = 2

// The backdrop: magenta reached from the sheet's edge, and what is pure magenta inside a piece (a hole through it).
// Any other pink inside a piece is its own colour, such as a neon button's face, and stays.
function backdropOf(magenta: Float32Array, width: number, height: number): Uint8Array {
  const found = new Uint8Array(magenta.length)
  const queue: number[] = []
  let least = BACKDROP
  const visit = (at: number) => {
    if (found[at] === 1 || magenta[at] <= least) return
    found[at] = 1
    queue.push(at)
  }
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x) }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1) }
  const spread = () => {
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
      const x = at % width
      if (x > 0) visit(at - 1)
      if (x < width - 1) visit(at + 1)
      if (at >= width) visit(at - width)
      if (at < magenta.length - width) visit(at + width)
    }
  }
  spread()
  least = HOLE_EDGE
  for (let at = 0; at < magenta.length; at++) if (magenta[at] > HOLE) visit(at)
  spread()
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

/** The box of what was drawn in a zone, or null for an empty one: whatever is joined to what the zone holds, so a piece
 *  the model drew a little past its place is whole, and a neighbour's reaching near it is left out. */
export function findPiece({ data, width, height }: Pixels, zone: Box & { object?: true; loose?: true; grow?: number }): (Box & { spills: boolean }) | null {
  const seen = new Uint8Array(width * height)
  const queue: number[] = []
  const visit = (at: number) => {
    if (seen[at] === 1 || data[at * 4 + 3] <= 128) return
    seen[at] = 1
    queue.push(at)
  }
  const cols = new Uint32Array(width)
  const rows = new Uint32Array(height)
  for (let y = zone.y; y < zone.y + zone.h; y++) for (let x = zone.x; x < zone.x + zone.w; x++) visit(y * width + x)
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    const x = at % width
    cols[x]++
    rows[(at - x) / width]++
    if (x > 0) visit(at - 1)
    if (x < width - 1) visit(at + 1)
    if (at >= width) visit(at - width)
    if (at < seen.length - width) visit(at + width)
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
  const margin = zone.grow ?? (zone.object === true || zone.loose === true ? OBJECT_MARGIN : ZONE_MARGIN)
  const spills = left <= Math.max(0, zone.x - margin) || top <= Math.max(0, zone.y - margin) ||
    right >= Math.min(width, zone.x + zone.w + margin) || bottom >= Math.min(height, zone.y + zone.h + margin)
  return { x: left, y: top, w: right - left, h: bottom - top, spills }
}

/** Replaces the lines of a nine-slice's stretching sides that carry an ornament by their median, blended into the
 *  corners, so nothing smears when a window is wide. Returns how ornate the sides were. */
/** Clears from a plaque's picture what comes in over its edge without reaching the plaque: a neighbour's ornament. */
export function dropNeighbours({ data, width, height }: Pixels, zone: Box & { grow: number }): void {
  const left = width * zone.grow / (zone.w + 2 * zone.grow)
  const top = height * zone.grow / (zone.h + 2 * zone.grow)
  const seen = new Uint8Array(width * height)
  for (let start = 0; start < seen.length; start++) {
    const column = start % width
    const row = (start - column) / width
    if (column > 0 && row > 0 && column < width - 1 && row < height - 1) continue
    if (seen[start] === 1 || data[start * 4 + 3] === 0) continue
    seen[start] = 1
    const blob = [start]
    let own = false
    for (let i = 0; i < blob.length; i++) {
      const x = blob[i] % width
      const y = (blob[i] - x) / width
      if (x >= left && x < width - left && y >= top && y < height - top) own = true
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const next = ny * width + nx
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[next] === 1 || data[next * 4 + 3] === 0) continue
        seen[next] = 1
        blob.push(next)
      }
    }
    if (!own) for (const at of blob) data[at * 4 + 3] = 0
  }
}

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

// a shield's text area, less the edge of it, where the shield's own border may round in
function shieldMiddle({ width, height }: Pixels): Box {
  const { side, top, foot } = SHIELD.safe
  const inset = 0.03
  return { x: Math.round(width * (side + inset)), y: Math.round(height * (top + inset)), w: Math.round(width * (1 - 2 * (side + inset))), h: Math.round(height * (1 - top - foot - 2 * inset)) }
}

const NO_TEXT: SheetPiece[] = ['close', 'emblem', 'roller', 'chain', 'left', 'right', 'bar', 'fill', 'coin', 'life', 'gold', 'silver', 'bronze']

// a zone's face in its cut picture, less its edge, where a drawn rim may round in
const FACE_EDGE = 0.1
function faceBox({ width, height }: Pixels, { w, h, grow = 0, face = [0, 0, 0, 0] }: Zone): Box {
  const [left, top, right, bottom] = face
  const across = w * (1 - left - right)
  const down = h * (1 - top - bottom)
  const x = width / (w + 2 * grow)
  const y = height / (h + 2 * grow)
  return { x: Math.round((grow + w * left + across * FACE_EDGE) * x), y: Math.round((grow + h * top + down * FACE_EDGE) * y),
    w: Math.max(1, Math.round(across * (1 - 2 * FACE_EDGE) * x)), h: Math.max(1, Math.round(down * (1 - 2 * FACE_EDGE) * y)) }
}

/** What is wrong with where a piece was drawn, as an instruction for the next drawing. */
export function placeProblem(piece: SheetPiece, zone: Zone, box: ReturnType<typeof findPiece>): string | null {
  if (box === null) return `The ${NAMES[piece]} is missing from its place.`
  if (box.spills) return `The ${NAMES[piece]} spills out of its place: keep flat magenta all round it.`
  const drift = Math.max(Math.abs(box.w - zone.w) / zone.w, Math.abs(box.h - zone.h) / zone.h)
  return drift > MAX_DRIFT && zone.free !== true ? `The ${NAMES[piece]} is ${box.w}x${box.h}, not ${zone.w}x${zone.h}: fill its grey shape exactly.` : null
}

/** Evens a cut piece's sides, in place, and names what keeps it from being used with text in `text`. */
export function finishPiece(piece: SheetPiece, zone: Zone, picture: Pixels, text: string): { problems: string[]; color: string } {
  const problems: string[] = []
  if (zone.slices !== undefined && zone.worn !== true && evenSides(picture, zone.slices) > MAX_UNEVEN) {
    problems.push(`The ${NAMES[piece]}'s sides carry ornaments in their middle: keep every ornament in the corners and the sides plain.`)
  }
  const panel = piece === 'frame' || piece === 'shield'
  const face = areaOf(picture, zone.face !== undefined ? faceBox(picture, zone) : piece === 'shield' ? shieldMiddle(picture) : panel ? middle(picture, 0.4, 0.4) : middle(picture, 0.5, 0.3))
  if (NO_TEXT.includes(piece)) return { problems, color: face.color }
  if (face.clear > 0.02) problems.push(`The ${NAMES[piece]}'s middle is see-through: it must be solid.`)
  if ((panel || zone.grow !== undefined) && face.noise > MAX_CENTRE_NOISE) problems.push(`The ${NAMES[piece]}'s middle is too busy for text: make it one calm surface, any pattern very faint.`)
  // the main button's text is black or white, whichever reads: one of the two always passes
  if (piece !== 'button' && contrastOf(hexColor(text), hexColor(face.color)) < MIN_TEXT_CONTRAST) {
    const pale = contrastOf(hexColor(text), hexColor('#000000')) > contrastOf(hexColor(text), hexColor('#FFFFFF'))
    problems.push(`Text in ${text} does not read on the ${NAMES[piece]}: make its whole middle much ${pale ? 'darker' : 'lighter'}.`)
  }
  return { problems, color: face.color }
}

const MEDALS: SheetPiece[] = ['gold', 'silver', 'bronze']
const MIN_FILL_STEP = 0.3

/** What keeps the pieces of the second sheet from being used together: a fill lost in its bar, a medal on a plate. */
export function hudProblems(pictures: Partial<Record<SheetPiece, { pixels: Pixels; color: string }>>): string[] {
  const problems: string[] = []
  if (pictures.bar !== undefined && pictures.fill !== undefined && colorStep(pictures.bar.color, pictures.fill.color) < MIN_FILL_STEP) {
    problems.push('The fill hardly shows inside the health bar\'s frame: make the channel dark and the fill bright.')
  }
  for (const piece of MEDALS) {
    const picture = pictures[piece]?.pixels
    if (picture !== undefined && plated(picture)) problems.push(`The ${NAMES[piece]} stands on a plate: cut it out along its own outline, magenta right up to it.`)
  }
  return problems
}

// a medal is round at its foot, so the lower corners of its box are clear
function plated({ data, width, height }: Pixels): boolean {
  const filled = (x: number, y: number) => data[(y * width + x) * 4 + 3] > 128
  let left = width
  let right = -1
  let foot = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!filled(x, y)) continue
    left = Math.min(left, x)
    right = Math.max(right, x)
    foot = Math.max(foot, y)
  }
  if (foot < 0) return false
  const inset = Math.round((right - left) * 0.1)
  return filled(left + inset, foot - inset) && filled(right - inset, foot - inset)
}

function colorStep(one: string, other: string): number {
  const a = hexColor(one)
  const b = hexColor(other)
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)
}

/** A main button in the panel's colour does not look like one. */
export function hiddenButton(panel: string, button: string): string | null {
  return colorStep(panel, button) < 0.35 ? 'The main button\'s face is the panel\'s colour: fill its whole face, not only its border, with the bright button colour.' : null
}

/** The window border's colour, taken half way down its left side. */
export function rimColor(frame: Pixels): string {
  return areaOf(frame, { x: Math.round(frame.width * 0.01), y: Math.round(frame.height * 0.45), w: Math.max(1, Math.round(frame.width * 0.015)), h: Math.max(1, Math.round(frame.height * 0.1)) }).color
}
