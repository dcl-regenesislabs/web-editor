import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bounded, count, keepUVs, rock, seededRandom } from './model-geometry'
import { MAX_CANOPY, MAX_TERRAIN_SIDE } from '../../../contract/src/district'
import { MODEL_LIMITS } from './protocol'
import { treeKind, understoryPlant, type TreeKind } from './model-nature'
import { skyIslands } from './sky-islands'
import { markFork } from './trail-pennants'

export interface TerrainArea { name: string; x: number; z: number; radius: number; height: number; blend?: number; through?: boolean; lake?: boolean; footprint?: { width: number; depth: number } }
export interface TerrainPath { from: string; to: string; width?: number; bend?: number }
const TERRAIN_EDGES = ['rim', 'sea', 'drop', 'open'] as const
const TERRAIN_STYLES = ['hills', 'dunes', 'ridges', 'terraces'] as const
const FEATURE_KINDS = ['volcano', 'mesa', 'spire', 'crater'] as const
export type TerrainEdge = (typeof TERRAIN_EDGES)[number]
export type TerrainStyle = (typeof TERRAIN_STYLES)[number]
export interface TerrainFeature { kind: (typeof FEATURE_KINDS)[number]; x: number; z: number; radius: number; height: number }
export interface TerrainOptions {
  skyIslands?: boolean
  size: [number, number]
  seed?: number
  relief?: number
  edge?: TerrainEdge
  style?: TerrainStyle
  rim?: { height: number; width: number } | false
  sea?: { level?: number; width?: number; water?: boolean }
  floodLevel?: number
  horizon?: { height?: number } | false
  features?: TerrainFeature[]
  base?: number
  areas?: TerrainArea[]
  paths?: TerrainPath[]
  winding?: boolean
  cliff?: number
  trees?: number
  grove?: string
  understory?: boolean
  nightTrails?: boolean
  gradedTrails?: boolean
  raceTrails?: boolean
  raceExits?: boolean
  jetRows?: string[]
  pennants?: [string, string, string]
  sightline?: [string, string, ...string[]]
  clearTrailViews?: boolean
  /** the kind of tree the scatter grows: the materials' tree builds it */
  tree?: TreeKind
  boulders?: number
}
export interface TerrainMaterials {
  ground: THREE.Material
  rock: THREE.Material
  path: THREE.Material
  water: THREE.Material
  shore: THREE.Material
  lava: THREE.Material
  haze: THREE.Material
  foam: THREE.Material
  plants?: { leaf: THREE.Material; sprig: THREE.Material }
  tree: (options: { height: number; width: number; branches: number; leaves: number; seed: number; kind?: TreeKind }, triangles: number) => THREE.Object3D
}
export interface Terrain {
  group: THREE.Group
  heightAt: (x: number, z: number) => number
  areas: { name: string; x: number; z: number; height: number }[]
  trails: { from: string; to: string; width: number; points: [number, number, number][] }[]
  markerSites: () => [number, number, number][]
  pennants?: boolean
  exits?: { area: string; x: number; y: number; z: number; radius: number; vents?: [number, number, number][] }[]
  steepestPath: number
  /** the sea's surface height and how deep the open water off the coast is, for the Sea that covers it */
  sea: { level: number; depth: number } | null
}

// a walkable ramp rises at most this much per metre
const RAMP = 0.6
// Zero slope at both landings keeps the route tangent to the approach.
const bow = (t: number) => 16 * t * t * (1 - t) * (1 - t)

function trailPoint(a: TerrainArea, b: TerrainArea, length: number, along: number, across: number) {
  const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length
  return { x: a.x + dx * along + dz * across, z: a.z + dz * along - dx * across }
}

const smooth = (t: number): number => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)

function oneOf<T extends string>(choices: readonly T[], value: unknown, what: string): T {
  if (!(choices as readonly unknown[]).includes(value)) throw new Error(`${what} is one of ${choices.join(', ')}, not ${String(value)}.`)
  return value as T
}

// Ground for a whole scene, with x and z from the model's origin: place it at the scene's corner.
export function terrainField(options: TerrainOptions) {
  const [W, D] = options.size
  bounded(W, 'size', 8, MAX_TERRAIN_SIDE); bounded(D, 'size', 8, MAX_TERRAIN_SIDE)
  const rand = seededRandom(options.seed ?? 1)
  const relief = bounded(options.relief ?? 1.2, 'relief', 0, 20)
  const edgeKind = oneOf(TERRAIN_EDGES, options.edge ?? (options.rim === false ? 'open' : 'rim'), 'edge')
  const style = oneOf(TERRAIN_STYLES, options.style ?? 'hills', 'style')
  const rim = edgeKind !== 'rim' || options.rim === false ? null : options.rim ?? { height: 12, width: Math.min(10, Math.min(W, D) / 6) }
  if (rim !== null) { bounded(rim.height, 'rim height', 0, 40); bounded(rim.width, 'rim width', 1, Math.min(W, D) / 2) }
  // the sea stands well above 0 so its water has depth over the seabed
  const seaLevel = bounded(options.sea?.level ?? 3, 'sea level', 0.2, 10)
  const coast = bounded(options.sea?.width ?? Math.min(W, D) / 3, 'sea width', 2, Math.min(W, D) / 2)
  // land must stand clear of the sea, and a drop needs height to fall from
  const floor = edgeKind === 'sea' ? seaLevel + 0.8 : edgeKind === 'drop' ? 3 : 0
  // a dune's lee face is steep sand, not rock
  const cliff = bounded(options.cliff ?? (style === 'dunes' ? 1.4 : 0.75), 'cliff', 0, 100)
  if (options.tree !== undefined) treeKind(options.tree)
  // written so a missing or NaN coordinate fails too
  const inside = (x: number, z: number): boolean => x >= 0 && x <= W && z >= 0 && z <= D
  const base = floor + bounded(options.base ?? 0, 'base', 0, 30)
  const features = options.features ?? []
  count(features.length, 'features', 0, 12)
  for (const f of features) {
    oneOf(FEATURE_KINDS, f.kind, "A feature's kind")
    if (!inside(f.x, f.z)) throw new Error(`The ${f.kind} at ${f.x}, ${f.z} lies outside the terrain's ${W} x ${D} m.`)
    bounded(f.radius, 'feature radius', 2, 200); bounded(f.height, 'feature height', 1, 80)
  }
  const areas = options.areas ?? []
  count(areas.length, 'areas', 0, 40)
  function distance(a: TerrainArea, x: number, z: number) {
    if (!a.footprint) return Math.hypot(x - a.x, z - a.z) - a.radius
    return Math.hypot(Math.max(0, Math.abs(x - a.x) - a.footprint.width / 2), Math.max(0, Math.abs(z - a.z) - a.footprint.depth / 2))
  }
  for (const a of areas) {
    if (!inside(a.x, a.z)) throw new Error(`Area ${a.name} at ${a.x}, ${a.z} lies outside the terrain's ${W} x ${D} m.`)
    bounded(a.radius, 'radius', 1, 200); bounded(a.height, 'height', -2, 60)
    if (a.footprint !== undefined) {
      bounded(a.footprint.width, 'footprint width', 1, W)
      bounded(a.footprint.depth, 'footprint depth', 1, D)
    }
    if (a.blend !== undefined) bounded(a.blend, 'blend', 0.5, 50)
    if (a.lake === true && a.height < 1.2) throw new Error(`Lake ${a.name} needs a height of at least 1.2 m: its bed sits 1.2 m below the water.`)
  }
  const byName = new Map(areas.map((a) => [a.name, a]))
  if (byName.size !== areas.length) throw new Error(`Each area needs its own name: ${areas.find((a, k) => areas.findIndex((b) => b.name === a.name) !== k)?.name} is used twice.`)
  if (edgeKind === 'sea') {
    for (const a of areas) if (a.height < seaLevel + 0.3) throw new Error(`Area ${a.name} at ${a.height} m is under the sea, whose level is ${seaLevel} m: raise it above ${seaLevel + 0.3} m.`)
  }
  // Keep a path wider than the cell diagonal so even an off-grid bend gets sampled.
  const step = Math.max(1, Math.ceil(Math.sqrt(W * D) / 96))
  const trailWidth = Math.max(4, Math.ceil(step * Math.SQRT2))
  const routeRandom = seededRandom((options.seed ?? 1) ^ 0x18a65)
  const segments = (options.paths ?? []).map((p) => {
    const a = byName.get(p.from), b = byName.get(p.to)
    if (a === undefined || b === undefined) throw new Error(`Path ${p.from} to ${p.to} names an area that is not in areas.`)
    const w = bounded(p.width ?? trailWidth, 'path width', 1, 20)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const run = Math.max(0, length - a.radius - b.radius)
    const limit = Math.min(run * 0.2, 12)
    const requested = p.bend === undefined ? undefined : bounded(p.bend, 'path bend', -limit, limit)
    const offset = requested ?? (options.winding && run > 7 ? (routeRandom() < 0.5 ? -1 : 1) * limit * (0.6 + routeRandom() * 0.4) : 0)
    const clear = (bend: number) => {
      const margin = w / 2 + 1.5
      for (let step = 0; step <= Math.ceil(run); step++) {
        const t = step / Math.ceil(run)
        const point = trailPoint(a, b, length, a.radius + run * t, bend * bow(t))
        if (Math.min(point.x, point.z, W - point.x, D - point.z) < margin ||
          areas.some(other => other !== a && other !== b && distance(other, point.x, point.z) < margin)) return false
      }
      return true
    }
    let bend = offset
    if (bend && !clear(bend)) {
      if (requested !== undefined) throw Error(`The bend from ${p.from} to ${p.to} crosses another area or leaves the terrain. Reduce or reverse it.`)
      bend = clear(-bend) ? -bend : 0
    }
    return { a, b, w, bend }
  })
  // the ramp runs between the two areas' edges, and smoothstep is steepest at 1.5x its mean
  const runOf = ({ a, b }: (typeof segments)[number]): number => Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z) - a.radius - b.radius)
  const slopeOf = (s: (typeof segments)[number]): number => Math.abs(s.b.height - s.a.height) / runOf(s) * 1.5
  const steepestPath = Math.max(0, ...segments.map(slopeOf))
  for (const s of segments) {
    const { a, b } = s
    const run = runOf(s)
    if (slopeOf(s) > RAMP) {
      throw new Error(`The path from ${a.name} to ${b.name} is too steep to walk: it climbs ${Math.abs(b.height - a.height)} m in ${run.toFixed(1)} m. Move the areas apart or bring their heights closer (at most ${(RAMP / 1.5).toFixed(2)} m per metre on average).`)
    }
  }

  const lattice = Array.from({ length: 64 * 64 }, () => rand())
  const noise = (x: number, z: number): number => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = smooth(x - xi), fz = smooth(z - zi)
    const v = (i: number, j: number): number => lattice[(i & 63) * 64 + (j & 63)]
    const a = v(xi, zi) + (v(xi + 1, zi) - v(xi, zi)) * fx
    const b = v(xi, zi + 1) + (v(xi + 1, zi + 1) - v(xi, zi + 1)) * fx
    return a + (b - a) * fz
  }
  const fbm = (x: number, z: number): number => noise(x / 9, z / 9) * 0.6 + noise(x / 4, z / 4) * 0.3 + noise(x / 2, z / 2) * 0.1
  const dune = rand() * Math.PI
  const relief01 = (x: number, z: number): number => {
    const n = fbm(x, z)
    if (style === 'dunes') {
      // long crests across the wind: a gentle windward rise and a short lee slope
      const u = (x * Math.cos(dune) + z * Math.sin(dune) + noise(x / 15, z / 15) * 10) / 14
      const f = u - Math.floor(u)
      return 0.75 * (f < 0.65 ? smooth(f / 0.65) : smooth((1 - f) / 0.35)) + 0.25 * n
    }
    if (style === 'ridges') {
      const r = 1 - Math.abs(2 * noise(x / 13 + 3, z / 13 + 5) - 1)
      return r * r * 0.8 + n * 0.2
    }
    return n
  }
  const shape = (f: TerrainFeature, x: number, z: number): number => {
    const d = Math.hypot(x - f.x, z - f.z) / f.radius
    if (d >= 1) return 0
    const rough = (noise(x / 3 + f.x, z / 3 + f.z) - 0.5) * f.height * 0.06
    if (f.kind === 'volcano') {
      const crater = 0.2
      const cone = f.height * Math.pow(1 - Math.max(d, crater), 1.15) / Math.pow(1 - crater, 1.15) * smooth((1 - d) * 4)
      return cone - (d < crater ? Math.min(f.height * 0.3, 6) * (1 - (d / crater) ** 2) : 0) + rough
    }
    if (f.kind === 'mesa') return f.height * smooth((1 - d) / 0.2) + rough * smooth((1 - d) / 0.2)
    if (f.kind === 'spire') return f.height * Math.pow(1 - d, 2.4) + rough * 2
    return f.height * (0.35 * Math.exp(-(((d - 0.82) / 0.12) ** 2)) - smooth(1 - d / 0.72))
  }
  const along = (x: number, z: number, s: (typeof segments)[number]): { d: number; h: number } => {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z
    const len = Math.hypot(dx, dz) || 1
    const t = Math.max(0, Math.min(1, ((x - s.a.x) * dx + (z - s.a.z) * dz) / (len * len)))
    // the ramp spans the gap between the areas, so each area stays flat to its radius
    const start = s.a.radius / len, end = 1 - s.b.radius / len
    const u = end > start ? Math.max(0, Math.min(1, (t - start) / (end - start))) : t
    const ramp = end > start ? smooth(u) : t
    const center = trailPoint(s.a, s.b, len, t * len, s.bend * bow(u))
    return { d: Math.hypot(x - center.x, z - center.z), h: s.a.height + (s.b.height - s.a.height) * ramp }
  }
  const sample = (x: number, z: number): { h: number; onPath: number } => {
    const edge = Math.min(x, z, W - x, D - z)
    let lift = (relief01(x, z) - 0.5) * 2 * relief
    if (style === 'terraces') {
      // risers span several cells, so each step reads as a ledge rather than a jagged seam
      const rise = Math.max(1.6, relief * 0.6)
      const k = (lift + relief) / rise
      const f = k - Math.floor(k)
      lift = (Math.floor(k) + smooth((f - 0.55) / 0.45)) * rise - relief
    }
    let h = base + lift
    for (const f of features) h += shape(f, x, z)
    if (edgeKind === 'sea') {
      // a ragged coast: the land runs down through the shallows to the seabed
      const reach = coast * (0.55 + 0.9 * noise(x / 19 + 11, z / 19 + 4))
      h += (0.05 - h) * smooth(1 - edge / reach)
    } else if (edgeKind === 'drop') {
      const reach = Math.min(W, D) / 10 * (0.6 + 0.8 * noise(x / 17 + 2, z / 17 + 9))
      h += (0.05 - h) * smooth((1 - edge / reach) * 3)
    }
    if (rim !== null) {
      // the rim rises and dips along the border, so it reads as hills rather than a wall
      const swell = 0.45 + 0.9 * noise(x / 23 + 7, z / 23 + 3)
      h += rim.height * swell * smooth(1 - edge / rim.width) * (0.7 + 0.6 * fbm(x * 1.7, z * 1.7))
      h += 1.5 * smooth(1 - edge / rim.width)
    }
    let weight = 0, target = 0, inArea = false, pad = Infinity
    for (const a of areas) {
      const edgeDistance = distance(a, x, z)
      const k = 1 - smooth(edgeDistance / (a.blend ?? 5))
      if (k > weight) { weight = k; target = a.lake === true ? a.height - 1.2 : a.height }
      if (a.through) continue
      if ((options.nightTrails || options.raceTrails) && !a.lake && !a.footprint) pad = Math.min(pad, edgeDistance + a.radius * 0.55)
      else if (k > 0.98) inArea = true
    }
    // onPath: metres inside the nearest path's edge, negative outside, so a boundary can be placed between samples
    let onPath = -Infinity
    for (const s of segments) {
      const { d, h: ph } = along(x, z, s)
      // Keep the samples just outside a race lane on grade so a grid diagonal can't cut into the turn.
      const shoulder = options.gradedTrails || options.raceTrails ? step : 0
      const k = 1 - smooth((d - s.w / 2 - shoulder) / 6)
      if (k > weight) { weight = k; target = ph }
      onPath = Math.max(onPath, s.w / 2 + (options.nightTrails || options.raceTrails ? 0 : 0.75) - d)
    }
    return { h: Math.max(0, h + (target - h) * weight), onPath: inArea ? -1 : Math.min(pad, onPath) }
  }

  const nx = Math.ceil(W / step), nz = Math.ceil(D / step)
  const grid: ReturnType<typeof sample>[] = []
  function vertex(i: number, j: number) {
    const index = j * (nx + 1) + i
    return grid[index] ??= sample(Math.min(W, i * step), Math.min(D, j * step))
  }

  // Use the same diagonal as the mesh, including partial cells at the far edges.
  function heightAt(x: number, z: number) {
    if (!inside(x, z)) return sample(x, z).h
    const i = Math.min(nx - 1, Math.floor(x / step)), j = Math.min(nz - 1, Math.floor(z / step))
    const u = (x - i * step) / Math.min(step, W - i * step)
    const v = (z - j * step) / Math.min(step, D - j * step)
    const left = vertex(i, j + 1).h, right = vertex(i + 1, j).h
    return u + v <= 1
      ? (1 - u - v) * vertex(i, j).h + u * right + v * left
      : (u + v - 1) * vertex(i + 1, j + 1).h + (1 - u) * left + (1 - v) * right
  }
  return { W, D, rand, areas, features, segments, along, distance, sample, steepestPath, edgeKind, base, seaLevel, cliff,
    step, nx, nz, vertex, heightAt }
}

export function terrain(options: TerrainOptions, materials: TerrainMaterials): Terrain {
  if (options.nightTrails && materials.path instanceof THREE.MeshStandardMaterial) {
    const path = materials.path.clone()
    path.name += '_Moonlit'
    path.emissiveMap = path.map
    path.emissive.set('#1c2741')
    materials = { ...materials, path }
  }
  if (!options.skyIslands) return landscape(options, materials)
  const ground = skyIslands(terrainField({ ...options, edge: 'open' }), materials)
  if (options.pennants) markFork(ground, options.areas ?? [], options.size, options.pennants)
  return ground
}

function landscape(options: TerrainOptions, materials: TerrainMaterials): Terrain {
  const { W, D, rand, areas, features, segments, along, distance, steepestPath, edgeKind, base, seaLevel, cliff,
    step, nx, nz, vertex, heightAt } = terrainField(options)
  const exits = options.raceExits && options.raceTrails ? areas.slice(1, -1).flatMap((area, i) => {
    const links = segments.filter(s => s.a === area || s.b === area)
    const next = links.filter(s => areas.indexOf(s.a === area ? s.b : s.a) > i + 1)
    if (links.length !== 2 || next.length !== 1 || area.lake) return []
    const edge = next[0]
    const target = edge.a === area ? edge.b : edge.a
    const length = Math.hypot(target.x - area.x, target.z - area.z)
    const run = length - area.radius - target.radius
    const radius = edge.w / 2 + 0.8
    const d = radius + 2
    if (run < d * 2) return []
    const center = (s: number) => trailPoint(area, target, length, area.radius + s,
      (edge.a === area ? 1 : -1) * edge.bend * bow(s / run))
    const { x, z } = center(d)
    if (segments.some(other => other !== edge && along(x, z, other).d < other.w / 2 + radius)) return []
    const a = center(d - 0.5), b = center(d + 0.5)
    const norm = Math.hypot(b.x - a.x, b.z - a.z)
    const vents: [number, number, number][] = []
    if (options.jetRows?.includes(area.name)) {
      const span = edge.w + 2.4
      const count = Math.ceil(span / 1.5)
      for (let n = 0; n < count; n++) {
        const across = span * ((n + 0.5) / count - 0.5)
        const p = trailPoint(area, target, length, area.radius - 0.5, across)
        vents.push([p.x, heightAt(p.x, p.z), p.z])
      }
      if (vents.some(([vx, vy, vz]) => vx < 1 || vz < 1 || vx > W - 1 || vz > D - 1 ||
        Math.abs(vy - area.height) > 0.4 || Math.hypot(vx - x, vz - z) <= radius + 1)) vents.length = 0
    }
    return [{ area: area.name, x, y: heightAt(x, z), z, radius, dx: (b.x - a.x) / norm, dz: (b.z - a.z) / norm, vents }]
  }) : []
  type Kind = 'rock' | 'path' | 'shore' | 'ground'
  // how far each surface's own test passes at a corner (positive: it applies), in priority order
  type Corner = { x: number; y: number; z: number; kind: Kind; rock: number; path: number; shore: number }
  const PRIORITY: Kind[] = ['path', 'rock', 'shore', 'ground']
  const heightOf = (i: number, j: number): number => vertex(Math.max(0, Math.min(nx, i)), Math.max(0, Math.min(nz, j))).h
  const corner = (i: number, j: number): Corner => {
    const s = vertex(i, j)
    // slope at the vertex, over two cells, so rock follows the land's shape rather than single triangles
    const slope = Math.hypot(heightOf(i + 1, j) - heightOf(i - 1, j), heightOf(i, j + 1) - heightOf(i, j - 1)) / (2 * step)
    const rock = slope - cliff, path = s.onPath, shore = edgeKind === 'sea' ? seaLevel + 0.7 - s.h : -1
    // The slope sample includes cliffs beside the walkable ramp.
    const kind: Kind = path > 0 ? 'path' : rock > 0 ? 'rock' : shore > 0 ? 'shore' : 'ground'
    return { x: Math.min(W, i * step), y: s.h, z: Math.min(D, j * step), kind, rock, path, shore }
  }
  // where between two corners of different surfaces the boundary falls: where the stronger surface's test reaches 0
  const boundary = (u: Corner, v: Corner): Corner => {
    const first = PRIORITY.indexOf(u.kind) < PRIORITY.indexOf(v.kind) ? u : v
    const other = first === u ? v : u
    const key = first.kind as Exclude<Kind, 'ground'>
    const fu = first[key], fv = other[key]
    const t = Number.isFinite(fv) && fu !== fv ? Math.min(0.95, Math.max(0.05, fu / (fu - fv))) : 0.5
    const lerp = (a: number, b: number) => a + (b - a) * t
    return { ...first, x: lerp(first.x, other.x), y: lerp(first.y, other.y), z: lerp(first.z, other.z), path: 0 }
  }
  const surfaces = { ground: [] as number[], rock: [] as number[], path: [] as number[], shore: [] as number[], trim: [] as number[] }
  const write = (kind: keyof typeof surfaces, p: Corner[]): void => {
    const [a, b, c] = p
    const e1 = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), e2 = new THREE.Vector3(c.x - a.x, c.y - a.y, c.z - a.z)
    const n = e1.cross(e2)
    // cliffs take their texture on the face, so it is not stretched down the drop
    const vertical = Math.abs(n.y) < Math.max(Math.abs(n.x), Math.abs(n.z))
    const across = Math.abs(n.x) > Math.abs(n.z) ? 'z' : 'x'
    for (const v of p) surfaces[kind].push(v.x, v.y, v.z, vertical ? v[across] : v.x, vertical ? v.y : v.z)
  }
  // Cut markings into existing triangles so the collision surface and visible track stay identical.
  function split(p: Corner[], score: (p: Corner) => number, emitSide: (low: boolean, points: Corner[]) => void) {
    const sides = p.map(v => score(v) < 0)
    if (sides.every(side => side === sides[0])) return emitSide(sides[0], p)
    const i = sides[0] === sides[1] ? 2 : sides[0] === sides[2] ? 1 : 0
    const a = p[i], b = p[(i + 1) % 3], c = p[(i + 2) % 3]
    const cut = (v: Corner) => {
      const t = score(a) / (score(a) - score(v))
      return { ...v, x: a.x + t * (v.x - a.x), y: a.y + t * (v.y - a.y), z: a.z + t * (v.z - a.z),
        path: a.path + t * (v.path - a.path) }
    }
    const x = cut(b), y = cut(c)
    if (score(a) !== 0) emitSide(sides[i], [a, x, y])
    if (score(b) !== 0) emitSide(!sides[i], [x, b, c])
    if (score(c) !== 0) emitSide(!sides[i], [x, c, y])
  }
  function emit(kind: Kind, p: Corner[]) {
    if (kind !== 'path' || !options.raceTrails) return write(kind, p)
    const line = exits.find(e => Math.abs(p[0].x - e.x) <= e.radius + step && Math.abs(p[0].z - e.z) <= e.radius + step)
    split(p, v => v.path - 0.22, (edge, triangle) => {
      if (edge || !line) return write(edge ? 'trim' : 'path', triangle)
      const along = (v: Corner) => (v.x - line.x) * line.dx + (v.z - line.z) * line.dz
      split(triangle, v => along(v) + 0.45, (before, part) => {
        if (before) return write('path', part)
        split(part, v => along(v) - 0.45, (band, face) => write(band ? 'trim' : 'path', face))
      })
    })
  }
  // a triangle whose corners differ is cut where the surfaces meet, so their borders run smooth instead of
  // stepping along the grid's diagonals
  const tri = (p: Corner[]): void => {
    const [a, b, c] = p
    if (a.kind === b.kind && b.kind === c.kind) return emit(a.kind, p)
    if (a.kind !== b.kind && b.kind !== c.kind && a.kind !== c.kind) {
      const g: Corner = { ...a, x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3, path: 0 }
      const ab = boundary(a, b), bc = boundary(b, c), ca = boundary(c, a)
      emit(a.kind, [a, ab, g]); emit(a.kind, [a, g, ca])
      emit(b.kind, [b, bc, g]); emit(b.kind, [b, g, ab])
      emit(c.kind, [c, ca, g]); emit(c.kind, [c, g, bc])
      return
    }
    // rotate, keeping the winding, so the corner that differs comes first
    const [s, n1, n2] = b.kind !== a.kind && b.kind !== c.kind ? [b, c, a] : c.kind !== a.kind && c.kind !== b.kind ? [c, a, b] : [a, b, c]
    const x = boundary(s, n1), y = boundary(s, n2)
    emit(s.kind, [s, x, y])
    emit(n1.kind, [x, n1, n2]); emit(n1.kind, [x, n2, y])
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1)
    tri([a, c, b]); tri([b, c, d])
  }
  const group = new THREE.Group()
  const trim = options.raceTrails
    ? new THREE.MeshStandardMaterial({ color: '#ffdf99', emissive: '#ffad52', emissiveIntensity: 0.85 })
    : materials.path
  const tiles = { ground: 4, rock: 5, path: 3, shore: 4, trim: 1 }
  for (const kind of ['ground', 'rock', 'path', 'shore', 'trim'] as const) {
    const data = surfaces[kind]
    if (data.length === 0) continue
    const vertices = data.length / 5
    const position = new Float32Array(vertices * 3), uv = new Float32Array(vertices * 2)
    for (let k = 0; k < vertices; k++) {
      const index = k * 5
      position[k * 3] = data[index]
      position[k * 3 + 1] = data[index + 1]
      position[k * 3 + 2] = data[index + 2]
      uv[k * 2] = data[index + 3] / tiles[kind]
      uv[k * 2 + 1] = data[index + 4] / tiles[kind]
    }
    let geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geometry = mergeVertices(geometry)
    geometry.computeVertexNormals()
    const material = kind === 'trim' ? trim : materials[kind]
    const mesh = new THREE.Mesh(keepUVs(geometry), material)
    mesh.name = `Terrain ${kind}`
    group.add(mesh)
  }

  for (const a of areas.filter((area) => area.lake === true)) {
    const water = new THREE.Mesh(new THREE.CircleGeometry(a.radius + (a.blend ?? 5) * 0.5, 48).rotateX(-Math.PI / 2), materials.water)
    water.position.set(a.x, a.height - 0.25, a.z)
    water.name = `Water ${a.name}`
    group.add(water)
  }
  if (edgeKind === 'sea' && options.sea?.water !== false) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), materials.water)
    sea.position.set(W / 2, seaLevel, D / 2)
    sea.name = 'Water sea'
    group.add(sea)
  }
  if (edgeKind === 'sea') {
    // surf along the coast: where the ground crosses the sea's level, a strip that fades out to sea
    const foam: number[] = [], uv: number[] = []
    const y = seaLevel + 0.04, reach = 1.8
    const cross = (a: Corner, b: Corner): { x: number; z: number } | null => {
      if ((a.y - seaLevel) * (b.y - seaLevel) >= 0) return null
      const t = (seaLevel - a.y) / (b.y - a.y)
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1)
      const hits = [cross(a, b), cross(b, d), cross(d, c), cross(c, a)].filter((p): p is { x: number; z: number } => p !== null)
      if (hits.length < 2) continue
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const p = hits[k], q = hits[k + 1]
        // out to sea is down the slope
        const gx = (b.y + d.y - a.y - c.y) / 2, gz = (c.y + d.y - a.y - b.y) / 2
        const len = Math.hypot(gx, gz) || 1
        const ox = -gx / len * reach, oz = -gz / len * reach
        // a little past each end, so neighbouring pieces overlap with no gap
        const ex = (q.x - p.x) * 0.2, ez = (q.z - p.z) * 0.2
        const p0 = [p.x - ex, y, p.z - ez], q0 = [q.x + ex, y, q.z + ez]
        const p1 = [p0[0] + ox, y, p0[2] + oz], q1 = [q0[0] + ox, y, q0[2] + oz]
        const u0 = (p.x + p.z) / 3, u1 = (q.x + q.z) / 3
        foam.push(...p0, ...p1, ...q0, ...q0, ...p1, ...q1)
        uv.push(u0, 0, u0, 1, u1, 0, u1, 0, u0, 1, u1, 1)
      }
    }
    if (foam.length > 0) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(foam, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geometry.computeVertexNormals()
      const surf = new THREE.Mesh(geometry, materials.foam)
      surf.name = 'Surf'
      group.add(surf)
    }
  }
  for (const f of features.filter((feature) => feature.kind === 'volcano')) {
    // the pool's edge tucks just under the crater wall, so it fills the bowl
    const pool = f.radius * 0.13
    const wall = Math.min(...[0, 1, 2, 3, 4, 5].map((k) => heightAt(f.x + Math.cos(k) * pool, f.z + Math.sin(k) * pool)))
    const lava = new THREE.Mesh(new THREE.CircleGeometry(pool, 32).rotateX(-Math.PI / 2), materials.lava)
    lava.position.set(f.x, wall - 0.3, f.z)
    lava.name = 'Lava'
    group.add(lava)
  }
  // close up the ring reads as a wall, so it is for scenes wide enough that the border stays far off
  if (options.horizon !== undefined && options.horizon !== false) {
    // a ring of haze just inside the border hides the land outside the scene, so the world reads as endless
    const height = bounded(options.horizon?.height ?? Math.max(5, Math.min(W, D) / 14), 'horizon height', 1, 40)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true), materials.haze)
    ring.scale.set(W / 2 * 0.99, height, D / 2 * 0.99)
    ring.position.set(W / 2, (edgeKind === 'sea' ? seaLevel : base) + height / 2 - 0.3, D / 2)
    ring.name = 'Horizon'
    group.add(ring)
  }
  const trails = segments.map(({ a, b, w, bend }) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const run = length - a.radius - b.radius
    // Bound chord error on the quartic bend to a quarter of the path width.
    const steps = Math.ceil(Math.max(run / 20, Math.sqrt(16 * Math.abs(bend) / w), 1))
    const points: [number, number, number][] = []
    if (run > 0) {
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const { x, z } = trailPoint(a, b, length, a.radius + run * u, bend * bow(u))
        points.push([x, heightAt(x, z), z])
      }
    }
    return { from: a.name, to: b.name, width: w, points }
  })
  const ground: Terrain = {
    group,
    heightAt,
    trails,
    ...(exits.length && { exits: exits.map(({ area, x, y, z, radius, vents }) => ({ area, x, y, z, radius, ...(vents.length && { vents }) })) }),
    markerSites,
    areas: areas.map((a) => ({ name: a.name, x: a.x, z: a.z, height: a.height })),
    steepestPath,
    sea: edgeKind === 'sea'
      ? { level: seaLevel, depth: Math.round(10 * Math.max(...[[0, D / 2], [W, D / 2], [W / 2, 0], [W / 2, D]].map(([x, z]) => seaLevel - heightAt(x, z)))) / 10 }
      : null
  }
  for (const [x, , z] of exits.flatMap(e => e.vents)) {
    for (const [ring, material] of [[new THREE.CircleGeometry(0.46, 12), materials.rock],
      [new THREE.RingGeometry(0.46, 0.56, 12), trim]] as const) {
      ring.rotateX(-Math.PI / 2).translate(x, 0, z)
      const vertices = ring.attributes.position
      for (let i = 0; i < vertices.count; i++) vertices.setY(i, heightAt(vertices.getX(i), vertices.getZ(i)) + 0.025)
      const vent = new THREE.Mesh(ring, material)
      vent.name = 'Trail vent'
      group.add(vent)
    }
  }
  if (options.pennants) markFork(ground, areas, options.size, options.pennants)
  const first = areas.find(a => a.name === options.sightline?.[0])
  const destinations = options.sightline?.slice(1)
  const trees = count(options.trees ?? 0, 'trees', 0, MAX_CANOPY)
  const boulders = count(options.boulders ?? 0, 'boulders', 0, 80)
  const plants = options.understory && trees ? materials.plants : undefined
  const tropical = plants && options.tree === 'palm'
  // Players aim for the visible entrance, which can be offset from the center of a clearing.
  const views = first ? areas.filter(a => a !== first && destinations?.includes(a.name))
    .map(b => ({ a: first, b, w: plants ? Math.min(7, b.radius * 0.55) : 0.8, bend: 0 })) : []
  const sightlines = options.clearTrailViews
    ? [...views, ...segments.filter(s => s.bend !== 0).map(s => ({ ...s, bend: 0, w: s.w / 2 }))]
    : views
  const grove = areas.find((a) => a.name === options.grove)
  const clear = (x: number, z: number, margin: number): boolean =>
    (grove !== undefined && edgeKind !== 'sea' || heightAt(x, z) > (edgeKind === 'sea' ? seaLevel + 0.6 : 0.3)) &&
    sightlines.every(view => along(x, z, view).d >= margin + view.w) &&
    features.every((f) => f.kind === 'crater' || Math.hypot(x - f.x, z - f.z) > f.radius * 0.75) &&
    areas.every((a) => distance(a, x, z) > margin) && segments.every((s) => along(x, z, s).d > s.w / 2 + margin)
  const scatter = (amount: number, margin: number, place: (x: number, y: number, z: number, frame: boolean) => void, frames = 0): void => {
    const placed: { x: number; z: number }[] = []
    const flanking = grove && segments.length ? Math.floor(amount * 0.48) : 0
    for (let n = 0, tries = 0; n < amount && tries < amount * 40; tries++) {
      let x = 2 + rand() * (W - 4), z = 2 + rand() * (D - 4)
      const frame = n < frames && tries < frames * 12
      if (frame) {
        const { a, b, w } = views[Math.floor(n / 2) % views.length]
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        if (length < 0.01) continue
        const d = a.radius + rand() * Math.min(32, Math.max(1, length - a.radius - b.radius))
        const offset = (n % 2 ? -1 : 1) * (w + margin + rand() * 5)
        const p = trailPoint(a, b, length, d, offset)
        x = p.x
        z = p.z
      } else if (n < flanking && tries < amount * 9) {
        const { a, b, w, bend } = segments[Math.floor(rand() * segments.length)]
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        if (length < 0.01) continue
        const d = rand() * length
        const run = length - a.radius - b.radius
        const u = run > 0 ? THREE.MathUtils.clamp((d - a.radius) / run, 0, 1) : 0
        const offset = (n % 2 ? -1 : 1) * (w / 2 + margin + 0.2 + 3.2 * rand())
        const p = trailPoint(a, b, length, d, offset + bend * bow(u))
        x = p.x
        z = p.z
      } else if (grove && n < Math.ceil(amount * (flanking ? 0.83 : 0.65)) && tries < amount * 16) {
        const angle = (rand() - 0.5) * 4.4
        const r = grove.radius + margin + 0.15 + rand() * 4
        x = grove.x + Math.sin(angle) * r
        z = grove.z + Math.cos(angle) * r
      }
      if (grove) {
        if (x < margin || x > W - margin || z < margin || z > D - margin) continue
        if (placed.some(p => Math.hypot(p.x - x, p.z - z) < margin)) continue
      }
      if (!clear(x, z, margin)) continue
      placed.push({ x, z })
      place(x, heightAt(x, z), z, frame); n++
    }
  }
  const centers: THREE.Vector3[] = []
  let plantCount = 0
  if (trees > 0) {
    let available = MODEL_LIMITS.triangles - 180 * boulders
    group.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        const faces = (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3
        available -= part.material.side === THREE.DoubleSide ? faces * 2 : faces
      }
    })
    // Ten leaves with four triangles each, plus the reverse faces at export.
    if (plants) plantCount = Math.min(trees * 5, Math.max(0, Math.floor((available - trees * 560) / 80)), 320)
    const perTree = Math.floor((available - 80 * plantCount) / trees)
    const variants = [0, 1, 2, 3].map((k) => materials.tree({
      kind: tropical && k % 2 ? 'broadleaf' : options.tree,
      height: tropical ? 8 + k * 2.4 : grove ? 6 + k * 1.6 : 5 + k,
      width: tropical ? 6 + k * 1.45 : grove ? 4.4 + k * 0.6 : 3 + k * 0.4,
      branches: grove && trees > 28 ? 3 : 5,
      leaves: grove ? Math.min(480, Math.floor(7100 / trees)) : 110,
      seed: 17 + k * 31
    }, perTree))
    const bounds = plants ? variants.map(tree => new THREE.Box3().setFromObject(tree).getSize(new THREE.Vector3())) : []
    const frames = plants ? Math.min(12 * views.length, Math.floor(trees / 5)) : 0
    scatter(trees, 3, (x, y, z, frame) => {
      const k = frame ? (centers.length % 3 === 2 ? 2 : 3) : Math.floor(rand() * variants.length)
      const tree = variants[k].clone()
      const radius = plants ? Math.hypot(bounds[k].x, bounds[k].z) / 2 : 0
      const s = Math.min(0.8 + rand() * 0.5, radius ? Math.min(x, z, W - x, D - z) / radius : Infinity)
      tree.scale.setScalar(s); tree.position.set(x, y - 0.1, z); tree.rotation.y = rand() * Math.PI * 2
      group.add(tree)
      if (plants) centers.push(tree.position)
    }, frames)
  }
  if (boulders > 0) {
    const shapes = [0, 1, 2].map((k) => rock({ size: [1.3, 0.8, 1], seed: 5 + k * 13, detail: 2 }))
    scatter(boulders, 1.5, (x, y, z) => {
      const s = 0.6 + rand() * 1.6
      const mesh = new THREE.Mesh(shapes[Math.floor(rand() * shapes.length)], materials.rock)
      mesh.scale.setScalar(s); mesh.position.set(x, y - 0.15 * s, z); mesh.rotation.y = rand() * Math.PI * 2
      group.add(mesh)
    })
  }
  if (plants && centers.length) {
    const random = seededRandom((options.seed ?? 1) ^ 0x63726f70)
    const shapes = [0.09, 0.19, 0.25].map((width, i) => understoryPlant(i + 41, 10, width))
    for (let i = 0, tries = 0; i < plantCount && tries < plantCount * 8; tries++) {
      const center = centers[tries % centers.length]
      const angle = random() * 2 * Math.PI
      const radius = 0.65 + random() * 4
      const x = center.x + Math.cos(angle) * radius, z = center.z + Math.sin(angle) * radius
      const scale = (tropical ? 2.8 : 1.6) * (0.28 + random() * 0.72)
      if (Math.min(x, z, W - x, D - z) < scale || !clear(x, z, scale)) continue
      if (options.floodLevel !== undefined && heightAt(x, z) + scale * 0.5 < options.floodLevel) continue
      const shape = i % shapes.length
      const plant = new THREE.Mesh(shapes[shape], shape === 2 ? plants.sprig : plants.leaf)
      plant.position.set(x, heightAt(x, z) - 0.04 * scale, z)
      plant.rotation.y = angle
      plant.scale.setScalar(scale)
      group.add(plant)
      i++
    }
  }
  function markerSites() {
    const sites: [number, number, number][] = []
    const routes = segments.map(s => {
      const length = Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z)
      const run = length - s.a.radius - s.b.radius
      return { s, length, run, count: run < 6 ? 0 : 1 + Math.ceil((run - 6) / 18) }
    })
    // Visit every exit before filling the interiors, so a long first trail can't consume all the copies.
    for (let pass = 0; pass < Math.max(0, ...routes.map(r => r.count)); pass++) {
      for (const { s, length, run, count } of routes) {
        if (pass >= count) continue
        const { a, b, bend, w } = s
        const i = pass % 2 ? count - 1 - Math.floor(pass / 2) : pass / 2
        const u = count === 1 ? .5 : (3 + i * (run - 6) / (count - 1)) / run
        for (const side of [1, -1]) {
          const shift = bend * bow(u) + side * Math.max(2.2, w / 2)
          const { x, z } = trailPoint(a, b, length, a.radius + run * u, shift)
          if (Math.min(x, z, W - x, D - z) < 1 || areas.some(area => distance(area, x, z) < 1) ||
            segments.some(other => other !== s && along(x, z, other).d < other.w / 2 + 1) ||
            sites.some(([px, , pz]) => Math.hypot(px - x, pz - z) < 6)) continue
          const y = heightAt(x, z)
          if (edgeKind === 'sea' && y <= seaLevel) continue
          if (options.floodLevel !== undefined && y <= options.floodLevel) continue
          sites.push([x, y, z])
          break
        }
      }
    }
    return sites
  }
  return ground
}
