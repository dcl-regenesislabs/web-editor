// The three sheets of a Home Screen the assistant's image model drew (draw_home_screen in packages/service): the
// background, the logo, and the two characters with the button. As with a Living HUD (living-sheet.ts), a sheet that
// fails a check answers with what the next drawing must fix, and the pieces of one that passes wait here until
// saveHomeScreen saves them all and answers with the prefab's Art.
import { HOME_PIECES, HOME_PIECE_NAMES, homePicture, type HomePiece } from '../../../kit/runtime-modules/pure/homeArt'
import { isDrawing } from '../../../kit/runtime-modules/pure/livingArt'
import { contrastOf, hexColor } from '../../../kit/runtime-modules/pure/uiTheme'
import { middleOf, shade } from './living-sheet'
import { thingsOn, type Thing } from './living-pixels'
import { canvasOf, encoded, sheetBytes, toBase64 } from './ui-sheet'
import { SHEET, clearBackdrop, type Box, type Pixels } from './ui-sheet-pixels'

export type HomeSheet = 'back' | 'logo' | 'cast'
const PREVIEW = { width: 720, height: 405 }
const MIN_WORD_CONTRAST = 2.5
const BACKDROP_SHARE = 0.02

interface Cut { canvas: OffscreenCanvas; pixels: Pixels }
type Cuts = Partial<Record<HomePiece, Cut>>

/** The box round every thing given. */
export function around(things: Box[]): Box {
  const x = Math.min(...things.map((thing) => thing.x)), y = Math.min(...things.map((thing) => thing.y))
  return { x, y, w: Math.max(...things.map((thing) => thing.x + thing.w)) - x, h: Math.max(...things.map((thing) => thing.y + thing.h)) - y }
}

/** Which thing is which on the sheet with the characters; null when there are fewer than three. */
export function castOf<T extends Box>(found: T[]): Record<'hero' | 'friend' | 'button', T> | null {
  if (found.length < 3) return null
  const [hero, ...right] = found.slice(0, 3).sort((a, b) => a.x + a.w / 2 - b.x - b.w / 2)
  // the button is the flat one, wherever it was drawn
  const [button, friend] = right.sort((a, b) => b.w / b.h - a.w / a.h)
  return { hero, friend, button }
}

export function castProblems({ hero, friend, button }: Record<'hero' | 'friend' | 'button', Box>): string[] {
  const problems: string[] = []
  if (hero.h < SHEET.height * 0.6 || hero.w > hero.h * 1.15) problems.push('The character on the left must stand nearly as tall as the picture and be taller than wide.')
  if (friend.h < SHEET.height * 0.25) problems.push('The character on the right must be larger.')
  if (button.w < button.h * 2.4) problems.push('The button must be about four times as wide as it is tall.')
  for (const [name, box] of [['character on the left', hero], ['character on the right', friend], ['button', button]] as const) {
    // the hero stands on the foot of the screen, so its feet may reach the foot of the picture
    if (box.x <= 1 || box.y <= 1 || box.x + box.w >= SHEET.width - 1 || (box !== hero && box.y + box.h >= SHEET.height - 1)) problems.push(`The ${name} is cut off by the edge of the picture: leave magenta all round it.`)
  }
  return problems
}

// the word's place on the button, as the prefab draws it (buttonPlace and words in home.tsx)
const WORD = { from: 0.17, to: 0.83 }
const PLAIN = 110
const PLAIN_LINE = 0.7

/** The height of the middle of the button's plain face: a seal under it or a crest over it is not where the word goes. */
export function plainMiddle({ data, width, height }: Pixels): number {
  const near = Math.round(width * WORD.from), far = Math.round(width * WORD.to)
  const channels: [number[], number[], number[]] = [[], [], []]
  for (let y = Math.round(height * 0.35); y < height * 0.65; y += 2) for (let x = Math.round(width * 0.32); x < width * 0.68; x += 3) {
    const at = (y * width + x) * 4
    if (data[at + 3] > 200) channels.forEach((channel, i) => channel.push(data[at + i]))
  }
  const [r, g, b] = channels.map((channel) => channel.sort((one, other) => one - other)[Math.floor(channel.length / 2)] ?? 0)
  const plain = (y: number): boolean => {
    let found = 0
    for (let x = near; x < far; x++) {
      const at = (y * width + x) * 4
      if (data[at + 3] > 200 && Math.abs(data[at] - r) + Math.abs(data[at + 1] - g) + Math.abs(data[at + 2] - b) < PLAIN) found++
    }
    return found >= (far - near) * PLAIN_LINE
  }
  let top = 0, foot = 0
  for (let y = 0, from = -1; y <= height; y++) {
    if (y < height && plain(y)) { if (from === -1) from = y; continue }
    if (from !== -1 && y - from > foot - top) { top = from; foot = y }
    from = -1
  }
  // a busy face has no plain run to go by
  return foot - top < height * 0.3 ? height / 2 : (top + foot) / 2
}

/** What is wrong with the button's face where the word goes: its left, its middle and its right. */
export function wordProblems({ data, width, height }: Pixels, text: string): string[] {
  const third = (WORD.to - WORD.from) / 3, problems = new Set<string>()
  for (let part = 0; part < 3; part++) {
    const sum = [0, 0, 0]
    let count = 0, seen = 0
    for (let y = Math.round(height * 0.35); y < height * 0.65; y++) for (let x = Math.round(width * (WORD.from + third * part)); x < width * (WORD.from + third * (part + 1)); x++) {
      const at = (y * width + x) * 4
      count++
      if (data[at + 3] <= 200) continue
      seen++
      for (let channel = 0; channel < 3; channel++) sum[channel] += data[at + channel]
    }
    if (seen < count * 0.6) { problems.add('The button must be wider, about four times as wide as it is tall, with its flat face across most of it.'); continue }
    const [r, g, b] = sum.map((total) => total / seen / 255)
    if (contrastOf(hexColor(text), { r, g, b, a: 1 }) < MIN_WORD_CONTRAST) problems.add(`Words in ${text} do not read across the button's face: give it one even colour from side to side, unlike the words.`)
  }
  return [...problems]
}

function cutOut(sheet: Pixels, things: Thing[], piece: HomePiece): Cut {
  const { width, height } = HOME_PIECES[piece]
  const box = around(things)
  const own = canvasOf(box.w, box.h)
  const pixels = own.ctx.createImageData(box.w, box.h)
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    if (!things.some((thing) => thing.has(box.x + x, box.y + y))) continue
    const from = ((box.y + y) * sheet.width + box.x + x) * 4
    pixels.data.set(sheet.data.subarray(from, from + 4), (y * box.w + x) * 4)
  }
  own.ctx.putImageData(pixels, 0, 0)
  const out = canvasOf(width, height)
  const middle = piece === 'button' ? plainMiddle(pixels) : box.h / 2
  const fit = Math.min(width / box.w, height / 2 / Math.max(middle, box.h - middle)), w = box.w * fit, h = box.h * fit
  // the hero stands on the foot of its picture, so it meets the foot of the screen
  out.ctx.drawImage(own.canvas, (width - w) / 2, piece === 'hero' ? height - h : height / 2 - middle * fit, w, h)
  return { canvas: out.canvas, pixels: out.ctx.getImageData(0, 0, width, height) }
}

function cutSheet(name: HomeSheet, sheet: ImageBitmap, text: string): { cuts: Cuts; problems: string[] } {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.drawImage(sheet, 0, 0, SHEET.width, SHEET.height)
  const whole = ctx.getImageData(0, 0, SHEET.width, SHEET.height)
  if (name === 'back') {
    let backdrop = 0
    for (let i = 0; i < whole.data.length; i += 4) if (whole.data[i] > 235 && whole.data[i + 1] < 40 && whole.data[i + 2] > 235) backdrop++
    return { cuts: { back: { canvas, pixels: whole } }, problems: backdrop > whole.data.length / 4 * BACKDROP_SHARE ? ['The background must fill the whole picture, with no magenta.'] : [] }
  }
  clearBackdrop(whole)
  const found = thingsOn(whole)
  if (name === 'logo') {
    if (found.length === 0) return { cuts: {}, problems: ['There is no logo on a flat magenta backdrop.'] }
    const box = around(found)
    return { cuts: { logo: cutOut(whole, found, 'logo') }, problems: box.w < SHEET.width * 0.55 || box.w < box.h ? ['The logo must be wider than tall and fill most of the picture.'] : [] }
  }
  const cast = castOf(found)
  if (cast === null) return { cuts: {}, problems: [`Only ${found.length} separate things were drawn, not 3: draw both characters and the button, with a wide gap of flat magenta between them.`] }
  const cuts: Cuts = { hero: cutOut(whole, [cast.hero], 'hero'), friend: cutOut(whole, [cast.friend], 'friend'), button: cutOut(whole, [cast.button], 'button') }
  const problems = castProblems(cast)
  if (cuts.button !== undefined) problems.push(...wordProblems(cuts.button.pixels, text))
  return { cuts, problems }
}

/** The pieces of the sheets that passed, of the drawing being made now. */
let passed: { drawing: string; cuts: Cuts } = { drawing: '', cuts: {} }
// a drawing given up on is never saved, and nothing says so: its pictures are let go this long after its last check
const KEPT_MS = 10 * 60_000
let letGo: ReturnType<typeof setTimeout> | undefined

function askedFor(request: Record<string, unknown>): { drawing: string; text: string } {
  if (!isDrawing(request.drawing)) throw new Error('A Home Screen needs the id of its drawing.')
  if (typeof request.text !== 'string' || !/^#[\da-f]{6}$/i.test(request.text)) throw new Error('A Home Screen needs the text colour.')
  return { drawing: request.drawing, text: request.text }
}

/** Checks one sheet, and keeps its pieces for saveHomeScreen when it passes. */
export async function checkHomeSheet(request: Record<string, unknown>): Promise<{ problems: string[] }> {
  const name = (['back', 'logo', 'cast'] as const).find((sheet) => sheet === request.sheet)
  if (name === undefined) throw new Error('checkHomeSheet needs sheet: back, logo or cast.')
  const { drawing, text } = askedFor(request)
  const { bytes, type } = sheetBytes(request.image, request.mimeType)
  const sheet = await createImageBitmap(new Blob([bytes], { type }))
  try {
    const { cuts, problems } = cutSheet(name, sheet, text)
    if (passed.drawing !== drawing) passed = { drawing, cuts: {} }
    if (problems.length === 0) Object.assign(passed.cuts, cuts)
    clearTimeout(letGo)
    letGo = setTimeout(() => { passed = { drawing: '', cuts: {} } }, KEPT_MS)
    return { problems }
  } finally { sheet.close() }
}

/** The screen as a player sees it, for the assistant to look at. */
async function previewOf(cuts: Cuts): Promise<string> {
  const { canvas, ctx } = canvasOf(PREVIEW.width, PREVIEW.height)
  const put = (piece: HomePiece, x: number, y: number, h: number) => {
    const picture = cuts[piece]?.canvas
    if (picture !== undefined) ctx.drawImage(picture, x - h * picture.width / picture.height / 2, y - h / 2, h * picture.width / picture.height, h)
  }
  put('back', 360, 202, 480)
  put('hero', 104, 255, 300)
  put('friend', 625, 230, 194)
  put('logo', 360, 150, 230)
  put('button', 360, 335, 61)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.85 }))
}

export async function saveHomeScreen(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<{ art: Record<string, string>; preview: string }> {
  const { drawing, text } = askedFor(request)
  const { cuts } = passed
  const { button } = cuts
  if (passed.drawing !== drawing || button === undefined || HOME_PIECE_NAMES.some((piece) => cuts[piece] === undefined)) throw new Error('The drawings are gone, as when the page was reloaded. Draw them again.')
  signal.throwIfAborted()
  for (const piece of HOME_PIECE_NAMES) {
    const picture = cuts[piece]?.canvas
    if (picture !== undefined) await save(homePicture(piece, drawing, ''), await encoded(picture, HOME_PIECES[piece].type === 'jpg' ? { type: 'image/jpeg', quality: 0.88 } : { type: 'image/png' }))
  }
  passed = { drawing: '', cuts: {} }
  const face = middleOf(button.pixels), light = contrastOf(hexColor(text), hexColor('#000000')) > contrastOf(hexColor(text), hexColor('#FFFFFF'))
  return { art: { drawing, text, rim: light ? shade(face, 0.25) : '#FFF8EA', spark: light ? text : '#FFF8EA', drift: request.drift === 'down' ? 'down' : 'up' }, preview: await previewOf(cuts) }
}
