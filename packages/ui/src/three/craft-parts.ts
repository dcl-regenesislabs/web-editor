import * as T from 'three'
import type { basics } from './craft'
import { bounded, count, type Point3 } from './model-geometry'
import { point } from './craft-surfaces'
import { bladeRails } from './craft-detail'

type Paint = T.Material | T.ColorRepresentation

export function parts({ group, rod, wire, ring, radial, mesh, turn }: ReturnType<typeof basics>) {
  function shaft(parent: T.Object3D, a: Point3, b: Point3, sections: [Paint, number, number, number?][]) {
    count(sections.length, 'shaft sections', 1, 48)
    const offset = point(b).sub(point(a))
    const length = bounded(offset.length(), 'shaft length', 1e-5, 1000)
    const total = sections.reduce((n, [, w]) => n + bounded(w, 'section weight', 1e-5, 1000), 0)
    const frame = group(parent, a)
    frame.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), offset.normalize())
    let y = 0
    for (const [m, weight, radius, end = radius] of sections) {
      const height = (length * weight) / total
      const bevel = Math.min(height * 0.18, radius * 0.08, end * 0.08)
      if (!(bevel > 0)) throw Error('Use positive shaft radii')
      turn(
        frame,
        m,
        [0, y, 0],
        [
          [0, 0],
          [radius - bevel, 0],
          [radius, bevel],
          [end, height - bevel],
          [end - bevel, height],
          [0, height]
        ]
      )
      y += height
    }
    return frame
  }
  function pipe(parent: T.Object3D, body: Paint, joint: Paint, points: Point3[], radius: number) {
    bounded(radius, 'pipe radius', 0.0001, 100)
    count(points.length, 'pipe points', 2, 64)
    const path = points.map(point)
    const g = group(parent)
    for (let i = 1; i < path.length; i++) {
      if (path[i].distanceTo(path[i - 1]) < 1e-5) throw Error('Use distinct pipe points')
    }
    wire(g, body, points, radius, 16)
    for (const end of [0, path.length - 1]) {
      const tip = path[end]
      const delta = path[end === 0 ? 1 : end - 1].clone().sub(tip)
      const length = Math.min(radius * 1.2, delta.length() * 0.35)
      const at = (d: number) =>
        tip
          .clone()
          .addScaledVector(delta.normalize(), d * length)
          .toArray()
      rod(g, joint, at(0), at(1), radius * 1.27)
      rod(g, body, at(0.18), at(0.7), radius * 1.5, radius * 1.5, 6)
    }
    return g
  }

  function wheel(
    parent: T.Object3D,
    rim: Paint,
    spoke: Paint,
    center: Point3,
    radius: number,
    spokes = 12,
    axis: 'x' | 'y' | 'z' = 'z'
  ) {
    bounded(radius, 'wheel radius', 0.001, 100)
    count(spokes, 'spokes', 3, 64)
    if (!['x', 'y', 'z'].includes(axis)) throw Error('Use wheel axis x, y or z')
    const pivot = group(parent, center)
    const g = group(
      pivot,
      [0, 0, 0],
      axis === 'x' ? [0, Math.PI / 2, 0] : axis === 'y' ? [-Math.PI / 2, 0, 0] : [0, 0, 0]
    )
    g.scale.setScalar(radius)
    ring(g, rim, [0, 0, 0], 0.91, 0.09, 'z')
    for (const sign of [-1, 1]) ring(g, spoke, [0, 0, sign * 0.05], 0.849, 0.019, 'z')
    rod(g, spoke, [0, 0, -0.12], [0, 0, 0.12], 0.15)
    rod(g, rim, [0, 0, -0.14], [0, 0, 0.14], 0.087, 0.087, 8)
    radial(g, spokes, 'z', (s, i) => {
      const side = i % 2 === 0 ? 1 : -1
      rod(s, spoke, [0.12, 0, side * 0.076], [0.854, 0, side * 0.049], 0.031, 0.015, 8)
    })
    return pivot
  }

  function frond(
    parent: T.Object3D,
    leaf: Paint,
    stem: Paint,
    from: Point3,
    to: Point3,
    spread: number,
    pairs = 10,
    arch = 0
  ) {
    count(pairs, 'leaf pairs', 2, 36)
    bounded(spread, 'spread', 0.001, 100)
    bounded(arch, 'arch', -100, 100)
    const a = point(from),
      axis = point(to).sub(a),
      len = axis.length()
    if (len < 1e-5) throw Error('A frond needs a distinct tip')
    const side = axis
      .clone()
      .cross(Math.abs(axis.y) > 0.95 * len ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0))
      .normalize()
    const up = side.clone().cross(axis).normalize()
    const sample = (u: number) =>
      a
        .clone()
        .addScaledVector(axis, u)
        .addScaledVector(up, 4 * u * (1 - u) * arch)
    const g = group(parent)
    wire(
      g,
      stem,
      Array.from({ length: 9 }, (_, i) => sample(i / 8).toArray()),
      Array.from({ length: 9 }, (_, i) => Math.max(0.00001, len * (0.013 - i * 0.00125)))
    )
    for (let i = 0; i < pairs; i++)
      for (const sign of [-1, 1]) {
        const t = 0.1 + ((i + (sign > 0 ? 0.3 : 0)) * 0.82) / pairs
        const reach = spread * Math.pow(Math.sin(t * Math.PI), 0.6)
        const end = sample(Math.min(1, t + 0.18))
          .addScaledVector(side, sign * reach)
          .addScaledVector(up, -reach * 0.16)
        const leaflet = bladeRails(
          sample(t).toArray(),
          end.toArray(),
          Math.min(reach * 0.48, (len / pairs) * 0.93),
          reach * 0.21,
          sign * 0.2,
          true
        )
        mesh(g, leaf, leaflet.geometry)
      }
    return g
  }

  function arch(
    parent: T.Object3D,
    stone: Paint,
    center: Point3,
    radius: number,
    width: number,
    depth: number,
    blocks = 13
  ) {
    count(blocks, 'arch blocks', 3, 48)
    bounded(radius, 'opening radius', 0.01, 100)
    bounded(width, 'masonry width', 0.001, 100)
    bounded(depth, 'masonry depth', 0.001, 100)
    const frame = group(parent, center)
    for (let i = 0; i < blocks; i++) {
      const key = i * 2 === blocks - 1
      const start = (Math.PI * (i + 0.013)) / blocks,
        end = (Math.PI * (i + 0.987)) / blocks
      const shape = new T.Shape()
      shape.absarc(0, 0, radius + width * (key ? 1.22 : 1), start, end, false)
      shape.absarc(0, 0, radius, end, start, true)
      shape.closePath()
      const d = depth * (key ? 1.12 : 1)
      mesh(frame, stone, new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 3 }), [
        0,
        0,
        -d / 2
      ])
    }
    return frame
  }
  return { shaft, pipe, wheel, frond, arch }
}
