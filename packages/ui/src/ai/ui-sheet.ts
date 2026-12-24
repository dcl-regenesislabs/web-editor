// A UI style the assistant's image model drew (draw_ui_style in packages/service): the layout template it draws over,
// and the sheet it sends back cut into the pictures the UI Theme's Own style draws with. A sheet that fails a check
// saves nothing and answers with what the next drawing must fix.
import { normalRecipe, recipeArt, uiStylePicture, type UiStyleRecipe, type UiWindowShape } from '../../../kit/runtime-modules/pure/uiTheme'
import { ROLLER_ASPECT, ROLLER_CAP, SHIELD } from '../../../kit/runtime-modules/pure/windowShape'
import { sha256Hex } from '../prefabs/hashes'
import { clearBackdrop, dropNeighbours, findPiece, fitFace, finishPiece, hiddenButton, placeProblem, rimColor, SHEET, SHEET_ZONES, windowShape, type Pixels, type SheetPiece, type Zone } from './ui-sheet-pixels'

const MAX_INPUT_BYTES = 12 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PREVIEW = { width: 560, height: 420 }
const piecesOf = (shape: UiWindowShape) => Object.entries(SHEET_ZONES[shape]) as Array<[SheetPiece, Zone]>

export function canvasOf(width: number, height: number): { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (ctx === null) throw new Error('The UI style could not be drawn.')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export async function encoded(canvas: OffscreenCanvas, options: ImageEncodeOptions): Promise<Uint8Array> {
  return new Uint8Array(await (await canvas.convertToBlob(options)).arrayBuffer())
}

function shieldPath(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + h * 0.5)
  ctx.bezierCurveTo(x + w, y + h * 0.78, x + w * 0.72, y + h * 0.92, x + w / 2, y + h)
  ctx.bezierCurveTo(x + w * 0.28, y + h * 0.92, x, y + h * 0.78, x, y + h * 0.5)
  ctx.closePath()
}

// the sheet's silhouettes: the model fills what the template outlines, so a rectangle there is a rectangle in the game
export function outline(ctx: OffscreenCanvasRenderingContext2D, points: Array<[number, number]>): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) })
  ctx.closePath()
}
function piecePath(ctx: OffscreenCanvasRenderingContext2D, shape: UiWindowShape, piece: SheetPiece, { x, y, w, h, round }: Zone): void {
  if (piece === 'shield') shieldPath(ctx, x, y, w, h)
  else if (piece === 'title' && shape === 'Shield') {
    const fold = 96
    outline(ctx, [[x, y + 24], [x + fold, y + 24], [x + fold, y], [x + w - fold, y], [x + w - fold, y + 24], [x + w, y + 24], [x + w - 40, y + h / 2 + 12], [x + w, y + h],
      [x + w - fold - 24, y + h], [x + w - fold - 24, y + h - 24], [x + fold + 24, y + h - 24], [x + fold + 24, y + h], [x, y + h], [x + 40, y + h / 2 + 12]])
  } else if (piece === 'title' && shape === 'Sign') outline(ctx, [[x, y + h / 2], [x + 60, y], [x + w - 60, y], [x + w, y + h / 2], [x + w - 60, y + h], [x + 60, y + h]])
  else if (piece === 'frame' && shape === 'Scroll') {
    const torn = (at: number) => 9 + 9 * Math.sin(at / 13) * Math.cos(at / 31)
    const steps = Array.from({ length: 41 }, (_, i) => y + h * i / 40)
    outline(ctx, [...steps.map((at): [number, number] => [x + torn(at), at]), ...steps.reverse().map((at): [number, number] => [x + w - torn(at + 50), at])])
  } else if (piece === 'left' || piece === 'right') {
    // only a mark the object covers: a circle of its size comes back as a round picture with scenery in it
    outline(ctx, [[x + w / 2, y + h * 0.3], [x + w * 0.7, y + h / 2], [x + w / 2, y + h * 0.7], [x + w * 0.3, y + h / 2]])
  } else if (piece === 'chain') {
    ctx.beginPath()
    for (let at = y; at + 80 <= y + h; at += 60) {
      const thin = Math.round((at - y) / 60) % 2 === 1
      ctx.roundRect(x + w / 2 - (thin ? 9 : 26), at, thin ? 18 : 52, 80, thin ? 9 : 26)
      if (!thin) ctx.roundRect(x + w / 2 - 10, at + 16, 20, 48, 10)
    }
  } else {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, round === true ? w / 2 : 24)
  }
}

/** The template, grey shapes on magenta, as a base64 png. No sample of a built-in style goes with it: the model copies it. */
export async function uiSheetTemplate(window?: unknown): Promise<{ template: string }> {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.fillStyle = '#FF00FF'
  ctx.fillRect(0, 0, SHEET.width, SHEET.height)
  const shape = windowShape(window)
  for (const [piece, zone] of piecesOf(shape)) {
    const { x, y, w, h } = zone
    // the paper has no border to paint: it is all panel
    ctx.fillStyle = zone.worn === true ? '#C9CDD2' : '#5A5F66'
    piecePath(ctx, shape, piece, zone)
    ctx.fill('evenodd')
    if (zone.worn === true || (piece !== 'frame' && piece !== 'shield')) continue
    const rim = Math.round(w * 0.08)
    ctx.fillStyle = '#C9CDD2'
    if (piece === 'frame') ctx.fillRect(x + rim, y + rim, w - 2 * rim, h - 2 * rim)
    else {
      shieldPath(ctx, x + rim, y + rim, w - 2 * rim, h - 2.4 * rim)
      ctx.fill()
    }
  }
  return { template: toBase64(await encoded(canvas, { type: 'image/png' })) }
}

export type CutPiece = { canvas: OffscreenCanvas; pixels: Pixels; color: string }
export type CutPieces = Partial<Record<SheetPiece, CutPiece>>
type Cut = Partial<Record<SheetPiece, CutPiece>> & Record<'frame' | 'button', CutPiece>

/** Every piece of a sheet cut out of its place, and what is wrong with them. */
export function cutPieces(sheet: ImageBitmap, text: string, pieces: Array<[SheetPiece, Zone]>): { cut: CutPieces; problems: string[] } {
  const { canvas, ctx } = canvasOf(SHEET.width, SHEET.height)
  ctx.drawImage(sheet, 0, 0, SHEET.width, SHEET.height)
  const whole = ctx.getImageData(0, 0, SHEET.width, SHEET.height)
  clearBackdrop(whole)
  ctx.putImageData(whole, 0, 0)
  const problems: string[] = []
  const cut: CutPieces = {}
  for (const [piece, zone] of pieces) {
    const box = findPiece(whole, zone)
    // a plaque is cut round the face it was drawn with; one with none is cut where it should be, and its problems named
    const fitted = zone.fitted === true && box !== null ? fitFace(whole, zone, box) : null
    const misplaced = fitted === null ? placeProblem(piece, zone, box) : null
    if (misplaced !== null) problems.push(misplaced)
    if (box === null) continue
    const [width, height] = zone.out
    const out = canvasOf(width, height)
    // an object keeps its proportions; the others fill the picture the kit slices
    const fit = zone.object === true ? Math.min(width / box.w, height / box.h) : 0
    const w = fit === 0 ? width : box.w * fit
    const h = fit === 0 ? height : box.h * fit
    const from = fitted ?? (zone.grow === undefined ? box : { x: zone.x - zone.grow, y: zone.y - zone.grow, w: zone.w + 2 * zone.grow, h: zone.h + 2 * zone.grow })
    out.ctx.drawImage(canvas, from.x, from.y, from.w, from.h, (width - w) / 2, (height - h) / 2, w, h)
    const pixels = out.ctx.getImageData(0, 0, width, height)
    if (zone.grow !== undefined) dropNeighbours(pixels, { ...zone, grow: zone.grow })
    const finished = finishPiece(piece, zone, pixels, text)
    problems.push(...finished.problems)
    out.ctx.putImageData(pixels, 0, 0)
    cut[piece] = { canvas: out.canvas, pixels, color: finished.color }
  }
  return { cut, problems }
}

function cutSheet(sheet: ImageBitmap, text: string, shape: UiWindowShape): { cut?: Cut; problems: string[] } {
  const { cut, problems } = cutPieces(sheet, text, piecesOf(shape))
  const { frame, button } = cut
  if (frame === undefined || button === undefined) return { problems }
  const hidden = hiddenButton(frame.color, button.color)
  if (hidden !== null) problems.push(hidden)
  return problems.length > 0 ? { problems } : { cut: { ...cut, frame, button }, problems }
}

export function drawSliced(ctx: OffscreenCanvasRenderingContext2D, picture: OffscreenCanvas, slices: Zone['slices'], x: number, y: number, w: number, h: number): void {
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
async function previewOf(cut: Cut, recipe: UiStyleRecipe, shape: UiWindowShape): Promise<string> {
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
  const zones = SHEET_ZONES[shape]
  const put = (piece: SheetPiece, x: number, y: number, w: number, h: number) => {
    const picture = cut[piece]?.canvas
    if (picture !== undefined) drawSliced(ctx, picture, zones[piece]?.slices, x, y, w, h)
  }
  const roller = (y: number) => {
    const picture = cut.roller?.canvas
    if (picture === undefined) return
    const cap = 40 * ROLLER_ASPECT * ROLLER_CAP
    const share = picture.width * ROLLER_CAP
    ctx.drawImage(picture, share, 0, picture.width - 2 * share, picture.height, 50 + cap, y, 460 - 2 * cap, 40)
    ctx.drawImage(picture, 0, 0, share, picture.height, 50, y, cap, 40)
    ctx.drawImage(picture, picture.width - share, 0, share, picture.height, 510 - cap, y, cap, 40)
  }
  const shield = shape === 'Shield'
  const tall = 330
  const wide = tall * SHIELD.width / SHIELD.height
  if (shield) put('shield', 280 - wide / 2, 80, wide, tall)
  else if (shape === 'Scroll') {
    put('frame', 74, 90, 412, 290)
    roller(70)
    roller(360)
  } else if (shape === 'Sign') {
    put('frame', 50, 160, 460, 240)
    for (const x of [172, 368]) put('chain', x, 40, 20, 128)
  } else put('frame', 50, 90, 460, 310)
  const title = shape === 'Scroll' ? 145 : shield ? 135 : 107
  put('title', 125, title - 33, 310, 62)
  put('emblem', 240, shape === 'Scroll' ? 32 : title - 103, 80, 80)
  const text = shape === 'Sign' ? 240 : 205
  const buttons = shield ? 280 : 316
  if (!shield) put('secondary', 115, buttons, 155, 46)
  put('button', shield ? 202 : 290, buttons, 155, 46)
  put('left', shield ? 100 : 6, shield ? 270 : 310, 80, 80)
  put('right', shield ? 380 : 474, shield ? 270 : 310, 80, 80)
  put('chip', 440, 10, 112, 36)
  put('close', shield ? 392 : shape === 'Scroll' ? 440 : 486, shape === 'Sign' ? 150 : shape === 'Scroll' ? 112 : 78, 40, 40)
  write('Title', 280, title, 24, art.title.text)
  write(shield ? 'The text goes' : 'The window\'s text goes here,', 280, text, 16, art.body.text)
  write(shield ? 'here, on lines.' : 'on two lines or more.', 280, text + 24, 16, art.body.text)
  if (!shield) write('Second', 192, buttons + 23, 16, art.secondary.text)
  write('Main', shield ? 280 : 367, buttons + 23, 16, art.button.text)
  write('12', 496, 28, 15, art.title.text)
  return toBase64(await encoded(canvas, { type: 'image/jpeg', quality: 0.8 }))
}

export type UiSheetSaved = { problems: string[] } | { ownStyle: UiStyleRecipe; preview: string }

/** The sheet an image model sent back, checked before it is decoded. */
export function sheetBytes(image: unknown, mimeType: unknown): { bytes: Uint8Array<ArrayBuffer>; type: string } {
  if (typeof mimeType !== 'string' || !TYPES.includes(mimeType) || typeof image !== 'string' || image.length > Math.ceil(MAX_INPUT_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error('A UI style needs the image model\'s sheet.')
  return { bytes: Uint8Array.from(atob(image), (c) => c.charCodeAt(0)), type: mimeType }
}

export async function saveUiSheet(request: Record<string, unknown>, save: (path: string, bytes: Uint8Array) => Promise<void>, signal: AbortSignal): Promise<UiSheetSaved> {
  const { text } = request
  const shape = windowShape(request.window)
  const { bytes, type } = sheetBytes(request.image, request.mimeType)
  if (typeof text !== 'string' || !/^#[\da-f]{6}$/i.test(text)) throw new Error('saveUiStyle needs the text colour.')
  const sheet = await createImageBitmap(new Blob([bytes], { type }))
  let result: ReturnType<typeof cutSheet>
  try { result = cutSheet(sheet, text, shape) } finally { sheet.close() }
  const { cut, problems } = result
  if (cut === undefined) return { problems }
  const ownStyle = normalRecipe({
    shape: 'Decentraland', panel: cut.frame.color, button: cut.button.color, rim: rimColor(cut.frame.pixels), text,
    titleFont: request.titleFont, bodyFont: request.bodyFont, heading: 'Ribbon', drawing: (await sha256Hex(bytes)).slice(0, 8), window: shape
  })
  const art = recipeArt(ownStyle)
  signal.throwIfAborted()
  for (const [piece] of piecesOf(shape)) {
    const picture = cut[piece]?.canvas
    if (picture !== undefined) await save(uiStylePicture(art, piece), await encoded(picture, { type: 'image/png' }))
  }
  return { ownStyle, preview: await previewOf(cut, ownStyle, shape) }
}
