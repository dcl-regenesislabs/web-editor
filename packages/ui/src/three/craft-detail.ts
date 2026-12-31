import { measureSurface } from './surface-time'
import * as T from 'three'
import { bounded, count, keepUVs, seededRandom, type Point3 } from './model-geometry'
import { canopy, point, shell, type Section } from './craft-surfaces'

export type Pattern = (u: number, v: number) => T.ColorRepresentation

export const brushed = measureSurface(function (colors: T.ColorRepresentation[], pattern?: Pattern) {
  count(colors.length, 'bands', 1, 64)
  const canvas = new OffscreenCanvas(256, 512)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')
  const image = ctx.createImageData(256, 512)
  const rng = seededRandom(784)
  const palette = new Map<T.ColorRepresentation, number[]>()
  function pigment(c: T.ColorRepresentation) {
    const hit = palette.get(c)
    if (hit) return hit
    const rgb = new T.Color(c).convertLinearToSRGB().multiplyScalar(255).toArray()
    if (palette.size < 512) palette.set(c, rgb)
    return rgb
  }
  const bands = colors.map(pigment)
  const strand = Array.from({ length: 256 * 16 }, () => rng() - 0.5)
  function fibers(x: number, y: number) {
    const i = Math.floor(x) & 255,
      row = Math.floor(y)
    const t = y - row
    return strand[(row & 15) * 256 + i] * (1 - t) + strand[((row + 1) & 15) * 256 + i] * t
  }
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 256; x++) {
      const drift =
        1.8 * Math.sin(y * 0.053 + Math.sin((Math.PI * x) / 32) * 2) + 1.1 * Math.sin((Math.PI * x) / 16 - y * 0.028)
      const s = fibers(x + drift, y / 34),
        w = fibers((x + drift) / 4, y / 72)
      const v = T.MathUtils.clamp((y + 8 * s + 5 * w) / 512, 0, 0.999999)
      const u = ((256 + x + 1.25 * s + 0.4 * drift) % 256) / 256
      const band = pattern ? pigment(pattern(u, v)) : bands[Math.floor(v * bands.length)]
      const shade = 0.995 + 0.31 * s + 0.14 * w + 0.06 * (rng() - 0.5)
      const i = 4 * (y * 256 + x)
      for (let k = 0; k < 3; k++) image.data[i + k] = band[k] * shade
      image.data[i + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.wrapS = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, roughness: 0.91 })
})

// Attach small swept tufts to the surface in its own UV space so the coat
// inherits the region colors and can be skinned together with its carrier.
export function pile(sections: Section[], length: number) {
  bounded(length, 'pile length', 0, 10)
  const sides = 24,
    steps = 4,
    stride = sides + 1
  const geo = shell(sections, sides, steps)
  if (!length) return geo
  const p = geo.getAttribute('position'),
    n = geo.getAttribute('normal'),
    uv = geo.getAttribute('uv')
  const vertices = Array.from(p.array),
    normals = Array.from(n.array),
    coords = Array.from(uv.array)
  const indices = Array.from(geo.getIndex()!.array)
  const rng = seededRandom(548)
  const rows = (sections.length - 1) * steps
  const v = new T.Vector3()
  for (let j = 1; j < rows; j++)
    for (let i = 0; i < sides; i++) {
      if (rng() > 0.91) continue
      const index = j * stride + i
      const normal = new T.Vector3().fromBufferAttribute(n, index)
      const at = new T.Vector3().fromBufferAttribute(p, index)
      const tangent = new T.Vector3()
        .fromBufferAttribute(p, index + stride)
        .sub(v.fromBufferAttribute(p, index - stride))
        .normalize()
      const side = new T.Vector3().crossVectors(tangent, normal).normalize()
      const l = Math.min(length * (0.45 + 0.58 * rng()), at.distanceTo(v.fromBufferAttribute(p, index + 1)) * 4)
      const skew = (rng() - 0.5) * 0.65 - 0.38 * side.y
      const lift = 0.22 + rng() * 0.28
      at.addScaledVector(side, (rng() - 0.5) * 0.18 * l).addScaledVector(tangent, rng() * 0.16 * l)
      const start = vertices.length / 3
      for (const [along, across, out] of [
        [0, -0.19, -0.08],
        [0, 0.19, -0.08],
        [0.39, skew * 0.25, lift * 0.8],
        [1, skew, lift]
      ]) {
        vertices.push(
          ...v
            .copy(at)
            .addScaledVector(tangent, l * along)
            .addScaledVector(normal, l * out)
            .addScaledVector(side, l * across)
            .toArray()
        )
        normals.push(
          ...v
            .copy(normal)
            .addScaledVector(side, across * 0.65)
            .normalize()
            .toArray()
        )
        coords.push(
          uv.getX(index) + across * 0.012,
          uv.getY(index) + along * Math.min(0.018, uv.getY(index + stride) - uv.getY(index))
        )
      }
      indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2, start + 3, start, start + 2)
    }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  return keepUVs(geo.setIndex(indices))
}

export function bladeRails(from: Point3, to: Point3, width: number, arch: number, roll: number, fullDetail = false) {
  const start = point(from),
    end = point(to)
  const axis = end.clone().sub(start)
  const length = axis.length()
  if (length < 1e-5) throw Error('A blade needs two distinct points')
  axis.normalize()
  const across = new T.Vector3(0, 1, 0)
  if (Math.abs(axis.y) > 0.97) across.set(0, 0, 1)
  across
    .cross(axis)
    .normalize()
    .applyAxisAngle(axis, bounded(roll, 'roll', -1000, 1000))
  const up = axis.clone().cross(across)
  bounded(width, 'width', 0.00001, 1000)
  bounded(arch, 'arch', -1000, 1000)
  function rail(sign: number) {
    return Array.from({ length: 9 }, (_, i) => {
      const t = i / 8
      const wave = Math.sin(Math.PI * t)
      const half = width * 0.5 * (0.012 + 0.988 * Math.pow(wave, 0.72)) * (0.75 + t * 0.5)
      return start
        .clone()
        .lerp(end, t)
        .addScaledVector(up, arch * wave + (sign === 0 ? half * 0.22 : 0))
        .addScaledVector(across, sign * half)
        .toArray()
    })
  }
  // The cross-section depends on width alone, even along a long curved blade.
  const cols = fullDetail || width > 0.1 ? 8 : width <= 0.03 ? 2 : 4
  const rows = cols < 8 && length <= 0.3 && Math.abs(arch) <= 0.06 ? 8 : 16
  return canopy(rail(-1), rail(0), rail(1), undefined, [rows, cols])
}
