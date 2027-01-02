import { measureSurface } from './surface-time'
import * as T from 'three'
import { BASE_ROUGHNESS_BYTE, reliefMaps } from './craft-paint'
import { seededRandom } from './model-geometry'
import { isLibraryName, metresPerTile } from './materials'
import { FINISHES as presets, type Finish, type LibraryName, type SceneFinish } from '../../../contract/src/model-finishes'

export type Scan = (name: LibraryName, options: { color?: T.ColorRepresentation }) => T.MeshStandardMaterial
type Relief = Map<string, ReturnType<typeof reliefMaps>>
let minerals: Float32Array | undefined

function mineralField(size: number) {
  if (minerals?.length === size * size) return minerals
  const rng = seededRandom(927)
  const field = new Float32Array(size * size)
  for (const cells of [4, 8, 16, 32, 64]) {
    const samples = Float32Array.from({ length: cells * cells }, () => rng() * 2 - 1)
    const at = (x: number, y: number) => samples[(y % cells) * cells + (x % cells)]
    const weight = (4 / cells) ** 0.75
    for (let y = 0; y < size; y++) {
      const v = y * cells / size, j = Math.floor(v), fy = T.MathUtils.smoothstep(v - j, 0, 1)
      for (let x = 0; x < size; x++) {
        const u = x * cells / size, i = Math.floor(u), fx = T.MathUtils.smoothstep(u - i, 0, 1)
        const top = T.MathUtils.lerp(at(i, j), at(i + 1, j), fx)
        const bottom = T.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), fx)
        field[y * size + x] += weight * T.MathUtils.lerp(top, bottom, fy)
      }
    }
  }
  minerals = field
  return field
}

const bakedSurface = measureSurface(function (kind: Finish, base: T.Color, accent: T.Color | undefined, cache: Relief, compact: boolean) {
  const size = (kind === 'steel' && !accent ? 128 : 256) / (compact ? 2 : 1),
    tau = 2 * Math.PI,
    rng = seededRandom(8161)
  function texture(draw: (bytes: Uint8ClampedArray) => void, color = false) {
    const canvas = new OffscreenCanvas(size, size)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Canvas unavailable')
    const image = ctx.createImageData(size, size)
    draw(image.data)
    ctx.putImageData(image, 0, 0)
    const map = new T.CanvasTexture(canvas)
    if (color) map.colorSpace = T.SRGBColorSpace
    map.wrapS = map.wrapT = T.RepeatWrapping
    return map
  }
  const mineral = kind === 'stone' ? mineralField(size) : undefined
  const heights = compact ? undefined : new Float32Array(size * size)
  // Stone and patina share a mineral pattern. Stone's zero metalness ignores the blue channel.
  const oxide = mineral && heights ? new Uint8ClampedArray(size * size) : undefined
  const main = base.clone().convertLinearToSRGB(),
    alt = (accent ?? base).clone().convertLinearToSRGB()
  const map = texture((bytes) => {
    for (let y = 0; y < size; y++) {
      const v = y / size,
        row = Math.floor(30 * v),
        grain = (rng() - 0.5) * 0.06
      for (let x = 0; x < size; x++) {
        const u = x / size,
          i = x + y * size
        const wave = mineral?.[i] ?? (
          Math.sin(tau * (u * 3 + v * 2) + Math.sin(tau * v * 4)) +
          0.65 * Math.cos(tau * (u * 5 - v * 4) + Math.sin(9 * tau * u)) +
          0.28 * Math.sin(tau * (u * 13 + v * 7)))
        let mix = T.MathUtils.clamp((wave - 0.29) * 7 + 0.5, 0, 1)
        let shade = 1 + (rng() - 0.5) * 0.025,
          relief = 0
        if (kind === 'wood') {
          const cut = u + 0.012 * Math.sin(tau * (2 * u - v)) + 0.004 * Math.cos(tau * (5 * u + 2 * v))
          const ring = tau * 23 * cut + 2.6 * Math.sin(tau * 4 * cut) + 1.1 * Math.sin(tau * (7 * cut + v))
          const latewood = (0.5 + 0.5 * Math.cos(ring)) ** 5
          const fibre = compact ? 0 : Math.sin(tau * 81 * cut + Math.cos(ring + 2 * tau * v))
          shade += 0.022 * fibre - 0.09 * latewood + 0.015 * Math.sin(ring)
          relief = 0.009 * fibre - 0.038 * latewood
          mix = 0.33 + 0.1 * Math.sin(tau * 3 * cut) - 0.11 * latewood + 0.045 * Math.sin(ring)
        } else if (kind === 'stone') {
          const pore = rng() ** 8
          const vein = 1 - T.MathUtils.smoothstep(Math.abs(wave - 0.18), 0, 0.12)
          relief = 0.16 * wave - 0.24 * pore + 0.06 * vein
          mix = T.MathUtils.clamp(0.22 + 0.22 * wave + 0.42 * vein + 0.26 * pore, 0, 1)
          if (oxide) oxide[i] = 17 * Math.round(15 * T.MathUtils.smoothstep(mix, 0.14, 0.59))
          shade += 0.09 * wave - 0.16 * pore + 0.045 * vein
        } else if (kind === 'scales') {
          const a = ((u * 22 + row * 0.5) % 1) - 0.5,
            b = (v * 30) % 1
          const h = b - 0.36 * Math.cos(Math.PI * a)
          const edge = Math.exp(-95 * (h - 0.57) ** 2)
          shade += 0.08 * Math.cos(tau * a) - 0.16 * edge + 0.05 * Math.cos(tau * h)
          relief = 0.62 * Math.sin(tau * h) + 0.42 * edge
        } else if (kind === 'fabric') {
          const warp = Math.cos(tau * 16 * u), weft = Math.cos(tau * 16 * v)
          const over = 0.5 + 0.5 * warp * weft
          relief = 0.24 * (T.MathUtils.lerp(warp * warp, weft * weft, over) - 0.5)
          shade += 0.55 * relief + 0.02 * wave
          mix = 0.2 + 0.22 * over + 0.04 * wave
        } else if (kind === 'silk') {
          shade += 0.065 * Math.cos(tau * 14 * u) + (compact ? 0 : 0.04 * Math.cos(tau * 103 * u))
          relief = 0.2 * Math.sin(tau * 14 * u)
        } else if (kind === 'steel') {
          shade += grain + 0.016 * wave
          relief = grain * 0.55
        } else if (kind === 'leather') {
          relief = (rng() - 0.5) * 0.16
          shade += relief + 0.045 * wave
        } else shade += 0.018 * wave
        if (heights) heights[i] = relief
        bytes[4 * i] = (main.r + (alt.r - main.r) * mix) * 255 * shade
        bytes[4 * i + 1] = (main.g + (alt.g - main.g) * mix) * 255 * shade
        bytes[4 * i + 2] = (main.b + (alt.b - main.b) * mix) * 255 * shade
        bytes[4 * i + 3] = 255
      }
    }
  }, true)
  if (!heights?.some(h => h !== 0)) return { map }
  // Pigment changes the albedo only. The height field has a fixed seed.
  const key = kind + size
  const maps = cache.get(key) ?? reliefMaps(heights, size, true, oxide)
  cache.set(key, maps)
  return { map, ...maps }
})

const tiled = new WeakMap<T.Material, { mapping: 'wood' | 'stone' | 'surface'; map: T.Texture }>()

export function tiledFinish(material: T.Material) {
  const entry = tiled.get(material)
  return entry && material instanceof T.MeshStandardMaterial && material.map === entry.map ? entry.mapping : undefined
}

export function tileSize(material: T.Material | T.ColorRepresentation) {
  if (!(material instanceof T.Material)) return
  const name = material.userData.library
  if (isLibraryName(name)) return metresPerTile(name)
  const kind = tiledFinish(material)
  if (kind) return kind === 'surface' ? 0.5 : 1
}

export function tileTube(source: T.BufferGeometry, material: T.Material) {
  if (!(source instanceof T.TubeGeometry) || source.userData.keepUVs || !(material instanceof T.MeshStandardMaterial)) return source
  const map = material.map
  if (!map || map.wrapS !== T.RepeatWrapping || map.wrapT !== T.RepeatWrapping || map.channel || !map.matrixAutoUpdate ||
    map.repeat.x !== 1 || map.repeat.y !== 1 || map.rotation || map.image?.width !== map.image?.height) return source
  // Only replace Three's default unit square. Preserve painted or hand-unwrapped tubes.
  const uv = source.getAttribute('uv')
  const { tubularSegments, radialSegments, path, radius } = source.parameters
  if (!uv || uv.count !== (tubularSegments + 1) * (radialSegments + 1) || !(radius > 0)) return source
  for (let i = 0; i < uv.count; i++) {
    const row = Math.floor(i / (radialSegments + 1)), col = i % (radialSegments + 1)
    if (uv.getX(i) !== Math.fround(row / tubularSegments) || uv.getY(i) !== Math.fround(col / radialSegments)) return source
  }
  const repeats = Math.round(path.getLength() / (2 * Math.PI * radius))
  if (!Number.isFinite(repeats) || repeats <= 1) return source
  const mapped = source.clone()
  const tiled = mapped.getAttribute('uv')
  for (let i = 0; i < tiled.count; i++) tiled.setX(i, uv.getX(i) * repeats)
  return mapped
}

export function wrapFinish(geometry: T.BufferGeometry, material: T.Material, circumference: number) {
  if (!(circumference > 0) || !tiledFinish(material)) return
  const uv = geometry.getAttribute('uv')
  const repeats = Math.max(1, Math.round(circumference / 0.5))
  const density = repeats / circumference
  if (geometry instanceof T.TorusGeometry) {
    const along = Math.max(1, Math.round(repeats * geometry.parameters.radius / geometry.parameters.tube))
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * along, uv.getY(i) * repeats)
  } else if (geometry instanceof T.CylinderGeometry) {
    const { height, heightSegments, radialSegments, radiusTop, radiusBottom } = geometry.parameters
    const end = (heightSegments + 1) * (radialSegments + 1)
    for (let i = 0; i < end; i++) uv.setXY(i, uv.getX(i) * repeats, uv.getY(i) * height * density)
    for (let i = end; i < uv.count; i++) {
      const top = radiusTop > 0 && i < end + radialSegments * 2 + 1
      const diameter = 2 * (top ? radiusTop : radiusBottom) * density
      uv.setXY(i, (uv.getX(i) - 0.5) * diameter + 0.5, (uv.getY(i) - 0.5) * diameter + 0.5)
    }
  } else {
    // Lathe UVs already use metres. Whole repeats close the longitudinal seam.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * density, uv.getY(i) * density)
  }
}

function colorKey(value: T.ColorRepresentation | undefined) {
  return value instanceof T.Color ? value.toArray() : value
}

export function finishes(compact = false, scan?: Scan) {
  const relief: Relief = new Map()
  const textures = new Map<string, ReturnType<typeof bakedSurface>>()
  const cache = new Map<string, T.MeshStandardMaterial>()
  return (color: T.ColorRepresentation | SceneFinish, kind: Finish = 'enamel', accent?: T.ColorRepresentation) => {
    if (color == null) throw Error('Missing color or scene finish')
    if (typeof color === 'object' && 'scan' in color) {
      if (!scan) throw Error('Material library unavailable')
      return scan(color.scan, { color: color.color })
    }
    if (typeof color === 'object' && 'kind' in color) {
      kind = color.kind
      accent = color.accent
      color = color.color
    }
    if (!Object.prototype.hasOwnProperty.call(presets, kind)) throw Error('Unknown finish ' + kind)
    const key = JSON.stringify([colorKey(color), kind, colorKey(accent)])
    const known = cache.get(key)
    if (known) return known
    const [roughness, metalness] = presets[kind]
    const material = new T.MeshStandardMaterial({ color, metalness, roughness })
    const textured = ['brass', 'steel', 'fabric', 'silk', 'leather', 'scales', 'wood', 'stone', 'patina'].includes(kind)
    if (kind === 'glow') {
      material.emissive.copy(material.color)
      material.emissiveIntensity = 0.82
    } else if (kind === 'glass') {
      material.transparent = true
      material.opacity = 0.58
      material.depthWrite = false
    } else if (accent !== undefined || textured) {
      if (compact && textured) material.roughness *= BASE_ROUGHNESS_BYTE / 255
      const pattern = kind === 'brass' ? 'steel' : kind === 'patina' ? 'stone' : kind
      const surfaceKey = accent === undefined ? pattern : JSON.stringify([colorKey(color), pattern, colorKey(accent)])
      let maps = textures.get(surfaceKey)
      if (!maps) {
        maps =
          accent === undefined
            ? bakedSurface(pattern, new T.Color(0xffffff), undefined, relief, compact)
            : bakedSurface(pattern, material.color, new T.Color(accent), relief, compact)
        textures.set(surfaceKey, maps)
      }
      Object.assign(material, maps)
      tiled.set(material, { mapping: kind === 'wood' || kind === 'stone' ? kind : 'surface', map: maps.map })
      if (accent !== undefined) material.color.set(0xffffff)
    }
    cache.set(key, material)
    return material
  }
}
