import * as T from 'three'
import { blendAreas } from '../../../kit/runtime-modules/pure/areaBlend'
import { seededRandom, type Point3 } from './model-geometry'
import type { terrainField } from './model-terrain'

type Field = ReturnType<typeof terrainField>

function smooth(at: (x: number, z: number) => number) {
  return (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x - i, v = z - j
    return (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
  }
}

function noise(seed: number) {
  const random = seededRandom(seed)
  const values = Float32Array.from({ length: 256 * 256 }, () => 2 * random() - 1)
  return smooth((x, z) => values[(z & 255) * 256 + (x & 255)])
}

function relief(field: Field, trees: Point3[]) {
  const { nx, nz, vertex, step } = field
  const slope = new Float32Array((nx + 1) * (nz + 1))
  const shade = new Float32Array(slope.length)
  const height = (i: number, j: number) => vertex(Math.min(nx, Math.max(0, i)), Math.min(nz, Math.max(0, j))).h
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i
    const l = height(i - 1, j), r = height(i + 1, j), b = height(i, j - 1), f = height(i, j + 1)
    slope[k] = Math.hypot(l - r, b - f) / (2 * step)
    const hollow = (l + r + b + f - 4 * height(i, j)) / step
    shade[k] = T.MathUtils.clamp(hollow * 0.24, -0.12, 0.24)
    for (const [x, , z] of trees) {
      const d2 = (i * step - x) ** 2 + (j * step - z) ** 2
      if (d2 < 12) shade[k] += 0.34 * (1 - d2 / 12) ** 2
    }
  }
  const sample = (grid: Float32Array) => smooth((x, z) => grid[z * (nx + 1) + x])
  return { slope: sample(slope), shade: sample(shade) }
}

const size = (metres: number) => Math.min(1024, T.MathUtils.ceilPowerOfTwo(metres * 16))
const rgb = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))

function areaColors({ areas, nx, nz, step }: Field, ground: string, path: string) {
  if (!areas.some(a => a.atmosphere?.ground || a.atmosphere?.path)) return
  const colors = areas.map(a => ({
    ...a, values: [...rgb(a.atmosphere?.ground ?? ground), ...rgb(a.atmosphere?.path ?? path)]
  }))
  // Blend once per terrain vertex, then interpolate over the painted texture.
  const grid = Array.from({ length: (nx + 1) * (nz + 1) }, (_, i) =>
    blendAreas(colors, (i % (nx + 1)) * step, Math.floor(i / (nx + 1)) * step))
  return colors[0].values.map((_, c) => smooth((x, z) => grid[z * (nx + 1) + x][c]))
}

export function paintGround(field: Field, seed: number, colors: { ground: string; path: string; rock?: string }, wear: number, trees: Point3[]) {
  const { W, D, pathAt, step } = field
  const { slope, shade } = relief(field, trees)
  const { ground, path, rock } = colors
  const stone = rgb(rock ?? ground)
  const w = size(W), h = size(D)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Painted ground needs a 2D canvas')
  const image = ctx.createImageData(w, h)
  const soil = rgb(ground), trail = rgb(path), sample = noise(seed)
  const local = areaColors(field, ground, path)
  for (let j = 0; j < h; j++) {
    const z = (j + 0.5) * D / h
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * W / w
      const patch = sample(x * 0.18, z * 0.18)
      const brush = sample(x * 1.2 + patch, z * 1.8)
      const fleck = sample(x * 5, z * 7 - x)
      const edge = pathAt(x, z) + wear * (0.38 * patch + 0.27 * brush + 0.16 * fleck)
      const mix = T.MathUtils.smoothstep(edge, -0.27, 0.27)
      const verge = Math.max(0, 1 - Math.abs(edge) / 0.95)
      const grade = slope(x / step, z / step)
      const exposure = wear * T.MathUtils.smoothstep(grade * (1 + patch * 0.45 + brush * 0.32), 0.16, 0.92)
      const depth = shade(x / step, z / step) * (1 + 0.35 * brush)
      const tone = 1 + wear * (0.16 * patch + 0.085 * brush + 0.045 * fleck - 0.15 * verge - depth * (1 - mix))
      const offset = (j * w + i) * 4
      for (let c = 0; c < 3; c++) {
        const land = local ? local[c](x / step, z / step) : soil[c]
        const track = local ? local[c + 3](x / step, z / step) : trail[c]
        const base = land + ((rock ? stone[c] : land) - land) * exposure
        image.data[offset + c] = (base + (track - base) * mix) * tone
      }
      image.data[offset + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.userData.mimeType = 'image/jpeg'
  return worldPaint(map, W, D)
}

// DCL drops vertex colors. A small color map keeps area changes on crisp, unweathered surfaces.
export function paintAreas({ W, D, areas }: Field, kind: 'ground' | 'path', base: string) {
  const colors = areas.map(a => ({ ...a, values: rgb(a.atmosphere?.[kind] ?? base) }))
  const w = Math.min(256, T.MathUtils.ceilPowerOfTwo(W * 2))
  const h = Math.min(256, T.MathUtils.ceilPowerOfTwo(D * 2))
  const pixels = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const offset = (j * w + i) * 4
    pixels.set(blendAreas(colors, (i + 0.5) * W / w, (j + 0.5) * D / h), offset)
    pixels[offset + 3] = 255
  }
  const map = new T.DataTexture(pixels, w, h)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return worldPaint(map, W, D)
}

function worldPaint(map: T.Texture, W: number, D: number) {
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshStandardMaterial({ map, roughness: 0.92 })
  return (mesh: T.Mesh) => {
    const position = mesh.geometry.getAttribute('position')
    const uv = mesh.geometry.getAttribute('uv')
    // Export mirrors U when converting to scene axes.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - position.getX(i) / W, position.getZ(i) / D)
    mesh.material = material
  }
}
