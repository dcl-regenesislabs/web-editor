import * as T from 'three'
import type { basics } from './craft'
import { bounded, count, seededRandom, tube, type Point3 } from './model-geometry'
import { grassTuft } from './trail-plants'
import { point } from './craft-surfaces'
import { bladeRails } from './craft-detail'

type Material = T.Material | T.ColorRepresentation
type Node = T.Object3D

export function growth({ group, oval, mesh, wire, ring, box, rod, radial }: ReturnType<typeof basics>) {
  function chain(parent: Node, metal: Material, start: Point3, end: Point3, links = 12, sag = 0.12) {
    count(links, 'link count', 2, 160)
    bounded(sag, 'sag', 0, 50)
    const a = point(start),
      b = point(end)
    if (a.distanceTo(b) < 0.001) throw Error('Separate chain endpoints')
    const middle = a.clone().lerp(b, 0.5)
    const slope = b.clone().sub(a).normalize()
    const down = new T.Vector3(0, -1, 0).addScaledVector(slope, slope.y)
    middle.addScaledVector(down, sag * 2)
    const curve = new T.QuadraticBezierCurve3(a, middle, b)
    const pitch = curve.getLength() / links
    const shape = new T.TorusGeometry(0.5 * pitch, 0.105 * pitch, 8, 20)
    const g = group(parent)
    const axis = new T.Vector3(1, 0, 0)
    for (let i = 0; i < links; i++) {
      const t = (i + 0.5) / links
      const link = mesh(g, metal, shape, curve.getPointAt(t).toArray())
      link.scale.x = 1.44
      link.quaternion.setFromUnitVectors(axis, curve.getTangentAt(t))
      if (i % 2) link.rotateX(Math.PI / 2)
    }
    return g
  }

  function gear(
    parent: Node,
    metal: Material,
    inset: Material,
    center: Point3,
    radius: number,
    teeth = 18,
    axis: 'x' | 'y' | 'z' = 'z'
  ) {
    count(teeth, 'teeth', 6, 96)
    bounded(radius, 'gear radius', 0.001, 100)
    if (!['x', 'y', 'z'].includes(axis)) throw Error('Use gear axis x, y or z')
    const pivot = group(parent, center)
    const hub = group(
      pivot,
      [0, 0, 0],
      axis === 'x' ? [0, Math.PI / 2, 0] : axis === 'y' ? [-Math.PI / 2, 0, 0] : [0, 0, 0]
    )
    hub.scale.setScalar(radius)
    const pitch = (2 * Math.PI) / teeth,
      tooth = Math.min(0.16, pitch * 0.52)
    const outer = 1 - tooth
    const rim = new T.Shape()
    rim.absarc(0, 0, outer, 0, Math.PI * 2, false)
    const hole = new T.Path()
    hole.absarc(0, 0, outer - 0.135, 0, Math.PI * 2, true)
    rim.holes.push(hole)
    mesh(
      hub,
      metal,
      new T.ExtrudeGeometry(rim, { depth: 0.108, bevelEnabled: false, curveSegments: 36 }),
      [0, 0, -0.054]
    )
    ring(hub, inset, [0, 0, -0.054], outer - 0.08, 0.016, 'z')
    const toothShape = new T.BoxGeometry(pitch * outer * 0.46, tooth * 1.2, 0.108)
    radial(hub, teeth, 'z', (g) => mesh(g, metal, toothShape, [0, 1 - tooth * 0.6, 0]))
    radial(hub, 6, 'z', (g) => box(g, metal, [0, outer * 0.5, 0], [0.08, outer * 0.82, 0.085], 0.01))
    rod(hub, metal, [0, 0, -0.11], [0, 0, 0.11], 0.16)
    rod(hub, inset, [0, 0, -0.14], [0, 0, 0.14], 0.084, 0.084, 6)
    return pivot
  }

  function bough(
    parent: Node,
    bark: Material,
    leaves: Material,
    base: Point3,
    tip: Point3,
    radius: number,
    forks = 7,
    seed = 1
  ) {
    bounded(radius, 'branch radius', 0.001, 10)
    count(forks, 'forks', 1, 28)
    const a = point(base),
      b = point(tip)
    const height = a.distanceTo(b)
    if (height < 0.001) throw Error('Separate branch endpoints')
    const g = group(parent, base)
    g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
    const rng = seededRandom(seed)
    const trunk = new T.QuadraticBezierCurve3(
      new T.Vector3(),
      new T.Vector3(0.18 * height, 0.6 * height, 0),
      new T.Vector3(0, height, 0)
    )
    const points = trunk.getSpacedPoints(8)
    mesh(g, bark, tube({
      points: points.map((p) => p.toArray()),
      radii: points.map((_, i) => radius * (1 - 0.104 * i)),
      sides: 10, segments: 16
    }))
    for (let i = 0; i < forks; i++) {
      const t = 0.23 + (0.73 * i) / forks
      const branch = group(g, trunk.getPointAt(t).toArray(), [0, i * 2.4 + rng() * 0.32, 0])
      const reach = height * (0.45 - 0.29 * t) * (0.85 + 0.29 * rng())
      const elbow: Point3 = [0.57 * reach, 0.24 * reach, 0.04 * reach]
      const end: Point3 = [reach, 0.76 * reach, 0]
      mesh(branch, bark, tube({
        points: [[0, 0, 0], elbow, end], radii: [radius * 0.45, radius * 0.24, radius * 0.05],
        sides: 7, segments: 6
      }))
      for (let j = 0; j < 7; j++) {
        const k = j / 7
        const start = point(elbow).lerp(point(end), k)
        const length = reach * (0.39 - 0.14 * k)
        const stop = start.clone().add(new T.Vector3(length * 0.6, length * (0.35 + k), length * (j % 2 ? 1 : -1)))
        const leaf = bladeRails(start.toArray(), stop.toArray(), length * 0.38, length * 0.25, 0, true)
        mesh(branch, leaves, leaf.geometry)
      }
    }
    return g
  }

  function bloom(
    parent: Node,
    stem: Material,
    petal: Material,
    pollen: Material,
    at: Point3,
    height: number,
    radius: number,
    petals = 8
  ) {
    count(petals, 'petals', 3, 32)
    bounded(height, 'height', 0.001, 50)
    bounded(radius, 'radius', 0.001, 50)
    const g = group(parent, at)
    const bend = radius * 0.45
    wire(
      g,
      stem,
      [
        [0, 0, 0],
        [bend, 0.62 * height, 0],
        [0, height, 0]
      ],
      radius * 0.053,
      7
    )
    const head = group(g, [0, height, 0], [-0.42, 0, 0.12])
    radial(head, petals, 'y', (p) =>
      oval(
        p,
        petal,
        [0, 0.06 * radius, 0.55 * radius],
        [Math.min(0.45, 2.1 / petals) * radius, 0.085 * radius, 0.5 * radius],
        [-0.21, 0, 0]
      )
    )
    oval(head, pollen, [0, 0.1 * radius, 0], [0.34 * radius, 0.19 * radius, 0.34 * radius])
    return g
  }
  function grass(parent: Node, material: Material, base: Point3, radius: number, height: number, blades = 24, seed = 1) {
    return mesh(parent, material, grassTuft(radius, height, blades, seed), base)
  }
  return { chain, gear, bough, bloom, grass }
}
