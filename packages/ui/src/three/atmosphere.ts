import * as T from 'three'
import { seededRandom } from './model-geometry'

export interface Atmosphere {
  size?: [number, number]
  rectangular?: boolean
  height?: number
  zenith: string
  horizon: string
  mist?: number
  mistColor?: string
  stars?: number
  seed?: number
  /** draws over the gradient: x goes once around, the bottom row is the horizon */
  paint?: (ctx: OffscreenCanvasRenderingContext2D, width: number, height: number) => void
}

// the explorer shows an emissive color about three times brighter than written, at every hour
const EXPOSURE = 0.32
const SEGMENTS = 48
const RINGS = 10
const PANELS = 16
// how far out each veil of mist stands: several faint ones read as depth, one strong one reads as a wall
const VEILS = [0.5, 0.6, 0.7, 0.79, 0.88, 0.96]
const layers = new WeakSet<T.Object3D>()
export const isAtmosphereLayer = (node: T.Object3D) => layers.has(node)

function number(value: unknown, fallback: number, low: number, high: number, key: string): number {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !(value >= low && value <= high)) throw Error(`atmosphere ${key} must be between ${low} and ${high}`)
  return value
}

function rgba(hex: string, alpha: number): string {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Use #rrggbb atmosphere colors')
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`
}

function painted(width: number, height: number, draw: (ctx: OffscreenCanvasRenderingContext2D) => void): T.CanvasTexture {
  const ctx = new OffscreenCanvas(width, height).getContext('2d')
  if (!ctx) throw Error('The sky needs a 2D canvas')
  draw(ctx)
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function outline(turn: number): [number, number] {
  const c = Math.cos(turn), s = Math.sin(turn)
  const out = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2 / 2
  return [c * out, s * out]
}

function geometry(at: number[], uv: number[], index: number[]): T.BufferGeometry {
  const made = new T.BufferGeometry()
  made.setAttribute('position', new T.Float32BufferAttribute(at, 3))
  made.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  made.setIndex(index)
  made.computeVertexNormals()
  return made
}

// Faces of the dome and the veils look inward, so the scene stays visible from outside.
function dome(width: number, depth: number, height: number, rectangular: boolean): T.BufferGeometry {
  const at: number[] = [], uv: number[] = [], index: number[] = []
  for (let j = 0; j <= RINGS; j++) {
    const v = j / RINGS, rise = (v * Math.PI) / 2
    // Keep the whole rectangular play area under the sky until well above the hills.
    const angle = rectangular ? Math.max(0, 2 * rise - Math.PI / 2) : rise
    const reach = Math.max(0, Math.cos(angle)) ** 0.35
    for (let i = 0; i <= SEGMENTS; i++) {
      const [x, z] = outline((i / SEGMENTS) * Math.PI * 2)
      const scale = rectangular ? reach / (2 * Math.max(Math.abs(x), Math.abs(z))) : reach * 0.985
      at.push(x * scale * width, Math.sin(rise) * height - 1, z * scale * depth)
      uv.push(i / SEGMENTS, v)
      if (j < RINGS && i < SEGMENTS) {
        const a = j * (SEGMENTS + 1) + i, up = a + SEGMENTS + 1
        index.push(a, a + 1, up, a + 1, up + 1, up)
      }
    }
  }
  return geometry(at, uv, index)
}

// Flat panels, each fading out over the middle of the next: a curved wall seen from outside ends in a hard line where it
// turns away, while a flat panel is seen whole, soft ends included, or not at all.
function veil(width: number, depth: number, height: number): T.BufferGeometry {
  const at: number[] = [], uv: number[] = [], index: number[] = []
  for (let i = 0; i < PANELS; i++) {
    for (const u of [0, 1]) {
      const [x, z] = outline(((i + u * 2) / PANELS) * Math.PI * 2)
      at.push(x * width, -1, z * depth, x * width, height - 1, z * depth)
      uv.push(u, 0, u, 1)
    }
    const a = i * 4
    index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
  }
  return geometry(at, uv, index)
}

function glow(map: T.Texture, clear: boolean): T.MeshStandardMaterial {
  return new T.MeshStandardMaterial({
    color: 0x000000, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: EXPOSURE, roughness: 1, metalness: 0,
    ...(clear ? { map, transparent: true, depthWrite: false } : {})
  })
}

/** A sky and layered mist made of ordinary meshes, for clients without Skybox and EnvironmentFog. */
export function atmosphere(root: T.Object3D, o: Atmosphere): void {
  const [width, depth] = o.size ?? [64, 64]
  number(width, 0, 8, 512, 'size'); number(depth, 0, 8, 512, 'size')
  const height = number(o.height, Math.max(o.rectangular ? 20 : 8, Math.min(60, Math.max(width, depth) * 0.72)), 8, 80, 'height')
  const mist = number(o.mist, 0.3, 0, 1, 'mist')
  const stars = number(o.stars, 0, 0, 1, 'stars')
  const detailed = stars > 0 || o.paint !== undefined
  const sky = painted(detailed ? 1024 : 4, detailed ? 512 : 256, (ctx) => {
    const { width: w, height: h } = ctx.canvas
    const fade = ctx.createLinearGradient(0, h, 0, 0)
    fade.addColorStop(0, rgba(o.horizon, 1))
    fade.addColorStop(0.12, rgba(o.horizon, 1))
    fade.addColorStop(0.75, rgba(o.zenith, 1))
    fade.addColorStop(1, rgba(o.zenith, 1))
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, w, h)
    const random = seededRandom(o.seed ?? 1)
    for (let i = 0; i < stars * 700; i++) {
      const up = 0.15 + random() * 0.8, size = 0.5 + random() ** 3 * 1.6
      ctx.fillStyle = `rgba(255,255,255,${0.35 + random() * 0.65})`
      ctx.beginPath()
      // a texel covers more sky across than up, and less of it where the dome narrows
      ctx.ellipse(random() * w, h * (1 - up), (size * 0.45) / Math.max(0.25, Math.cos((up * Math.PI) / 2)), size, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    o.paint?.(ctx, w, h)
  })
  const above = new T.Mesh(dome(width, depth, height, o.rectangular === true), glow(sky, false))
  above.name = 'Sky'
  layers.add(above)
  root.add(above)
  if (mist === 0) return
  const alpha = 1 - (1 - 0.97 * mist ** 0.7) ** (1 / VEILS.length)
  const haze = glow(painted(64, 128, (ctx) => {
    const color = o.mistColor ?? o.horizon
    const fade = ctx.createLinearGradient(0, 128, 0, 0)
    fade.addColorStop(0, rgba(color, alpha))
    fade.addColorStop(0.45, rgba(color, alpha * 0.85))
    fade.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 64, 128)
    // two overlapping panels always add up to one
    const ends = ctx.createLinearGradient(0, 0, 64, 0)
    for (let i = 0; i <= 16; i++) {
      const t = 1 - Math.abs(i / 8 - 1)
      ends.addColorStop(i / 16, `rgba(0,0,0,${t * t * (3 - 2 * t)})`)
    }
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = ends
    ctx.fillRect(0, 0, 64, 128)
  }), true)
  VEILS.forEach((reach, i) => {
    const mesh = new T.Mesh(veil(width * reach, depth * reach, height * (0.3 + 0.06 * i)), haze)
    mesh.name = 'Mist ' + (i + 1)
    layers.add(mesh)
    root.add(mesh)
  })
}
