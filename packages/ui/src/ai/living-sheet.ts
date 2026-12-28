// The three sheets of a Living HUD the assistant's image model drew (draw_living_hud in packages/service), each cut
// into its things (living-pixels.ts) and checked. A sheet that fails a check answers with what the next drawing must
// fix; the pieces of one that passes wait here, since three sheets do not fit in one message. saveLivingHud saves the
// pictures of all three and answers with the prefab's Art.
import { LIVING_PIECES, LIVING_PIECE_NAMES, isDrawing, livingPicture, writeFace, writeLevel, type LivingPiece } from '../../../kit/runtime-modules/pure/livingArt'
import { contrastOf, hexColor, hexOf } from '../../../kit/runtime-modules/pure/uiTheme'
import { calmFace, thingsOn, vesselLevel, type Thing } from './living-pixels'
import { canvasOf, encoded, sheetBytes, toBase64 } from './ui-sheet'
import { SHEET, clearBackdrop, type Pixels } from './ui-sheet-pixels'

export type LivingSheet = 'things' | 'strips' | 'end'
/** The things on each sheet, in reading order, and how many stand in a row. */
const SHEETS: Record<LivingSheet, { pieces: LivingPiece[]; across: number }> = {
  things: { pieces: ['vessel_full', 'vessel_empty', 'token', 'eater_open', 'eater_closed', 'token_empty'], across: 3 },
  strips: { pieces: ['strip', 'curtain', 'button'], across: 1 },
  end: { pieces: ['parcel', 'panel'], across: 2 }
}
const PREVIEW = { width: 720, height: 420 }
const PAIRS: Array<[LivingPiece, LivingPiece, string]> = [
  ['vessel_full', 'vessel_empty', 'the full and the empty vessel'], ['eater_open', 'eater_closed', 'the two poses of what eats the strip'], ['token', 'token_empty', 'the collected thing and its empty mark']
]
// how much two pictures of one thing may differ in proportions before one looks squashed over the other
const PAIR_DRIFT = 0.16
const MIN_TEXT_CONTRAST = 4.5
const MIN_TITLE_CONTRAST = 3

interface Cut { canvas: OffscreenCanvas; pixels: Pixels }
type Cuts = Partial<Record<LivingPiece, Cut>>

const ratio = (thing: Thing): number => thing.w / thing.h

function cutOut(sheet: Pixels, thing: Thing, piece: LivingPiece, like?: Thing): Cut {
  const { width, height } = LIVING_PIECES[piece]
  const own = canvasOf(thing.w, thing.h)
  const pixels = own.ctx.createImageData(thing.w, thing.h)
  for (let y = 0; y < thing.h; y++) for (let x = 0; x < thing.w; x++) {
    if (!thing.has(thing.x + x, thing.y + y)) continue
    const from = ((thing.y + y) * sheet.width + thing.x + x) * 4
    pixels.data.set(sheet.data.subarray(from, from + 4), (y * thing.w + x) * 4)
  }
  own.ctx.putImageData(pixels, 0, 0)
  const out = canvasOf(width, height)
  const fills = piece === 'strip' || piece === 'curtain'
  // the second of a pair takes the first's box exactly, so nothing jumps when one replaces the other
  const shape = like ?? thing
  const fit = fills ? 0 : Math.min(width / shape.w, height / shape.h)
  const w = fills ? width : shape.w * fit
  const h = fills ? height : shape.h * fit
  // what eats the strip bites with its left edge
  const left = piece === 'eater_open' || piece === 'eater_closed' ? 0 : (width - w) / 2
  out.ctx.drawImage(own.canvas, left, (height - h) / 2, w, h)
  return { canvas: out.canvas, pixels: out.ctx.getImageData(0, 0, width, height) }
}

const hex = ([r, g, b]: [number, number, number]): string => hexOf({ r: r / 255, g: g / 255, b: b / 255, a: 1 })

/** The colour of the middle of a picture. */
export function middleOf({ data, width, height }: Pixels): string {
  const sum: [number, number, number] = [0, 0, 0]
  let count = 0
  for (let y = Math.round(height * 0.35); y < height * 0.65; y++) for (let x = Math.round(width * 0.3); x < width * 0.7; x++, count++) {
    for (let channel = 0; channel < 3; channel++) sum[channel] += data[(y * width + x) * 4 + channel]
  }
  return hex([sum[0] / count, sum[1] / count, sum[2] / count])
}

function cutSheet(name: LivingSheet, sheet: ImageBitmap, text: string): { cuts: Cuts; problems: string[] } {
  const { ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.drawImage(sheet, 0, 0, SHEET.width, SHEET.height)
  const whole = ctx.getImageData(0, 0, SHEET.width, SHEET.height)
  clearBackdrop(whole)
  const { pieces, across } = SHEETS[name]
  const found = thingsOn(whole)
  if (found.length < pieces.length) return { cuts: {}, problems: [`Only ${found.length} separate things were drawn, not ${pieces.length}: draw every one, with a wide gap of flat magenta between them.`] }
  const things = found.slice(0, pieces.length).sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)
  const placed: Partial<Record<LivingPiece, Thing>> = {}
  for (let row = 0; row * across < things.length; row++) {
    things.slice(row * across, (row + 1) * across).sort((a, b) => a.x + a.w / 2 - b.x - b.w / 2).forEach((thing, i) => { placed[pieces[row * across + i]] = thing })
  }
  const problems: string[] = []
  const cuts: Cuts = {}
  for (const piece of pieces) {
    const thing = placed[piece]
    const pair = PAIRS.find(([, second]) => second === piece)
    const like = pair === undefined ? undefined : placed[pair[0]]
    if (thing === undefined) continue
    if (pair !== undefined && like !== undefined && Math.abs(ratio(thing) / ratio(like) - 1) > PAIR_DRIFT) problems.push(`Make ${pair[2]} the same size, outline and pose.`)
    cuts[piece] = cutOut(whole, thing, piece, like)
  }
  const { strip, curtain } = placed
  if (strip !== undefined && (strip.w < SHEET.width * 0.7 || strip.h > SHEET.height * 0.24)) problems.push('The strip must be thin and straight and run across almost the whole width.')
  if (curtain !== undefined && curtain.w < SHEET.width * 0.95) problems.push('The hanging curtain must touch both side edges of the picture.')
  if (cuts.vessel_full !== undefined && cuts.vessel_empty !== undefined && vesselLevel(cuts.vessel_full.pixels, cuts.vessel_empty.pixels) === null) {
    problems.push('What fills the vessel must be bright and fill most of its height, and the empty one must be dark inside.')
  }
  const { panel } = cuts
  if (panel !== undefined && placed.panel !== undefined) {
    const shape = ratio(placed.panel)
    if (shape < 1.35 || shape > 2.7) problems.push('The opened thing must be about twice as wide as it is tall.')
    const calm = calmFace(panel.pixels)
    if (calm === null) problems.push('The middle of the opened thing must be one large calm, solid, even surface, more than half of its width and height, with no ornament over it: words go there.')
    else if (contrastOf(hexColor(text), hexColor(hex(calm.color))) < MIN_TEXT_CONTRAST) problems.push(`Text in ${text} does not read on the middle of the opened thing: make it much ${contrastOf(hexColor(text), hexColor('#000000')) > contrastOf(hexColor(text), hexColor('#FFFFFF')) ? 'darker' : 'lighter'}.`)
  }
  return { cuts, problems }
}

/** The pieces of the sheets that passed, of the drawing being made now. */
let passed: { drawing: string; cuts: Cuts } = { drawing: '', cuts: {} }
// a drawing given up on is never saved, and nothing says so: its pictures are let go this long after its last check
const KEPT_MS = 10 * 60_000
let letGo: ReturnType<typeof setTimeout> | undefined

const drawingOf = (request: Record<string, unknown>): string => {
  if (!isDrawing(request.drawing)) throw new Error('A Living HUD needs the id of its drawing.')
  return request.drawing
}

const textOf = (request: Record<string, unknown>): string => {
  if (typeof request.text !== 'string' || !/^#[\da-f]{6}$/i.test(request.text)) throw new Error('A Living HUD needs the text colour.')
  return request.text
}

/** Checks one sheet, and keeps its pieces for saveLivingHud when it passes. */
export async function checkLivingSheet(request: Record<string, unknown>): Promise<{ problems: string[] }> {
  const name = (Object.keys(SHEETS) as LivingSheet[]).find((sheet) => sheet === request.sheet)
  if (name === undefined) throw new Error('checkLivingSheet needs sheet: things, strips or end.')
  const text = textOf(request)
  const drawing = drawingOf(request)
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

/** The pieces as a game shows them mid-run, for the assistant to look at. */
async function previewOf(cuts: Cuts): Promise<string> {
  const { canvas, ctx } = canvasOf(PREVIEW.width, PREVIEW.height)
  ctx.fillStyle = '#5C7468'
  ctx.fillRect(0, 0, PREVIEW.width, PREVIEW.height)
  const put = (piece: LivingPiece, x: number, y: number, w: number) => {
    const picture = cuts[piece]?.canvas
    if (picture !== undefined) ctx.drawImage(picture, x, y, w, w * picture.height / picture.width)
  }
  put('curtain', 0, -80, 720)
  put('vessel_full', 14, 60, 88)
  put('vessel_empty', 14, 180, 88)
  const strip = cuts.strip?.canvas
  if (strip !== undefined) ctx.drawImage(strip, 0, 0, strip.width * 0.8, strip.height, 200, 76, 240, 30)
  put('eater_open', 424, 48, 80)
  put('eater_closed', 510, 48, 80)
  for (let i = 0; i < 5; i++) put(i < 3 ? 'token' : 'token_empty', 220 + i * 52, 136, 46)
  put('parcel', 600, 60, 100)
  put('panel', 150, 190, 420)
  put('button', 270, 370, 180)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.8 }))
}

/** A darker or lighter shade of a colour, for the rim round words. */
export const shade = (color: string, share: number): string => { const { r, g, b } = hexColor(color); return hexOf({ r: r * share, g: g * share, b: b * share, a: 1 }) }
/** The colour, darkened or lightened until a title in it reads on the face. */
function readable(color: string, face: string): string {
  const goal = contrastOf(hexColor('#000000'), hexColor(face)) > contrastOf(hexColor('#FFFFFF'), hexColor(face)) ? 0 : 1
  const from = hexColor(color)
  for (let step = 0; step < 10; step++) {
    const toward = (channel: number): number => channel + (goal - channel) * step / 10
    const shown = { r: toward(from.r), g: toward(from.g), b: toward(from.b), a: 1 }
    if (contrastOf(shown, hexColor(face)) >= MIN_TITLE_CONTRAST) return hexOf(shown)
  }
  return color
}
const lighter = ([r, g, b]: [number, number, number]): string => { const up = (channel: number) => channel + (255 - channel) * 0.35; return hex([up(r), up(g), up(b)]) }

export async function saveLivingHud(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<{ art: Record<string, string>; preview: string }> {
  const text = textOf(request)
  const drawing = drawingOf(request)
  const { cuts } = passed
  if (passed.drawing !== drawing || LIVING_PIECE_NAMES.some((piece) => cuts[piece] === undefined)) throw new Error('The drawings are gone, as when the page was reloaded. Draw them again.')
  const { vessel_full: full, vessel_empty: empty, button, panel } = cuts
  const filled = full === undefined || empty === undefined ? null : vesselLevel(full.pixels, empty.pixels)
  const calm = panel === undefined ? null : calmFace(panel.pixels)
  if (filled === null || calm === null || button === undefined) throw new Error('The Living HUD\'s pieces could not be measured.')
  signal.throwIfAborted()
  for (const piece of LIVING_PIECE_NAMES) {
    const picture = cuts[piece]?.canvas
    if (picture !== undefined) await save(livingPicture(piece, drawing, ''), await encoded(picture, { type: 'image/png' }))
  }
  passed = { drawing: '', cuts: {} }
  const accent = readable(middleOf(button.pixels), hex(calm.color))
  return { art: { drawing, text, accent, light: '#FFF8EA', rim: shade(accent, 0.2), liquid: lighter(filled.color), level: writeLevel(filled.level), face: writeFace(calm.face) }, preview: await previewOf(cuts) }
}
