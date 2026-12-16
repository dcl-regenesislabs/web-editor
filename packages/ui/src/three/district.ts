import * as T from 'three'
import { districtSample, planDistrict, type DistrictPlan, type DistrictLayer } from '@dcl-editor/contract'
import { architecture, type Surface } from './district-architecture'
import { seededRandom } from './model-geometry'
import { terrainField, type TerrainOptions, type Terrain } from './model-terrain'
import { plantBorder } from './plant-border'
import { terrainTheme } from './terrain-themes'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Ground = (
  options: TerrainOptions & { theme: string; ground?: string; path?: string; colors: { ground: string; path: string } }
) => Terrain

export function districtOptions(plan: DistrictPlan): Parameters<Ground>[0] {
  const { spec, route, pathWidth, pond, lots } = plan
  const urban = spec.setting === 'city'
  const routeAreas = route.map((point) => ({ ...point, blend: 1.4, through: urban || spec.approach === 'vista' || point.name !== 'Landmark' }))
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
  const relief = urban ? 0 : spec.theme === 'snow' ? 2 : 1.4
  return {
    theme: spec.theme,
    style: terrainTheme(spec.theme)?.style,
    seed: spec.seed,
    size: [spec.width, spec.depth],
    relief,
    sightline: [route[0].name, route[3].name],
    ...(spec.setting === 'landscape' ? { grove: 'Landmark', cliff: 1.2 } : {}),
    edge: urban ? 'open' : 'rim',
    ...(urban
      ? {
          ground: 'cobblestone',
          path: 'stone-blocks',
          colors: { ground: wet ? '#656f82' : '#aba39b', path: wet ? '#4a5564' : '#83807b' }
        }
      : { colors: { ground: spec.theme === 'autumn' ? '#d7ac6e' : '#f6eadb', path: '#dfc5a7' } }),
    areas: [...routeAreas, ...(pond ? [{ ...pond, blend: 2.2 }] : []), ...platform],
    paths: route.slice(1).map((b, i) => ({ from: route[i].name, to: b.name, width: pathWidth })),
    rim: urban ? false : spec.setting === 'landscape'
      ? { height: 3.2 + spec.rise, width: Math.min(15, spec.width * 0.23) }
      : { height: 9 + spec.rise, width: Math.min(11, spec.width * 0.18) },
    trees: spec.canopy ?? (urban ? 0 : 19),
    boulders: urban ? 0 : 17
  }
}

function street(g: T.Group, plan: DistrictPlan, surface: Surface) {
  const { sample } = terrainField(districtOptions(plan))
  // Follow the actual terrain triangles, including where smooth ramps cross cell edges.
  const step = Math.max(1, Math.ceil(Math.max(plan.spec.width, plan.spec.depth) / 96))
  function height(x: number, z: number) {
    const a = Math.floor(x / step) * step,
      b = Math.floor(z / step) * step
    const u = (x - a) / step,
      v = (z - b) / step
    const left = sample(a, b + step).h,
      right = sample(a + step, b).h
    return u + v <= 1
      ? (1 - u - v) * sample(a, b).h + u * right + v * left
      : (u + v - 1) * sample(a + step, b + step).h + (1 - u) * left + (1 - v) * right
  }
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

export function generateDistrict(
  root: T.Group,
  clips: unknown[],
  input: unknown,
  layer: DistrictLayer,
  make: Ground,
  surface: Surface
) {
  const plan = planDistrict(input)
  if (layer === 'ground') root.add(make(districtOptions(plan)).group)
  else if (layer === 'street') street(root, plan, surface)
  else if (layer === 'weather' && plan.spec.weather !== 'clear') weather(root, clips, plan)
  else if (typeof layer === 'number' && Number.isInteger(layer) && layer >= 0 && layer < 4) {
    const { building } = architecture(plan.spec, surface)
    for (const lot of plan.lots.slice(layer * 8, layer * 8 + 8)) building(root, lot)
  } else throw Error('Use ground, street, a block index or a requested weather layer')
  return { lots: plan.lots.length, landmark: plan.route[3], arrival: plan.arrival, palette: plan.spec }
}
