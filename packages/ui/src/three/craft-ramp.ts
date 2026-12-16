import * as T from 'three'
import type { basics } from './craft'
import { bounded, count, type Point3 } from './model-geometry'

type Material = T.Material | T.ColorRepresentation

type Clearance = { foot: T.Box3; landing: T.Box3 }
export const rampOpenings = new WeakMap<T.Object3D, Clearance>()

function opening(y: number, z: number) {
  return new T.Box3(new T.Vector3(-0.4, y + 0.22, z - 0.85), new T.Vector3(0.4, y + 1.85, z + 0.85))
}

export function ramps({ box, group, mesh, rod }: ReturnType<typeof basics>) {
  function spiralRamp(
    parent: T.Object3D,
    deck: Material,
    trim: Material,
    center: Point3,
    radius: number,
    rise: number,
    width = 2,
    turns = 1,
    platform = false
  ) {
    const laps = count(Math.abs(turns), 'absolute turns', 1, 4)
    bounded(width, 'ramp width', 1.6, 5)
    bounded(radius, 'ramp radius', width / 2 + 2, 20)
    bounded(rise, 'rise with overhead clearance', laps * 3, 60)
    const inner = radius - width / 2,
      outer = radius + width / 2
    const steps = Math.max(48, Math.min(128, Math.ceil(radius * 10)))
    const delta = (2 * Math.PI) / steps
    const pad = Math.ceil(Math.asin(Math.min(0.65, 1.05 / inner)) / delta)
    const end = steps * laps
    const slope = rise / ((end - 2 * pad) * inner * Math.sin(delta))
    if (slope > 0.55) throw Error('Spiral too steep on the inside. Increase radius or turns, or reduce rise.')
    const frame = group(parent, center)
    rampOpenings.set(frame, { foot: opening(0, -outer), landing: opening(rise, -inner) })
    const sign = Math.sign(turns)
    const height = (i: number) => rise * T.MathUtils.clamp((i - pad) / (end - 2 * pad), 0, 1)
    const at = (i: number, r: number, lift = 0): Point3 => [
      sign * Math.sin((i % steps) * delta) * r,
      height(i) + lift,
      -Math.cos((i % steps) * delta) * r
    ]
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = []
    function quad(a: Point3, b: Point3, c: Point3, d: Point3, u: number, span: number, depth: number) {
      const k = positions.length / 3
      positions.push(...a, ...b, ...c, ...d)
      uvs.push(u, 0, u + span, 0, u + span, depth, u, depth)
      if (sign > 0) indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
      else indices.push(k, k + 2, k + 1, k, k + 3, k + 2)
    }
    // The lower landing opens out to the trail. The top opens in to a platform at the same azimuth.
    const bottom = -0.16
    for (let i = -pad; i < end + pad; i++) {
      const j = i + 1,
        step = delta * radius
      quad(at(i, inner), at(j, inner), at(j, outer), at(i, outer), i * step, step, width)
      quad(
        at(i, outer, bottom),
        at(j, outer, bottom),
        at(j, inner, bottom),
        at(i, inner, bottom),
        i * step,
        step,
        width
      )
      quad(at(i, outer), at(j, outer), at(j, outer, bottom), at(i, outer, bottom), i * step, step, -bottom)
      quad(at(i, inner, bottom), at(j, inner, bottom), at(j, inner), at(i, inner), i * step, step, -bottom)
    }
    for (const [i, r, s] of [
      [-pad, inner, outer],
      [end + pad, outer, inner]
    ]) {
      quad(at(i, r), at(i, s), at(i, s, bottom), at(i, r, bottom), 0, width, -bottom)
    }
    const surface = new T.BufferGeometry()
    surface.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    surface.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    surface.setIndex(indices)
    surface.computeVertexNormals()
    mesh(frame, deck, surface)
    const stride = Math.max(1, Math.floor(1.55 / (delta * outer)))
    for (const r of [inner + 0.06, outer - 0.06]) {
      const first = r < radius ? -pad : pad,
        last = r < radius ? end - pad : end + pad
      for (let i = first; ; i = Math.min(i + stride, last)) {
        const top = at(i, r, 1.02)
        rod(frame, trim, at(i, r, -0.11), top, 0.046, 0.036, 6)
        if (i === last) break
        const j = Math.min(i + stride, last)
        rod(frame, trim, top, at(j, r, 1.02), 0.05, 0.05, 6)
        rod(frame, trim, at(i, r, 0.42), at(j, r, 0.42), 0.022, 0.022, 5)
      }
    }
    for (const i of [-pad, end + pad]) {
      rod(frame, trim, at(i, inner, 1.02), at(i, outer, 1.02), 0.05, 0.05, 6)
      rod(frame, trim, at(i, inner, 0.42), at(i, outer, 0.42), 0.022, 0.022, 5)
    }
    if (platform) {
      const r = inner + 0.025
      mesh(frame, deck, new T.CylinderGeometry(r, r, 0.2, steps), [0, rise - 0.1, 0])
      const edge = (i: number, h: number): Point3 => [
        Math.sin(i * delta) * (inner - 0.12),
        rise + h,
        -Math.cos(i * delta) * (inner - 0.12)
      ]
      const spacing = Math.max(1, Math.floor(1.5 / (delta * inner)))
      for (let i = pad; ; i = Math.min(i + spacing, steps - pad)) {
        rod(frame, trim, edge(i, -0.1), edge(i, 1.02), 0.045, 0.04, 6)
        if (i === steps - pad) break
        const j = Math.min(i + spacing, steps - pad)
        for (const h of [0.42, 1.02]) rod(frame, trim, edge(i, h), edge(j, h), 0.04, 0.04, 6)
      }
    }
    return frame
  }

  function ramp(
    parent: T.Object3D,
    deck: Material,
    trim: Material,
    foot: Point3,
    width: number,
    rise: number,
    run: number,
    rails = true
  ) {
    bounded(width, 'ramp width', 1.6, 50)
    bounded(run, 'ramp run', 0.5, 100)
    bounded(rise, 'ramp rise', 0, run * 0.55)
    const frame = group(parent, foot)
    rampOpenings.set(frame, { foot: opening(0, -0.7), landing: opening(rise, run + 0.7) })
    const pitch = Math.atan2(rise, run)
    const length = Math.hypot(rise, run)
    box(
      frame,
      deck,
      [0, rise / 2 - 0.08 * Math.cos(pitch), run / 2 + 0.08 * Math.sin(pitch)],
      [width, 0.16, length],
      0,
      [-pitch, 0, 0]
    )
    if (rails)
      for (const x of [-width / 2 + 0.06, width / 2 - 0.06]) {
        const n = Math.ceil(length / 1.6)
        for (let i = 0; i <= n; i++) {
          const y = (rise * i) / n,
            z = (run * i) / n
          rod(frame, trim, [x, y - 0.08, z], [x, y + 1, z], 0.04, 0.04, 8)
        }
        for (const y of [0.42, 1]) rod(frame, trim, [x, y, 0], [x, y + rise, run], 0.04, 0.04, 8)
      }
    return frame
  }
  return { ramp, spiralRamp }
}
