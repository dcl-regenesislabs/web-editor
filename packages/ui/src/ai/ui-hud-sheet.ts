// A drawn UI style's second sheet: what stays on screen while the game plays (bars, a clock, a coin, medals, a win's
// banner), drawn to match the first (ui-sheet.ts) and saved beside its pictures under the same id. A style whose
// second sheet never passes is whole without it: the kit then draws those pieces with the style's chip and colours.
import { capWidth, faceSpot, fillSpot, gaugeSpot, plaqueHeight, plaqueSpot } from '../../../kit/runtime-modules/pure/hudArt'
import { UI_SHAPED_PIECES, normalRecipe, recipeArt, uiStylePicture, type UiShapedPiece, type UiStyleRecipe } from '../../../kit/runtime-modules/pure/uiTheme'
import { HUD_ZONES, SHEET, hudProblems, type Zone } from './ui-sheet-pixels'
import { canvasOf, cutPieces, drawSliced, encoded, outline, sheetBytes, toBase64, type CutPieces, type UiSheetSaved } from './ui-sheet'

const SHAPE = '#5A5F66'
const FACE = '#C9CDD2'
const CHANNEL = '#26282C'
const PREVIEW = { width: 640, height: 420 }
const PIECES = UI_SHAPED_PIECES.map((piece): [UiShapedPiece, Zone] => [piece, HUD_ZONES[piece]])

const burst = Array.from({ length: 20 }, (_, i): [number, number] => {
  const reach = i % 2 === 0 ? 0.5 : 0.36
  return [0.5 + reach * Math.cos(i * Math.PI / 10), 0.5 + reach * Math.sin(i * Math.PI / 10)]
})
const TOKENS: Record<'life' | 'goal' | 'score' | 'knob', Array<[number, number]>> = {
  life: [[0.5, 0.2], [0.68, 0.04], [0.9, 0.08], [1, 0.32], [0.88, 0.62], [0.5, 1], [0.12, 0.62], [0, 0.32], [0.1, 0.08], [0.32, 0.04]],
  goal: [[0.5, 0], [0.78, 0.2], [1, 0.52], [0.82, 0.94], [0.18, 0.94], [0, 0.52], [0.22, 0.2]],
  score: burst,
  knob: [[0.26, 0.04], [0.74, 0.04], [1, 0.3], [0.96, 0.78], [0.72, 1], [0.28, 1], [0.04, 0.78], [0, 0.3]]
}

function drawShape(ctx: OffscreenCanvasRenderingContext2D, piece: UiShapedPiece, { x, y, w, h, round, face }: Zone): void {
  const box = (left: number, top: number, width: number, height: number, radius: number) => {
    ctx.beginPath()
    ctx.roundRect(left, top, width, height, radius)
    ctx.fill()
  }
  ctx.fillStyle = SHAPE
  if (piece === 'gold' || piece === 'silver' || piece === 'bronze') {
    // the medal's own outline: a plain box comes back as a medal on a plate
    outline(ctx, [[x + w * 0.2, y], [x + w * 0.8, y], [x + w * 0.62, y + h * 0.35], [x + w * 0.38, y + h * 0.35]])
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + w / 2, y + h - w / 2, w / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (piece === 'clock') {
    // round, so that what tells the time comes back as itself and not as a box with a clock in it
    ctx.beginPath()
    ctx.ellipse(x + w / 2, y + h / 2, w * 0.42, h / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    box(x + w / 2 - 30, y - 34, 60, 50, 14)
  } else if (piece === 'ribbon') {
    outline(ctx, [[x, y], [x + w, y], [x + w - 45, y + h / 2], [x + w, y + h], [x, y + h], [x + 45, y + h / 2]])
    ctx.fill()
  } else if (piece === 'gauge') {
    // a plain end for the health mark to be pinned on, and one that flares: a pill comes back as a pill
    box(x, y, w - 60, h, h / 2)
    outline(ctx, [[x + w - 90, y], [x + w - 30, y - 18], [x + w + 18, y - 12], [x + w - 4, y + h / 2], [x + w + 18, y + h + 12], [x + w - 30, y + h + 18], [x + w - 90, y + h]])
    ctx.fill()
  } else if (piece === 'life' || piece === 'goal' || piece === 'score' || piece === 'knob') {
    // each an outline of its own: circles all come back as medallions
    outline(ctx, TOKENS[piece].map(([across, down]) => [x + w * across, y + h * down]))
    ctx.fill()
  } else if (piece === 'award') {
    // set in from its place: whoever holds the banner is drawn past its outline
    const at = (across: number, down: number): [number, number] => [x + 24 + (w - 48) * across, y + 24 + (h - 48) * down]
    outline(ctx, [at(0, 0.3), at(0.12, 0.18), at(0.5, 0), at(0.88, 0.18), at(1, 0.3), at(0.95, 0.65), at(1, 1), at(0.85, 0.94), at(0.15, 0.94), at(0, 1), at(0.05, 0.65)])
    ctx.fill()
  } else box(x, y, w, h, round === true ? w / 2 : piece === 'fill' ? h / 2 : 24)
  if (face === undefined || piece === 'knob') return
  const [left, top, right, bottom] = face
  ctx.fillStyle = piece === 'gauge' ? CHANNEL : FACE
  const tall = h * (1 - top - bottom)
  box(x + w * left, y + h * top, w * (1 - left - right), tall, piece === 'gauge' ? tall / 2 : piece === 'clock' ? tall / 3 : 8)
}

export async function uiHudTemplate(): Promise<{ template: string }> {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.fillStyle = '#FF00FF'
  ctx.fillRect(0, 0, SHEET.width, SHEET.height)
  for (const [piece, zone] of PIECES) drawShape(ctx, piece, zone)
  return { template: toBase64(await encoded(canvas, { type: 'image/png' })) }
}

/** The pieces as a game shows them, with stand-in text, for the assistant to look at. */
async function previewOf(cut: CutPieces, recipe: UiStyleRecipe): Promise<string> {
  const { canvas, ctx } = canvasOf(PREVIEW.width, PREVIEW.height)
  ctx.fillStyle = '#7F9A8C'
  ctx.fillRect(0, 0, PREVIEW.width, PREVIEW.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const write = (value: string, x: number, y: number, size: number) => {
    ctx.font = `bold ${size}px sans-serif`
    ctx.fillStyle = recipe.text
    ctx.fillText(value, x, y)
  }
  const put = (piece: UiShapedPiece, x: number, y: number, w: number, h: number) => {
    const picture = cut[piece]?.canvas
    if (picture !== undefined) ctx.drawImage(picture, x, y, w, h)
  }
  const free = (value: string, x: number, y: number, size: number) => {
    ctx.font = `bold ${size}px sans-serif`
    ctx.lineJoin = 'round'
    ctx.lineWidth = size / 5
    ctx.strokeStyle = '#141414'
    ctx.strokeText(value, x, y)
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(value, x, y)
  }
  const strip = (piece: 'gauge' | 'fill' | 'ribbon', x: number, y: number, w: number, h: number, end: number) => {
    const picture = cut[piece]?.canvas
    if (picture === undefined) return
    const share = Math.round(picture.width * (HUD_ZONES[piece].slices?.left ?? 0))
    ctx.drawImage(picture, share, 0, picture.width - 2 * share, picture.height, x + end, y, w - 2 * end, h)
    ctx.drawImage(picture, 0, 0, share, picture.height, x, y, end, h)
    ctx.drawImage(picture, picture.width - share, 0, share, picture.height, x + w - end, y, end, h)
  }
  const { spot: rim, end } = gaugeSpot(230, 44)
  strip('gauge', 50 + rim.left, 24 + rim.top, rim.width, rim.height, end)
  const fill = fillSpot(230, 44, 0.7, 'gauge')
  if (fill !== null) strip('fill', 50 + fill.left, 24 + fill.top, fill.width, fill.height, capWidth('fill', fill.width, fill.height))
  put('life', 10, 14, 64, 64)
  const plaque = (piece: 'clock' | 'award', x: number, y: number, width: number, words: string, size: number) => {
    const spot = plaqueSpot(piece, width)
    put(piece, x + spot.left, y + spot.top, spot.width, spot.height)
    const face = faceSpot(piece, width, plaqueHeight(piece, width))
    write(words, x + face.left + face.width / 2, y + face.top + face.height / 2, size)
  }
  plaque('clock', 330, 40, 140, '2:45', 30)
  strip('ribbon', 300, 182, 200, 44, capWidth('ribbon', 200, 44))
  write('Round 2', 400, 204, 18)
  put('coin', 520, 14, 56, 56)
  free('250', 606, 42, 28)
  put('goal', 520, 78, 56, 56)
  free('3/8', 606, 106, 28)
  put('score', 520, 142, 56, 56)
  free('900', 606, 170, 28)
  put('gold', 20, 96, 48, 64)
  put('silver', 76, 96, 48, 64)
  put('bronze', 132, 96, 48, 64)
  put('knob', 200, 96, 64, 64)
  const heading = cut.heading?.canvas
  if (heading !== undefined) drawSliced(ctx, heading, HUD_ZONES.heading.slices, 40, 172, 200, 48)
  write('Top scores', 140, 196, 18)
  plaque('award', 90, 240, 460, 'You won!', 36)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.8 }))
}

export async function saveUiHud(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<UiSheetSaved> {
  const ownStyle = normalRecipe(typeof request.ownStyle === 'object' && request.ownStyle !== null ? { ...request.ownStyle, hud: true, shapes: true } : {})
  if (ownStyle.drawing === undefined) throw new Error('saveUiHud needs the drawn style it belongs to.')
  const { bytes, type } = sheetBytes(request.image, request.mimeType)
  const sheet = await createImageBitmap(new Blob([bytes], { type }))
  let result: ReturnType<typeof cutPieces>
  try { result = cutPieces(sheet, ownStyle.text, PIECES) } finally { sheet.close() }
  const { cut } = result
  const problems = [...result.problems, ...hudProblems(cut)]
  if (problems.length > 0) return { problems }
  const art = recipeArt(ownStyle)
  signal.throwIfAborted()
  for (const [piece] of PIECES) {
    const picture = cut[piece]?.canvas
    if (picture !== undefined) await save(uiStylePicture(art, piece), await encoded(picture, { type: 'image/png' }))
  }
  return { ownStyle, preview: await previewOf(cut, ownStyle) }
}
