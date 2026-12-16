import * as T from 'three'
import type { basics } from './craft'
import { bounded, count, lathe, seededRandom, type Point3 } from './model-geometry'

type Material = T.Material | T.ColorRepresentation
type Node = T.Object3D

function lengths(...values: number[]) {
  for (const value of values) bounded(value, 'length', 0.001, 200)
}

export function structure({ group, box, rod, mesh }: ReturnType<typeof basics>) {
  function casement(
    parent: Node,
    frame: Material,
    pane: Material,
    center: Point3,
    w: number,
    h: number,
    cols = 2,
    rows = 3
  ) {
    lengths(w, h)
    count(cols, 'columns', 1, 16)
    count(rows, 'rows', 1, 16)
    const g = group(parent, center)
    const t = Math.min(w / cols, h / rows) * 0.12
    box(g, pane, [0, 0, t * 0.4], [w, h, 0.42 * t], 0)
    for (let i = 0; i <= cols; i++) {
      const edge = i === 0 || i === cols
      box(g, frame, [w * (i / cols - 0.5), 0, 0], [edge ? 1.7 * t : t, h, 1.4 * t], 0.13 * t)
    }
    for (let i = 0; i <= rows; i++) {
      const edge = i === 0 || i === rows
      box(
        g,
        frame,
        [0, h * (i / rows - 0.5), 0],
        [w + (edge ? 2.5 * t : 0), edge ? 1.6 * t : t, edge ? 1.9 * t : t],
        0.12 * t
      )
    }
    box(g, frame, [0, -h * 0.5 - t, -t], [w + 4 * t, 1.2 * t, 4 * t], 0.18 * t)
    return g
  }

  function pendants(
    parent: Node, frame: Material, light: Material, mount: Point3, width: number,
    pairs = 2, drop = 0.8, style: 'globe' | 'shade' | 'lantern' = 'globe', aisle = 2
  ) {
    count(pairs, 'pairs', 1, 8)
    bounded(aisle, 'aisle', 0.5, 100)
    bounded(width, 'width', aisle + pairs * 0.4, 200)
    bounded(drop, 'drop', 0.25, 20)
    if (!['globe', 'shade', 'lantern'].includes(style)) throw Error('Use globe, shade or lantern.')
    const row = group(parent, mount)
    const pitch = (width - aisle) / (2 * pairs)
    const r = Math.min(0.24, pitch * 0.29, drop * 0.31)
    const sides = style === 'lantern' ? 8 : 16
    for (let i = 0; i < pairs; i++) {
      const x = aisle / 2 + pitch * (i + 0.5)
      const y = -drop + (i % 2) * 0.45 * r
      for (const sign of [-1, 1]) {
        const fixture = group(row, [sign * x, y, 0])
        rod(fixture, frame, [0, 2 * r, 0], [0, -y, 0], r * 0.05, r * 0.05, 8)
        rod(fixture, frame, [0, -y - r * 0.12, 0], [0, -y, 0], r * 0.32, r * 0.42, 12)
        rod(fixture, frame, [0, 1.83 * r, 0], [0, 2.16 * r, 0], r * 0.47, r * 0.25, sides)
        const body = style === 'lantern'
          ? [[0, 0], [0.63, 0], [0.85, 0.22], [0.85, 1.7], [0.63, 1.91], [0, 1.91]]
          : [[0, 0], [0.56, 0.16], [0.91, 0.6], [1, 1], [0.91, 1.4], [0.56, 1.84], [0, 2]]
        mesh(fixture, light, lathe(body.map(([a, b]) => [a * r, b * r]), sides))
        if (style === 'lantern') {
          for (const h of [0.1, 1.7]) rod(fixture, frame, [0, h * r, 0], [0, (h + 0.14) * r, 0], r * 0.88, r * 0.88, 8)
          for (let j = 0; j < 8; j++) {
            const a = j * Math.PI / 4, dx = 0.85 * r * Math.cos(a), dz = 0.85 * r * Math.sin(a)
            rod(fixture, frame, [dx, r * 0.2, dz], [dx, r * 1.75, dz], r * 0.04, r * 0.04, 6)
          }
        } else if (style === 'shade') {
          mesh(fixture, frame, lathe([[1.4, 0.84], [1.46, 0.84], [1.46, 0.96], [1.12, 1.08],
            [0.89, 1.7], [0.35, 2.06], [0.31, 1.98], [0.82, 1.63], [1.06, 1], [1.4, 0.84]]
            .map(([a, b]) => [a * r, b * r]), sides))
        }
      }
    }
    return row
  }

  function shelf(
    parent: Node, frame: Material, trim: Material, palette: Material[], base: Point3,
    width: number, height: number, depth: number, rows = 3, style: 'vessels' | 'books' | 'cases' = 'vessels', seed = 1
  ) {
    lengths(width, height, depth)
    count(rows, 'rows', 1, 8)
    count(palette.length, 'palette size', 1, 16)
    if (!['vessels', 'books', 'cases'].includes(style)) throw Error('Use vessels, books or cases.')
    const random = seededRandom(seed)
    const g = group(parent, base)
    const t = Math.min(width * 0.06, height / rows * 0.09, depth * 0.15)
    const step = (height - t) / rows
    const clear = step - t
    const inner = width - 2 * t
    const pitch = Math.min(depth * 0.85, clear * (style === 'books' ? 0.24 : style === 'cases' ? 1.2 : 0.56))
    const slots = Math.max(1, Math.min(16, Math.floor(inner / pitch)))
    const span = inner / slots
    for (const side of [-1, 1])
      box(g, frame, [side * (width - t) / 2, height / 2, 0], [t, height, depth], t / 8)
    for (let row = 0; row <= rows; row++) {
      box(g, frame, [0, row * step + t / 2, 0], [inner, t, depth], t / 8)
      if (row === rows) break
      const y = row * step + t
      for (let i = 0; i < slots; i++) {
        if (slots > 4 && (i + row * 2) % 7 === 4) continue
        const m = palette[Math.floor(random() * palette.length)]
        const w = Math.min(pitch, span) * (0.8 + 0.16 * random())
        const h = Math.min(clear, w * (style === 'books' ? 6 : style === 'cases' ? 1 : 2.8)) * (0.57 + random() * 0.36)
        const x = (i + 0.5 - slots / 2) * span
        const item = group(g, [x, y, (random() - 0.5) * depth * 0.08])
        if (style === 'vessels') {
          const r = w / 2
          const neck = r * (i % 3 === 0 ? 0.38 : 0.83)
          mesh(item, m, lathe([[0, 0], [r * 0.84, 0], [r, h * 0.09], [r, h * 0.66],
            [neck, h * 0.8], [neck, h * 0.9], [0, h * 0.9]], 12))
          mesh(item, trim, lathe([[0, h * 0.89], [neck * 1.1, h * 0.89], [neck * 1.1, h], [0, h]], 12))
        } else {
          const d = depth * 0.79
          box(item, m, [0, h / 2, 0], [w, h, d], 0)
          for (const level of style === 'books' ? [0.19, 0.78] : [0.6])
            box(item, trim, [0, h * level, -d / 2], [w * 0.75, h * (style === 'books' ? 0.045 : 0.2), t * 0.24], 0)
        }
      }
    }
    return g
  }

  function wallBay(parent: Node, wall: Material, trim: Material, pane: Material | null,
    base: Point3, width: number, height: number, bays = 1) {
    lengths(width, height)
    count(bays, 'bays', 1, 24)
    const g = group(parent, base)
    const span = width / bays
    const t = Math.min(span, height) * 0.045
    const sill = height * 0.38
    const top = height * 0.87
    const slab = (x: number, bottom: number, w: number, h: number) =>
      box(g, wall, [x, bottom + h / 2, 0], [w, h, t], 0)
    slab(0, 0, width, sill)
    slab(0, top, width, height - top)
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5) * span - width / 2
      const opening = span * 0.68
      const pier = (span - opening) / 2
      if (pane === null) slab(x, sill, span, top - sill)
      else {
        for (const side of [-1, 1]) slab(x + side * (opening + pier) / 2, sill, pier, top - sill)
        casement(g, trim, pane, [x, (sill + top) / 2, 0], opening, top - sill, 3, 2)
      }
      const panel = span - 2.2 * t
      for (const side of [-1, 1]) {
        box(g, trim, [x + side * panel / 2, sill / 2, -t / 2], [t / 4, sill * 0.58, t / 4], 0.04 * t)
        box(g, trim, [x, sill * (0.5 + side * 0.29), -t / 2], [panel + t / 4, t / 4, t / 4], 0.04 * t)
      }
    }
    for (let i = 0; i <= bays; i++) {
      const x = T.MathUtils.clamp(i * span - width / 2, (t - width) / 2, (width - t) / 2)
      box(g, trim, [x, height / 2, -t / 2], [t, height, t * 0.7], t * 0.06)
    }
    for (const y of [t * 0.55, sill - 0.6 * t, height - 0.55 * t])
      box(g, trim, [0, y, -0.75 * t], [width, t, t * 0.8], t * 0.08)
    return g
  }

  function rail(
    parent: Node,
    metal: Material,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    rise: number,
    height: number,
    n: number
  ) {
    const r = height * 0.035
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const x = T.MathUtils.lerp(x1, x2, u)
      const z = T.MathUtils.lerp(z1, z2, u)
      rod(parent, metal, [x, u * rise, z], [x, u * rise + height, z], i === 0 || i === n ? r : r * 0.53, undefined, 8)
    }
    for (const y of [height * 0.25, height]) rod(parent, metal, [x1, y, z1], [x2, rise + y, z2], r, r, 10)
  }

  function balcony(
    parent: Node,
    floor: Material,
    metal: Material,
    at: Point3,
    width: number,
    depth: number,
    height = 1
  ) {
    lengths(width, depth, height)
    const g = group(parent, at)
    const t = Math.min(depth / 5, height / 6)
    box(g, floor, [0, -t / 2, -depth / 2], [width + t, t, depth + t], t * 0.1)
    const bars = (length: number) => Math.min(48, Math.max(2, Math.ceil(length / (height * 0.24))))
    rail(g, metal, -width / 2, -depth, width / 2, -depth, 0, height, bars(width))
    for (const x of [-width / 2, width / 2]) {
      rail(g, metal, x, -depth, x, 0, 0, height, bars(depth))
      rod(g, floor, [x * 0.78, -depth * 0.65, 0], [x * 0.78, -t, -0.8 * depth], t * 0.52, t * 0.52, 6)
    }
    return g
  }

  function stairs(
    parent: Node,
    tread: Material,
    trim: Material,
    foot: Point3,
    width: number,
    rise: number,
    run: number,
    steps: number,
    rails = true
  ) {
    lengths(width, rise, run)
    count(steps, 'steps', 1, 80)
    const g = group(parent, foot)
    const h = rise / steps,
      d = run / steps
    for (let i = 0; i < steps; i++) {
      box(g, tread, [0, (i + 0.5) * h, (i + 0.5) * d], [width, h, d], 0)
      box(g, trim, [0, (i + 0.93) * h, (i + 0.45) * d], [width * 1.025, h * 0.14, d * 1.1], 0.03 * h)
    }
    for (const x of [-width * 0.46, width * 0.46]) {
      const length = Math.hypot(run, rise)
      box(g, trim, [x, rise * 0.5 - h * 0.38, run * 0.5], [width * 0.06, h * 0.85, length], 0, [
        -Math.atan2(rise, run),
        0,
        0
      ])
      if (rails) rail(g, trim, x, 0, x, run, rise, Math.min(width * 0.55, 1.1), Math.ceil(steps / 2))
    }
    return g
  }

  function gable(
    parent: Node,
    tiles: Material,
    trim: Material,
    base: Point3,
    width: number,
    rise: number,
    depth: number,
    courses = 8
  ) {
    lengths(width, rise, depth)
    count(courses, 'roof courses', 1, 40)
    const g = group(parent, base)
    const half = width * 0.5
    const length = Math.hypot(half, rise)
    const t = Math.min(0.09 * depth, 0.04 * length, 0.16)
    const triangle = new T.Shape()
    triangle.moveTo(-half, 0)
    triangle.lineTo(0, rise)
    triangle.lineTo(half, 0)
    triangle.closePath()
    const end = new T.ExtrudeGeometry(triangle, { depth: t, bevelEnabled: false })
    for (const z of [-depth / 2, depth / 2 - t]) mesh(g, trim, end, [0, 0, z])
    for (const side of [-1, 1]) {
      const slope = group(g, [0, rise, 0], [0, 0, -side * Math.atan2(rise, half)])
      box(slope, tiles, [(side * length) / 2, 0, 0], [length + t, t, depth + 3 * t], t * 0.08)
      for (let i = 1; i <= courses; i++) {
        box(slope, tiles, [(side * i * length) / courses, 0.56 * t, 0], [0.34 * t, 0.3 * t, depth + 3 * t], 0)
      }
      for (const z of [-1, 1])
        box(slope, trim, [(side * length) / 2, 0, z * (depth / 2 + 1.5 * t)], [length + t, 1.7 * t, t], t * 0.14)
    }
    rod(g, trim, [0, rise, -depth / 2 - 2 * t], [0, rise, depth / 2 + 2 * t], t, t, 12)
    return g
  }

  function masonry(
    parent: Node,
    stones: Material[],
    center: Point3,
    width: number,
    height: number,
    depth: number,
    cols: number,
    rows: number
  ) {
    lengths(width, height, depth)
    count(stones.length, 'finishes', 1, 16)
    count(cols, 'columns', 1, 32)
    count(rows, 'courses', 1, 32)
    const g = group(parent, center)
    const w = width / cols,
      h = height / rows,
      gap = Math.min(w, h, depth) * 0.045
    const shapes = new Map<number, T.BoxGeometry>()
    for (let y = 0; y < rows; y++) {
      const offset = cols > 1 && y % 2 ? 0.5 : 0
      for (let x = 0; x < cols + offset; x++) {
        const lo = Math.max(0, x - offset),
          hi = Math.min(cols, x + 1 - offset)
        const span = (hi - lo) * w - gap
        const shape = shapes.get(span) ?? new T.BoxGeometry(span, h - gap, depth)
        shapes.set(span, shape)
        mesh(g, stones[(x * 7 + y * 13 + x * y) % stones.length], shape, [
          ((lo + hi) * w) / 2 - width / 2,
          (y + 0.5) * h - height / 2,
          0
        ])
      }
    }
    return g
  }
  function portal(
    parent: Node,
    wall: Material,
    trim: Material,
    base: Point3,
    width: number,
    height: number,
    depth: number,
    opening: number,
    clearance: number,
    offset = 0
  ) {
    lengths(width, height, depth, opening, clearance)
    const rim = Math.min(opening * 0.065, clearance * 0.055, depth * 0.65)
    bounded(offset, 'offset', -(width - opening) / 2 + rim, (width - opening) / 2 - rim)
    bounded(clearance, 'clearance', rim, height - rim)
    const g = group(parent, base)
    for (const side of [-1, 1]) {
      const span = (width - opening) / 2 - side * offset
      const x = side * (width - span) * 0.5
      box(g, wall, [x, clearance / 2, 0], [span, clearance, depth], 0)
      box(g, trim, [x, rim, 0], [span, rim * 2, depth + rim * 0.58], rim * 0.08)
      const jamb = offset + (side * (opening + rim)) / 2
      box(g, trim, [jamb, clearance * 0.5, 0], [rim, clearance, depth + rim], rim * 0.08)
      for (const y of [rim * 0.82, clearance - rim * 0.72])
        box(g, trim, [jamb + side * 0.1 * rim, y, 0], [rim * 1.2, rim * 1.44, depth + rim * 1.26], rim * 0.04)
    }
    box(g, wall, [0, (height + clearance) / 2, 0], [width, height - clearance, depth], 0)
    box(g, trim, [offset, clearance + rim / 2, 0], [opening + 2 * rim, rim, depth + rim], rim * 0.07)
    box(g, trim, [0, height - rim * 0.54, 0], [width, rim * 1.08, depth + rim * 0.63], rim * 0.05)
    return g
  }
  return { casement, pendants, shelf, wallBay, balcony, stairs, gable, masonry, portal }
}
