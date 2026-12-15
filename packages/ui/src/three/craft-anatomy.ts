import type * as T from 'three'
import { bindLeg, type Stride } from './craft-gait'
import type { basics } from './craft'
import { bounded, type Point3 } from './model-geometry'
import type { Pattern } from './craft-detail'

type Color = T.ColorRepresentation
type P = T.Object3D
interface Hide {
  fur: Color
  nap?: number
  bib?: Color
  spots?: Color
  saddle?: Color
}
interface Frame extends Hide {
  span?: number
  bulk?: number
  neck?: number
  crouch?: number
}
interface Feet {
  stocking?: Color
  socks?: Color
  paw?: number
  stride?: number
}
interface Face {
  fur: Color
  chin?: Color
  blaze?: Color
  brows?: Color
  cheek?: Color
  mask?: Color
  iris?: Color
  nose?: Color
  ear?: 'drop' | 'point' | 'round' | 'tuft'
  earColor?: Color
  inside?: Color
  earSize?: number
  muzzle?: number
  width?: number
  ruff?: number
  whiskers?: boolean
  tongue?: boolean
  eyes?: number
}

function print(spots: Color | undefined, u: number, v: number) {
  if (spots == null) return
  const row = Math.floor(v * 10)
  const s = u * 18 + row * 0.46
  const h = Math.sin(Math.floor(s) * 82.1 + row * 311.7)
  return Math.hypot((s % 1) - 0.5 + 0.14 * h, ((v * 10) % 1) - 0.5 + 0.16 * Math.sin(h * 12)) < 0.2 + 0.086 * h
    ? spots
    : undefined
}

export function anatomy(root: T.Group, { group, coat, eye, oval, wire, mat, loft }: ReturnType<typeof basics>) {
  function trunk(parent: P, height: number, style: Frame) {
    const { fur, spots, bib, saddle } = style
    const h = bounded(height, 'height', 0.01, 100)
    const length = bounded(style.span ?? 1, 'span', 0.45, 4)
    const b = bounded(style.bulk ?? 1, 'bulk', 0.5, 1.8)
    const nap = bounded(style.nap ?? 0.065, 'nap', 0, 0.4)
    const front = -length / 2,
      rear = length / 2
    const dip = bounded(style.crouch ?? 0, 'crouch', 0, 0.38)
    const rise = bounded(style.neck ?? 0.16, 'neck', -0.15, 0.85)
    const shoulder = 0.73 - dip,
      hip = 0.72 - 0.56 * dip
    const g = group(parent)
    g.scale.setScalar(h)
    const head: Point3 = [0, (0.94 + rise - dip) * h, (front - 0.31 - dip * 0.42) * h]
    const tail: Point3 = [0, (hip + 0.084) * h, (rear + 0.155 * b) * h]
    const hide: Pattern = (u, v) => {
      const y = Math.cos(u * 2 * Math.PI)
      if (bib != null && (v < 0.128 - 0.07 * y || (y < -0.74 && v < 0.37))) return bib
      if (saddle != null && y > 0.32 - 0.45 * Math.sin(v * 3.2)) return saddle
      return print(spots, u, v) ?? fur
    }
    coat(
      g,
      fur,
      [
        [0, shoulder + 0.02, front - 0.258 * b, 0.045, 0.055 * b],
        [0, shoulder, front - 0.2 * b, 0.214, 0.162 * b],
        [0, shoulder, front, 0.296, 0.225 * b],
        [0, shoulder - 0.012, front + 0.25 * length, 0.282, 0.216 * b],
        [0, (shoulder + hip) * 0.5 + 0.02, front + 0.57 * length, 0.229, 0.163 * b],
        [0, hip + 0.014, rear - 0.16 * length, 0.223, 0.155 * b],
        [0, hip, rear, 0.26, 0.194 * b],
        [0, hip + 0.014, rear + 0.145 * b, 0.198, 0.146 * b],
        [0, hip + 0.025, rear + 0.214 * b, 0.045, 0.04 * b]
      ],
      nap,
      hide
    )
    const z = head[2] / h,
      y = head[1] / h
    coat(
      g,
      fur,
      [
        [0, y, z, 0.124 * b, 0.137 * b],
        [0, y - 0.046, z + 0.04, 0.19 * b, 0.172 * b],
        [0, shoulder + 0.12 + rise * 0.34, front - 0.147, 0.232 * b, 0.212 * b],
        [0, shoulder + 0.04, front - 0.072, 0.26 * b, 0.226 * b],
        [0, shoulder - 0.061, front, 0.192 * b, 0.178 * b]
      ],
      nap * 1.42,
      (u, v) => (bib != null && Math.cos(u * Math.PI * 2) < -0.72 + 0.29 * Math.sin(v * Math.PI) ? bib : fur)
    )
    return { head, tail, front, rear, shoulder, hip, b, fur, nap, h, g }
  }
  function gait(
    frame: ReturnType<typeof trunk>,
    opts: Feet & { distance?: number; lift?: number; stance?: number; lead?: number } = {}
  ) {
    const steps: Stride[] = []
    const distance = bounded(opts.distance ?? 0.34, 'distance', -0.8, 0.8)
    const lift = bounded(opts.lift ?? 0.11, 'lift', 0, 0.35)
    const stance = bounded(opts.stance ?? 0.57, 'stance', 0.2, 0.85)
    const lead = bounded(opts.lead ?? 0, 'lead', -0.5, 0.5)
    const feet = buildFeet(frame, { stride: 0, ...opts }, steps)
    return Object.assign(
      (phase: number, blend = 1) => {
        const strength = bounded(blend, 'blend', 0, 1)
        steps.forEach((step, i) =>
          step(
            phase + Math.PI * ([0, 1, 1, 0][i] + (i >= 2 ? lead * 2 : 0)),
            distance * strength,
            lift * strength,
            stance
          )
        )
      },
      { feet }
    )
  }
  function paws(frame: ReturnType<typeof trunk>, opts: Feet = {}) {
    return buildFeet(frame, opts)
  }
  function buildFeet(frame: ReturnType<typeof trunk>, opts: Feet, steps?: Stride[]) {
    const { front, rear, shoulder, hip, b, fur, nap, g } = frame
    const radius = bounded(opts.paw ?? 1, 'paw', 0.5, 1.8) * Math.sqrt(b)
    const stride = bounded(opts.stride ?? 0.072, 'stride', -0.32, 0.32)
    const color: Pattern = (_, v) =>
      v > 0.89 && opts.socks != null ? opts.socks : v > 0.525 && opts.stocking != null ? opts.stocking : fur
    const pawColor = opts.socks ?? opts.stocking ?? fur
    const ends = []
    for (const hind of [false, true])
      for (const sign of [-1, 1]) {
        const z = hind ? rear : front,
          top = hind ? hip : shoulder
        const x = sign * (hind ? 0.148 : 0.153) * b
        const offset = (hind ? 1 : -1) * sign * stride
        const foot = z + offset + (hind ? 0.12 : -0.04)
        const j = hind ? -0.102 : 0.056
        const k = hind ? 0.18 : -0.018
        const r = radius
        const leg = group(g, [x, 0, 0])
        const hide = coat(
          leg,
          fur,
          [
            [-x * 0.25, top + 0.17, z + 0.03, 0.077 * b],
            [-x * 0.13, top + 0.04, z, 0.129 * b, hind ? 0.185 : 0.135],
            [0, top - 0.11, z + j * 0.44, 0.121 * b, hind ? 0.158 : 0.106],
            [x * 0.07, top * 0.59, z + j + offset * 0.29, 0.079 * r, hind ? 0.104 : 0.078],
            [x * 0.06, top * 0.43, z + k * 0.64 + offset * 0.66, 0.057 * r, hind ? 0.069 : 0.058],
            [0, top * 0.32, z + k + offset, 0.054 * r, 0.052 * r],
            [0, top * 0.21, foot + 0.016, 0.043 * r],
            [0, 0.076 * r, foot, 0.053 * r],
            [0, 0.049 * r, foot - 0.011, 0.043 * r]
          ],
          nap * 0.45,
          color
        )
        const pad = group(leg, [0, 0, foot], [0, -sign * 0.12, 0])
        pad.scale.setScalar(r)
        oval(pad, pawColor, [0, 0.047, -0.023], [0.066, 0.0465, 0.081])
        for (const i of [-1, 0, 1])
          oval(pad, pawColor, [i * 0.039, 0.029, -0.083 + 0.012 * Math.abs(i)], [0.03, 0.029, 0.043])
        if (steps) steps.push(bindLeg(root, leg, hide, pad, top, z, foot, hind, r))
        ends.push(pad)
      }
    return ends
  }
  function portrait(parent: P, center: Point3, radius: number, style: Face) {
    const {
      fur,
      blaze,
      brows,
      mask,
      chin,
      cheek,
      ear = 'point',
      earColor = fur,
      inside = '#bf8379',
      nose = '#211e24'
    } = style
    const g = group(parent, center)
    g.scale.setScalar(bounded(radius, 'head radius', 0.001, 100))
    const snout = bounded(style.muzzle ?? 0.75, 'muzzle', 0.08, 1.55)
    const w = bounded(style.width ?? 0.46, 'width', 0.21, 0.76) * Math.min(1, 0.54 + snout * 0.65)
    const ruff = bounded(style.ruff ?? 0.2, 'ruff', 0, 0.8)
    const pupils = bounded(style.eyes ?? 1, 'eyes', 0.5, 1.7)
    const size = bounded(style.earSize ?? 1, 'earSize', 0.4, 2)
    const tip = -0.77 - snout
    coat(
      g,
      fur,
      [
        [0, -0.03, -0.94, 0.22, 0.31],
        [0, 0.015, -0.823, 0.445, 0.602],
        [0, 0.025, -0.645, 0.66, 0.803],
        [0, 0, -0.39, 0.805, 0.938],
        [0, -0.022, -0.045, 0.885, 1],
        [0, 0.006, 0.34, 0.822, 0.91],
        [0, 0.02, 0.647, 0.625, 0.72],
        [0, 0.04, 0.84, 0.281, 0.34],
        [0, 0.06, 0.875, 0.05, 0.06]
      ],
      0.079,
      (u, v) => {
        const a = Math.min(u, 1 - u)
        if (blaze != null && a < 0.034 + 0.044 * Math.max(0, 1 - v * 6) && v < 0.46 + 0.035 * Math.cos(a * 84))
          return blaze
        if (brows != null && Math.hypot((a - 0.137) / 0.052, (v - 0.126) / 0.063) < 1) return brows
        if (mask != null && Math.abs(a - 0.218) < 0.046 + 0.051 * Math.cos(v * 13) && v < 0.34) return mask
        if (cheek != null && Math.hypot((a - 0.328) / 0.073, (v - 0.174) / 0.17) < 1) return cheek
        return a > 0.358 + 0.058 * Math.sin(v * 6) && chin != null ? chin : fur
      }
    )
    const dark = mat('#23191c', 'matte')
    const mouth = chin ?? fur
    coat(
      g,
      fur,
      [
        [0, -0.191, tip, 0.119, w * 0.45],
        [0, -0.219, tip + 0.066, 0.216, w * 0.826],
        [0, -0.236, tip + 0.19 * snout + 0.06, 0.241, w],
        [0, -0.163, -0.777, 0.303, w * 1.1],
        [0, -0.113, -0.546, 0.376, w * 1.19]
      ],
      0.027,
      (u, v) =>
        blaze != null && Math.min(u, 1 - u) < 0.08 + (0.48 - v) * 0.29
          ? blaze
          : chin != null && v < 0.71 - 0.21 * Math.cos(6.283 * u)
            ? chin
            : fur
    )
    const open = style.tongue ? 0.14 : 0
    oval(
      g,
      dark,
      [0, -0.416 - open * 0.43, tip + 0.218 + snout * 0.24],
      [w * 0.94, 0.086 + open * 0.5, 0.173 + snout * 0.32]
    )
    oval(g, mouth, [0, -0.466 - open * 0.78, tip + 0.265 + snout * 0.24], [w * 0.874, 0.132, 0.199 + snout * 0.33])
    if (style.tongue) oval(g, '#df7d82', [0, -0.565, tip + 0.132], [w * 0.43, 0.083, 0.251], [-0.49, 0, 0])
    loft(
      g,
      mat(nose),
      [
        [0, -0.254, tip - 0.012, 0.022, 0.046],
        [0, -0.191, tip - 0.037, 0.105, w * 0.42],
        [0, -0.066, tip - 0.032, 0.124, w * 0.589],
        [0, -0.012, tip, 0.077, w * 0.491],
        [0, 0.014, tip + 0.02, 0.03, w * 0.246]
      ],
      16
    )
    wire(
      g,
      dark,
      [
        [0, -0.185, tip - 0.034],
        [0, -0.343, tip + 0.019],
        [0, -0.414, tip + 0.098]
      ],
      0.013
    )
    const ears = []
    // The scene export reverses U. The front of an upright section ends up at .75.
    const lining: Pattern = (u, v) =>
      Math.abs(u - 0.75) < 0.166 * Math.sin(Math.PI * (v - 0.14) * 1.28) && v > 0.14 ? inside : earColor
    for (const s of [-1, 1]) {
      oval(g, dark, [s * w * 0.307, -0.116, tip - 0.141], [w * 0.127, 0.041, 0.027], [0, -s * 0.32, s * 0.32])
      const e = eye(g, [s * 0.488, 0.094, -0.775], 0.158 * pupils, style.iris, [0, -s * 0.36, 0])
      e.scale.y = 0.91
      wire(
        e,
        dark,
        [
          [-0.159, 0.011, -0.026],
          [0, 0.152, -0.033],
          [0.159, 0.011, -0.026]
        ].map(([x, y, z]): Point3 => [x * pupils, y * pupils, z * pupils]),
        [0.01, 0.023, 0.01],
        6
      )
      if (ruff)
        coat(
          g,
          cheek ?? fur,
          [
            [s * 0.633, -0.143, -0.402, 0.185],
            [s * 0.804, -0.235, -0.238, 0.316],
            [s * (0.884 + ruff * 0.31), -0.368, -0.097, 0.217],
            [s * (0.957 + ruff * 0.5), -0.413 - ruff * 0.45, 0.116, 0.023]
          ],
          ruff * 0.47
        )
      if (style.whiskers)
        for (let i = 0; i < 4; i++)
          wire(
            g,
            '#fff2da',
            [
              [s * w * 0.8, -0.239 + 0.038 * i, tip + 0.16],
              [s * (w + 0.294), -0.24 + 0.07 * i, tip + 0.069],
              [s * (1.16 + 0.078 * i), -0.497 + 0.125 * i, tip + 0.24 + 0.13 * i]
            ],
            [0.009, 0.006, 0.0015],
            5
          )
      const base = group(g, [s * 0.68, 0.513, -0.028])
      base.scale.setScalar(size)
      ears.push(base)
      if (ear === 'drop')
        coat(
          base,
          earColor,
          [
            [0, 0, 0, 0.148, 0.24],
            [s * 0.22, -0.017, -0.042, 0.242, 0.342],
            [s * 0.344, -0.244, -0.12, 0.216, 0.391],
            [s * 0.399, -0.644, -0.173, 0.184, 0.367],
            [s * 0.388, -0.981, -0.189, 0.133, 0.253],
            [s * 0.355, -1.133, -0.21, 0.041, 0.068]
          ],
          0.132
        )
      else {
        const round = ear === 'round'
        const top = round ? 0.708 : 1.066
        base.rotation.z = -s * (round ? 0.42 : 0.257)
        coat(
          base,
          earColor,
          [
            [0, -0.17, 0, 0.378, 0.241],
            [0, 0.093, 0, 0.395, 0.227],
            [0, top * 0.61, 0.024, round ? 0.346 : 0.217, 0.154],
            [0, top * 0.907, 0.065, round ? 0.199 : 0.083, 0.081],
            [0, top, 0.088, 0.022, 0.021]
          ],
          0.091,
          lining
        )
        if (ear === 'tuft')
          for (let i = -2; i <= 2; i++)
            wire(
              base,
              earColor,
              [
                [i * 0.031, 0.849, 0.066],
                [i * 0.042, 1.104, 0.103],
                [i * 0.055, 1.477 - 0.112 * Math.abs(i), 0.207]
              ],
              [0.032, 0.021, 0.002],
              5
            )
      }
    }
    return Object.assign(g, { ears })
  }
  return { trunk, paws, gait, portrait }
}
