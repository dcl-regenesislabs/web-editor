// Draws the UI Theme styles' frames, buttons, chips and close buttons on a canvas: the built-in styles at build time
// (scripts/build-ui-styles.mjs, in headless Chromium) and an Own style's recipe in the editor (ui-style-own.ts).
// Every piece is drawn in units at twice the pixels, then the kit shows it as a nine-slice: the corners keep their
// size and the middle stretches, so nothing that repeats (rope, grids, plaques) sits outside a corner.
//
// A shape draws in a palette: the built-in styles' palettes are the colours their pictures were drawn in, and a
// recipe's is derived from its four colours (recipePalette), so an Own style is a shape's own drawing recoloured.
import type { UiStyleRecipe, UiStyleShape } from '../../../kit/runtime-modules/pure/uiTheme'

const SCALE = 2

/** The DCL UI Component Kit art the shapes draw with (scripts/ui-styles/sources/). */
export interface BakeSources {
  timber: CanvasImageSource & Sized; emberBorder: CanvasImageSource & Sized; emberFill: CanvasImageSource & Sized
  tacBorder: CanvasImageSource & Sized; tacFill: CanvasImageSource & Sized; neonBorder: CanvasImageSource & Sized
  neonFill: CanvasImageSource & Sized; bevel: CanvasImageSource & Sized; icons: CanvasImageSource & Sized
}
interface Sized { width: number; height: number }
type Img = CanvasImageSource & Sized
type Ctx = CanvasRenderingContext2D
type Draw = (x: Ctx, w: number, h: number) => void
type Piece = [number, number, Draw]

/** Every colour a shape draws in. Each shape reads the slots it has; the rest are its neighbours'. */
export interface BakePalette {
  panelTop: string; panelBottom: string; rim: string; rimLight: string; mark: string
  button: string; buttonTop: string; buttonMid: string; buttonBottom: string
  secondary: string; secondaryTop: string; secondaryMid: string; secondaryBottom: string; secondaryRim: string
  chip: string; chipRim: string; close: string; closeLight: string; closeDark: string; closeMark: string
  ribbonTop: string; ribbonMid: string; ribbonBottom: string; tailTop: string; tailBottom: string
  metalHi: string; metal: string; metalLo: string; metalSoft: string; railHi: string; railMid: string; railLo: string
  tailEdge: string; closeDeep: string
  /** The colour of the capsule shapes' (Fantasy's, Cozy's) gold border, '' to keep the art's own gold. */
  border: string
  /** A close button's cross where it sits on the panel (Sci-Fi's, Decentraland's). */
  glyph: string
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c
}
function ctx(c: HTMLCanvasElement): Ctx {
  const x = c.getContext('2d')
  if (x === null) throw new Error('no 2d canvas')
  return x
}
function crop(img: Img, sx: number, sy: number, sw: number, sh: number): HTMLCanvasElement {
  const c = canvas(sw, sh); ctx(c).drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh); return c
}
function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}
function rgba(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${alpha})`
}
function colorize(img: Img, hex: string, gain = 1.35): HTMLCanvasElement {
  const c = canvas(img.width, img.height)
  const x = ctx(c); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, c.width, c.height)
  const [R, G, B] = rgb(hex)
  for (let i = 0; i < d.data.length; i += 4) {
    const l = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / 255 * gain
    d.data[i] = Math.min(255, R * l); d.data[i + 1] = Math.min(255, G * l); d.data[i + 2] = Math.min(255, B * l)
  }
  x.putImageData(d, 0, 0); return c
}
function tint(img: Img, color: string): HTMLCanvasElement {
  const c = canvas(img.width, img.height)
  const x = ctx(c); x.drawImage(img, 0, 0)
  x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height)
  x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); return c
}
function nine(x: Ctx, img: Img, l: number, t: number, r: number, b: number, k: number, dx: number, dy: number, dw: number, dh: number, center = true): void {
  const w = img.width, h = img.height
  const sx = [0, l, w - r, w], sy = [0, t, h - b, h], tx = [dx, dx + l * k, dx + dw - r * k, dx + dw], ty = [dy, dy + t * k, dy + dh - b * k, dy + dh]
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (!center && i === 1 && j === 1) continue
    const sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j], tw = tx[i + 1] - tx[i], th = ty[j + 1] - ty[j]
    if (sw > 0 && sh > 0 && tw > 0 && th > 0) x.drawImage(img, sx[i], sy[j], sw, sh, tx[i], ty[j], tw, th)
  }
}
function three(x: Ctx, img: Img, l: number, r: number, dx: number, dy: number, dw: number, dh: number): void {
  nine(x, img, l, 0, r, 0, dh / img.height, dx, dy, dw, dh)
}
function tileV(x: Ctx, img: Img, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dh: number, k: number): void {
  const tw = sw * k, th = sh * k
  for (let p = 0; p < dh; p += th) { const h2 = Math.min(th, dh - p); x.drawImage(img, sx, sy, sw, h2 / k, dx, dy + p, tw, h2) }
}
function plankBar(x: Ctx, img: Img, top: boolean, dx: number, dy: number, dw: number, k: number): void {
  const sy = top ? 0 : 464, sh = 48
  x.drawImage(img, 0, sy, 24, sh, dx, dy, 24 * k, sh * k)
  x.drawImage(img, 80, sy, 24, sh, dx + dw - 24 * k, dy, 24 * k, sh * k)
  x.drawImage(img, 24, sy, 6, sh, dx + 24 * k, dy, dw - 48 * k, sh * k)
}
function rr(x: Ctx, X: number, Y: number, w: number, h: number, r: number): void { x.beginPath(); x.roundRect(X, Y, w, h, r) }
function gradient(x: Ctx, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = x.createLinearGradient(0, y0, 0, y1); for (const [at, color] of stops) g.addColorStop(at, color); return g
}
function shadow(x: Ctx, color: string, blur: number, dy = 0): void { x.shadowColor = color; x.shadowBlur = blur * SCALE; x.shadowOffsetY = dy * SCALE }
function noShadow(x: Ctx): void { x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0 }
function cross(x: Ctx, X: number, Y: number, r: number, color: string, width: number): void {
  x.strokeStyle = color; x.lineWidth = width; x.lineCap = 'round'
  x.beginPath(); x.moveTo(X - r, Y - r); x.lineTo(X + r, Y + r); x.moveTo(X + r, Y - r); x.lineTo(X - r, Y + r); x.stroke(); x.lineCap = 'butt'
}
function leaf(x: Ctx, X: number, Y: number, angle: number): void {
  x.save(); x.translate(X, Y); x.rotate(angle)
  x.beginPath(); x.ellipse(0, 0, 8, 4, 0, 0, 7); x.fillStyle = '#7DB86A'; x.fill()
  x.beginPath(); x.ellipse(6, 4, 6, 3, 0.8, 0, 7); x.fillStyle = '#A3D08C'; x.fill(); x.restore()
}
function chamferFill(x: Ctx, w: number, h: number, top: string, mid: string, bottom: string): void {
  const c = 7
  x.beginPath(); x.moveTo(5 + c, 5); x.lineTo(w - 5 - c, 5); x.lineTo(w - 5, 5 + c); x.lineTo(w - 5, h - 5 - c); x.lineTo(w - 5 - c, h - 5); x.lineTo(5 + c, h - 5); x.lineTo(5, h - 5 - c); x.lineTo(5, 5 + c); x.closePath()
  x.fillStyle = gradient(x, 5, h - 5, [[0, top], [0.5, mid], [1, bottom]]); x.fill()
  x.save(); x.clip(); x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(5, 5, w - 10, (h - 10) * 0.4); x.restore()
}
// Repaints what is drawn so far with a plain gradient and a top sheen, keeping its shape: the DUCK fills are ribbed.
function smooth(x: Ctx, w: number, h: number, top: string, mid: string, bottom: string): void {
  x.save(); x.globalCompositeOperation = 'source-atop'
  x.fillStyle = gradient(x, 0, h, [[0, top], [0.5, mid], [1, bottom]]); x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(0, 0, w, h * 0.42); x.restore()
}

function fantasy(I: BakeSources, P: BakePalette): Record<string, Piece> {
  const metal = (x: Ctx, y0: number, y1: number) => gradient(x, y0, y1, [[0, P.metalHi], [0.45, P.metal], [0.55, P.metalLo], [1, P.metalSoft]])
  const rail = (x: Ctx, X: number, Y: number, w: number) => { x.fillStyle = gradient(x, Y, Y + 4, [[0, P.railHi], [0.5, P.railMid], [1, P.railLo]]); x.fillRect(X, Y, w, 4) }
  const border = P.border === '' ? I.emberBorder : colorize(I.emberBorder, P.border, 1.3)
  const capsule = (fill: HTMLCanvasElement): Draw => (x, w, h) => { three(x, fill, 40, 40, 6, 6, w - 12, h - 12); three(x, border, 60, 60, 0, 0, w, h) }
  return {
    frame: [160, 140, (x, w, h) => {
      x.save(); rr(x, 6, 8, w - 12, h - 16, 4); x.clip()
      const bg = x.createRadialGradient(w / 2, h * 0.4, 6, w / 2, h / 2, w * 0.62); bg.addColorStop(0, P.panelTop); bg.addColorStop(1, P.panelBottom)
      x.fillStyle = bg; x.fillRect(0, 0, w, h)
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,220,160'},${rnd() * 0.06})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 0.6) }
      x.restore()
      tileV(x, I.timber, 0, 110, 30, 220, 0, 10, h - 20, 0.5); tileV(x, I.timber, 74, 110, 30, 220, w - 15, 10, h - 20, 0.5)
      plankBar(x, I.timber, true, 0, 0, w, 0.4); plankBar(x, I.timber, false, 0, h - 19.2, w, 0.4)
      rail(x, 10, 19, w - 20); rail(x, 10, h - 23, w - 20)
      const ix = 22, iy = 30, iw = w - 44, ih = h - 60
      x.strokeStyle = metal(x, iy, iy + ih); x.lineWidth = 1.4; rr(x, ix, iy, iw, ih, 3); x.stroke()
      x.strokeStyle = rgba(P.metal, 0.45); x.lineWidth = 0.7; rr(x, ix + 3.5, iy + 3.5, iw - 7, ih - 7, 2); x.stroke()
      const flourish = (cx: number, cy: number, sx: number, sy: number) => {
        x.save(); x.translate(cx, cy); x.scale(sx, sy); x.strokeStyle = metal(x, -10, 10); x.lineWidth = 1.5
        x.beginPath(); x.moveTo(0, 14); x.bezierCurveTo(0, 4, 4, 0, 14, 0); x.moveTo(3, 9); x.bezierCurveTo(6, 6, 9, 6, 10, 3); x.stroke()
        x.beginPath(); x.arc(2, 2, 2.3, 0, 7); x.fillStyle = P.metalSoft; x.fill(); x.restore()
      }
      flourish(ix - 2, iy - 2, 1, 1); flourish(ix + iw + 2, iy - 2, -1, 1); flourish(ix - 2, iy + ih + 2, 1, -1); flourish(ix + iw + 2, iy + ih + 2, -1, -1)
    }],
    title: ribbon(P, metal),
    ornament: [160, 14, (x, w, h) => {
      const y = h / 2
      for (const sd of [-1, 1]) {
        const g = x.createLinearGradient(w / 2, 0, w / 2 + sd * (w / 2 - 4), 0); g.addColorStop(0, P.metalSoft); g.addColorStop(1, rgba(P.metalSoft, 0))
        x.strokeStyle = g; x.lineWidth = 1.4; x.beginPath(); x.moveTo(w / 2 + sd * 10, y); x.lineTo(w / 2 + sd * (w / 2 - 4), y); x.stroke()
        x.beginPath(); x.arc(w / 2 + sd * 14, y, 1.6, 0, 7); x.fillStyle = P.metalSoft; x.fill()
      }
      x.beginPath(); x.moveTo(w / 2, y - 6); x.lineTo(w / 2 + 7, y); x.lineTo(w / 2, y + 6); x.lineTo(w / 2 - 7, y); x.closePath()
      x.fillStyle = gradient(x, y - 6, y + 6, [[0, P.closeLight], [1, P.tailTop]]); x.fill(); x.strokeStyle = P.metalSoft; x.lineWidth = 1.1; x.stroke()
    }],
    button: [150, 40, capsule(colorize(I.emberFill, P.button, 1.5))],
    secondary: [150, 40, capsule(colorize(I.emberFill, P.secondary, 1.4))],
    chip: [120, 34, (x, w, h) => {
      plankBar(x, I.timber, true, 0, 0, w, 0.58); rail(x, 6, h - 6, w - 12)
      x.fillStyle = rgba(P.chip, 0.55); rr(x, 12, 7, w - 24, h - 16, 4); x.fill()
    }],
    close: [48, 48, (x) => {
      const X = 24, Y = 24, r = 20
      const g = x.createRadialGradient(X - 5, Y - 5, 2, X, Y, r); g.addColorStop(0, P.metalHi); g.addColorStop(0.55, P.rimLight); g.addColorStop(1, P.closeDark)
      shadow(x, 'rgba(0,0,0,.6)', 3, 1.5); x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = g; x.fill(); noShadow(x)
      x.strokeStyle = P.mark; x.lineWidth = 1.4; x.stroke()
      for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; x.beginPath(); x.arc(X + Math.cos(t) * (r - 4.5), Y + Math.sin(t) * (r - 4.5), 1.6, 0, 7); x.fillStyle = P.railLo; x.fill() }
      const gg = x.createRadialGradient(X - 4, Y - 4, 1, X, Y, 12); gg.addColorStop(0, P.close); gg.addColorStop(1, P.closeDeep)
      x.beginPath(); x.arc(X, Y, 12, 0, 7); x.fillStyle = gg; x.fill(); x.strokeStyle = P.metalSoft; x.lineWidth = 1.2; x.stroke()
      cross(x, X, Y, 5.5, P.closeMark, 3)
    }]
  }
}

function ribbon(P: BakePalette, metal: (x: Ctx, y0: number, y1: number) => CanvasGradient): Piece {
  return [268, 46, (x, w) => {
    const rw = w - 68, rh = 34, rx = 34, ry = 2
    shadow(x, 'rgba(0,0,0,.55)', 5, 2)
    for (const sd of [-1, 1]) {
      const ex = sd < 0 ? rx + 10 : rx + rw - 10, ox = ex + sd * 32
      x.beginPath(); x.moveTo(ex, ry + 8); x.lineTo(ox, ry + 8); x.lineTo(ox - sd * 10, ry + rh / 2 + 8); x.lineTo(ox, ry + rh + 8); x.lineTo(ex, ry + rh + 8); x.closePath()
      x.fillStyle = gradient(x, ry + 8, ry + rh + 8, [[0, P.tailTop], [1, P.tailBottom]]); x.fill(); x.strokeStyle = P.tailEdge; x.lineWidth = 1.2; x.stroke()
    }
    x.beginPath(); x.rect(rx, ry, rw, rh)
    x.fillStyle = gradient(x, ry, ry + rh, [[0, P.ribbonTop], [0.5, P.ribbonMid], [1, P.ribbonBottom]]); x.fill(); noShadow(x)
    x.strokeStyle = metal(x, ry, ry + rh); x.lineWidth = 2.2; x.stroke()
    x.strokeStyle = 'rgba(255,210,140,.35)'; x.lineWidth = 1; x.setLineDash([3, 3])
    x.beginPath(); x.moveTo(rx + 5, ry + 4.5); x.lineTo(rx + rw - 5, ry + 4.5); x.moveTo(rx + 5, ry + rh - 4.5); x.lineTo(rx + rw - 5, ry + rh - 4.5); x.stroke(); x.setLineDash([])
  }]
}

function cozy(I: BakeSources, P: BakePalette): Record<string, Piece> {
  const border = P.border === '' ? I.emberBorder : colorize(I.emberBorder, P.border, 1.3)
  const capsule = (fill: HTMLCanvasElement): Draw => (x, w, h) => { three(x, fill, 40, 40, 6, 6, w - 12, h - 12); three(x, border, 60, 60, 0, 0, w, h) }
  return {
    frame: [160, 140, (x, w, h) => {
      x.fillStyle = gradient(x, 0, h, [[0, P.panelTop], [1, P.panelBottom]]); rr(x, 6, 6, w - 12, h - 12, 20); x.fill()
      nine(x, border, 50, 49, 50, 49, 0.5, 0, 0, w, h, false)
      leaf(x, 20, 18, 0.5); leaf(x, w - 20, 18, 2.6); leaf(x, 20, h - 18, -0.6); leaf(x, w - 20, h - 18, 3.7)
    }],
    button: [150, 40, capsule(colorize(I.emberFill, P.button, 1.55))],
    secondary: [150, 40, capsule(colorize(I.emberFill, P.secondary, 1.15))],
    chip: [120, 34, (x, w, h) => { x.fillStyle = P.chip; rr(x, 5, 5, w - 10, h - 10, 12); x.fill(); three(x, border, 60, 60, 0, 0, w, h) }],
    close: [48, 48, (x) => {
      const X = 24, Y = 25
      shadow(x, 'rgba(80,50,20,.35)', 3, 1.5); x.beginPath(); x.arc(X, Y, 19, 0, 7); x.fillStyle = P.chip; x.fill(); noShadow(x)
      x.strokeStyle = P.rim; x.lineWidth = 3.2; x.stroke()
      x.beginPath(); x.arc(X, Y, 13, 0, 7); x.fillStyle = P.close; x.fill()
      cross(x, X, Y, 5, P.closeMark, 3.4); leaf(x, X + 14, Y - 15, -0.6)
    }]
  }
}

function sciFi(I: BakeSources, P: BakePalette): Record<string, Piece> {
  return {
    frame: [160, 140, (x, w, h) => {
      x.beginPath(); x.moveTo(18, 6); x.lineTo(w - 18, 6); x.lineTo(w - 6, 18); x.lineTo(w - 6, h - 18); x.lineTo(w - 18, h - 6); x.lineTo(18, h - 6); x.lineTo(6, h - 18); x.lineTo(6, 18); x.closePath()
      x.fillStyle = P.panelTop; x.fill()
      x.save(); x.clip(); x.fillStyle = gradient(x, 0, 40, [[0, rgba(P.mark, 0.2)], [1, rgba(P.mark, 0)]]); x.fillRect(0, 0, w, 40); x.restore()
      nine(x, colorize(I.tacBorder, P.rim, 1.25), 56, 40, 56, 40, 0.5, 0, 0, w, h, false)
      x.fillStyle = P.mark
      for (const [cx, cy, sx, sy] of [[16, 16, 1, 1], [w - 16, 16, -1, 1], [16, h - 16, 1, -1], [w - 16, h - 16, -1, -1]]) { x.fillRect(cx, cy, 12 * sx, 1.5 * sy); x.fillRect(cx, cy, 1.5 * sx, 12 * sy) }
    }],
    button: [150, 40, (x, w, h) => { chamferFill(x, w, h, P.buttonTop, P.buttonMid, P.buttonBottom); three(x, colorize(I.tacBorder, P.rimLight, 1.2), 60, 60, 0, 0, w, h) }],
    secondary: [150, 40, (x, w, h) => { chamferFill(x, w, h, P.secondaryTop, P.secondaryMid, P.secondaryBottom); three(x, colorize(I.tacBorder, P.secondaryRim, 1.2), 60, 60, 0, 0, w, h) }],
    chip: [120, 34, (x, w, h) => { x.fillStyle = P.chip; rr(x, 6, 6, w - 12, h - 12, 2); x.fill(); three(x, colorize(I.tacBorder, P.chipRim, 1.25), 60, 60, 0, 0, w, h) }],
    close: [48, 48, (x) => {
      const X = 24, Y = 24
      x.beginPath(); for (let a = 0; a < 6; a++) { const t = a * Math.PI / 3 + Math.PI / 6; x.lineTo(X + Math.cos(t) * 19, Y + Math.sin(t) * 19) } x.closePath()
      x.fillStyle = rgba(P.chip, 0.95); x.fill(); shadow(x, P.close, 4); x.strokeStyle = P.close; x.lineWidth = 2; x.stroke(); noShadow(x)
      cross(x, X, Y, 6.5, P.glyph, 2.2)
    }]
  }
}

function racing(I: BakeSources, P: BakePalette): Record<string, Piece> {
  return {
    frame: [160, 140, (x, w, h) => {
      x.beginPath(); x.moveTo(22, 6); x.lineTo(w - 6, 6); x.lineTo(w - 22, h - 6); x.lineTo(6, h - 6); x.closePath()
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, P.panelTop); g.addColorStop(1, P.panelBottom); x.fillStyle = g; x.fill()
      nine(x, colorize(I.neonBorder, P.rim, 1.2), 70, 44, 70, 44, 0.5, 0, 0, w, h, false)
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { x.fillStyle = (i + j) % 2 ? '#FFFFFF' : '#16181C'; x.fillRect(w - 50 + i * 4.5, h - 30 + j * 4.5, 4.5, 4.5) }
      x.fillStyle = P.mark; x.beginPath(); x.moveTo(w - 48, h - 14); x.lineTo(w - 26, h - 14); x.lineTo(w - 28, h - 11); x.lineTo(w - 50, h - 11); x.fill()
    }],
    button: [150, 40, (x, w, h) => { three(x, colorize(I.neonFill, P.button, 1.7), 50, 50, 6, 6, w - 12, h - 12); smooth(x, w, h, P.buttonTop, P.buttonMid, P.buttonBottom); three(x, colorize(I.neonBorder, P.rimLight, 1.2), 70, 70, 0, 0, w, h) }],
    secondary: [150, 40, (x, w, h) => { three(x, colorize(I.neonFill, P.secondary, 1.3), 50, 50, 6, 6, w - 12, h - 12); smooth(x, w, h, P.secondaryTop, P.secondaryMid, P.secondaryBottom); three(x, colorize(I.neonBorder, P.rim, 1.2), 70, 70, 0, 0, w, h) }],
    chip: [120, 34, (x, w, h) => {
      x.fillStyle = P.chip; x.beginPath(); x.moveTo(14, 5); x.lineTo(w - 5, 5); x.lineTo(w - 14, h - 5); x.lineTo(5, h - 5); x.fill()
      three(x, colorize(I.neonBorder, P.rim, 1.2), 70, 70, 0, 0, w, h)
    }],
    close: [48, 48, (x) => {
      const X = 24, Y = 24
      x.beginPath(); x.moveTo(X - 12, Y - 16); x.lineTo(X + 21, Y - 16); x.lineTo(X + 12, Y + 16); x.lineTo(X - 21, Y + 16); x.closePath()
      x.fillStyle = P.close; x.fill(); x.strokeStyle = P.closeMark; x.lineWidth = 2; x.stroke()
      x.strokeStyle = P.closeMark; x.lineWidth = 4
      x.beginPath(); x.moveTo(X - 5, Y - 7); x.lineTo(X + 5, Y + 7); x.moveTo(X + 7, Y - 7); x.lineTo(X - 3, Y + 7); x.stroke()
    }]
  }
}

function arcade(I: BakeSources, P: BakePalette): Record<string, Piece> {
  const glow = crop(I.icons, 0, 128, 128, 128)
  return {
    frame: [160, 140, (x, w, h) => {
      shadow(x, P.rim, 9); x.fillStyle = gradient(x, 0, h, [[0, P.panelTop], [1, P.panelBottom]])
      rr(x, 10, 10, w - 20, h - 20, 20); x.fill(); noShadow(x)
      nine(x, colorize(I.emberBorder, P.rim, 1.45), 50, 49, 50, 49, 0.5, 4, 4, w - 8, h - 8, false)
      x.fillStyle = P.mark
      for (const [cx, cy] of [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]]) { x.beginPath(); x.arc(cx, cy, 2.2, 0, 7); x.fill() }
    }],
    button: [150, 40, (x, w, h) => {
      shadow(x, P.buttonTop, 5); three(x, colorize(I.emberFill, P.button, 1.6), 40, 40, 9, 8, w - 18, h - 16); noShadow(x)
      three(x, colorize(I.emberBorder, P.rimLight, 1.3), 60, 60, 3, 2, w - 6, h - 4)
    }],
    secondary: [150, 40, (x, w, h) => {
      three(x, colorize(I.emberFill, P.secondary, 1.4), 40, 40, 9, 8, w - 18, h - 16); three(x, colorize(I.emberBorder, P.rim, 1.4), 60, 60, 3, 2, w - 6, h - 4)
    }],
    chip: [120, 34, (x, w, h) => { x.fillStyle = P.chip; rr(x, 6, 6, w - 12, h - 12, 12); x.fill(); three(x, colorize(I.emberBorder, P.chipRim, 1.4), 60, 60, 0, 0, w, h) }],
    close: [48, 48, (x) => { x.drawImage(colorize(glow, P.close, 1.5), 2, 2, 44, 44) }]
  }
}

function decentraland(I: BakeSources, P: BakePalette): Record<string, Piece> {
  const bevel = crop(I.bevel, 0, 0, 256, 128)
  return {
    frame: [160, 140, (x, w, h) => {
      shadow(x, 'rgba(0,0,0,.5)', 5, 2)
      x.fillStyle = gradient(x, 0, h, [[0, P.panelTop], [1, P.panelBottom]]); rr(x, 4, 4, w - 8, h - 10, 16); x.fill(); noShadow(x)
      x.fillStyle = gradient(x, 0, 40, [[0, rgba(P.rim, 0.1)], [1, rgba(P.rim, 0)]]); rr(x, 6, 6, w - 12, 40, 14); x.fill()
      x.strokeStyle = rgba(P.rim, 0.18); x.lineWidth = 1.2; rr(x, 4.6, 4.6, w - 9.2, h - 11.2, 15.5); x.stroke()
    }],
    button: [150, 40, (x, w, h) => { shadow(x, rgba(P.button, 0.55), 4); nine(x, tint(bevel, P.button), 40, 40, 40, 40, 0.3, 4, 3, w - 8, h - 6); noShadow(x) }],
    secondary: [150, 40, (x, w, h) => { nine(x, tint(bevel, P.secondary), 40, 40, 40, 40, 0.3, 4, 3, w - 8, h - 6) }],
    chip: [120, 34, (x, w, h) => { nine(x, tint(bevel, P.chip), 40, 40, 40, 40, 0.24, 0, 0, w, h) }],
    close: [48, 48, (x) => {
      x.beginPath(); x.arc(24, 24, 19, 0, 7); x.fillStyle = rgba(P.glyph, 0.14); x.fill()
      x.strokeStyle = rgba(P.glyph, 0.38); x.lineWidth = 1.4; x.stroke(); cross(x, 24, 24, 6.5, P.glyph, 2.8)
    }]
  }
}

const SHAPES: Record<UiStyleShape, { name: string; draw: (I: BakeSources, P: BakePalette) => Record<string, Piece> }> = {
  Fantasy: { name: 'fantasy', draw: fantasy }, Cozy: { name: 'cozy', draw: cozy }, 'Sci-Fi': { name: 'sci-fi', draw: sciFi },
  Racing: { name: 'racing', draw: racing }, Arcade: { name: 'arcade', draw: arcade }, Decentraland: { name: 'decentraland', draw: decentraland }
}

// The colours each built-in style's pictures are drawn in; a slot a shape does not read holds its neighbour's.
const FANTASY_METAL = { metalHi: '#FFF1B0', metal: '#E2B04A', metalLo: '#A9741A', metalSoft: '#F2CF6E' }
const RIBBON = { ribbonTop: '#C9412A', ribbonMid: '#9A2615', ribbonBottom: '#6E170C', tailTop: '#8A1F12', tailBottom: '#4E0F08', tailEdge: '#B8862E' }
const RAIL = { railHi: '#FFE6A0', railMid: '#C08A2C', railLo: '#5A3A08', border: '' }
const BUILT_IN: Record<UiStyleShape, BakePalette> = {
  Fantasy: { panelTop: '#55351C', panelBottom: '#1C1008', rim: '#E2B04A', rimLight: '#C8902C', mark: '#3A2506',
    button: '#B8321C', buttonTop: '#B8321C', buttonMid: '#B8321C', buttonBottom: '#B8321C',
    secondary: '#6B4A2B', secondaryTop: '#6B4A2B', secondaryMid: '#6B4A2B', secondaryBottom: '#6B4A2B', secondaryRim: '#6B4A2B',
    chip: '#1E1006', chipRim: '#E2B04A', close: '#FF8A6E', closeLight: '#E8553F', closeDark: '#6B4300', closeMark: '#FFE9A8', glyph: '#FFE9A8',
    closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL },
  Cozy: { panelTop: '#FFFBEF', panelBottom: '#F4E5C4', rim: '#E0B465', rimLight: '#E0B465', mark: '#E0B465',
    button: '#5FA84E', buttonTop: '#5FA84E', buttonMid: '#5FA84E', buttonBottom: '#5FA84E',
    secondary: '#EADFC6', secondaryTop: '#EADFC6', secondaryMid: '#EADFC6', secondaryBottom: '#EADFC6', secondaryRim: '#E0B465',
    chip: '#FFF8E6', chipRim: '#E0B465', close: '#E9967A', closeLight: '#E9967A', closeDark: '#E9967A', closeMark: '#FFFFFF', glyph: '#FFFFFF', closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL },
  'Sci-Fi': { panelTop: '#061018', panelBottom: '#061018', rim: '#7FA6B8', rimLight: '#BFE9F7', mark: '#2FD3FF',
    button: '#1FB8E6', buttonTop: '#7FEBFF', buttonMid: '#1FB8E6', buttonBottom: '#0A86B3',
    secondary: '#1E4A60', secondaryTop: '#3A6F86', secondaryMid: '#1E4A60', secondaryBottom: '#12303F', secondaryRim: '#7FA6B8',
    chip: '#061018', chipRim: '#7FA6B8', close: '#FF4D6D', closeLight: '#FF4D6D', closeDark: '#FF4D6D', closeMark: '#FFD0D8', glyph: '#FFD0D8', closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL },
  Racing: { panelTop: '#1B1E24', panelBottom: '#0C0D10', rim: '#9AA3B2', rimLight: '#D8DDE6', mark: '#FFD000',
    button: '#FFC400', buttonTop: '#FFE55C', buttonMid: '#FFC400', buttonBottom: '#E09A00',
    secondary: '#4A505B', secondaryTop: '#6A717D', secondaryMid: '#4A505B', secondaryBottom: '#30353D', secondaryRim: '#9AA3B2',
    chip: '#0E0F12', chipRim: '#9AA3B2', close: '#FFD000', closeLight: '#FFD000', closeDark: '#FFD000', closeMark: '#111', glyph: '#111', closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL },
  Arcade: { panelTop: '#2B1470', panelBottom: '#120A2E', rim: '#FF3EA5', rimLight: '#FFFFFF', mark: '#FFE14D',
    button: '#00D2F0', buttonTop: '#00E5FF', buttonMid: '#00D2F0', buttonBottom: '#00D2F0',
    secondary: '#6A35C8', secondaryTop: '#6A35C8', secondaryMid: '#6A35C8', secondaryBottom: '#6A35C8', secondaryRim: '#FF3EA5',
    chip: '#1E0F4A', chipRim: '#00E5FF', close: '#FF3EA5', closeLight: '#FF3EA5', closeDark: '#FF3EA5', closeMark: '#FFFFFF', glyph: '#FFFFFF', closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL },
  Decentraland: { panelTop: '#55177A', panelBottom: '#320A48', rim: '#FFFFFF', rimLight: '#FFFFFF', mark: '#FF2D55',
    button: '#FF2D55', buttonTop: '#FF2D55', buttonMid: '#FF2D55', buttonBottom: '#FF2D55',
    secondary: '#5A2A78', secondaryTop: '#5A2A78', secondaryMid: '#5A2A78', secondaryBottom: '#5A2A78', secondaryRim: '#FFFFFF',
    chip: '#3B0B52', chipRim: '#FFFFFF', close: '#FFFFFF', closeLight: '#FFFFFF', closeDark: '#FFFFFF', closeMark: '#FFFFFF', glyph: '#FFFFFF', closeDeep: '#7A140A', ...RIBBON, ...FANTASY_METAL, ...RAIL }
}

/** A built-in style's palette. */
export function builtInPalette(shape: UiStyleShape): BakePalette {
  return BUILT_IN[shape]
}

function shade(hex: string, toward: string, weight: number): string {
  const a = rgb(hex), b = rgb(toward)
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * weight).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}
const lighter = (hex: string, w: number) => shade(hex, '#FFFFFF', w)
const darker = (hex: string, w: number) => shade(hex, '#000000', w)
const bright = (hex: string) => { const [r, g, b] = rgb(hex); return (r * 0.3 + g * 0.59 + b * 0.11) / 255 > 0.55 }

/** A recipe's palette: its four colours, and the lighter and darker shades each shape's gradients need. */
export function recipePalette(recipe: UiStyleRecipe): BakePalette {
  const { panel, button, rim, text } = recipe
  const secondary = shade(panel, text, 0.22)
  const light = bright(panel)
  return {
    panelTop: panel, panelBottom: light ? darker(panel, 0.06) : darker(panel, 0.45), rim, rimLight: lighter(rim, 0.4), mark: rim,
    button, buttonTop: lighter(button, 0.45), buttonMid: button, buttonBottom: darker(button, 0.25),
    secondary, secondaryTop: lighter(secondary, 0.2), secondaryMid: secondary, secondaryBottom: darker(secondary, 0.3), secondaryRim: rim,
    chip: light ? lighter(panel, 0.4) : darker(panel, 0.2), chipRim: rim,
    close: button, closeLight: lighter(button, 0.35), closeDark: darker(rim, 0.6), closeMark: bright(button) ? '#111111' : '#FFFFFF',
    ribbonTop: lighter(button, 0.15), ribbonMid: button, ribbonBottom: darker(button, 0.3), tailTop: darker(button, 0.2), tailBottom: darker(button, 0.5),
    tailEdge: darker(rim, 0.15), closeDeep: darker(button, 0.45),
    metalHi: lighter(rim, 0.6), metal: rim, metalLo: darker(rim, 0.3), metalSoft: lighter(rim, 0.25),
    railHi: lighter(rim, 0.55), railMid: darker(rim, 0.12), railLo: darker(rim, 0.6), border: rim, glyph: text
  }
}

/** One style's pieces as PNG data URLs, by piece name; `ribbon` adds the ribbon title to a shape that has none. */
export function bakeStyle(I: BakeSources, shape: UiStyleShape, palette: BakePalette, ribbonTitle = false): Record<string, string> {
  const pieces = SHAPES[shape].draw(I, palette)
  if (ribbonTitle && pieces.title === undefined) {
    pieces.title = ribbon(palette, (x, y0, y1) => gradient(x, y0, y1, [[0, palette.metalHi], [0.45, palette.metal], [0.55, palette.metalLo], [1, palette.metalSoft]]))
  }
  const out: Record<string, string> = {}
  for (const [piece, [w, h, draw]] of Object.entries(pieces)) {
    const c = canvas(w * SCALE, h * SCALE)
    const x = ctx(c); x.scale(SCALE, SCALE); draw(x, w, h)
    out[piece] = c.toDataURL('image/png')
  }
  return out
}

/** Every built-in style's pieces, as <style>-<piece>.png data URLs. */
export function bakeBuiltInStyles(I: BakeSources): Record<string, string> {
  const out: Record<string, string> = {}
  for (const shape of Object.keys(SHAPES) as UiStyleShape[]) {
    for (const [piece, url] of Object.entries(bakeStyle(I, shape, BUILT_IN[shape]))) out[`${SHAPES[shape].name}-${piece}.png`] = url
  }
  return out
}
