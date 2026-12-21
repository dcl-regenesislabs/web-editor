// Runs in a browser page (scripts/build-ui-styles.mjs loads it): draws each UI Theme style's pieces on a canvas.
// Every piece is drawn in units at twice the pixels, then the kit shows it as a nine-slice: the corners keep their
// size and the middle stretches, so nothing that repeats (rope, grids, plaques) sits outside a corner.
/* eslint-disable */
const SCALE = 2

function crop(img, sx, sy, sw, sh) { const c = document.createElement('canvas'); c.width = sw; c.height = sh; c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh); return c }
function colorize(img, hex, gain = 1.35) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const x = c.getContext('2d'); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, c.width, c.height)
  const R = parseInt(hex.slice(1, 3), 16), G = parseInt(hex.slice(3, 5), 16), B = parseInt(hex.slice(5, 7), 16)
  for (let i = 0; i < d.data.length; i += 4) {
    const l = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / 255 * gain
    d.data[i] = Math.min(255, R * l); d.data[i + 1] = Math.min(255, G * l); d.data[i + 2] = Math.min(255, B * l)
  }
  x.putImageData(d, 0, 0); return c
}
function tint(img, color) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const x = c.getContext('2d'); x.drawImage(img, 0, 0)
  x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height)
  x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0); return c
}
function nine(x, img, l, t, r, b, k, dx, dy, dw, dh, center = true) {
  const w = img.width, h = img.height
  const sx = [0, l, w - r, w], sy = [0, t, h - b, h], tx = [dx, dx + l * k, dx + dw - r * k, dx + dw], ty = [dy, dy + t * k, dy + dh - b * k, dy + dh]
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (!center && i === 1 && j === 1) continue
    const sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j], tw = tx[i + 1] - tx[i], th = ty[j + 1] - ty[j]
    if (sw > 0 && sh > 0 && tw > 0 && th > 0) x.drawImage(img, sx[i], sy[j], sw, sh, tx[i], ty[j], tw, th)
  }
}
function three(x, img, l, r, dx, dy, dw, dh) { nine(x, img, l, 0, r, 0, dh / img.height, dx, dy, dw, dh) }
function tileV(x, img, sx, sy, sw, sh, dx, dy, dh, k) {
  const tw = sw * k, th = sh * k
  for (let p = 0; p < dh; p += th) { const h2 = Math.min(th, dh - p); x.drawImage(img, sx, sy, sw, h2 / k, dx, dy + p, tw, h2) }
}
function plankBar(x, img, top, dx, dy, dw, k) {
  const sy = top ? 0 : 464, sh = 48
  x.drawImage(img, 0, sy, 24, sh, dx, dy, 24 * k, sh * k)
  x.drawImage(img, 80, sy, 24, sh, dx + dw - 24 * k, dy, 24 * k, sh * k)
  x.drawImage(img, 24, sy, 6, sh, dx + 24 * k, dy, dw - 48 * k, sh * k)
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.roundRect(X, Y, w, h, r) }
function gold(x, y0, y1) {
  const g = x.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, '#FFF1B0'); g.addColorStop(0.45, '#E2B04A'); g.addColorStop(0.55, '#A9741A'); g.addColorStop(1, '#F2CF6E'); return g
}
function rail(x, X, Y, w) {
  const g = x.createLinearGradient(0, Y, 0, Y + 4); g.addColorStop(0, '#FFE6A0'); g.addColorStop(0.5, '#C08A2C'); g.addColorStop(1, '#5A3A08')
  x.fillStyle = g; x.fillRect(X, Y, w, 4)
}
function shadow(x, color, blur, dy = 0) { x.shadowColor = color; x.shadowBlur = blur * SCALE; x.shadowOffsetY = dy * SCALE }
function noShadow(x) { x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0 }
function cross(x, X, Y, r, color, width) {
  x.strokeStyle = color; x.lineWidth = width; x.lineCap = 'round'
  x.beginPath(); x.moveTo(X - r, Y - r); x.lineTo(X + r, Y + r); x.moveTo(X + r, Y - r); x.lineTo(X - r, Y + r); x.stroke(); x.lineCap = 'butt'
}
function leaf(x, X, Y, angle) {
  x.save(); x.translate(X, Y); x.rotate(angle)
  x.beginPath(); x.ellipse(0, 0, 8, 4, 0, 0, 7); x.fillStyle = '#7DB86A'; x.fill()
  x.beginPath(); x.ellipse(6, 4, 6, 3, 0.8, 0, 7); x.fillStyle = '#A3D08C'; x.fill(); x.restore()
}

function chamferFill(x, w, h, top, mid, bottom) {
  const c = 7
  x.beginPath(); x.moveTo(5 + c, 5); x.lineTo(w - 5 - c, 5); x.lineTo(w - 5, 5 + c); x.lineTo(w - 5, h - 5 - c); x.lineTo(w - 5 - c, h - 5); x.lineTo(5 + c, h - 5); x.lineTo(5, h - 5 - c); x.lineTo(5, 5 + c); x.closePath()
  const g = x.createLinearGradient(0, 5, 0, h - 5); g.addColorStop(0, top); g.addColorStop(0.5, mid); g.addColorStop(1, bottom); x.fillStyle = g; x.fill()
  x.save(); x.clip(); x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(5, 5, w - 10, (h - 10) * 0.4); x.restore()
}

// Repaints what is drawn so far with a plain gradient and a top sheen, keeping its shape: the DUCK fills are ribbed.
function smooth(x, w, h, top, mid, bottom) {
  x.save(); x.globalCompositeOperation = 'source-atop'
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(0.5, mid); g.addColorStop(1, bottom); x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(0, 0, w, h * 0.42); x.restore()
}

function pieces(I) {
  const bevel = crop(I.bevel, 0, 0, 256, 128)
  const glow = crop(I.icons, 0, 128, 128, 128)
  const capsuleButton = (fill, border = I.emberBorder) => (x, w, h) => {
    three(x, fill, 40, 40, 6, 6, w - 12, h - 12); three(x, border, 60, 60, 0, 0, w, h)
  }
  return {
    fantasy: {
      frame: [160, 140, (x, w, h) => {
        x.save(); rr(x, 6, 8, w - 12, h - 16, 4); x.clip()
        const bg = x.createRadialGradient(w / 2, h * 0.4, 6, w / 2, h / 2, w * 0.62); bg.addColorStop(0, '#55351C'); bg.addColorStop(1, '#1C1008')
        x.fillStyle = bg; x.fillRect(0, 0, w, h)
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,220,160'},${rnd() * 0.06})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 0.6) }
        x.restore()
        tileV(x, I.timber, 0, 110, 30, 220, 0, 10, h - 20, 0.5); tileV(x, I.timber, 74, 110, 30, 220, w - 15, 10, h - 20, 0.5)
        plankBar(x, I.timber, true, 0, 0, w, 0.4); plankBar(x, I.timber, false, 0, h - 19.2, w, 0.4)
        rail(x, 10, 19, w - 20); rail(x, 10, h - 23, w - 20)
        const ix = 22, iy = 30, iw = w - 44, ih = h - 60
        x.strokeStyle = gold(x, iy, iy + ih); x.lineWidth = 1.4; rr(x, ix, iy, iw, ih, 3); x.stroke()
        x.strokeStyle = 'rgba(226,176,74,.45)'; x.lineWidth = 0.7; rr(x, ix + 3.5, iy + 3.5, iw - 7, ih - 7, 2); x.stroke()
        const flourish = (cx, cy, sx, sy) => {
          x.save(); x.translate(cx, cy); x.scale(sx, sy); x.strokeStyle = gold(x, -10, 10); x.lineWidth = 1.5
          x.beginPath(); x.moveTo(0, 14); x.bezierCurveTo(0, 4, 4, 0, 14, 0); x.moveTo(3, 9); x.bezierCurveTo(6, 6, 9, 6, 10, 3); x.stroke()
          x.beginPath(); x.arc(2, 2, 2.3, 0, 7); x.fillStyle = '#F2CF6E'; x.fill(); x.restore()
        }
        flourish(ix - 2, iy - 2, 1, 1); flourish(ix + iw + 2, iy - 2, -1, 1); flourish(ix - 2, iy + ih + 2, 1, -1); flourish(ix + iw + 2, iy + ih + 2, -1, -1)
      }],
      title: [268, 46, (x, w) => {
        const rw = w - 68, rh = 34, rx = 34, ry = 2
        shadow(x, 'rgba(0,0,0,.55)', 5, 2)
        for (const sd of [-1, 1]) {
          const ex = sd < 0 ? rx + 10 : rx + rw - 10, ox = ex + sd * 32
          x.beginPath(); x.moveTo(ex, ry + 8); x.lineTo(ox, ry + 8); x.lineTo(ox - sd * 10, ry + rh / 2 + 8); x.lineTo(ox, ry + rh + 8); x.lineTo(ex, ry + rh + 8); x.closePath()
          const tg = x.createLinearGradient(0, ry + 8, 0, ry + rh + 8); tg.addColorStop(0, '#8A1F12'); tg.addColorStop(1, '#4E0F08')
          x.fillStyle = tg; x.fill(); x.strokeStyle = '#B8862E'; x.lineWidth = 1.2; x.stroke()
        }
        x.beginPath(); x.rect(rx, ry, rw, rh)
        const rg = x.createLinearGradient(0, ry, 0, ry + rh); rg.addColorStop(0, '#C9412A'); rg.addColorStop(0.5, '#9A2615'); rg.addColorStop(1, '#6E170C')
        x.fillStyle = rg; x.fill(); noShadow(x); x.strokeStyle = gold(x, ry, ry + rh); x.lineWidth = 2.2; x.stroke()
        x.strokeStyle = 'rgba(255,210,140,.35)'; x.lineWidth = 1; x.setLineDash([3, 3])
        x.beginPath(); x.moveTo(rx + 5, ry + 4.5); x.lineTo(rx + rw - 5, ry + 4.5); x.moveTo(rx + 5, ry + rh - 4.5); x.lineTo(rx + rw - 5, ry + rh - 4.5); x.stroke(); x.setLineDash([])
      }],
      ornament: [160, 14, (x, w, h) => {
        const y = h / 2
        for (const sd of [-1, 1]) {
          const g = x.createLinearGradient(w / 2, 0, w / 2 + sd * (w / 2 - 4), 0); g.addColorStop(0, '#F2CF6E'); g.addColorStop(1, 'rgba(242,207,110,0)')
          x.strokeStyle = g; x.lineWidth = 1.4; x.beginPath(); x.moveTo(w / 2 + sd * 10, y); x.lineTo(w / 2 + sd * (w / 2 - 4), y); x.stroke()
          x.beginPath(); x.arc(w / 2 + sd * 14, y, 1.6, 0, 7); x.fillStyle = '#F2CF6E'; x.fill()
        }
        x.beginPath(); x.moveTo(w / 2, y - 6); x.lineTo(w / 2 + 7, y); x.lineTo(w / 2, y + 6); x.lineTo(w / 2 - 7, y); x.closePath()
        const d = x.createLinearGradient(0, y - 6, 0, y + 6); d.addColorStop(0, '#E8553F'); d.addColorStop(1, '#8A1F12')
        x.fillStyle = d; x.fill(); x.strokeStyle = '#F2CF6E'; x.lineWidth = 1.1; x.stroke()
      }],
      button: [150, 40, capsuleButton(colorize(I.emberFill, '#B8321C', 1.5))],
      secondary: [150, 40, capsuleButton(colorize(I.emberFill, '#6B4A2B', 1.4))],
      chip: [120, 34, (x, w, h) => {
        plankBar(x, I.timber, true, 0, 0, w, 0.58); rail(x, 6, h - 6, w - 12)
        x.fillStyle = 'rgba(30,16,6,.55)'; rr(x, 12, 7, w - 24, h - 16, 4); x.fill()
      }],
      close: [48, 48, (x) => {
        const X = 24, Y = 24, r = 20
        const g = x.createRadialGradient(X - 5, Y - 5, 2, X, Y, r); g.addColorStop(0, '#FFF1B0'); g.addColorStop(0.55, '#C8902C'); g.addColorStop(1, '#6B4300')
        shadow(x, 'rgba(0,0,0,.6)', 3, 1.5); x.beginPath(); x.arc(X, Y, r, 0, 7); x.fillStyle = g; x.fill(); noShadow(x)
        x.strokeStyle = '#3A2506'; x.lineWidth = 1.4; x.stroke()
        for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; x.beginPath(); x.arc(X + Math.cos(t) * (r - 4.5), Y + Math.sin(t) * (r - 4.5), 1.6, 0, 7); x.fillStyle = '#5A3A08'; x.fill() }
        const gg = x.createRadialGradient(X - 4, Y - 4, 1, X, Y, 12); gg.addColorStop(0, '#FF8A6E'); gg.addColorStop(1, '#7A140A')
        x.beginPath(); x.arc(X, Y, 12, 0, 7); x.fillStyle = gg; x.fill(); x.strokeStyle = '#F2CF6E'; x.lineWidth = 1.2; x.stroke()
        cross(x, X, Y, 5.5, '#FFE9A8', 3)
      }]
    },
    cozy: {
      frame: [160, 140, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#FFFBEF'); g.addColorStop(1, '#F4E5C4')
        x.fillStyle = g; rr(x, 6, 6, w - 12, h - 12, 20); x.fill()
        nine(x, I.emberBorder, 50, 49, 50, 49, 0.5, 0, 0, w, h, false)
        leaf(x, 20, 18, 0.5); leaf(x, w - 20, 18, 2.6); leaf(x, 20, h - 18, -0.6); leaf(x, w - 20, h - 18, 3.7)
      }],
      button: [150, 40, capsuleButton(colorize(I.emberFill, '#5FA84E', 1.55))],
      secondary: [150, 40, capsuleButton(colorize(I.emberFill, '#EADFC6', 1.15))],
      chip: [120, 34, (x, w, h) => { x.fillStyle = '#FFF8E6'; rr(x, 5, 5, w - 10, h - 10, 12); x.fill(); three(x, I.emberBorder, 60, 60, 0, 0, w, h) }],
      close: [48, 48, (x) => {
        const X = 24, Y = 25
        shadow(x, 'rgba(80,50,20,.35)', 3, 1.5); x.beginPath(); x.arc(X, Y, 19, 0, 7); x.fillStyle = '#FFF8E6'; x.fill(); noShadow(x)
        x.strokeStyle = '#E0B465'; x.lineWidth = 3.2; x.stroke()
        x.beginPath(); x.arc(X, Y, 13, 0, 7); x.fillStyle = '#E9967A'; x.fill()
        cross(x, X, Y, 5, '#FFFFFF', 3.4); leaf(x, X + 14, Y - 15, -0.6)
      }]
    },
    'sci-fi': {
      frame: [160, 140, (x, w, h) => {
        x.beginPath(); x.moveTo(18, 6); x.lineTo(w - 18, 6); x.lineTo(w - 6, 18); x.lineTo(w - 6, h - 18); x.lineTo(w - 18, h - 6); x.lineTo(18, h - 6); x.lineTo(6, h - 18); x.lineTo(6, 18); x.closePath()
        x.fillStyle = 'rgba(6,16,24,.95)'; x.fill()
        x.save(); x.clip(); const gg = x.createLinearGradient(0, 0, 0, 40); gg.addColorStop(0, 'rgba(47,211,255,.2)'); gg.addColorStop(1, 'rgba(47,211,255,0)'); x.fillStyle = gg; x.fillRect(0, 0, w, 40); x.restore()
        nine(x, colorize(I.tacBorder, '#7FA6B8', 1.25), 56, 40, 56, 40, 0.5, 0, 0, w, h, false)
        x.fillStyle = '#2FD3FF'
        for (const [cx, cy, sx, sy] of [[16, 16, 1, 1], [w - 16, 16, -1, 1], [16, h - 16, 1, -1], [w - 16, h - 16, -1, -1]]) { x.fillRect(cx, cy, 12 * sx, 1.5 * sy); x.fillRect(cx, cy, 1.5 * sx, 12 * sy) }
      }],
      button: [150, 40, (x, w, h) => { chamferFill(x, w, h, '#7FEBFF', '#1FB8E6', '#0A86B3'); three(x, colorize(I.tacBorder, '#BFE9F7', 1.2), 60, 60, 0, 0, w, h) }],
      secondary: [150, 40, (x, w, h) => { chamferFill(x, w, h, '#3A6F86', '#1E4A60', '#12303F'); three(x, colorize(I.tacBorder, '#7FA6B8', 1.2), 60, 60, 0, 0, w, h) }],
      chip: [120, 34, (x, w, h) => { x.fillStyle = 'rgba(6,16,24,.94)'; rr(x, 6, 6, w - 12, h - 12, 2); x.fill(); three(x, colorize(I.tacBorder, '#7FA6B8', 1.25), 60, 60, 0, 0, w, h) }],
      close: [48, 48, (x) => {
        const X = 24, Y = 24
        x.beginPath(); for (let a = 0; a < 6; a++) { const t = a * Math.PI / 3 + Math.PI / 6; x.lineTo(X + Math.cos(t) * 19, Y + Math.sin(t) * 19) } x.closePath()
        x.fillStyle = 'rgba(6,16,24,.95)'; x.fill(); shadow(x, '#FF4D6D', 4); x.strokeStyle = '#FF4D6D'; x.lineWidth = 2; x.stroke(); noShadow(x)
        cross(x, X, Y, 6.5, '#FFD0D8', 2.2)
      }]
    },
    racing: {
      frame: [160, 140, (x, w, h) => {
        x.beginPath(); x.moveTo(22, 6); x.lineTo(w - 6, 6); x.lineTo(w - 22, h - 6); x.lineTo(6, h - 6); x.closePath()
        const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1B1E24'); g.addColorStop(1, '#0C0D10'); x.fillStyle = g; x.fill()
        nine(x, colorize(I.neonBorder, '#9AA3B2', 1.2), 70, 44, 70, 44, 0.5, 0, 0, w, h, false)
        for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { x.fillStyle = (i + j) % 2 ? '#FFFFFF' : '#16181C'; x.fillRect(w - 50 + i * 4.5, h - 30 + j * 4.5, 4.5, 4.5) }
        x.fillStyle = '#FFD000'; x.beginPath(); x.moveTo(w - 48, h - 14); x.lineTo(w - 26, h - 14); x.lineTo(w - 28, h - 11); x.lineTo(w - 50, h - 11); x.fill()
      }],
      button: [150, 40, (x, w, h) => { three(x, colorize(I.neonFill, '#FFC400', 1.7), 50, 50, 6, 6, w - 12, h - 12); smooth(x, w, h, '#FFE55C', '#FFC400', '#E09A00'); three(x, colorize(I.neonBorder, '#D8DDE6', 1.2), 70, 70, 0, 0, w, h) }],
      secondary: [150, 40, (x, w, h) => { three(x, colorize(I.neonFill, '#4A505B', 1.3), 50, 50, 6, 6, w - 12, h - 12); smooth(x, w, h, '#6A717D', '#4A505B', '#30353D'); three(x, colorize(I.neonBorder, '#9AA3B2', 1.2), 70, 70, 0, 0, w, h) }],
      chip: [120, 34, (x, w, h) => {
        x.fillStyle = '#0E0F12'; x.beginPath(); x.moveTo(14, 5); x.lineTo(w - 5, 5); x.lineTo(w - 14, h - 5); x.lineTo(5, h - 5); x.fill()
        three(x, colorize(I.neonBorder, '#9AA3B2', 1.2), 70, 70, 0, 0, w, h)
      }],
      close: [48, 48, (x) => {
        const X = 24, Y = 24
        x.beginPath(); x.moveTo(X - 12, Y - 16); x.lineTo(X + 21, Y - 16); x.lineTo(X + 12, Y + 16); x.lineTo(X - 21, Y + 16); x.closePath()
        x.fillStyle = '#FFD000'; x.fill(); x.strokeStyle = '#111'; x.lineWidth = 2; x.stroke()
        x.strokeStyle = '#111'; x.lineWidth = 4
        x.beginPath(); x.moveTo(X - 5, Y - 7); x.lineTo(X + 5, Y + 7); x.moveTo(X + 7, Y - 7); x.lineTo(X - 3, Y + 7); x.stroke()
      }]
    },
    arcade: {
      frame: [160, 140, (x, w, h) => {
        shadow(x, '#FF3EA5', 9); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2B1470'); g.addColorStop(1, '#120A2E')
        x.fillStyle = g; rr(x, 10, 10, w - 20, h - 20, 20); x.fill(); noShadow(x)
        nine(x, colorize(I.emberBorder, '#FF3EA5', 1.45), 50, 49, 50, 49, 0.5, 4, 4, w - 8, h - 8, false)
        x.fillStyle = '#FFE14D'
        for (const [cx, cy] of [[22, 22], [w - 22, 22], [22, h - 22], [w - 22, h - 22]]) { x.beginPath(); x.arc(cx, cy, 2.2, 0, 7); x.fill() }
      }],
      button: [150, 40, (x, w, h) => {
        shadow(x, '#00E5FF', 5); three(x, colorize(I.emberFill, '#00D2F0', 1.6), 40, 40, 9, 8, w - 18, h - 16); noShadow(x)
        three(x, colorize(I.emberBorder, '#FFFFFF', 1.3), 60, 60, 3, 2, w - 6, h - 4)
      }],
      secondary: [150, 40, (x, w, h) => {
        three(x, colorize(I.emberFill, '#6A35C8', 1.4), 40, 40, 9, 8, w - 18, h - 16); three(x, colorize(I.emberBorder, '#FF3EA5', 1.4), 60, 60, 3, 2, w - 6, h - 4)
      }],
      chip: [120, 34, (x, w, h) => { x.fillStyle = '#1E0F4A'; rr(x, 6, 6, w - 12, h - 12, 12); x.fill(); three(x, colorize(I.emberBorder, '#00E5FF', 1.4), 60, 60, 0, 0, w, h) }],
      close: [48, 48, (x) => { x.drawImage(colorize(glow, '#FF3EA5', 1.5), 2, 2, 44, 44) }]
    },
    decentraland: {
      frame: [160, 140, (x, w, h) => {
        shadow(x, 'rgba(0,0,0,.5)', 5, 2)
        const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#55177A'); g.addColorStop(1, '#320A48')
        x.fillStyle = g; rr(x, 4, 4, w - 8, h - 10, 16); x.fill(); noShadow(x)
        const gl = x.createLinearGradient(0, 0, 0, 40); gl.addColorStop(0, 'rgba(255,255,255,.10)'); gl.addColorStop(1, 'rgba(255,255,255,0)')
        x.fillStyle = gl; rr(x, 6, 6, w - 12, 40, 14); x.fill()
        x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 1.2; rr(x, 4.6, 4.6, w - 9.2, h - 11.2, 15.5); x.stroke()
      }],
      button: [150, 40, (x, w, h) => { shadow(x, 'rgba(255,45,85,.55)', 4); nine(x, tint(bevel, '#FF2D55'), 40, 40, 40, 40, 0.3, 4, 3, w - 8, h - 6); noShadow(x) }],
      secondary: [150, 40, (x, w, h) => { nine(x, tint(bevel, '#5A2A78'), 40, 40, 40, 40, 0.3, 4, 3, w - 8, h - 6) }],
      chip: [120, 34, (x, w, h) => { nine(x, tint(bevel, '#3B0B52'), 40, 40, 40, 40, 0.24, 0, 0, w, h) }],
      close: [48, 48, (x) => {
        x.beginPath(); x.arc(24, 24, 19, 0, 7); x.fillStyle = 'rgba(255,255,255,.14)'; x.fill()
        x.strokeStyle = 'rgba(255,255,255,.38)'; x.lineWidth = 1.4; x.stroke(); cross(x, 24, 24, 6.5, '#FFFFFF', 2.8)
      }]
    }
  }
}

window.bakeUiStyles = async function (sources) {
  const load = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src })
  const I = {}
  for (const [key, src] of Object.entries(sources)) I[key] = await load(src)
  const out = {}
  for (const [style, set] of Object.entries(pieces(I))) {
    for (const [piece, [w, h, draw]] of Object.entries(set)) {
      const c = document.createElement('canvas'); c.width = w * SCALE; c.height = h * SCALE
      const x = c.getContext('2d'); x.scale(SCALE, SCALE); draw(x, w, h)
      out[`${style}-${piece}.png`] = c.toDataURL('image/png')
    }
  }
  return out
}
