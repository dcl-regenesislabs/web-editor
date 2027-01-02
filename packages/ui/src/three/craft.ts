import * as T from 'three'
import { bevelBox } from './bevel-box'
import { takeGrainMapping } from './library-glb'
import { count, lathe, resolution, tube, type Point3 } from './model-geometry'
import { canopy, gridSurface, point, sheet, shell, type Section } from './craft-surfaces'
import { computeSurfaceTangents } from './surface-tangents'
import { mergeStatic } from './build-passes'
import { bladeRails, brushed, pile, type Pattern } from './craft-detail'
import { sculptGeometry } from './craft-sculpt'
import { fitFinishMaps, paint, venation, furRelief, relief, type ReliefCache } from './craft-paint'
import { motion } from './craft-motion'
import { packHides, registerHide } from './craft-atlas'
import { ramps } from './craft-ramp'
import { structure } from './craft-structure'
import { growth } from './craft-growth'
import { parts } from './craft-parts'
import { figure } from './craft-figure'
import { soft } from './craft-soft'
import { anatomy } from './craft-anatomy'
import { finishes, tiledFinish, tileSize, tileTube, wrapFinish, type Scan } from './craft-material'
import { modelLimits, type ModelDetail } from './protocol'

type Paint = T.Material | T.ColorRepresentation
type Node = T.Object3D
const zero: Point3 = [0, 0, 0]

const crafted = new WeakSet<T.Group>()
export function isCrafted(root: T.Group) {
  return crafted.has(root)
}

export function craft(root: T.Group, clips: unknown[], detail?: ModelDetail, scan?: Scan) {
  const tools = basics(root, clips, detail, false, finishes(detail === 'compact', scan))
  function smallParts() {
    const { oval, rod, wire, ring, turn, loft } = basics(root, clips, detail, true, tools.mat)
    return { oval, rod, wire, ring, turn, loft }
  }
  return { ...tools, smallParts, ...parts(tools), ...structure(tools), ...ramps(tools), ...growth(tools), ...anatomy(root, tools), ...figure(tools), ...soft(tools) }
}

export function basics(root: T.Group, clips: unknown[], detail?: ModelDetail, trimOnly = false, mat = finishes()) {
  crafted.add(root)
  const small = trimOnly || detail === 'compact' || detail === 'repeat'
  function roundSides(radius: number, full: number) {
    if (trimOnly || detail === 'compact') return 8
    if (detail === 'repeat') return radius >= 0.15 ? 16 : 8
    return full
  }
  function add<N extends Node>(p: Node, node: N, at: Point3, rot: Point3 = zero) {
    node.position.copy(point(at))
    node.rotation.set(...point(rot).toArray())
    p.add(node)
    return node
  }
  function offsetTile(geo: T.BufferGeometry, [x, y, z]: Point3) {
    const u = (x * 1.71 + y * 2.39 + z * 3.17) % 1, v = (x * 3.73 - y * 1.97 + z * 2.61) % 1
    const uv = geo.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + u, uv.getY(i) + v)
  }
  function mesh(p: Node, m: Paint, geo: T.BufferGeometry, at: Point3 = zero, rot: Point3 = zero) {
    if (takeGrainMapping(geo) && m instanceof T.Material && tiledFinish(m) === 'wood') offsetTile(geo, at)
    const material = m instanceof T.Material ? m : mat(m)
    return add(p, new T.Mesh(tileTube(geo, material), material), at, rot)
  }
  const group = (p: Node, at: Point3 = zero, rot: Point3 = zero) => add(p, new T.Group(), at, rot)
  function box(p: Node, m: Paint, at: Point3, size: Point3, bevel = 0.016, rot: Point3 = zero) {
    const [w, h, d] = size
    const finish = m instanceof T.Material ? tiledFinish(m) : undefined
    const trim = detail === 'compact' && bevel > 0 && bevel <= 0.02
    const geo = bevelBox(w, h, d, trim ? 0 : bevel, finish)
    if (finish === 'wood' || finish === 'stone') offsetTile(geo, at)
    return mesh(p, m, geo, at, rot)
  }
  function matteTrim(m: Paint) {
    return detail !== 'high' && m instanceof T.MeshStandardMaterial && m.roughness >= 0.4
  }
  function oval(p: Node, m: Paint, at: Point3, radii: number | Point3, rot: Point3 = zero) {
    const r = typeof radii === 'number' ? new T.Vector3().setScalar(radii) : point(radii)
    const radius = Math.max(r.x, r.y, r.z)
    const n = roundSides(radius, radius < 0.07 ? 8 : radius < 0.15 && matteTrim(m) ? 12 : 20)
    // Animation tracks replace node scale, so keep the authored radii in the mesh.
    return mesh(p, m, new T.SphereGeometry(1, n, n * 0.5).scale(r.x, r.y, r.z), at, rot)
  }
  function eye(parent: Node, at: Point3, radius: number, iris: T.ColorRepresentation = '#ad6c28', rot: Point3 = zero) {
    const frame = group(parent, at, rot)
    const r = radius
    oval(frame, mat('#231917', 'enamel'), zero, [r, r * 1.1, r * 0.85])
    oval(frame, mat(iris, 'pearl'), [0, 0, -r * 0.52], [r * 0.8, r * 0.85, r * 0.44])
    oval(frame, mat('#100d0b', 'enamel'), [0, 0, -r * 0.82], [r * 0.52, r * 0.65, r * 0.23])
    oval(frame, mat('#fff9eb', 'glow'), [-r * 0.28, r * 0.33, -r * 0.99], r * 0.19)
    return frame
  }
  function stitch(parent: Node, m: Paint, path: Point3[], spacing = 0.014, radius = 0.0015) {
    const curve = new T.CatmullRomCurve3(path.map(point))
    const n = count(Math.ceil(curve.getLength() / spacing), 'stitches', 1, 512)
    const frame = group(parent)
    for (let i = 0; i < n; i++)
      rod(frame, m, curve.getPointAt(i / n).toArray(), curve.getPointAt((i + 0.7) / n).toArray(), radius, radius, 5)
    return frame
  }
  function rod(p: Node, m: Paint, start: Point3, end: Point3, r: number, tip = r, sides?: number) {
    const radius = Math.max(r, tip)
    sides ??= roundSides(radius, radius < 0.07 && matteTrim(m) ? 8 : 20)
    const a = point(start),
      b = point(end)
    if (a.distanceTo(b) < 1e-7) throw Error('A rod must have length')
    const part = mesh(
      p,
      m,
      new T.CylinderGeometry(tip, r, a.distanceTo(b), resolution(sides, 'sides', 3, 96)),
      a.clone().lerp(b, 0.5).toArray()
    )
    wrapFinish(part.geometry, part.material, Math.PI * (tip + r))
    part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
    return part
  }
  function wire(p: Node, m: Paint, points: Point3[], radius: number | number[], sides = small ? 5 : 8) {
    return mesh(
      p,
      m,
      tube(
        {
          points,
          radii: Array.isArray(radius) ? radius : [radius],
          segments: Math.min(72, small ? (points.length - 1) * 2 : points.length * 4),
          sides
        },
        detail !== 'high'
      )
    )
  }
  function ring(p: Node, m: Paint, at: Point3, r: number, thick: number, axis: 'x' | 'y' | 'z' = 'y') {
    const segments = small || (r + thick < 0.2 && matteTrim(m)) ? 16 : 40
    const part = mesh(
      p,
      m,
      new T.TorusGeometry(r, thick, small ? 6 : 8, segments),
      at,
      axis === 'y' ? [Math.PI / 2, 0, 0] : axis === 'x' ? [0, Math.PI / 2, 0] : zero
    )
    wrapFinish(part.geometry, part.material, 2 * Math.PI * thick)
    return part
  }
  function turn(p: Node, m: Paint, at: Point3, profile: [number, number][], rot: Point3 = zero) {
    const part = mesh(p, m, lathe(profile, small ? 12 : 36), at, rot)
    wrapFinish(part.geometry, part.material, 2 * Math.PI * Math.max(...profile.map(([r]) => r)))
    return part
  }
  function sculpt(p: Node, m: Paint, ...args: Parameters<typeof sculptGeometry>) {
    return mesh(p, m, sculptGeometry(...args))
  }
  function loft(p: Node, m: Paint, sections: Section[], sides = small ? 12 : 24, profile = 2) {
    sides = resolution(sides, 'sides', 4, 80)
    const steps = small ? 2 : 4
    const geometry = shell(sections, sides, steps, profile)
    const surface = gridSurface(geometry, (sections.length - 1) * steps, sides)
    return Object.assign(mesh(p, m, geometry), { surface })
  }
  function patch(p: Node, m: Paint, sample: (u: number, v: number) => Point3, cols = 32, rows = 16, side: 'both' | 'front' = 'both') {
    if (side !== 'both' && side !== 'front') throw Error("Use 'both' or 'front' for the patch side")
    const both = side === 'both' && !(m instanceof T.Material && m.side === T.DoubleSide)
    const geometry = sheet(rows, cols, (u, v) => point(sample(u, v)), tileSize(m), both)
    if (side === 'front' && m instanceof T.Material && m.side !== T.FrontSide) {
      m = m.clone()
      m.side = T.FrontSide
    }
    return Object.assign(mesh(p, m, geometry), { surface: gridSurface(geometry, rows, cols) })
  }
  function panel(
    p: Node,
    m: Paint,
    left: Point3[],
    mid: Point3[],
    right: Point3[],
    trim?: Paint,
    ribs = 3,
    radius = 0.009
  ) {
    const { geometry, sample } = canopy(left, mid, right, tileSize(m))
    const part = mesh(p, m, geometry)
    if (trim !== undefined) {
      count(ribs, 'ribs', 0, 16)
      for (let i = 0; i <= ribs + 1; i++) {
        const width = i === 0 || i === ribs + 1 ? radius : radius * 0.6
        const pts = Array.from({ length: 9 }, (_, j) => sample(i / (ribs + 1), j / 8).toArray())
        wire(
          part,
          trim,
          pts,
          pts.map((_, j) => width * (1 - (0.6 * j) / 8)),
          5
        )
      }
    }
    return part
  }
  function radial(p: Node, n: number, axis: 'x' | 'y' | 'z', fn: (spoke: T.Group, index: number) => void) {
    count(n, 'copies', 1, 128)
    for (let i = 0; i < n; i++) {
      const g = group(p)
      g.rotation[axis] = (i * Math.PI * 2) / n
      fn(g, i)
    }
  }
  const leaves = new Map<string, T.MeshStandardMaterial>()
  const veins: ReliefCache = new Map()
  let fibers: ReturnType<typeof furRelief> | undefined
  const coats = new Map<string | Pattern, T.Material>()
  function coat(
    p: Node,
    paint: T.ColorRepresentation | T.ColorRepresentation[],
    sections: Section[],
    length = 0.015,
    pattern?: Pattern
  ) {
    const colors = Array.isArray(paint) ? paint : [paint]
    const key = pattern ?? JSON.stringify(colors)
    const geometry = pile(sections, length)
    let material = coats.get(key)
    if (!material) {
      fibers ??= furRelief()
      material = registerHide(Object.assign(brushed(colors, pattern), fibers))
      coats.set(key, material)
    }
    return mesh(p, material, geometry)
  }
  function blade(
    p: Node,
    m: Paint,
    a: Point3,
    b: Point3,
    width: number,
    arch = 0,
    vein?: Paint | null,
    ribs = 5,
    roll = 0
  ) {
    const base = m instanceof T.Material ? m : mat(m)
    const bakeVeins = vein != null && ribs !== 0 && base instanceof T.MeshStandardMaterial
    const bakeMidrib = bakeVeins && detail !== 'high' && !(vein instanceof T.Material)
    const { geometry, sample } = bladeRails(a, b, width, arch, roll, detail === 'high' || (vein != null && !bakeMidrib))
    let finish = base
    if (bakeVeins) {
      count(ribs, 'ribs', 0, 16)
      const color =
        vein instanceof T.MeshStandardMaterial
          ? vein.color
          : vein instanceof T.Material
            ? new T.Color(0xffffff)
            : new T.Color(vein)
      const key = [base.uuid, color.getHexString(), ribs, bakeMidrib].join('/')
      const known = leaves.get(key) ?? venation(base, color, ribs, bakeMidrib, veins)
      leaves.set(key, known)
      finish = known
      if (bakeMidrib) return mesh(p, finish, geometry)
    }
    const leaf = mesh(p, finish, geometry)
    if (vein != null) {
      count(ribs, 'ribs', 0, 16)
      const pts = Array.from({ length: 6 }, (_, i) => sample(0.5, i / 5).toArray())
      const radii = pts.map((_, i) => Math.max(0.00001, width * 0.009 * (1 - i * 0.16)))
      wire(leaf, vein, pts, radii, 5)
    }
    return leaf
  }
  function band(
    p: Node,
    m: Paint,
    at: Point3,
    radius: number,
    n: number,
    size: Point3,
    axis: 'x' | 'y' | 'z' = 'z',
    major = 0
  ) {
    const g = group(p, at)
    count(major, 'major interval', 0, 128)
    if (!Number.isFinite(radius) || radius <= 0 || !['x', 'y', 'z'].includes(axis))
      throw Error('Use a positive band radius and x, y or z')
    const [width, length, depth] = point(size).toArray()
    if (Math.min(width, length, depth) <= 0) throw Error('Use positive dimensions')
    for (let i = 0; i < count(n, 'copies', 1, 128); i++) {
      const angle = (2 * Math.PI * i) / n
      const f = major && i % major === 0 ? 1.7 : 1
      const r = radius - length * (f - 1) * 0.5
      const x = Math.sin(angle) * r,
        y = Math.cos(angle) * r
      const pos: Point3 = axis === 'y' ? [x, 0, y] : axis === 'x' ? [0, y, x] : [x, y, 0]
      const tile = box(g, m, pos, [width * f, length * f, depth], Math.min(width, depth) * 0.16)
      if (axis === 'y') tile.rotation.set(Math.PI / 2, angle, 0, 'YXZ')
      else if (axis === 'x') tile.rotation.set(angle, Math.PI / 2, 0)
      else tile.rotation.z = -angle
    }
    return g
  }
  return {
    mat,
    relief,
    mesh,
    group,
    box,
    oval,
    eye,
    stitch,
    rod,
    wire,
    ring,
    turn,
    loft,
    patch,
    sculpt,
    paint,
    panel,
    radial,
    coat,
    blade,
    band,
    ...motion(root, clips)
  }
}

export function prepareCraft(root: T.Group, clips: T.AnimationClip[], detail?: ModelDetail): T.Object3D {
  if (!isCrafted(root)) return root
  packHides(root)
  const pivots = new Set<T.Group>()
  for (const clip of clips)
    for (const track of clip.tracks) {
      const key = T.PropertyBinding.parseTrackName(track.name).nodeName
      const pivot = root.getObjectByName(key)
      if (pivot instanceof T.Group && pivot !== root) pivots.add(pivot)
    }
  // Bake repeated rigid parts in their moving parent's space, keeping nested pivots independent.
  for (const pivot of pivots) {
    const nested = clips.map(
      (clip) =>
        new T.AnimationClip(
          clip.name,
          clip.duration,
          clip.tracks.filter((t) => {
            const key = T.PropertyBinding.parseTrackName(t.name).nodeName
            return key !== pivot.name && key !== pivot.uuid
          })
        )
    )
    mergeStatic(pivot, nested, 3)
  }
  const materials = new Set<T.Material>()
  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (Array.isArray(node.material)) {
      for (const m of node.material) materials.add(m)
      return
    }
    materials.add(node.material)
    if (!node.material.normalMap) return
    const geo: T.BufferGeometry = node.geometry
    if (geo.hasAttribute('tangent') || !geo.hasAttribute('uv') || !geo.hasAttribute('normal')) return
    computeSurfaceTangents(geo)
  })
  if (detail !== 'high') fitFinishMaps(materials, modelLimits(detail).textures)
  const skins = root.children.filter((n) => n instanceof T.SkinnedMesh)
  if (
    !skins.length ||
    !root.matrix.equals(new T.Matrix4()) ||
    clips.some((clip) =>
      clip.tracks.some((t) => {
        const name = T.PropertyBinding.parseTrackName(t.name).nodeName
        return name === root.name || name === root.uuid
      })
    )
  )
    return root
  // glTF skinned nodes ignore parent transforms. Put them at scene level beside the animated rig.
  const scene = new T.Scene()
  scene.add(root, ...skins)
  return scene
}
