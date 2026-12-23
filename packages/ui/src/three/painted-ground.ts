import * as T from 'three'
import { seededRandom } from './model-geometry'
import type { terrainField } from './model-terrain'

type Field = ReturnType<typeof terrainField>

function noise(seed: number) {
  const random = seededRandom(seed)
  const values = Float32Array.from({ length: 256 * 256 }, () => 2 * random() - 1)
  const at = (x: number, z: number) => values[(z & 255) * 256 + (x & 255)]
  return (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z)
    const u = x - i, v = z - j
    return (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
  }
}

const size = (metres: number) => Math.min(1024, T.MathUtils.ceilPowerOfTwo(metres * 16))
const rgb = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))

export function paintGround(field: Field, seed: number, ground: string, path: string, wear: number) {
  const { W, D, pathAt } = field
  const w = size(W), h = size(D)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Painted ground needs a 2D canvas')
  const image = ctx.createImageData(w, h)
  const soil = rgb(ground), trail = rgb(path), sample = noise(seed)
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
      const tone = 1 + wear * (0.16 * patch + 0.085 * brush + 0.045 * fleck - 0.15 * verge)
      const offset = (j * w + i) * 4
      for (let c = 0; c < 3; c++) image.data[offset + c] = (soil[c] + (trail[c] - soil[c]) * mix) * tone
      image.data[offset + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.userData.mimeType = 'image/jpeg'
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
