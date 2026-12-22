// A UI style the assistant's image model drew (draw_ui_style in packages/service): the layout template it draws over,
// and the sheet it sends back cut into the pictures the UI Theme's Own style draws with. A sheet that fails a check
// saves nothing and answers with what the next drawing must fix.
import { normalRecipe, recipeArt, uiStylePicture, type UiStyleRecipe } from '../../../kit/runtime-modules/pure/uiTheme'
import { sha256Hex } from '../prefabs/hashes'
import { clearBackdrop, findPiece, finishPiece, hiddenButton, placeProblem, rimColor, SHEET, SHEET_ZONES, type Pixels, type SheetPiece } from './ui-sheet-pixels'

const MAX_INPUT_BYTES = 12 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PIECES = Object.keys(SHEET_ZONES) as SheetPiece[]
const PREVIEW = { width: 560, height: 360 }

function canvasOf(width: number, height: number): { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (ctx === null) throw new Error('The UI style could not be drawn.')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

async function encoded(canvas: OffscreenCanvas, options: ImageEncodeOptions): Promise<Uint8Array> {
  return new Uint8Array(await (await canvas.convertToBlob(options)).arrayBuffer())
}

/** The template, grey shapes on magenta, as a base64 png. No sample of a built-in style goes with it: the model copies it. */
export async function uiSheetTemplate(): Promise<{ template: string }> {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.fillStyle = '#FF00FF'
  ctx.fillRect(0, 0, SHEET.width, SHEET.height)
  for (const piece of PIECES) {
    const { x, y, w, h, round } = SHEET_ZONES[piece]
    ctx.fillStyle = '#5A5F66'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, round === true ? w / 2 : 24)
    ctx.fill()
    if (piece !== 'frame') continue
    ctx.fillStyle = '#C9CDD2'
    ctx.fillRect(x + 64, y + 64, w - 128, h - 128)
  }
  return { template: toBase64(await encoded(canvas, { type: 'image/png' })) }
}

type Cut = Record<SheetPiece, { canvas: OffscreenCanvas; pixels: Pixels; color: string }>

function cutSheet(sheet: ImageBitmap, text: string): { cut?: Cut; problems: string[] } {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.drawImage(sheet, 0, 0, SHEET.width, SHEET.height)
  const whole = ctx.getImageData(0, 0, SHEET.width, SHEET.height)
  clearBackdrop(whole)
  ctx.putImageData(whole, 0, 0)
  const problems: string[] = []
  const cut: Partial<Cut> = {}
  for (const piece of PIECES) {
    const zone = SHEET_ZONES[piece]
    const box = findPiece(whole, zone)
    const misplaced = placeProblem(piece, box)
    if (misplaced !== null) problems.push(misplaced)
    if (box === null) continue
    const [width, height] = zone.out
    const out = canvasOf(width, height)
    // the emblem keeps its proportions; the others fill the picture the kit slices
    const fit = piece === 'emblem' ? Math.min(width / box.w, height / box.h) : 0
    const w = fit === 0 ? width : box.w * fit
    const h = fit === 0 ? height : box.h * fit
    out.ctx.drawImage(canvas, box.x, box.y, box.w, box.h, (width - w) / 2, (height - h) / 2, w, h)
    const pixels = out.ctx.getImageData(0, 0, width, height)
    const finished = finishPiece(piece, pixels, text)
    problems.push(...finished.problems)
    out.ctx.putImageData(pixels, 0, 0)
    cut[piece] = { canvas: out.canvas, pixels, color: finished.color }
  }
  const hidden = cut.frame === undefined || cut.button === undefined ? null : hiddenButton(cut.frame.color, cut.button.color)
  if (hidden !== null) problems.push(hidden)
  return problems.length > 0 ? { problems } : { cut: cut as Cut, problems }
}

function drawSliced(ctx: OffscreenCanvasRenderingContext2D, picture: OffscreenCanvas, piece: SheetPiece, x: number, y: number, w: number, h: number): void {
  const slices = SHEET_ZONES[piece].slices
  if (slices === undefined) { ctx.drawImage(picture, x, y, w, h); return }
  const side = picture.width * slices.left
  const band = picture.height * slices.top
  const scale = Math.min(0.75, w / 2 / side, band > 0 ? h / 2 / band : 1)
  const spans = (edge: number, size: number, at: number, length: number): number[][] => edge === 0 ? [[0, size, at, length]]
    : [[0, edge, at, edge * scale], [edge, size - 2 * edge, at + edge * scale, length - 2 * edge * scale], [size - edge, edge, at + length - edge * scale, edge * scale]]
  for (const [sx, sw, dx, dw] of spans(side, picture.width, x, w)) for (const [sy, sh, dy, dh] of spans(band, picture.height, y, h)) {
    ctx.drawImage(picture, sx, sy, sw, sh, dx, dy, dw, dh)
  }
}

/** A window drawn with the pieces, for the assistant to look at. */
async function previewOf(cut: Cut, recipe: UiStyleRecipe): Promise<string> {
  const { canvas, ctx } = canvasOf(PREVIEW.width, PREVIEW.height)
  const art = recipeArt(recipe)
  ctx.fillStyle = '#7F9A8C'
  ctx.fillRect(0, 0, PREVIEW.width, PREVIEW.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const write = (value: string, x: number, y: number, size: number, color: string) => {
    ctx.font = `bold ${size}px sans-serif`
    ctx.fillStyle = color
    ctx.fillText(value, x, y)
  }
  drawSliced(ctx, cut.frame.canvas, 'frame', 50, 80, 460, 260)
  drawSliced(ctx, cut.title.canvas, 'title', 125, 74, 310, 62)
  ctx.drawImage(cut.emblem.canvas, 240, 4, 80, 80)
  drawSliced(ctx, cut.secondary.canvas, 'secondary', 115, 264, 155, 46)
  drawSliced(ctx, cut.button.canvas, 'button', 290, 264, 155, 46)
  drawSliced(ctx, cut.chip.canvas, 'chip', 440, 10, 112, 36)
  ctx.drawImage(cut.close.canvas, 486, 68, 40, 40)
  write('Title', 280, 105, 24, art.title.text)
  write('The window\'s text goes here,', 280, 180, 16, art.body.text)
  write('on two lines or more.', 280, 204, 16, art.body.text)
  write('Second', 192, 287, 16, art.secondary.text)
  write('Main', 367, 287, 16, art.button.text)
  write('12', 496, 28, 15, art.title.text)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.8 }))
}

export type UiSheetSaved = { problems: string[] } | { ownStyle: UiStyleRecipe; preview: string }

export async function saveUiSheet(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<UiSheetSaved> {
  const { image, mimeType, text } = request
  if (typeof mimeType !== 'string' || !TYPES.includes(mimeType) || typeof image !== 'string' || image.length > Math.ceil(MAX_INPUT_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image) || typeof text !== 'string' || !/^#[\da-f]{6}$/i.test(text)) {
    throw new Error('saveUiStyle needs the image model\'s sheet and the text colour.')
  }
  const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0))
  const sheet = await createImageBitmap(new Blob([bytes], { type: mimeType }))
  let result: ReturnType<typeof cutSheet>
  try { result = cutSheet(sheet, text) } finally { sheet.close() }
  const { cut, problems } = result
  if (cut === undefined) return { problems }
  const ownStyle = normalRecipe({
    shape: 'Decentraland', panel: cut.frame.color, button: cut.button.color, rim: rimColor(cut.frame.pixels), text,
    titleFont: request.titleFont, bodyFont: request.bodyFont, heading: 'Ribbon', drawing: (await sha256Hex(bytes)).slice(0, 8)
  })
  const art = recipeArt(ownStyle)
  signal.throwIfAborted()
  for (const piece of PIECES) await save(uiStylePicture(art, piece), await encoded(cut[piece].canvas, { type: 'image/png' }))
  return { ownStyle, preview: await previewOf(cut, ownStyle) }
}
