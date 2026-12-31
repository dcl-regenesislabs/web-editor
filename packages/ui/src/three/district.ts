import * as T from 'three'
import { blendAreas } from '../../../kit/runtime-modules/pure/areaBlend'
import { districtLamps, districtSample, laneDistance, planDistrict, type DistrictPlan, type DistrictLayer, type DistrictSpec } from '@dcl-editor/contract'
import { HIGH_DETAIL_GLB_BYTES } from './protocol'
import { craft } from './craft'
import { architecture, type Surface } from './district-architecture'
import { bounded, count, seededRandom, type Point3 } from './model-geometry'
import { terrainField, type TerrainOptions, type Terrain } from './model-terrain'
import { plantBorder } from './plant-border'
import { skyline } from './skyline'
import { paintGround } from './painted-ground'
import { gameClearance, groundCover } from './district-cover'
import { terrainTheme } from './terrain-themes'
import { isLibraryName, LIBRARY, surface as scan, type LibraryName } from './materials'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Ground = (
  options: TerrainOptions & { theme: string; ground?: string; path?: string; colors: { ground: string; path: string; water?: string; horizon?: string }; materials?: Looks }
) => Terrain
const SURFACES = ['ground', 'path', 'rock', 'shore'] as const
export type Looks = Partial<Record<(typeof SURFACES)[number], T.Material>>

export function districtOptions(plan: DistrictPlan): Parameters<Ground>[0] {
  const { spec, route, pathWidth, pond, lots } = plan
  const urban = spec.setting === 'city'
  const routeAreas = route.map((point) => ({
    ...point,
    blend: 1.4,
    through: urban || spec.approach === 'vista' || point.name !== 'Landmark',
    ...(point.name === 'Entry' ? { footprint: { width: pathWidth + 2, depth: 4 } } : {})
  }))
  const wet = spec.weather === 'rain'
  const platform = lots.map((l, i) => ({
    name: 'Lot ' + i,
    x: l.x,
    z: l.z,
    height: l.height,
    radius: 1,
    footprint: { width: (l.yaw ? l.depth : l.width) + 0.6, depth: (l.yaw ? l.width : l.depth) + 0.6 },
    blend: 2.3
  }))
  const own = spec.custom
  const relief = own ? (own.land === 'flat' ? 0 : own.relief) : urban ? 0 : spec.theme === 'snow' ? 2 : 1.4
  return {
    theme: spec.theme,
    style: own ? (own.land === 'flat' ? 'hills' : own.land) : terrainTheme(spec.theme)?.style,
    seed: spec.seed,
    size: [spec.width, spec.depth],
    relief,
    sightline: spec.map ? undefined : [route[0].name, route[route.length - 1].name],
    ...(spec.setting === 'landscape' ? { grove: 'Landmark', cliff: 1.2 } : {}),
    edge: spec.map?.edge ?? (own ? (own.rim ? 'rim' : 'open') : urban ? 'open' : 'rim'),
    ...(own ? { cliff: own.rock ? 2 : 100, colors: { ground: own.ground, path: own.path, water: own.water, horizon: own.sky.horizon } } : urban
      ? {
          ground: 'cobblestone',
          path: 'stone-blocks',
          colors: { ground: wet ? '#656f82' : '#aba39b', path: wet ? '#4a5564' : '#83807b' }
        }
      : { colors: { ground: spec.theme === 'autumn' ? '#d7ac6e' : '#f6eadb', path: '#dfc5a7' } }),
    areas: spec.map ? route.map(a => ({ ...a, through: true })) : [...routeAreas, ...(pond ? [{ ...pond, blend: 2.2 }] : []), ...platform],
    paths: spec.map?.paths ?? route.slice(1).map((b, i) => ({ from: route[i].name, to: b.name, width: pathWidth })),
    winding: spec.map?.winding,
    features: spec.map?.features,
    rim: own ? own.rim > 0 && { height: own.rim + spec.rise, width: Math.min(14, spec.width * 0.2, spec.depth / 2) } : urban ? false : spec.setting === 'landscape'
      ? { height: 3.2 + spec.rise, width: Math.min(15, spec.width * 0.23) }
      : { height: 9 + spec.rise, width: Math.min(11, spec.width * 0.18) },
    trees: own ? 0 : spec.canopy ?? (urban ? 0 : 19),
    boulders: own || urban ? 0 : 17
  }
}

function street(g: T.Group, plan: DistrictPlan, surface: Surface) {
  const { heightAt: height } = terrainField(districtOptions(plan))
  const { spec, route, pathWidth } = plan
  const { part, group, lantern, finial, cylinder, metal, trim, stone, wood } = architecture(spec, surface)
  const urban = spec.setting === 'city'
  const rng = seededRandom(spec.seed)
  const target = route[route.length - 1]
  const stop = target.z - target.radius
  const pavement = surface('floor-tiles', { color: spec.weather === 'rain' ? '#717682' : '#c9b798' })
  const stripe = new T.MeshStandardMaterial({ color: '#dfc28f', roughness: 0.8 })
  const path = (z: number) => districtSample(route, z)
  for (const s of [-1, 1]) {
    if (urban) {
      const begin = route[0].z - 5
      for (let z = begin; z < stop; z += 1.6) {
        const a = path(z),
          b = path(z + 1.6),
          yaw = Math.atan2(b.x - a.x, 1.6)
        const x = (a.x + b.x) / 2 + s * (pathWidth / 2 + 1.37)
        const slab = group(g, x, (a.height + b.height) / 2, z + 0.8, yaw)
        slab.rotation.x = -Math.atan2(b.height - a.height, 1.6)
        part(slab, pavement, 0, -0.068, 0, 2.46, 0.34, 1.65)
        part(slab, stone, -s * 1.17, 0.031, 0, 0.27, 0.23, 1.582)
        part(slab, stripe, -s * 1.42, 0.022, 0, 0.105, 0.031, 1.39)
      }
    }
    if (spec.setting === 'landscape') continue
    const lamps: number[] = []
    for (let z = route[0].z + 2; z < stop; z += 6.6) lamps.push(z)
    if (urban && spec.approach === 'near') lamps.push(target.z - 1)
    for (const z of lamps) {
      const p = path(z)
      const x = z > stop ? target.x + s * (target.radius + 0.12) : p.x + s * (pathWidth / 2 + (urban ? 0.59 : 0.98))
      const y = urban && z <= stop ? p.height + 0.1 : height(x, z)
      const lamp = group(g, x, y, z)
      if (urban) {
        cylinder(lamp, trim, 0, 0.32, 0, 0.195, 0.78)
        cylinder(lamp, trim, 0, 1.88, 0, 0.084, 3)
        for (const h of [0.11, 0.69, 2.97, 3.31]) cylinder(lamp, metal, 0, h, 0, 0.15, 0.091)
        part(lamp, trim, -s * 0.38, 3.22, 0, 1.13, 0.108, 0.106)
        part(lamp, metal, -s * 0.26, 2.96, 0, 0.775, 0.064, 0.067).rotation.z = -s * 0.74
        lantern(lamp, -s * 0.816, 2.79, 0, 0.83)
        finial(lamp, 0, 3.31, 0, 0.48)
        part(lamp, trim, s * 0.39, 2.55, 0, 0.54, 1.02, 0.054)
        part(lamp, metal, s * 0.39, 2.55, -0.037, 0.246, 0.246, 0.036).rotation.z = 0.785
        if (z <= stop && s === 1 && rng() > 0.36) {
          for (let j = 0; j < 3; j++) part(lamp, wood, 0.92, 0.418 + j * 0.096, 0, 0.53, 0.089, 1.63)
          for (const q of [-1, 1]) part(lamp, trim, 0.92, 0.21, 0.64 * q, 0.44, 0.42, 0.11)
        }
      } else {
        part(lamp, stone, 0, 0.42, 0, 0.29, 1.13, 0.29)
        for (const h of [0.13, 0.87]) part(lamp, stone, 0, h, 0, 0.68, 0.18, 0.68)
        lantern(lamp, 0, 1.24, 0, 0.81)
        part(lamp, stone, 0, 1.65, 0, 0.87, 0.138, 0.87)
        cylinder(lamp, stone, 0, 1.86, 0, 0.57, 0.36, true)
        finial(lamp, 0, 2, 0, 0.35)
      }
    }
  }
  if (spec.border !== 'none') plantBorder(g, plan, height)
  if (spec.weather === 'rain') {
    const water = new T.MeshStandardMaterial({
      color: '#869dae',
      roughness: 0.09,
      metalness: 0.45,
      transparent: true,
      opacity: 0.32
    })
    const drops: T.BufferGeometry[] = []
    for (let i = 0; i < 32; i++) {
      const z = route[0].z - 3 + rng() * (stop - route[0].z + 2)
      const x = path(z).x + (rng() - 0.5) * pathWidth * 0.77
      const radius = 0.12 + rng() * 0.53,
        angle = rng() * Math.PI,
        phase = rng() * 6.28
      const shape = new T.CircleGeometry(1, 24)
      const pos = shape.attributes.position
      for (let j = 0; j < pos.count; j++) {
        const t = ((j - 1) * Math.PI) / 12
        const r =
          radius * (1 + 0.21 * Math.cos(3 * t + phase) + 0.14 * Math.sin(5 * t) + 0.09 * Math.sin(9 * t + phase))
        const dx = pos.getX(j) * r * 0.52,
          dz = -pos.getY(j) * r
        const px = x + dx * Math.cos(angle) - dz * Math.sin(angle),
          pz = z + dz * Math.cos(angle) + dx * Math.sin(angle)
        pos.setXYZ(j, px, height(px, pz) + 0.009, pz)
      }
      shape.computeVertexNormals()
      drops.push(shape)
    }
    g.add(new T.Mesh(mergeGeometries(drops), water))
  }
  if (!urban && spec.border === 'none') {
    const leaf = new T.OctahedronGeometry(1)
    const moss = new T.MeshStandardMaterial({ color: spec.theme === 'autumn' ? '#987440' : '#648943' })
    for (let i = 0; i < 160; i++) {
      const z = route[0].z + rng() * (stop - route[0].z),
        p = path(z)
      const x = p.x + (rng() > 0.5 ? 1 : -1) * (pathWidth * 0.45 + 2 * rng())
      const h = height(x, z)
      const size = 0.03 + rng() * 0.09
      for (let j = 0; j < 4; j++) {
        const blade = part(
          g,
          j % 3 === 0 ? stripe : moss,
          x + j * 0.059,
          h + size * 0.35,
          z,
          0.019,
          size * (0.64 + rng() * 0.56),
          0.023,
          leaf
        )
        blade.rotation.z = rng() - 0.5
      }
    }
  }
}

function weather(root: T.Group, clips: unknown[], plan: DistrictPlan) {
  const { seed, weather, width, depth } = plan.spec
  const rain = weather === 'rain'
  const random = seededRandom(seed)
  const speed = rain ? 13 : weather === 'leaves' ? 1.7 : 1.24
  const material = new T.MeshStandardMaterial({
    color: rain ? '#b9d5ee' : weather === 'leaves' ? '#ff8c31' : '#fffafa',
    emissive: rain ? '#566a77' : '#865331',
    transparent: rain,
    opacity: rain ? 0.45 : 1,
    roughness: 0.45
  })
  const geo = new T.OctahedronGeometry()
  const geometry = []
  const period = 9
  for (let i = 0; i < (rain ? 1450 : 580); i++) {
    const size = rain ? 0.012 : 0.048 + random() * 0.046
    const piece = geo.clone().scale(size, rain ? 0.123 + random() * 0.135 : size * 0.46, rain ? size : size * 1.53)
    piece.rotateY(random() * 6.28).rotateZ(rain ? -0.12 : random() * Math.PI)
    const x = width / 2 + (random() - 0.5) * Math.min(46, width - 6),
      z = depth * 0.08 + random() * depth * 0.78,
      y = random() * period
    for (let j = 0; j < 3; j++) geometry.push(piece.clone().translate(x, y + j * period, z))
  }
  const cloud = new T.Mesh(mergeGeometries(geometry), material)
  cloud.name = 'Drift'
  cloud.position.y = -period
  root.add(cloud)
  const seconds = period / speed
  clips.push(
    new T.AnimationClip('Drift', seconds, [
      new T.VectorKeyframeTrack(cloud.name + '.position', [0, seconds], [0, 0, 0, 0, -period, 0])
    ])
  )
}

// Open ground clear of the trail, the lots, the pond and the landmark, most of it where players walk.
function openGround(plan: DistrictPlan, height: Terrain['heightAt'], seed: number, terrain?: ReturnType<typeof terrainField>) {
  const { spec, route, pathWidth, lots, pond, arrival } = plan
  const random = seededRandom(spec.seed ^ seed)
  const field = spec.map && (terrain ?? terrainField(districtOptions(plan)))
  const clear = field && gameClearance(plan, field)
  const target = route[route.length - 1]
  const lamps = districtLamps(plan)
  const free = (x: number, z: number, room: number) => {
    if (clear) return clear(x, z, room)
    if (Math.min(x, z, spec.width - x, spec.depth - z) <= room) return false
    return Math.hypot(x - target.x, z - target.z) > target.radius + room &&
      laneDistance(route, x, z) > pathWidth / 2 + room &&
      lamps.every(l => Math.hypot(x - l.x, z - l.z) > room + 0.4) &&
      (!pond || Math.hypot(x - pond.x, z - pond.z) > pond.radius + 1 + room) &&
      lots.every((l) => Math.abs(x - l.x) > (l.yaw ? l.depth : l.width) / 2 + room || Math.abs(z - l.z) > (l.yaw ? l.width : l.depth) / 2 + room)
  }
  // a tall piece on the straight line from the spawn would hide the landmark
  const inView = (x: number, z: number) => {
    if (field) return false
    const t = (z - arrival.z) / (target.z - arrival.z)
    return t > -0.2 && t < 1 && Math.abs(x - arrival.x - (target.x - arrival.x) * t) < 3.5
  }
  return (wanted: number, room: number, apart: number, near: number) => {
    const spots: Point3[] = []
    for (let i = 0; i < wanted * 12 && spots.length < wanted; i++) {
      let x = random() * spec.width,
        z = random() * spec.depth
      const nearby = random() < near
      if (nearby && field) {
        const a = route[Math.floor(random() * route.length)]
        const angle = random() * Math.PI * 2
        const distance = a.radius + room + random() * 10
        x = a.x + Math.cos(angle) * distance
        z = a.z + Math.sin(angle) * distance
      } else if (nearby) {
        z = route[0].z - 4 + random() * (target.z + target.radius + 8 - route[0].z)
        x = districtSample(route, z).x + (random() - 0.5) * 30
      }
      if (!free(x, z, room) || (apart && (inView(x, z) || spots.some((s) => Math.hypot(s[0] - x, s[2] - z) < apart)))) continue
      spots.push([x, height(x, z), z])
    }
    return spots
  }
}

function canopySites(plan: DistrictPlan, height: Terrain['heightAt'], field?: ReturnType<typeof terrainField>) {
  const count = plan.spec.map ? plan.spec.canopy ?? 0 : plan.spec.canopy || 16
  return openGround(plan, height, 2203, field)(Math.min(30, count), 1.8, 3.6, 0.7)
}

/** Repeats small authored pieces over a district's open ground, merged by material and UV layout. */
export function strew(root: T.Group, variants: T.Object3D[], input: unknown, options: { count?: number; near?: number; triangles?: number; seed?: number } = {}) {
  const plan = planDistrict(input)
  count(variants.length, 'strewn variants', 1, 8)
  const wanted = count(options.count ?? 400, 'strewn copies', 1, 3000)
  const limit = options.triangles === undefined ? Infinity : count(options.triangles, 'strewn triangles', 50, Number.MAX_SAFE_INTEGER)
  const seed = count(options.seed ?? 0, 'strewn seed', 0, 2147483647)
  const parts = variants.map((variant) => {
    variant.removeFromParent()
    variant.updateMatrixWorld(true)
    const meshes: { geometry: T.BufferGeometry; material: T.Material }[] = []
    variant.traverse((node) => {
      if (!(node instanceof T.Mesh)) return
      if (Array.isArray(node.material)) throw Error('Use one material per strewn mesh')
      const geometry: T.BufferGeometry = node.geometry.clone().applyMatrix4(node.matrixWorld)
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
      meshes.push({ geometry, material: node.material })
    })
    if (!meshes.length) throw Error('Each strewn variant needs a mesh')
    return meshes
  })
  const cost = parts.map((meshes) => meshes.reduce((n, { geometry: g, material }) =>
    n + ((g.index?.count ?? g.getAttribute('position').count) / 3) * (material.side === T.DoubleSide ? 2 : 1), 0))
  const eligible = cost.flatMap((n, i) => n > 0 && n <= limit ? [i] : [])
  if (!eligible.length) throw Error('No strewn variant fits the triangle allowance. Simplify the clumps.')
  let remaining = limit
  const order: number[] = []
  while (order.length < wanted && eligible.length) {
    const i = eligible.shift()!
    if (cost[i] > remaining) continue
    order.push(i)
    remaining -= cost[i]
    eligible.push(i)
  }
  const field = terrainField(districtOptions(plan))
  const near = bounded(options.near ?? 0.75, 'near', 0, 1)
  const random = seededRandom(plan.spec.seed ^ 409 ^ seed)
  const poses = parts.map(() => [] as T.Matrix4[])
  const up = new T.Vector3(0, 1, 0)
  const place = (variant: number, at: Point3, yaw: number, scale: number, radius = 0) => {
    const rotation = new T.Quaternion().setFromAxisAngle(up, yaw)
    if (radius > 0) {
      const [x, , z] = at, h = field.heightAt
      const r = Math.min(radius * scale, 0.6)
      const normal = new T.Vector3(h(x - r, z) - h(x + r, z), 2 * r, h(x, z - r) - h(x, z + r)).normalize()
      rotation.premultiply(new T.Quaternion().setFromUnitVectors(up, normal))
    }
    poses[variant].push(new T.Matrix4().compose(new T.Vector3(...at), rotation, new T.Vector3().setScalar(scale)))
  }
  if (plan.spec.map) {
    const footprints = parts.map(meshes => {
      let radius = 0, height = 0, reach = 0
      for (const { geometry } of meshes) {
        const p = geometry.getAttribute('position')
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
          radius = Math.max(radius, Math.hypot(x, z))
          height = Math.max(height, Math.abs(y))
          reach = Math.max(reach, Math.hypot(x, y, z))
        }
      }
      return { radius, reach, low: height <= 2 * radius }
    })
    const radii = footprints.map(p => p.radius)
    const trees = canopySites(plan, field.heightAt, field)
    const free = gameClearance(plan, field)
    for (const { x, z, yaw, scale, variant } of groundCover(plan, field, order, radii, near, seed, trees)) {
      const { radius, reach, low } = footprints[variant]
      const room = reach * scale
      const tilt = low && free(x, z, room) && field.pathAt(x, z) <= -room
      place(variant, [x, field.heightAt(x, z), z], yaw, scale, tilt ? radius : 0)
    }
  } else {
    const spots = openGround(plan, field.heightAt, 7717 ^ seed, field)(order.length, 0.35, 0, near)
    spots.forEach((at, i) => place(order[i], at, random() * Math.PI * 2, 0.75 + random() * 0.5))
  }

  type Batch = { material: T.Material; pieces: { geometry: T.BufferGeometry; copies: T.Matrix4[] }[] }
  const batches = new Map<string, Batch>()
  parts.forEach((meshes, i) => {
    if (!poses[i].length) return
    for (const { geometry, material } of meshes) {
      const key = material.uuid + ':' + geometry.hasAttribute('uv') + ':' + !!geometry.userData.keepUVs
      const batch = batches.get(key) ?? { material, pieces: [] }
      batch.pieces.push({ geometry, copies: poses[i] })
      batches.set(key, batch)
    }
  })
  let totalBytes = 0
  for (const { material, pieces } of batches.values()) {
    const vertices = pieces.reduce((sum, p) => sum + p.geometry.getAttribute('position').count * p.copies.length, 0)
    const indices = pieces.reduce((sum, p) => sum + (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) * p.copies.length, 0)
    totalBytes += vertices * (pieces[0].geometry.hasAttribute('uv') ? 32 : 24) + indices * (vertices < 65536 ? 2 : 4)
    if (totalBytes > HIGH_DETAIL_GLB_BYTES) throw Error('The strewn geometry exceeds the browser build size. Use fewer copies or simpler variants.')
    const position = new Float32Array(vertices * 3)
    const normal = new Float32Array(position.length)
    const uv = pieces[0].geometry.hasAttribute('uv') ? new Float32Array(vertices * 2) : undefined
    const index = vertices < 65536 ? new Uint16Array(indices) : new Uint32Array(indices)
    let from = 0, cursor = 0
    const point = new T.Vector3()
    for (const { geometry, copies } of pieces) {
      const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), t = geometry.getAttribute('uv')
      const corners = geometry.index?.array
      for (const pose of copies) {
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(pose).toArray(position, (from + i) * 3)
          point.fromBufferAttribute(n, i).transformDirection(pose).toArray(normal, (from + i) * 3)
          if (uv) {
            uv[(from + i) * 2] = t.getX(i)
            uv[(from + i) * 2 + 1] = t.getY(i)
          }
        }
        for (let i = 0; i < (corners?.length ?? p.count); i++) index[cursor++] = from + (corners ? corners[i] : i)
        from += p.count
      }
    }
    const mesh = new T.BufferGeometry().setIndex(new T.BufferAttribute(index, 1))
    mesh.setAttribute('position', new T.BufferAttribute(position, 3))
    mesh.setAttribute('normal', new T.BufferAttribute(normal, 3))
    if (uv) mesh.setAttribute('uv', new T.BufferAttribute(uv, 2))
    mesh.userData = { ...pieces[0].geometry.userData }
    root.add(new T.Mesh(mesh, material))
  }
  return poses.reduce((n, group) => n + group.length, 0)
}

function libraryName(name: string): LibraryName {
  if (!isLibraryName(name)) throw Error('custom.textures takes ' + LIBRARY.join(', '))
  return name
}

/** The tint that brings a texture's average to a color, or as near as it gets: a tint only darkens. */
function tintOver(name: LibraryName, shade: string): string {
  const want = new T.Color(shade)
  const own = new T.Color(scan(name).average)
  return '#' + new T.Color(Math.min(1, want.r / own.r), Math.min(1, want.g / own.g), Math.min(1, want.b / own.b)).getHexString()
}

function gamePerimeter({ spec: { width, depth }, route, arrival }: DistrictPlan, ground: T.Group, material: T.Material) {
  // The camera fades the sky near the avatar. Leave room wherever the map permits it.
  const clearings = [...route, { ...arrival, radius: 0.35 }]
  const inset = (distance: (p: typeof arrival) => number) =>
    Math.max(0, Math.min(1.25, ...clearings.map(p => distance(p) - p.radius)))
  const left = inset(p => p.x), right = width - inset(p => width - p.x)
  const near = inset(p => p.z), far = depth - inset(p => depth - p.z)
  const x = (left + right) / 2, z = (near + far) / 2
  const jumpClearance = 12
  const height = new T.Box3().setFromObject(ground).max.y + jumpClearance
  const wall = (length: number, turn: number, x: number, z: number) =>
    new T.PlaneGeometry(length, height).rotateY(turn).translate(x, height / 2, z)
  const sides = mergeGeometries([
    wall(right - left, 0, x, near), wall(right - left, Math.PI, x, far),
    wall(far - near, Math.PI / 2, left, z), wall(far - near, -Math.PI / 2, right, z)
  ])
  const boundary = new T.Mesh(sides, material)
  boundary.name = 'Perimeter_collider'
  return { boundary, left, right, near, far }
}

function ownGround(root: T.Group, plan: DistrictPlan, make: Ground, surface: Surface, looks: Looks) {
  const own = plan.spec.custom!
  const materials: Looks = {}
  const washes = new Map<T.Material, string>()
  for (const kind of SURFACES) {
    const given = looks[kind]
    const from = kind === 'shore' ? 'path' : kind
    const texture = own.textures[from]
    const shade = own[from] ?? own.ground
    if (given) {
      if (given instanceof T.MeshStandardMaterial) for (const map of [given.map, given.normalMap, given.roughnessMap, given.metalnessMap, given.emissiveMap])
        if (map) map.wrapS = map.wrapT = T.RepeatWrapping
      materials[kind] = given
    } else if (texture) {
      const name = libraryName(texture)
      // a fully metallic floor mirrors the sky and turns black
      materials[kind] = surface(name, { color: tintOver(name, shade), metalness: Math.min(0.3, scan(name).metalness) })
    } else {
      const plain = new T.MeshStandardMaterial({ color: shade })
      washes.set(plain, shade)
      materials[kind] = plain
    }
  }
  const options = districtOptions(plan)
  const land = make({ ...options, materials })
  const field = plan.spec.map && terrainField(options)
  const trees = canopySites(plan, land.heightAt, field)
  const wear = own.wear ?? 0.8
  const paint = field && wear > 0 && washes.has(materials.ground!) && washes.has(materials.path!) &&
    paintGround(field, plan.spec.seed, own, wear, trees)
  const { wash } = craft(new T.Group(), [])
  land.group.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (paint && (node.material === materials.ground || node.material === materials.path)) return paint(node)
    const shade = washes.get(node.material)
    const kind = node.material === materials.ground ? 'ground' : node.material === materials.path ? 'path' : undefined
    if (kind && !looks[kind] && field && field.areas.some(a => a.atmosphere?.[kind])) {
      const texture = own.textures[kind]
      const areas = field.areas.map(a => {
        const hex = a.atmosphere?.[kind] ?? own[kind]
        return { ...a, values: new T.Color(texture ? tintOver(libraryName(texture), hex) : hex).toArray() }
      })
      if (shade) wash(node, '#ffffff')
      const pos = node.geometry.getAttribute('position')
      const colors = new Float32Array(3 * pos.count)
      for (let i = 0; i < pos.count; i++) colors.set(blendAreas(areas, pos.getX(i), pos.getZ(i)), i * 3)
      node.geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
      node.material = node.material.clone()
      node.material.color.set(0xffffff)
      node.material.vertexColors = true
      return
    }
    if (shade) wash(node, shade)
  })
  root.add(land.group)
  if (plan.spec.map && plan.spec.map.edge !== 'open') {
    const perimeter = gamePerimeter(plan, land.group, materials.ground!)
    root.add(perimeter.boundary)
    if (own.skyline && own.skyline !== 'none' && plan.spec.map.edge !== 'drop')
      root.add(skyline(plan.spec, perimeter, land.heightAt))
  }
  return {
    trees: trees.map((at) => at.map((n) => Math.round(n * 10) / 10)),
    // the ground beside a sloping path is not at the path's height
    lamps: districtLamps(plan).map(({ x, z }) => [x, land.heightAt(x, z), z].map((n) => Math.round(n * 100) / 100))
  }
}

export function generateDistrict(
  root: T.Group,
  clips: unknown[],
  input: unknown,
  layer: DistrictLayer,
  make: Ground,
  surface: Surface,
  looks: Looks = {},
  onGround?: (custom: NonNullable<DistrictSpec['custom']>) => void
) {
  const plan = planDistrict(input)
  if (plan.spec.custom) {
    if (layer !== 'ground') throw Error('A custom district has only its ground. Every other piece is its own model.')
    const spots = ownGround(root, plan, make, surface, looks)
    onGround?.(plan.spec.custom)
    return spots
  }
  if (layer === 'ground') root.add(make(districtOptions(plan)).group)
  else if (layer === 'street') street(root, plan, surface)
  else if (layer === 'weather' && plan.spec.weather !== 'clear') weather(root, clips, plan)
  else if (typeof layer === 'number' && Number.isInteger(layer) && layer >= 0 && layer < 4) {
    const { building } = architecture(plan.spec, surface)
    for (const lot of plan.lots.slice(layer * 8, layer * 8 + 8)) building(root, lot)
  } else throw Error('Use ground, street, a block index or a requested weather layer')
  return { lots: plan.lots.length, landmark: plan.route[plan.route.length - 1], arrival: plan.arrival, palette: plan.spec }
}
