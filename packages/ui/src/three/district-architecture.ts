import * as T from 'three'
import { districtSpec, type Lot } from '@dcl-editor/contract'
import { point } from './craft-surfaces'
import { bounded, count, seededRandom, type Point3 } from './model-geometry'
import type { LibraryName } from './materials'

export type Surface = (
  name: LibraryName,
  options?: { color?: T.ColorRepresentation; roughness?: number; metalness?: number }
) => T.MeshStandardMaterial
type Parent = T.Object3D
export function architecture(input: unknown, surface: Surface) {
  const spec = districtSpec(input)
  const { wall, facade, weather } = spec
  const wet = weather === 'rain'
  const tile = surface('roof-tiles', { color: spec.tile, roughness: wet ? 0.36 : 0.86 })
  const snow = spec.theme === 'snow' ? surface('snow', { color: '#f4f8ff' }) : undefined
  const stone = surface('stone-blocks', { color: '#a1a5ac' })
  const wood = surface('planks', { color: '#925e44' })
  const masonry = surface(facade === 'brick' ? 'red-brick' : facade === 'timber' ? 'wood' : 'concrete', { color: wall })
  const accent = surface(facade === 'brick' ? 'old-brick' : 'concrete', { color: wall })
  const trim = new T.MeshStandardMaterial({ color: spec.trim, roughness: 0.43, metalness: 0.32 })
  const metal = new T.MeshStandardMaterial({ color: spec.metal, metalness: 0.49, roughness: 0.31 })
  const dark = new T.MeshStandardMaterial({ color: '#202331', roughness: 0.4 })
  const light = new T.MeshStandardMaterial({ color: spec.light, emissive: spec.light, emissiveIntensity: 1.24 })
  const glow = new T.MeshStandardMaterial({
    color: spec.light,
    emissive: spec.light,
    emissiveIntensity: spec.setting === 'city' ? 0.15 : 0.32,
    roughness: 0.46
  })
  const glass = new T.MeshStandardMaterial({ color: '#44627a', metalness: 0.48, roughness: 0.11 })
  const cube = new T.BoxGeometry()
  const pole = new T.CylinderGeometry(1, 1, 1, 10)
  const cone = new T.CylinderGeometry(0.1, 1, 1, 10)
  const curved = new T.CircleGeometry(0.5, 12, 0, Math.PI)
  function group(p: Parent, x = 0, y = 0, z = 0, yaw = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = yaw
    p.add(g)
    return g
  }
  function part(
    g: Parent,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    geo: T.BufferGeometry = cube
  ) {
    const piece = new T.Mesh(geo, m)
    piece.scale.set(w, h, d)
    piece.position.set(x, y, z)
    g.add(piece)
    return piece
  }
  function cylinder(g: Parent, m: T.Material, x: number, y: number, z: number, r: number, h: number, taper = false) {
    return part(g, m, x, y, z, r, h, r, taper ? cone : pole)
  }
  function finial(g: Parent, x: number, y: number, z: number, s = 1) {
    cylinder(g, trim, x, y + 0.11 * s, z, 0.22 * s, 0.22 * s)
    cylinder(g, metal, x, y + 0.55 * s, z, 0.14 * s, 0.9 * s, true)
    cylinder(g, metal, x, y + 1.02 * s, z, 0.057 * s, 0.12 * s)
  }
  function windowFrame(p: Parent, x: number, y: number, z: number, w = 1, h = 1.7, lit = true, detail = true) {
    const g = group(p, x, y, z)
    const arch = spec.window === 'arch'
    const recess = spec.window === 'bay' ? 0.24 : 0.09
    const top = h * 0.5
    part(g, dark, 0, 0, -recess * 0.5, w + 0.16, h + 0.12, recess)
    const pane = lit ? glow : glass
    part(g, pane, 0, 0, -recess - 0.012, w, h, 0.032)
    if (arch) {
      part(g, trim, 0, top, -recess - 0.01, w + 0.16, w + 0.16, 1, curved).rotation.y = Math.PI
      part(g, pane, 0, top, -recess - 0.025, w, w, 1, curved).rotation.y = Math.PI
    }
    part(g, stone, 0, -top - 0.085, -recess, w + 0.38, 0.15, 0.23)
    part(g, trim, 0, arch ? w * 0.12 : 0, -recess - 0.05, 0.055, h + (arch ? w * 0.45 : 0), 0.07)
    part(g, trim, 0, top * 0.42, -recess - 0.052, w, 0.055, 0.064)
    if (detail) {
      for (const s of [-1, 1]) {
        part(g, trim, s * (w * 0.5 + 0.06), 0, -recess - 0.042, 0.105, h + 0.09, 0.13)
        if (spec.window === 'lattice') part(g, trim, s * w * 0.25, 0, -recess - 0.044, 0.04, h, 0.052)
        if (arch)
          part(g, metal, s * w * 0.21, top + w * 0.16, -recess - 0.06, 0.038, w * 0.48, 0.045).rotation.z = s * -0.84
      }
      if (!arch) part(g, metal, 0, top + 0.09, -recess, w + 0.33, 0.1, 0.21)
      else part(g, stone, 0, top + w * 0.5, -recess, 0.18, 0.24, 0.16)
    }
    return g
  }
  function roof(parent: Parent, width: number, depth: number, h: number, variant = 0) {
    bounded(width, 'roof width', 0.1, 100)
    bounded(depth, 'roof depth', 0.1, 100)
    const g = group(parent, 0, h)
    if (spec.roof === 'dome') {
      const r = Math.min(width, depth) * 0.5
      const rise = r * (0.59 + (variant % 4) * 0.15)
      cylinder(g, trim, 0, 0, 0, r * 1.08, 0.26)
      cylinder(g, glow, 0, 0.18, 0, r * 1.04, 0.09)
      part(g, tile, 0, 0.21, 0, r, rise, r, new T.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2))
      const curve = new T.CatmullRomCurve3(
        Array.from({ length: 9 }, (_, i) => {
          const angle = (i * Math.PI) / 16
          return new T.Vector3(0, Math.sin(angle) * rise, -Math.cos(angle) * r)
        })
      )
      const rib = new T.TubeGeometry(curve, 10, r * 0.026, 5)
      for (let i = 0; i < 8; i++) part(g, metal, 0, 0.21, 0, 1, 1, 1, rib).rotation.y = (i * Math.PI) / 4
      finial(g, 0, rise + 0.18, 0, r * 0.46)
      return g
    }
    const sweep = spec.roof === 'swept',
      gambrel = spec.roof === 'mansard'
    const eave = sweep ? 0.83 : 0.39
    const w = width + 2 * eave,
      d = depth + 2 * eave
    const rise = Math.min(3.4, depth * (gambrel ? 0.38 : 0.44))
    part(g, trim, 0, 0.01, 0, w, 0.21, d)
    part(g, metal, 0, -0.126, 0, w - 0.13, 0.067, d - 0.13)
    const levels = gambrel
      ? [
          [0, 1, 1],
          [0.7, 0.812, 0.72],
          [1, 0.57, 0.41]
        ]
      : sweep
        ? [
            [0, 1, 1],
            [0.24, 0.85, 0.49],
            [1, 0.63, 0.04]
          ]
        : [
            [0, 1, 1],
            [1, 0.98, 0.035]
          ]
    for (let i = 1; i < levels.length; i++) {
      const geo = cube.clone()
      const pos = geo.getAttribute('position')
      for (let j = 0; j < pos.count; j++) {
        const [v, a, b] = levels[pos.getY(j) > 0 ? i : i - 1]
        pos.setXYZ(j, pos.getX(j) * w * a, v * rise, pos.getZ(j) * d * b)
      }
      geo.computeVertexNormals()
      part(g, tile, 0, 0.075, 0, 1, 1, 1, geo)
      if (snow) part(g, snow, 0, 0.167, 0, 0.996, 1, 0.996, geo)
    }
    part(g, trim, 0, rise + 0.127, 0, w * (gambrel ? 0.59 : sweep ? 0.76 : 1.01), 0.19, gambrel ? d * 0.43 : 0.27)
    if (sweep) {
      for (const s of [-1, 1]) {
        finial(g, s * w * 0.35, rise + 0.18, 0, 0.59)
        for (const j of [-1, 1])
          part(g, trim, s * w * 0.45, 0.2, j * d * 0.495, w * 0.22, 0.135, 0.17).rotation.z = s * 0.27
      }
    } else {
      const cx = 0.31 * width * (variant % 2 ? 1 : -1)
      part(g, masonry, cx, rise * 0.77, 0.4, 0.66, rise + 0.73, 0.65)
      part(g, stone, cx, rise * 1.27 + 0.3, 0.4, 0.79, 0.19, 0.78)
      for (const dx of [-0.17, 0.17]) cylinder(g, trim, cx + dx, rise * 1.27 + 0.56, 0.4, 0.13, 0.42)
      if (gambrel) {
        for (const s of [-1, 1]) {
          const x = s * w * 0.22
          part(g, trim, x, 0.63, -depth * 0.5, 0.97, 1.33, 0.65)
          part(g, light, x, 0.65, -depth * 0.5 - 0.34, 0.6, 0.84, 0.06)
          part(g, metal, x, 0.65, -depth * 0.5 - 0.39, 0.058, 0.9, 0.06)
          part(g, tile, x, 1.36, -depth * 0.5, 1.16, 0.165, 0.95)
        }
        finial(g, -cx * 0.77, rise + 0.24, 0.31, 1.45)
      }
    }
    return g
  }
  function lantern(p: Parent, x: number, y: number, z: number, scale = 1) {
    const g = group(p, x, y, z)
    g.scale.setScalar(scale)
    part(g, light, 0, 0, 0, 0.355, 0.645, 0.355)
    for (const s of [-1, 1]) for (const j of [-1, 1]) part(g, trim, s * 0.186, 0, j * 0.186, 0.042, 0.7, 0.042)
    for (const s of [-1, 1]) part(g, metal, 0, s * 0.346, 0, 0.51, 0.073, 0.51)
    cylinder(g, trim, 0, 0.482, 0, 0.382, 0.255, true)
    return g
  }
  function awning(p: Parent, x: number, y: number, z: number, w: number) {
    const g = group(p, x, y, z)
    const n = count(Math.ceil(w / 0.42), 'awning stripes', 1, 96)
    for (let j = 0; j < n; j++) {
      const tone = j % 2 ? metal : trim,
        at = ((j + 0.5 - n / 2) * w) / n
      part(g, tone, at, -0.18, -0.6, w / n, 0.105, 1.26).rotation.x = -0.31
      part(g, tone, at, -0.46, -1.184, w / n, 0.21, 0.083)
    }
    return g
  }
  function storefront(p: Parent, x: number, z: number, w: number, lit: boolean) {
    const g = group(p, x, 1.48, z)
    part(g, trim, 0, 0, -0.11, w, 2.23, 0.24)
    part(g, glass, 0, -0.18, -0.235, w - 0.15, 1.62, 0.05)
    part(g, lit ? glow : glass, 0, 0.84, -0.238, w - 0.15, 0.31, 0.05)
    part(g, stone, 0, -1.07, -0.24, w + 0.1, 0.16, 0.38)
    for (const s of [-1, 1]) {
      part(g, metal, s * w * 0.19, 0, -0.29, 0.046, 2.14, 0.074)
      part(g, trim, 0, -0.1 + s * 0.35, -0.27, w, 0.047, 0.065)
    }
  }
  function building(p: Parent, lot: Lot, streetLevel = false) {
    const { x, z, yaw, variant, width: w, depth: d, height } = lot
    const floors = count(lot.floors, 'floors', 1, 12)
    const rng = seededRandom(variant)
    const g = group(p, x, height, z, yaw)
    const h = floors * 3.35,
      front = -d / 2
    const cupola = spec.setting === 'city' && spec.roof === 'dome' && variant % 4 >= 2
    if (spec.roof === 'dome' && !cupola) {
      const radius = Math.min(w, d) / 2
      const wall = new T.CylinderGeometry(radius, radius, h, 8, 1, false, Math.PI / 8)
      const apothem = radius * Math.cos(Math.PI / 8)
      part(g, masonry, 0, h / 2, 0, 1, 1, 1, wall)
      cylinder(g, stone, 0, streetLevel ? 0.12 : -0.94, 0, radius + 0.08, streetLevel ? 0.24 : 2.38)
      for (let i = 0; i < floors; i++) {
        const base = i * 3.35
        cylinder(g, trim, 0, base + 0.27, 0, radius + 0.15, 0.16)
        cylinder(g, metal, 0, base + 2.97, 0, radius + 0.06, 0.12)
        for (let j = 0; j < 8; j++) {
          const frame = group(g, 0, base, 0, (j * Math.PI) / 4)
          if (!i && !j) {
            part(frame, trim, 0, 1.28, -apothem, 1.55, 2.56, 0.27)
            part(frame, glass, 0, 1.23, -apothem - 0.16, 1.25, 2.42, 0.12)
            part(frame, light, 0, 1.52, -apothem - 0.24, 0.11, 1.82, 0.05)
            part(frame, stone, 0, 0.18, -apothem - 0.26, 1.76, 0.36, 1.18)
          } else {
            windowFrame(frame, 0, 1.46, -apothem, 0.89, 1.41, rng() > 0.39, false)
          }
        }
      }
      roof(g, w, d, h, variant)
      return g
    }
    const nearby = streetLevel || Math.abs(x - spec.width / 2) < 15
    const shop = spec.setting === 'city' && nearby && variant % 4 !== 0
    part(g, stone, 0, streetLevel ? 0.09 : -0.99, 0, w + 0.16, streetLevel ? 0.18 : 2.36, d + 0.16)
    part(g, variant % 3 ? masonry : accent, 0, h / 2, 0, w, h, d)
    if (spec.window === 'lattice' || spec.roof === 'swept') {
      for (const side of [-1, 1]) {
        part(g, trim, side * w * 0.157, h / 2, front, 0.14, h, 0.17)
        part(g, trim, (side * w) / 2, h / 2, 0, 0.16, h, 0.17)
      }
      for (let level = 0; level < floors; level++) {
        for (const y of [0.48, 2.73]) part(g, trim, 0, level * 3.35 + y, 0, w + 0.08, 0.12, d + 0.08)
      }
    }
    for (let i = 1; i <= floors; i++)
      part(g, i === floors ? stone : trim, 0, 3.35 * i - 0.12, 0, w + 0.3, 0.2, d + 0.29)
    for (const side of [-1, 1]) {
      part(g, trim, side * (w / 2 - 0.11), h / 2, front, 0.24, h, 0.28)
      if (nearby && spec.facade === 'brick') {
        const px = side * (w / 2 - 0.38)
        cylinder(g, metal, px, h * 0.51, front - 0.19, 0.08, h * 0.975)
        for (let i = 0; i < floors; i++) cylinder(g, trim, px, 3.35 * i + 0.65, front - 0.19, 0.113, 0.125)
      }
    }
    for (let i = 0; i < floors; i++) {
      for (const j of [-1, 0, 1]) {
        const at = j * w * 0.297
        if (i === 0 && j === 0) {
          part(g, trim, 0, 1.26, front, 1.64, 2.52, 0.33)
          part(g, wood, 0, 1.14, front - 0.184, 1.28, 2.28, 0.1)
          part(g, light, 0, 1.75, front - 0.245, 0.85, 0.58, 0.052)
          part(g, metal, 0.45, 1.06, front - 0.29, 0.074, 0.33, 0.09)
          part(g, stone, 0, 0.099, front - 0.41, 1.89, 0.198, 0.88)
        } else if (i === 0 && shop) {
          storefront(g, at, front, w * 0.25, variant % 5 !== 0)
        } else
          windowFrame(g, at, 1.64 + 3.35 * i, front, j === 0 ? 1.2 : 1.06, 1.66, rng() > (shop ? 0.53 : 0.29), nearby)
      }
      for (const j of [-1, 1]) {
        const side = group(g, (j * w) / 2, 1.61 + 3.35 * i, 0, (-j * Math.PI) / 2)
        for (const offset of [-1, 1]) windowFrame(side, offset * d * 0.216, 0, 0, 0.97, 1.52, rng() > 0.45, false)
      }
      if (i === 1 && nearby && variant % 2 === 1) {
        part(g, stone, 0, 3.65, front - 0.39, w * 0.8, 0.18, 0.89)
        part(g, metal, 0, 4.48, front - 0.79, w * 0.8, 0.075, 0.08)
        for (let j = -8; j <= 8; j++) part(g, trim, j * w * 0.049, 4.06, front - 0.79, 0.043, 0.84, 0.047)
      }
    }
    if (nearby) {
      if (shop && streetLevel && variant % 4 === 1) {
        for (const side of [-1, 1]) awning(g, side * w * 0.297, 2.94, front, w * 0.3)
      } else if (shop && (!streetLevel || variant % 4 === 3)) awning(g, 0, 3.077, front, w * 0.92)
      else if (!streetLevel && variant % 3 === 1) awning(g, 0, 3.077, front, w * 0.73)
      else {
        part(g, trim, 0, 2.93, front - 0.4, 2.85, 0.14, 0.96)
        for (const s of [-1, 1]) lantern(g, s * 1.12, 2.39, front - 0.65, 0.73)
      }
    }
    if (cupola) {
      const radius = Math.min(w, d) * (variant % 2 ? 0.24 : 0.36)
      const drum = variant % 2 ? 1.35 : 0.68
      part(g, tile, 0, h + 0.02, 0, w, 0.1, d)
      cylinder(g, trim, 0, h + drum / 2, 0, radius, drum)
      cylinder(g, glow, 0, h + drum * 0.55, 0, radius * 1.012, drum * 0.55)
      for (let i = 0; i < 10; i++) {
        const bay = group(g, 0, h, 0, (i + 0.5) * Math.PI / 5)
        part(bay, metal, 0, drum / 2, -radius * 0.96, radius * 0.11, drum, 0.1)
      }
      roof(g, radius * 2, radius * 2, h + drum, variant)
    } else roof(g, w, d, h, variant)
    return g
  }

  function frontage(parent: Parent, base: Point3, floors: readonly number[], seed = spec.seed) {
    if (!Array.isArray(floors)) throw Error('Supply one floor count per building.')
    count(floors.length, 'buildings', 1, 7)
    for (const n of floors) count(n, 'floors', 1, 6)
    const rng = seededRandom(seed)
    const row = group(parent, ...point(base).toArray())
    const width = floors.length * 9
    part(row, stone, 0, 0.055, 2, width, 0.11, 4)
    part(row, trim, 0, 0.06, 0.09, width, 0.12, 0.18)
    for (const [i, levels] of floors.entries()) {
      const x = 9 * (i + 0.5) - width / 2
      const depth = 6 + rng()
      const z = 2 + rng() + depth / 2
      const span = spec.roof === 'swept' ? 6 + rng() * 0.28 : 6.4 + rng() * 0.45
      // Cycle the four entrance styles while retaining seeded variation in the upper floors.
      const variant = Math.floor(rng() * 16384) * 4 + ((seed + i) & 3)
      building(row, { x, z, yaw: 0, width: span, depth, height: 0.11, variant, floors: levels }, true)
    }
    return row
  }

  return {
    building,
    frontage,
    windowFrame,
    roof,
    awning,
    finial,
    lantern,
    group,
    part,
    cylinder,
    trim,
    stone,
    wood,
    metal,
    light,
    dark,
    glass,
    tile
  }
}
