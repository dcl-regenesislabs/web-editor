import * as T from 'three'
import { bounded, count, keepUVs, seededRandom, type Point3 } from './model-geometry'
import { point } from './craft-surfaces'
import { sculptGeometry } from './craft-sculpt'
import type { basics } from './craft'

type Shade = T.ColorRepresentation | T.ColorRepresentation[]
type Tools = Pick<ReturnType<typeof basics>, 'mesh' | 'group'>
interface Area { at: Point3; size: Point3; shade?: Shade; nap?: number; flow?: Point3 }
interface Face { eye?: Shade; size?: number; spread?: number; height?: number; cheeks?: Shade | null; mouth?: boolean }
interface Plush { nap?: number; blend?: number; detail?: number; areas?: Area[]; face?: Face; seed?: number; tufts?: number; triangles?: number }

const COLUMNS = 16
const STRIP = 16
const PADDING = 2
const BLEND = STRIP - 1 - 2 * PADDING
const WIDTH = COLUMNS * 2 * STRIP
const ROWS = 128
const MAX_TUFTS = 14_000

// Gradient sheets stretch along one color on purpose, so the UV audit skips them.
export const paintedSheets = new WeakSet<T.Texture>()

function gradient(shade: Shade): T.Color[] {
  const stops = (Array.isArray(shade) ? shade : [shade]).map((c) => {
    const color = new T.Color(NaN, NaN, NaN).set(c)
    if (!Number.isFinite(color.r + color.g + color.b)) throw Error('Use hex colors in a shade')
    return color
  })
  count(stops.length, 'shade colors', 1, 6)
  if (stops.length > 1) return stops
  return [stops[0].clone().offsetHSL(0.015, 0, -0.1), stops[0], stops[0].clone().offsetHSL(-0.01, 0, 0.08)]
}

function sheet() {
  const canvas = new OffscreenCanvas(WIDTH, ROWS)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Painted colors need a 2D canvas')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.flipY = false
  map.generateMipmaps = false
  map.minFilter = map.magFilter = T.LinearFilter
  paintedSheets.add(map)
  const material = new T.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0 })
  const columns = new Map<string, number>()
  function column(shade: Shade, from?: Shade): number {
    const stops = gradient(shade).map((c) => c.getHex())
    const start = from === undefined ? undefined : gradient(from).map(c => c.getHex())
    const key = stops.join() + '/' + (start?.join() ?? '')
    const known = columns.get(key)
    if (known !== undefined) return known
    const index = columns.size
    if (index >= COLUMNS) throw Error(`A model takes ${COLUMNS} soft shades. Reuse the ones it has.`)
    columns.set(key, index)
    const strip = ctx!.createImageData(STRIP, ROWS)
    const mirror = ctx!.createImageData(STRIP, ROWS)
    function channel(colors: number[], y: number, shift: number) {
      const t = (y / (ROWS - 1)) * (colors.length - 1)
      const i = Math.min(colors.length - 2, Math.floor(t))
      return T.MathUtils.lerp((colors[i] >> shift) & 255, (colors[i + 1] >> shift) & 255, t - i)
    }
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < STRIP; x++) {
        const t = T.MathUtils.clamp((x - PADDING) / BLEND, 0, 1)
        const left = (y * STRIP + x) * 4, right = (y * STRIP + STRIP - 1 - x) * 4
        for (let c = 0; c < 3; c++) {
          const shift = 16 - 8 * c
          const end = channel(stops, y, shift)
          strip.data[left + c] = mirror.data[right + c] = start ? T.MathUtils.lerp(channel(start, y, shift), end, t) : end
        }
        strip.data[left + 3] = mirror.data[right + 3] = 255
      }
    }
    // The scene-axis conversion reverses U, so each strip is drawn at both mirrored places.
    ctx!.putImageData(strip, index * STRIP, 0)
    ctx!.putImageData(mirror, WIDTH - (index + 1) * STRIP, 0)
    return index
  }
  return { material, u: (shade: Shade, from?: Shade) => (column(shade, from) + 0.5) * STRIP / WIDTH }
}

const distanceSquared = (p: T.Vector3, at: Point3, size: Point3) =>
  ((p.x - at[0]) / size[0]) ** 2 + ((p.y - at[1]) / size[1]) ** 2 + ((p.z - at[2]) / size[2]) ** 2

export function soft(tools: Tools) {
  let made: ReturnType<typeof sheet> | undefined
  const paint = () => (made ??= sheet())

  function painted(geometry: T.BufferGeometry, u: (i: number) => number, v: (y: number, i: number) => number) {
    const p = geometry.getAttribute('position')
    const uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = u(i)
      uv[i * 2 + 1] = T.MathUtils.clamp(v(p.getY(i), i), 0.01, 0.99)
    }
    return keepUVs(geometry.setAttribute('uv', new T.BufferAttribute(uv, 2)))
  }

  function smooth(p: T.Object3D, shade: Shade, geometry: T.BufferGeometry, at?: Point3, rot?: Point3, tone?: (vertex: number) => number) {
    const { material, u } = paint()
    const own = new T.BufferGeometry()
    for (const name of ['position', 'normal']) {
      const attribute = geometry.getAttribute(name)
      if (attribute) own.setAttribute(name, attribute)
    }
    if (!own.getAttribute('position')) throw Error('smooth needs geometry with positions')
    own.setIndex(geometry.index)
    if (!own.getAttribute('normal')) own.computeVertexNormals()
    own.computeBoundingBox()
    const { min, max } = own.boundingBox!
    const x = u(shade)
    return tools.mesh(p, material, painted(own, () => x, (y, i) => (tone ? tone(i) : (y - min.y) / (max.y - min.y || 1))), at, rot)
  }

  function plush(p: T.Object3D, shade: Shade, volumes: Parameters<typeof sculptGeometry>[0], options: Plush = {}) {
    const { material, u } = paint()
    const areas = (options.areas ?? []).map((a) => {
      point(a.at)
      if (Math.min(...point(a.size).toArray()) <= 0) throw Error('Use positive half sizes for a fur area')
      const tint = a.shade === undefined ? undefined : u(a.shade, options.nap === 0 ? shade : undefined)
      return { ...a, u: tint, nap: bounded(a.nap ?? 1, 'area nap', 0, 3) }
    })
    count(areas.length, 'fur areas', 0, 24)
    areas.reverse()
    const base = u(shade)
    const small = Math.min(...volumes.map(([, , , w, h, d]) => Math.min(w, h, d)))
    const allowed = Number(options.triangles) > 0 ? Math.max(500, Number(options.triangles)) : undefined
    const skinned = (detail?: number) => sculptGeometry(volumes, options.blend ?? small * 0.5, detail)
    let detail = options.detail
    if (allowed !== undefined && detail === undefined) {
      const rough = skinned(16)
      const faces = (rough.index ?? rough.getAttribute('position')).count / 3
      const share = options.nap === 0 ? 1 : 0.32
      detail = Math.round(T.MathUtils.clamp(16 * Math.sqrt(allowed * share / faces), 12, 72))
    }
    const shape = skinned(detail)
    const fine = allowed === undefined ? 1 : allowed < 3_000 ? 0.4 : allowed < 10_000 ? 0.6 : 1
    if (options.nap === 0 && !areas.length) {
      const skin = smooth(p, shade, shape)
      const eyes = options.face ? visage(skin, volumes[0], options.face, [], fine) : []
      return Object.assign(skin, { eyes })
    }
    const body = shape.toNonIndexed()
    body.computeBoundingBox()
    const { min, max } = body.boundingBox!
    const tall = max.y - min.y
    const nap = bounded(options.nap ?? tall * 0.065, 'nap', 0, tall * 0.4)
    const tone = (y: number) => nap ? 0.2 + ((y - min.y) / tall) * 0.45 : (y - min.y) / tall
    const shadeAt = (q: T.Vector3, reach = 1) =>
      areas.find(a => a.u !== undefined && distanceSquared(q, a.at, a.size) < reach)?.u ?? base

    const pos = body.getAttribute('position'),
      norm = body.getAttribute('normal')
    const corner = [0, 1, 2].map(() => new T.Vector3())
    const faces = pos.count / 3
    const tint = new Float32Array(pos.count)
    const reach = new Float64Array(faces)
    let total = 0
    for (let i = 0; i < faces; i++) {
      corner.forEach((c, j) => c.fromBufferAttribute(pos, i * 3 + j))
      if (!nap) {
        // One gradient strip per triangle keeps interpolation out of unrelated palette entries.
        const area = areas.find(a => a.u !== undefined && corner.some(c => distanceSquared(c, a.at, a.size) < 1.3))
        corner.forEach((c, j) => {
          if (area?.u === undefined) tint[i * 3 + j] = base
          else {
            const fade = T.MathUtils.smoothstep(distanceSquared(c, area.at, area.size), 0.3, 1.3)
            tint[i * 3 + j] = area.u + (0.5 - fade) * BLEND / WIDTH
          }
        })
        continue
      }
      tint.fill(shadeAt(corner[0].clone().add(corner[1]).add(corner[2]).divideScalar(3)), i * 3, i * 3 + 3)
      reach[i] = total += corner[1].clone().sub(corner[0]).cross(corner[2].clone().sub(corner[0])).length() / 2
    }
    const skin = tools.mesh(p, material, painted(body, (i) => tint[i], tone))
    const bald: { at: T.Vector3; r: number }[] = []
    const eyes = options.face ? visage(skin, volumes[0], options.face, bald, fine) : []
    if (!nap) return Object.assign(skin, { eyes })

    const [hx, hy, hz, hw, hh, hd] = volumes[0]
    const front = (q: T.Vector3) => options.face && q.z < hz - hd * 0.35 && Math.abs(q.x - hx) < hw && Math.abs(q.y - hy) < hh * 0.7
    const random = seededRandom(options.seed ?? 1)
    const wanted = Math.ceil((total * 20) / (nap * nap))
    const left = allowed === undefined ? MAX_TUFTS : Math.max(80, Math.floor((allowed - faces - (options.face ? 2400 * fine * fine : 0)) / 3))
    const tufts = Math.min(count(options.tufts ?? Math.min(MAX_TUFTS, left), 'tufts', 0, MAX_TUFTS), wanted)
    // Fewer tufts than the coat needs grow wider, so a light model still looks covered.
    const spread = Math.min(2.4, Math.sqrt(wanted / Math.max(1, tufts)))
    const out: number[] = [],
      normals: number[] = [],
      uv: number[] = []
    for (let i = 0; i < tufts; i++) {
      const target = ((i + random()) / tufts) * total
      let lo = 0,
        hi = faces - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (reach[mid] < target) lo = mid + 1
        else hi = mid
      }
      let a = random(),
        b = random()
      if (a + b > 1) [a, b] = [1 - a, 1 - b]
      const root = new T.Vector3(),
        n = new T.Vector3(),
        c = new T.Vector3()
      for (const [j, w] of [1 - a - b, a, b].entries()) {
        root.addScaledVector(c.fromBufferAttribute(pos, lo * 3 + j), w)
        n.addScaledVector(c.fromBufferAttribute(norm, lo * 3 + j), w)
      }
      n.normalize()
      const jitter = [random(), random(), random(), random(), random(), random()]
      if (bald.some((s) => s.at.distanceToSquared(root) < s.r * s.r)) continue
      const area = areas.find(s => distanceSquared(root, s.at, s.size) < 1)
      const length = nap * (area ? area.nap : front(root) ? 0.45 : 1) * (0.75 + 0.5 * jitter[3])
      if (length < nap * 0.02) continue
      const flow = area?.flow ? point(area.flow).normalize() : new T.Vector3(n.x * 0.6, -1, 0.15 + n.z * 0.3)
      flow.add(new T.Vector3(jitter[0] - 0.5, jitter[1] - 0.5, jitter[2] - 0.5).multiplyScalar(0.5))
      flow.addScaledVector(n, -flow.dot(n))
      if (flow.lengthSq() < 1e-5) continue
      flow.normalize()
      const lift = front(root) ? 0.25 : 0.4
      const side = new T.Vector3().crossVectors(flow, n).multiplyScalar(Math.max(length * 0.17, nap * 0.1) * spread)
      const foot = root.clone().addScaledVector(n, -length * 0.1)
      const mid = root.clone().addScaledVector(flow, length * 0.45).addScaledVector(n, length * lift * 0.75)
      const tip = root.clone().addScaledVector(flow, length * (1 - lift * 0.5)).addScaledVector(n, length * lift)
      const ring = [
        foot.clone().addScaledVector(side, -0.7),
        foot.clone().addScaledVector(side, 0.7),
        mid.clone().add(side),
        mid.clone().sub(side),
        tip
      ]
      // Mixed roots along a marking's border keep it from reading as a drawn line.
      const x = shadeAt(root, 0.8 + jitter[5] * 0.5),
        v = tone(root.y) + 0.12 * (jitter[4] - 0.5)
      for (const t of [[0, 1, 2], [0, 2, 3], [3, 2, 4]]) {
        const facing = ring[t[1]].clone().sub(ring[t[0]]).cross(ring[t[2]].clone().sub(ring[t[0]])).dot(n)
        for (const e of facing > 0 ? t : [t[0], t[2], t[1]]) {
          out.push(...ring[e].toArray())
          // Skin normals make thousands of tufts shade as one soft surface.
          normals.push(n.x, n.y, n.z)
          uv.push(x, T.MathUtils.clamp(v + (e === 4 ? 0.22 : e > 1 ? 0.1 : -0.06), 0.01, 0.99))
        }
      }
    }
    if (out.length) {
      const fur = new T.BufferGeometry()
      fur.setAttribute('position', new T.Float32BufferAttribute(out, 3))
      fur.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
      fur.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      tools.mesh(skin, material, keepUVs(fur))
    }
    return Object.assign(skin, { eyes })
  }

  // Probe the unposed mesh in local space, ignoring previously attached parts.
  const probe = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  function hitSkin(skin: T.Mesh, origin: T.Vector3, direction: T.Vector3) {
    probe.geometry = skin.geometry
    return new T.Raycaster(origin, direction).intersectObject(probe, false)
  }

  function onSkin(skin: T.Mesh, inside: Point3, direction: Point3 = [0, 0, -1]) {
    const ray = point(direction).normalize()
    const [hit] = hitSkin(skin, point(inside), ray)
    if (!hit) throw Error('onSkin missed. Start inside the mesh in its local coordinates.')
    const frame = tools.group(skin, hit.point.toArray())
    const normal = hit.normal ?? hit.face!.normal
    if (normal.dot(ray) < 0) normal.negate()
    frame.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1), normal.normalize())
    return frame
  }

  function visage(skin: T.Mesh, head: Parameters<typeof sculptGeometry>[0][number], face: Face, bald: { at: T.Vector3; r: number }[], fine: number) {
    const [x, y, z, w, h, d] = head
    const center = new T.Vector3(x, y, z)
    const r = (w + h + d) / 3
    const size = bounded(face.size ?? 1, 'eye size', 0.4, 1.8)
    const spread = bounded(face.spread ?? 0.44, 'eye spread', 0.15, 1.1)
    const height = bounded(face.height ?? 0, 'eye height', -0.5, 0.5)
    function place(yaw: number, pitch: number, clear: number) {
      const dir = new T.Vector3(Math.sin(yaw) * Math.cos(pitch) * w, Math.sin(pitch) * h, -Math.cos(yaw) * Math.cos(pitch) * d).normalize()
      const hit = hitSkin(skin, center, dir).at(-1)
      const at = hit ? hit.point : center.clone().addScaledVector(dir, r)
      if (clear) bald.push({ at, r: clear })
      return tools.group(skin, at.toArray(), [0, -yaw, 0])
    }
    const dot = (p: T.Object3D, shade: Shade, at: Point3, radii: Point3, sides = 14) =>
      smooth(p, shade, new T.SphereGeometry(1, Math.max(6, Math.round(sides * fine)), Math.max(4, Math.ceil(sides * fine * 0.6))).scale(...radii), at)
    const dark = ['#5b3d66', '#2a1d2e']
    const eyes = [-1, 1].map((side) => {
      const e = r * 0.19 * size
      const eye = place(side * spread, height, e * 1.25)
      dot(eye, face.eye ?? dark, [0, 0, -e * 0.1], [e, e * 1.3, e * 0.42], 20)
      dot(eye, '#ffffff', [-e * 0.28, e * 0.5, -e * 0.42], [e * 0.34, e * 0.42, e * 0.13], 10)
      dot(eye, '#ffffff', [e * 0.34, -e * 0.5, -e * 0.42], [e * 0.17, e * 0.2, e * 0.1], 8)
      if (face.cheeks !== null)
        dot(place(side * (spread + 0.32), height - 0.32, r * 0.1), face.cheeks ?? '#ffa3a0', [0, 0, 0], [r * 0.13, r * 0.08, r * 0.04])
      return eye
    })
    dot(place(0, height - 0.16, r * 0.1), dark, [0, 0, -r * 0.02], [r * 0.07, r * 0.048, r * 0.045], 12)
    if (face.mouth !== false) {
      const mouth = place(0, height - 0.29, r * 0.16)
      for (const side of [-1, 1])
        smooth(mouth, dark, new T.TorusGeometry(r * 0.075, r * 0.017, fine < 1 ? 4 : 6, fine < 1 ? 6 : 12, Math.PI).rotateZ(Math.PI), [side * r * 0.073, 0, -r * 0.03])
    }
    return eyes
  }

  /** Repaints ground in one shade, with broad tone changes that never repeat like a tile. */
  function wash(mesh: T.Mesh, shade: Shade) {
    const p = mesh.geometry.getAttribute('position')
    const washed = smooth(new T.Group(), shade, mesh.geometry, undefined, undefined, (i) => {
      const x = p.getX(i),
        z = p.getZ(i)
      return 0.5 + 0.22 * Math.sin(x * 0.42 + Math.sin(z * 0.31) * 1.6) * Math.cos(z * 0.37) + 0.08 * Math.sin(x * 1.1 + z * 0.9)
    })
    mesh.geometry = washed.geometry
    mesh.material = washed.material
  }

  return { smooth, plush, onSkin, wash }
}
