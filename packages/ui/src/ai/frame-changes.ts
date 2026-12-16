const WIDTH = 240
const HEIGHT = 144

export function sampleFrame(frame: OffscreenCanvas) {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(frame, 0, 0, WIDTH, HEIGHT)
  return ctx.getImageData(0, 0, WIDTH, HEIGHT).data
}

export function frameChanges(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== WIDTH * HEIGHT * 4 || a.length !== b.length) throw Error('Incompatible frame sizes')
  const changed = [0, 0, 0]
  for (let i = 0; i < a.length; i += 4) {
    const delta = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    if (delta >= 72) changed[Math.floor(((i / 4) % WIDTH) / (WIDTH / 3))]++
  }
  return changed.map((n) => Math.round((n * 30000) / (WIDTH * HEIGHT)) / 100)
}
