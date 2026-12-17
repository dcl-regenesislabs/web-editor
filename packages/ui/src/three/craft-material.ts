import { measureSurface } from './surface-time'
import * as T from 'three'
import { reliefMaps } from './craft-paint'
import { seededRandom } from './model-geometry'

const presets = {
  enamel: [0.28, 0.04],
  brass: [0.29, 0.74],
  steel: [0.36, 0.78],
  rubber: [0.78, 0.03],
  pearl: [0.23, 0.17],
  scales: [0.31, 0.22],
  silk: [0.43, 0.12],
  leather: [0.66, 0.02],
  glow: [0.28, 0.04],
  glass: [0.16, 0.12],
  wood: [0.56, 0.01],
  stone: [0.84, 0],
  patina: [0.55, 0.57],
  matte: [0.59, 0.02]
} as const
type Finish = keyof typeof presets
type ReliefCache = Map<string, ReturnType<typeof reliefMaps>>
const bakedSurface = measureSurface(function (kind: Finish, base: T.Color, accent: T.Color | undefined, reliefs: ReliefCache) {
  const pattern = kind === 'steel' ? 'brass' : kind === 'patina' ? 'stone' : kind
  const size = (kind === 'steel' || kind === 'brass') && !accent ? 128 : 256,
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
  const heights = new Float32Array(size * size)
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
        const wave =
          Math.sin(tau * (u * 3 + v * 2) + Math.sin(tau * v * 4)) +
          0.65 * Math.cos(tau * (u * 5 - v * 4) + Math.sin(9 * tau * u)) +
          0.28 * Math.sin(tau * (u * 13 + v * 7))
        let mix = T.MathUtils.clamp((wave - 0.29) * 7 + 0.5, 0, 1)
        let shade = 1 + (rng() - 0.5) * 0.025,
          relief = 0
        if (kind === 'wood') {
          const ridge = Math.sin(tau * (u * 13 + 0.26 * wave) + 0.5 * Math.sin(2 * tau * v))
          shade += 0.09 * ridge - 0.1 * Math.pow(Math.max(0, ridge), 6)
          relief = 0.13 * ridge
          mix = 0.35 + 0.31 * ridge
        } else if (pattern === 'stone') {
          const pore = rng() ** 8
          relief = 0.13 * wave - 0.33 * pore
          mix = T.MathUtils.clamp((wave + pore * 0.7 - 0.35) * 1.5, 0, 1)
          shade += 0.06 * wave - 0.18 * pore
        } else if (kind === 'scales') {
          const a = ((u * 22 + row * 0.5) % 1) - 0.5,
            b = (v * 30) % 1
          const h = b - 0.36 * Math.cos(Math.PI * a)
          const edge = Math.exp(-95 * (h - 0.57) ** 2)
          shade += 0.08 * Math.cos(tau * a) - 0.16 * edge + 0.05 * Math.cos(tau * h)
          relief = 0.62 * Math.sin(tau * h) + 0.42 * edge
        } else if (kind === 'silk') {
          shade += 0.065 * Math.cos(tau * 14 * u) + 0.04 * Math.cos(tau * 103 * u)
          relief = 0.2 * Math.sin(tau * 14 * u)
        } else if (pattern === 'brass') {
          shade += grain + 0.016 * wave
          relief = grain * 0.55
        } else if (kind === 'leather') {
          relief = (rng() - 0.5) * 0.16
          shade += relief + 0.045 * wave
        } else shade += 0.018 * wave
        heights[i] = relief
        bytes[4 * i] = (main.r + (alt.r - main.r) * mix) * 255 * shade
        bytes[4 * i + 1] = (main.g + (alt.g - main.g) * mix) * 255 * shade
        bytes[4 * i + 2] = (main.b + (alt.b - main.b) * mix) * 255 * shade
        bytes[4 * i + 3] = 255
      }
    }
  }, true)
  if (!heights.some((h) => h !== 0)) return { map }
  // Pigment changes the color map only. Share seeded images while keeping sampler settings independent.
  const key = pattern + ':' + size
  let maps = reliefs.get(key)
  if (!maps) {
    maps = reliefMaps(heights, size)
    reliefs.set(key, maps)
  }
  const packed = maps.roughnessMap.clone()
  return { map, normalMap: maps.normalMap.clone(), roughnessMap: packed, metalnessMap: packed, aoMap: packed }
})

const tiled = new WeakSet<T.Material>()

export function tiledFinish(material: T.Material) {
  return tiled.has(material)
}

export function wrapFinish(geometry: T.BufferGeometry, material: T.Material, circumference: number) {
  if (!(circumference > 0) || !tiled.has(material)) return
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

export function finishes() {
  const reliefs: ReliefCache = new Map()
  const textures = new Map<string, ReturnType<typeof bakedSurface>>()
  const cache = new Map<string, T.MeshStandardMaterial>()
  return (color: T.ColorRepresentation, kind: Finish = 'enamel', accent?: T.ColorRepresentation) => {
    if (!Object.prototype.hasOwnProperty.call(presets, kind)) throw Error('Unknown finish ' + kind)
    const key = [color, kind, accent].join(':')
    const known = cache.get(key)
    if (known) return known
    const [roughness, metalness] = presets[kind]
    const material = new T.MeshStandardMaterial({ color, metalness, roughness })
    if (kind === 'glow') {
      material.emissive.copy(material.color)
      material.emissiveIntensity = 0.82
    } else if (kind === 'glass') {
      material.transparent = true
      material.opacity = 0.58
      material.depthWrite = false
    } else if (
      accent !== undefined ||
      ['brass', 'steel', 'silk', 'leather', 'scales', 'wood', 'stone', 'patina'].includes(kind)
    ) {
      const surfaceKey = accent === undefined ? kind : key
      let maps = textures.get(surfaceKey)
      if (!maps) {
        maps =
          accent === undefined
            ? bakedSurface(kind, new T.Color(0xffffff), undefined, reliefs)
            : bakedSurface(kind, material.color, new T.Color(accent), reliefs)
        textures.set(surfaceKey, maps)
      }
      Object.assign(material, maps)
      tiled.add(material)
      if (accent !== undefined) material.color.set(0xffffff)
    }
    cache.set(key, material)
    return material
  }
}
