// A drawn UI style's second sheet: what stays on screen while the game plays (bars, a clock, a coin, medals, a win's
// banner), drawn to match the first (ui-sheet.ts) and saved beside its pictures under the same id. A style whose
// second sheet never passes is whole without it: the kit then draws those pieces with the style's chip and colours.
import { capWidth, faceSpot, fillSpot, plaqueHeight, plaqueSpot } from '../../../kit/runtime-modules/pure/hudArt'
import { UI_HUD_PIECES, normalRecipe, recipeArt, uiStylePicture, type UiHudPiece, type UiStyleRecipe } from '../../../kit/runtime-modules/pure/uiTheme'
import { HUD_ZONES, SHEET, hudProblems, type Zone } from './ui-sheet-pixels'
import { canvasOf, cutPieces, drawSliced, encoded, outline, sheetBytes, toBase64, type CutPieces, type UiSheetSaved } from './ui-sheet'

const SHAPE = '#5A5F66'
const FACE = '#C9CDD2'
const CHANNEL = '#26282C'
const PREVIEW = { width: 640, height: 420 }
const PIECES = UI_HUD_PIECES.map((piece): [UiHudPiece, Zone] => [piece, HUD_ZONES[piece]])

function drawShape(ctx: OffscreenCanvasRenderingContext2D, piece: UiHudPiece, { x, y, w, h, round, face }: Zone): void {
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
  box(x, y, w, h, round === true ? w / 2 : piece === 'bar' || piece === 'fill' ? h / 2 : 24)
  if (face === undefined) return
  const [left, top, right, bottom] = face
  ctx.fillStyle = piece === 'bar' ? CHANNEL : FACE
  const tall = h * (1 - top - bottom)
  box(x + w * left, y + h * top, w * (1 - left - right), tall, piece === 'bar' ? tall / 2 : 8)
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
  const put = (piece: UiHudPiece, x: number, y: number, w: number, h: number) => {
    const picture = cut[piece]?.canvas
    if (picture !== undefined) ctx.drawImage(picture, x, y, w, h)
  }
  const strip = (piece: 'bar' | 'fill', x: number, y: number, w: number, h: number) => {
    const picture = cut[piece]?.canvas
    if (picture === undefined) return
    const end = capWidth(piece, w, h)
    const share = Math.round(picture.width * (HUD_ZONES[piece].slices?.left ?? 0))
    ctx.drawImage(picture, share, 0, picture.width - 2 * share, picture.height, x + end, y, w - 2 * end, h)
    ctx.drawImage(picture, 0, 0, share, picture.height, x, y, end, h)
    ctx.drawImage(picture, picture.width - share, 0, share, picture.height, x + w - end, y, end, h)
  }
  strip('bar', 50, 24, 270, 44)
  const fill = fillSpot(270, 44, 0.7)
  if (fill !== null) strip('fill', 50 + fill.left, 24 + fill.top, fill.width, fill.height)
  put('life', 14, 18, 56, 56)
  const plaque = (piece: 'timer' | 'award', x: number, y: number, width: number, words: string, size: number) => {
    const spot = plaqueSpot(piece, width)
    put(piece, x + spot.left, y + spot.top, spot.width, spot.height)
    const face = faceSpot(piece, width, plaqueHeight(piece, width))
    write(words, x + face.left + face.width / 2, y + face.top + face.height / 2, size)
  }
  plaque('timer', 370, 20, 230, '2:45', 32)
  put('coin', 20, 96, 60, 60)
  put('gold', 100, 92, 54, 72)
  put('silver', 170, 92, 54, 72)
  put('bronze', 240, 92, 54, 72)
  const heading = cut.heading?.canvas
  if (heading !== undefined) drawSliced(ctx, heading, HUD_ZONES.heading.slices, 380, 146, 220, 53)
  write('Top scores', 490, 172, 20)
  plaque('award', 70, 230, 500, 'You won!', 38)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.8 }))
}

export async function saveUiHud(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<UiSheetSaved> {
  const ownStyle = normalRecipe(typeof request.ownStyle === 'object' && request.ownStyle !== null ? { ...request.ownStyle, hud: true } : {})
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
