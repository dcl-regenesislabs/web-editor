import { measureSurface } from './surface-time'
import * as T from 'three'
import { count, seededRandom, bounded } from './model-geometry'
import { isLibraryName } from './materials'

function canvas(w: number, h = w) {
  const ctx = new OffscreenCanvas(w, h).getContext('2d')
  if (!ctx) throw Error('Cannot bake surface')
  return ctx
}

function tile(ctx: OffscreenCanvasRenderingContext2D, pixels: ImageData, flipY: boolean) {
  ctx.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(ctx.canvas)
  map.flipY = flipY
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

type Height = (x: number, y: number) => number
const wrapped = (height: Float32Array, size: number): Height =>
  (x, y) => height[((y + size) % size) * size + ((x + size) % size)]

function normalTexture(at: Height, size: number, flipY: boolean) {
  const normal = canvas(size)
  const n = normal.createImageData(size, size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = x + y * size,
        k = i * 4
      const dx = at(x - 1, y) - at(x + 1, y),
        dy = (at(x, y + 1) - at(x, y - 1)) * (flipY ? 1 : -1)
      const length = 127 / Math.sqrt(dx * dx + dy * dy + 1)
      n.data[k] = 128 + dx * length
      n.data[k + 1] = 128 + dy * length
      n.data[k + 2] = 128 + length
      n.data[k + 3] = 255
    }
  return tile(normal, n, flipY)
}

export const relief = measureSurface(function (sample: Height, size: number = 256) {
  if (!T.MathUtils.isPowerOfTwo(count(size, 'relief size', 16, 1024))) throw Error('Use a power of two for relief size.')
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const h = Math.fround(sample((x + 0.5) / size, (y + 0.5) / size))
      if (!Number.isFinite(h)) throw Error('Use a finite relief height.')
      height[x + y * size] = h
    }
  return normalTexture(wrapped(height, size), size, false)
})

export const BASE_ROUGHNESS_BYTE = 218
type FinishStats = { roughness: number; variation: number; oxide: boolean }
const baked = new WeakMap<T.Texture, FinishStats>()
export type ReliefCache = Map<string, ReturnType<typeof reliefMaps>>

export function fitFinishMaps(materials: Set<T.Material>, limit: number) {
  const textures = new Set<T.Texture>()
  const optional = new Map<T.Texture, FinishStats & { uses: T.MeshStandardMaterial[] }>()
  for (const m of materials) {
    if (isLibraryName(m.userData.library)) continue
    for (const v of Object.values(m)) if (v instanceof T.Texture) textures.add(v)
    if (!(m instanceof T.MeshStandardMaterial)) continue
    const map = m.roughnessMap
    if (!map || map !== m.aoMap || map !== m.metalnessMap) continue
    const stats = baked.get(map)
    if (!stats) continue
    const entry = optional.get(map) ?? { ...stats, uses: [] }
    entry.uses.push(m)
    optional.set(map, entry)
  }
  const excess = textures.size - limit
  if (excess <= 0) return
  // Oxide changes metalness on patina, even when stone shares the same texture.
  const choices = [...optional.values()].filter(({ oxide, uses }) => !oxide || uses.every(m => m.metalness === 0))
  if (choices.length < excess) return
  choices.sort((a, b) => a.variation - b.variation)
  for (const { roughness, uses } of choices.slice(0, excess)) {
    for (const material of uses) {
      material.roughness *= roughness
      material.aoMap = material.roughnessMap = material.metalnessMap = null
    }
  }
}

export function reliefMaps(height: Float32Array, size: number, flipY = true, oxide?: Uint8ClampedArray) {
  const at = wrapped(height, size)
  const normalMap = normalTexture(at, size, flipY)
  const orm = canvas(size)
  const o = orm.createImageData(size, size)
  let roughness = 0, variation = 0
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = x + y * size, k = i * 4
      // Local horizon approximation in texture space. The three channels share one glTF image.
      let shadow = 0
      for (const d of [1, 4, 10]) {
        const ridge = (at(x - d, y) + at(x + d, y) + at(x, y - d) + at(x, y + d)) * 0.25
        shadow += Math.max(0, ridge - height[i]) / (1 + d * 0.18)
      }
      o.data[k] = Math.max(124, 255 - 115 * shadow)
      const wear = oxide ? 0.28 * oxide[i] - 36 : 0
      o.data[k + 1] = BASE_ROUGHNESS_BYTE + wear + (255 - BASE_ROUGHNESS_BYTE) * Math.min(1, shadow * 1.7 - height[i] * 0.95)
      o.data[k + 2] = 255 - (oxide?.[i] ?? 0)
      o.data[k + 3] = 255
      roughness += o.data[k + 1]
      variation += 255 - o.data[k] + Math.abs(BASE_ROUGHNESS_BYTE - o.data[k + 1])
    }
  const packed = tile(orm, o, flipY)
  baked.set(packed, { roughness: roughness / (255 * size * size), variation: variation / (size * size), oxide: !!oxide })
  return { normalMap, roughnessMap: packed, metalnessMap: packed, aoMap: packed }
}

export const furRelief = measureSurface(function () {
  const size = 128,
    h = new Float32Array(size * size),
    rng = seededRandom(389)
  const strands = Float32Array.from(h, () => rng() - 0.5)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / 16),
        t = (y % 16) / 16
      const i = (x + size + Math.round(Math.sin(((y + x) * Math.PI) / 32))) % size
      h[x + y * size] =
        0.17 * ((1 - t) * strands[row * size + i] + t * strands[((row + 1) % 8) * size + i]) + 0.05 * rng()
    }
  return reliefMaps(h, size, false)
})

type Mark = readonly [number, number, number, number, T.ColorRepresentation, number?]
function baseCanvas(source: T.MeshStandardMaterial, size: number) {
  const ctx = canvas(size)
  const image = source.map?.image
  if (image instanceof OffscreenCanvas) {
    ctx.drawImage(image, 0, 0, size, size)
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = source.color.getStyle()
    ctx.fillRect(0, 0, size, size)
    ctx.globalCompositeOperation = 'source-over'
  } else {
    ctx.fillStyle = source.color.getStyle()
    ctx.fillRect(0, 0, size, size)
  }
  return ctx
}
function finish(source: T.MeshStandardMaterial, ctx: OffscreenCanvasRenderingContext2D) {
  const result = source.clone()
  result.color.set(0xffffff)
  result.map = new T.CanvasTexture(ctx.canvas)
  result.map.flipY = source.map?.flipY ?? true
  result.map.colorSpace = T.SRGBColorSpace
  result.map.wrapS = result.map.wrapT = T.RepeatWrapping
  return result
}

export const paint = measureSurface(function (source: T.MeshStandardMaterial, marks: Mark[]) {
  count(marks.length, 'marks', 1, 512)
  const size = 512,
    ctx = baseCanvas(source, size)
  ctx.scale(size, size)
  if (source.map?.flipY ?? true) {
    ctx.translate(0, 1)
    ctx.scale(1, -1)
  }
  for (const [u, v, rx, ry, color, angle = 0] of marks) {
    ctx.fillStyle = new T.Color(color).getStyle()
    for (const offset of [-1, 0, 1]) {
      ctx.beginPath()
      ctx.ellipse(
        bounded(u, 'u', 0, 1) + offset,
        bounded(v, 'v', 0, 1),
        bounded(rx, 'width', 0, 1),
        bounded(ry, 'height', 0, 1),
        angle,
        0,
        Math.PI * 2
      )
      ctx.fill()
    }
  }
  return finish(source, ctx)
})

export const venation = measureSurface(function (
  source: T.MeshStandardMaterial, ink: T.Color, ribs: number, midrib: boolean, cache: ReliefCache
) {
  const size = 256,
    ctx = baseCanvas(source, size)
  const flipY = source.map?.flipY ?? true
  function draw(target: OffscreenCanvasRenderingContext2D) {
    target.scale(size, size)
    if (flipY) {
      target.translate(0, 1)
      target.scale(1, -1)
    }
    target.strokeStyle = target === ctx ? ink.getStyle() : '#fff'
    if (midrib) {
      target.fillStyle = target.strokeStyle
      target.fillRect(0.49, 0, 0.02, 1)
    }
    target.globalAlpha = target === ctx ? 0.67 : 1
    target.lineWidth = 0.008
    for (let i = 1; i <= ribs; i++)
      for (const side of [-1, 1]) {
        const v = (0.83 * i) / (ribs + 1)
        target.beginPath()
        target.moveTo(0.5, v)
        target.quadraticCurveTo(0.5 + side * 0.22, v + 0.17 * (1 - v), 0.5 + side * 0.47, v + 0.24 * (1 - v))
        target.stroke()
      }
  }
  draw(ctx)
  const key = [ribs, midrib, flipY].join('/')
  let maps = cache.get(key)
  if (!maps) {
    const depth = canvas(size)
    draw(depth)
    const h = new Float32Array(size * size)
    const pixels = depth.getImageData(0, 0, size, size).data
    for (let i = 0; i < h.length; i++) h[i] = pixels[4 * i + 3] * 0.0019 + 0.07 * Math.cos(((i % size) * Math.PI) / 8)
    maps = reliefMaps(h, size, flipY)
    cache.set(key, maps)
  }
  return Object.assign(finish(source, ctx), maps)
})
