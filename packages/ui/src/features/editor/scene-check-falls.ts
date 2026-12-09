// Falls and hazards on raised floors. A player who walks, jumps or is knocked off a raised floor near the scene's
// edge lands outside it, where nothing respawns them; a hazard whose reach covers a token, the finish, a spawn or
// the way off a roof makes players take the hit there. Measured on one recorded rooftop game, whose falls and hits
// were all found only by play. Geometry is boxes: a model's own colliders are not in the scene data.
import { entityName, nameKey } from '@scene/custom-components'
import { sceneScriptRows, type ScriptRow } from './scene-check-model'
import { builtEntities, meshKind, parcelRects, parentOf, sceneSpace, type Bounds, type Rect, type SceneSpace, type Vec3, type WorldBox } from './scene-check-space'
import type { SceneCheck, SceneCheckContext, SceneFinding } from './scene-checks'

export const FALL_CHECK_IDS = { openEdge: 'raised-edge-open', hazardReach: 'hazard-reaches-target' } as const

// a floor whose top is this high is a fall, and one this long on both sides is somewhere to stand
const RAISED = 2.0
const MIN_STAND = 1.5
// a wall or rail this far above the floor's top, within PROBE outside its edge, stops a fall
const GUARD_RISE = 0.8
const PROBE = 0.3
// the steepest top a player stands on: the mobile app's 46° (the explorer's is 46.5°)
const STEEPEST = (46 * Math.PI) / 180
// a turned box beyond an edge is a floor only if the floor still holds a player this far out, on it or the next box,
// not just a plank's end
const GOES_ON = 1.0
// a top this close to flat is a raised floor at its bounds' top: a roof a few degrees off level too, not a ramp
const LEVEL = Math.cos((5 * Math.PI) / 180)
// the movement scene's jog speed (m/s) and gravity (m/s²)
const JOG_SPEED = 8
const GRAVITY = 10
const STEP = 0.5
// a passage: another floor within this many metres off an edge, its top within PASSAGE_RISE of this one's
const PASSAGE_GAP = 6
const PASSAGE_RISE = 3
const EXIT_STRIP = 1.0
const MARKER_HALF = 0.4
const PLAYER_HEIGHT = 1.8
const HEIGHT_SLACK = 0.5
// how far a knock-back threw a player in the one game that measured it: 14 threw 7.3 m, 6 moved them 1.85 m
const THROW_AT_6 = 1.85
const THROW_AT_14 = 7.3
// a shove with no knockback to read gets the strongest one measured
const UNKNOWN_KNOCKBACK = 14
// an edge is read only this far past the parcels, as far as a passage and the strongest throw reach: nothing further
// out is in the scene, and a side as long as a stretched model would take seconds to sample
const PAST_PARCELS = PASSAGE_GAP + THROW_AT_14
// where the parcels are unknown, a side gets at most this many points, spread over all of it
const MAX_SIDE_POINTS = 2000

const RUN_PROGRESS_TARGETS = [
  { param: 'collectibleAreas', role: 'collectible', fallback: 'Orb 1, Orb 2, Orb 3, Orb 4, Orb 5' },
  { param: 'finishArea', role: 'finish', fallback: 'Finish' },
  { param: 'startMarker', role: 'spawn', fallback: 'Start Spawn' },
  { param: 'checkpointMarkers', role: 'spawn', fallback: 'Spawn 1, Spawn 2, Spawn 3' }
] as const

type Side = 'west' | 'east' | 'south' | 'north'
const SIDES: Side[] = ['west', 'east', 'south', 'north']
interface Point { x: number; z: number; dx: number; dz: number }
// square: turned by quarter turns only, so its bounds are its shape; level: its top is about flat, so it can be a raised
// floor
interface Collider { id: string; box: Bounds; square: boolean; level: boolean }
interface Edge { surface: Collider; side: Side; points: Point[]; open: number }
// what can end a jog off an edge inside the scene, and which of it is a floor the check measures for itself
interface Stops { still: Collider[]; floors: Set<string> }
interface Run { points: Point[]; step: number }
type Reach = { kind: 'box'; area: Rect } | { kind: 'disc'; x: number; z: number; radius: number }
interface Hazard { id: string; name: string; low: number; high: number; reach: Reach; by?: string; shove: boolean; hurt: boolean; knockback: number }
interface Target { role: 'collectible' | 'finish' | 'spawn' | 'exit'; label: string; area: Rect; low: number; high: number }

interface Scene {
  ctx: SceneCheckContext
  space: SceneSpace
  built: string[]
  rows: Map<string, ScriptRow[]>
  colliders: Collider[]
  // a collider that a spinning or sliding script moves → the entity holding that script: itself or a parent
  movers: Map<string, string>
  rects: Rect[] | null
  // worked out on first use: both fall checks read them in the same pass
  edges?: Edge[]
  hazards?: Hazard[]
}

const tiny = (v: number, a: Vec3): boolean => Math.abs(v) <= Math.hypot(a.x, a.y, a.z) * 1e-6

function isSquare({ axes }: WorldBox): boolean {
  return axes.every((a) => [a.x, a.y, a.z].filter((v) => !tiny(v, a)).length <= 1)
}

const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })

// a face's normal is the cross of the other two axes, which a sheet with no thickness still has for its one face
function isLevel({ axes: [u, v, w] }: WorldBox): boolean {
  return [cross(v, w), cross(w, u), cross(u, v)].some((n) => {
    const length = Math.hypot(n.x, n.y, n.z)
    return length > 0 && Math.abs(n.y) >= length * LEVEL
  })
}

// the height of a turned box's top straight above (x, z), or null where the box is not above it or its top there is
// steeper than a player stands on
function topAt({ center, axes: [u, v, w] }: WorldBox, x: number, z: number): number | null {
  const det = u.x * (v.y * w.z - v.z * w.y) + u.y * (v.z * w.x - v.x * w.z) + u.z * (v.x * w.y - v.y * w.x)
  if (Math.abs(det) < 1e-12) return null
  let low = -Infinity
  let high = Infinity
  let face: Vec3 | null = null
  // each row of the inverse gives one of the box's own coordinates at height y, which must stay within ±0.5; the row
  // that sets the top is that face's normal
  for (const row of [cross(v, w), cross(w, u), cross(u, v)]) {
    const base = (row.x * (x - center.x) - row.y * center.y + row.z * (z - center.z)) / det
    const slope = row.y / det
    if (Math.abs(slope) < 1e-12) {
      if (Math.abs(base) > 0.5 + 1e-9) return null
      continue
    }
    const a = (-0.5 - base) / slope
    const b = (0.5 - base) / slope
    low = Math.max(low, Math.min(a, b))
    if (Math.max(a, b) < high) {
      high = Math.max(a, b)
      face = row
    }
  }
  if (face === null || low > high + 1e-9) return null
  return Math.abs(face.y) >= Math.hypot(face.x, face.y, face.z) * Math.cos(STEEPEST) ? high : null
}

// where a player stands on a box straight above (x, z): a square box's bounds' top, a turned one's top face
function standAt(scene: Scene, c: Collider, x: number, z: number): number | null {
  const b = c.box
  if (c.square) return b.min.x <= x && x <= b.max.x && b.min.z <= z && z <= b.max.z ? b.max.y : null
  return topAt(scene.space.box(c.id), x, z)
}

// Both fall checks run in one pass over the same context, and that pass runs on every build: the scene, its open
// edges and its hazards are worked out once per context. A pass builds a new context, so nothing outlives it.
const scenes = new WeakMap<SceneCheckContext, Scene>()

function sceneOf(ctx: SceneCheckContext): Scene {
  const known = scenes.get(ctx)
  if (known !== undefined) return known
  const space = sceneSpace(ctx.snapshot)
  const built = builtEntities(ctx.snapshot)
  const rows = new Map<string, ScriptRow[]>()
  for (const row of sceneScriptRows(ctx.snapshot)) {
    if (row.entityId !== undefined) rows.set(row.entityId, [...(rows.get(row.entityId) ?? []), row])
  }
  const colliders = built
    .filter((id) => meshKind(ctx.snapshot[id]?.MeshCollider) === 'box' && ctx.snapshot[id]?.TriggerArea === undefined)
    .map((id) => {
      const shape = space.box(id)
      const square = isSquare(shape)
      return { id, box: space.bounds(id), square, level: square || isLevel(shape) }
    })
  const scene: Scene = { ctx, space, built, rows, colliders, movers: new Map(), rects: parcelRects(ctx.snapshot, ctx.parcels, space) }
  for (const { id } of colliders) {
    const mover = ancestorOrSelf(scene, id, (found) => found.find((row) => spins(scene, row) || slides(scene, row)))
    if (mover !== null) scene.movers.set(id, mover.id)
  }
  scenes.set(ctx, scene)
  return scene
}

const name = (scene: Scene, id: string): string => entityName(scene.ctx.snapshot, id) ?? id
const top = (c: Collider): number => c.box.max.y
const footprint = (b: Bounds): Rect => ({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z })

function text(scene: Scene, row: ScriptRow): string {
  return scene.ctx.scripts[row.path.replace(/^\.?\//, '')] ?? ''
}

function param(rows: ScriptRow[], key: string): unknown {
  let value: unknown
  for (const row of rows) for (const p of row.params) if (p.name === key) value = p.value
  return value
}

const spins = (scene: Scene, row: ScriptRow): boolean => /update\s*\(/.test(text(scene, row)) && /\.rotation\s*=/.test(text(scene, row))
const slides = (scene: Scene, row: ScriptRow): boolean => row.path.includes('moving-platform') || text(scene, row).includes('MovingPlatform')

function surfaces(scene: Scene): Collider[] {
  return scene.colliders.filter((c) => c.level && top(c) >= RAISED && c.box.max.x - c.box.min.x >= MIN_STAND && c.box.max.z - c.box.min.z >= MIN_STAND)
}

const EVERYWHERE: Rect = { x0: -Infinity, x1: Infinity, z0: -Infinity, z1: Infinity }
const NO_POINTS: Run = { points: [], step: STEP }

function extent(rects: Rect[], by: number): Rect {
  const out: Rect = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
  for (const r of rects) {
    out.x0 = Math.min(out.x0, r.x0 - by)
    out.x1 = Math.max(out.x1, r.x1 + by)
    out.z0 = Math.min(out.z0, r.z0 - by)
    out.z1 = Math.max(out.z1, r.z1 + by)
  }
  return out
}

// points STEP or less apart along the part of a side between lo and hi; further apart only past `most` of them
function samples(from: number, to: number, lo: number, hi: number, most: number, point: (along: number) => Point): Run {
  const start = Math.max(from, lo)
  const end = Math.min(to, hi)
  if (!(start < end)) return NO_POINTS
  // a turned box is a hair longer than its exact size
  const wanted = Math.max(2, Math.ceil((end - start) / STEP - 1e-6) + 1)
  const n = Math.min(wanted, most)
  const points = Array.from({ length: n }, (_, i) => point(start + ((end - start) * i) / (n - 1)))
  return { points, step: n < wanted ? (end - start) / (n - 1) : STEP }
}

function edgePoints(b: Bounds, ground: Rect, most: number): Record<Side, Run> {
  const { x0, x1, z0, z1 } = ground
  const alongZ = (x: number, dx: number): Run => x0 <= x && x <= x1 ? samples(b.min.z, b.max.z, z0, z1, most, (z) => ({ x, z, dx, dz: 0 })) : NO_POINTS
  const alongX = (z: number, dz: number): Run => z0 <= z && z <= z1 ? samples(b.min.x, b.max.x, x0, x1, most, (x) => ({ x, z, dx: 0, dz })) : NO_POINTS
  return { west: alongZ(b.min.x, -1), east: alongZ(b.max.x, 1), south: alongX(b.min.z, -1), north: alongX(b.max.z, 1) }
}

// what stays put, or moves with the floor, can close its edge
function withFloor(scene: Scene, id: string, rides: string | undefined): boolean {
  const moves = scene.movers.get(id)
  return moves === undefined || moves === rides
}

// the floor found just past an edge, `from` m up, still holds a player at (x, z), on the same box or the next
function goesOn(scene: Scene, surface: Collider, rides: string | undefined, from: number, x: number, z: number): boolean {
  return scene.colliders.some((c) => {
    if (c.id === surface.id || !withFloor(scene, c.id, rides)) return false
    const floor = standAt(scene, c, x, z)
    return floor !== null && Math.abs(floor - from) <= GOES_ON * Math.tan(STEEPEST)
  })
}

// just outside the edge: a floor going on at about the same height, or a wall or rail rising above it, either staying
// put or riding with the floor
function blocked(scene: Scene, surface: Collider, p: Point): boolean {
  const x = p.x + p.dx * PROBE
  const z = p.z + p.dz * PROBE
  const height = top(surface)
  const rides = scene.movers.get(surface.id)
  return scene.colliders.some((c) => {
    const { id, box } = c
    if (id === surface.id || !withFloor(scene, id, rides)) return false
    if (x < box.min.x - PROBE || x > box.max.x + PROBE || z < box.min.z - PROBE || z > box.max.z + PROBE) return false
    if (box.max.y >= height + GUARD_RISE && box.min.y <= height + 0.3) return true
    const floor = standAt(scene, c, x, z)
    if (floor === null || floor < height - 0.6 || floor > height + 0.4) return false
    return c.square || goesOn(scene, surface, rides, floor, p.x + p.dx * GOES_ON, p.z + p.dz * GOES_ON)
  })
}

function openEdges(scene: Scene): Edge[] {
  scene.edges ??= findOpenEdges(scene)
  return scene.edges
}

function findOpenEdges(scene: Scene): Edge[] {
  const ground = scene.rects === null ? EVERYWHERE : extent(scene.rects, PAST_PARCELS)
  const most = scene.rects === null ? MAX_SIDE_POINTS : Infinity
  const out: Edge[] = []
  for (const surface of surfaces(scene)) {
    const sides = edgePoints(surface.box, ground, most)
    for (const side of SIDES) {
      const free = sides[side].points.filter((p) => !blocked(scene, surface, p))
      if (free.length >= 2) out.push({ surface, side, points: free, open: sides[side].step * (free.length - 1) })
    }
  }
  return out
}

function least(points: Point[], metres: (p: Point) => number): number {
  let out = Infinity
  for (const p of points) out = Math.min(out, metres(p))
  return out
}

// how far out a player jogging off a floor `height` m up comes down on the ground
const landing = (height: number): number => JOG_SPEED * Math.sqrt((2 * height) / GRAVITY)

// a box's bounds are where it is only while it stands square and stays put
function stopsOf(scene: Scene): Stops {
  const still = scene.colliders.filter(({ id, square }) => square && !scene.movers.has(id))
  return { still, floors: new Set(surfaces(scene).map(({ id }) => id)) }
}

// a player jogging off the edge at p comes down past the scene's edge `outside` m away, unless on the way a wall stops
// them or they come down on a floor whose own edges are checked
function runsOut(stops: Stops, surface: Collider, p: Point, outside: number): boolean {
  const height = top(surface)
  if (outside > landing(height)) return false
  const y = (s: number): number => height - (GRAVITY / 2) * (s / JOG_SPEED) ** 2
  return !stops.still.some(({ id, box }) => {
    if (id === surface.id) return false
    const across = p.dx !== 0 ? box.min.z <= p.z && p.z <= box.max.z : box.min.x <= p.x && p.x <= box.max.x
    if (!across) return false
    const near = p.dx > 0 ? box.min.x - p.x : p.dx < 0 ? p.x - box.max.x : p.dz > 0 ? box.min.z - p.z : p.z - box.max.z
    const far = p.dx > 0 ? box.max.x - p.x : p.dx < 0 ? p.x - box.min.x : p.dz > 0 ? box.max.z - p.z : p.z - box.min.z
    if (far <= PROBE || near >= outside) return false
    const feet = y(Math.max(near, 0))
    if (stops.floors.has(id)) return box.min.y <= feet && box.max.y >= y(Math.min(far, outside))
    return box.min.y <= feet + 0.3 && box.max.y >= feet + GUARD_RISE
  })
}

// the nearest the scene's edge comes (`away`, per point) to the points of an edge that a player jogging off lands beyond
function runOut(stops: Stops, edge: Edge, away: number[]): number | null {
  let out: number | null = null
  edge.points.forEach((p, i) => {
    if ((out === null || away[i] < out) && runsOut(stops, edge.surface, p, away[i])) out = away[i]
  })
  return out
}

// metres from the point to where the parcels end, going outward: 0 when it is already outside them
function toSceneEdge(rects: Rect[], p: Point): number {
  const along = p.dx !== 0 ? p.x : p.z
  const spans = rects
    .filter((r) => (p.dx !== 0 ? r.z0 <= p.z && p.z <= r.z1 : r.x0 <= p.x && p.x <= r.x1))
    .map((r) => (p.dx !== 0 ? [r.x0, r.x1] : [r.z0, r.z1]))
  const outward = p.dx !== 0 ? p.dx : p.dz
  let end = along
  if (!spans.some(([a, b]) => a <= end && end <= b)) return 0
  for (let moved = true; moved;) {
    moved = false
    for (const [a, b] of spans) {
      const far = outward > 0 ? b : a
      if (a <= end && end <= b && (outward > 0 ? far > end : far < end)) {
        end = far
        moved = true
      }
    }
  }
  return Math.abs(end - along)
}

function throwMetres(knockback: number): number {
  return knockback >= 6 ? THROW_AT_6 + ((knockback - 6) * (THROW_AT_14 - THROW_AT_6)) / 8 : (THROW_AT_6 * knockback) / 6
}

function ancestorOrSelf(scene: Scene, id: string, test: (rows: ScriptRow[]) => ScriptRow | undefined): { id: string; row: ScriptRow } | null {
  const seen = new Set<string>()
  for (let current: string | null = id; current !== null && !seen.has(current); current = parentOf(scene.ctx.snapshot, current)) {
    seen.add(current)
    const row = test(scene.rows.get(current) ?? [])
    if (row !== undefined) return { id: current, row }
  }
  return null
}

function hazards(scene: Scene): Hazard[] {
  scene.hazards ??= findHazards(scene)
  return scene.hazards
}

function findHazards(scene: Scene): Hazard[] {
  const out: Hazard[] = []
  for (const id of scene.built) {
    if (scene.ctx.snapshot[id]?.TriggerArea === undefined) continue
    const own = scene.rows.get(id) ?? []
    const texts = own.map((row) => text(scene, row))
    const shove = texts.some((t) => t.includes('applyImpulseToPlayer'))
    const hurt = texts.some((t) => /\bdamage\s*\(/.test(t))
    if (!shove && !hurt) continue
    const set = Number(param(own, 'knockback') ?? Number.NaN)
    const declared = texts.map((t) => /knockback\s*:\s*number\s*=\s*([\d.]+)/.exec(t)).find((match) => match !== null)
    const knockback = Number.isFinite(set) ? set : declared !== undefined && declared !== null ? Number(declared[1]) : Number.NaN
    const box = scene.space.bounds(id)
    let reach: Reach = { kind: 'box', area: footprint(box) }
    let by: string | undefined
    const spinner = ancestorOrSelf(scene, id, (rows) => rows.find((row) => spins(scene, row)))
    if (spinner !== null) {
      const c = scene.space.position(spinner.id)
      const radius = Math.max(...[box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => Math.hypot(x - c.x, z - c.z))))
      reach = { kind: 'disc', x: c.x, z: c.z, radius }
      by = name(scene, spinner.id)
    }
    const slider = ancestorOrSelf(scene, id, (rows) => rows.find((row) => slides(scene, row)))
    const axis = slider === null ? undefined : param([slider.row], 'axis') ?? 'x'
    if (slider !== null && (axis === 'x' || axis === 'z')) {
      const distance = param([slider.row], 'distance')
      const d = typeof distance === 'number' ? distance : 2
      // it slides along its parent's axis, turned and stretched with that parent
      const parent = parentOf(scene.ctx.snapshot, slider.id)
      const unit: Vec3 = axis === 'x' ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }
      const along = parent === null ? unit : scene.space.box(parent).axes[axis === 'x' ? 0 : 2]
      const area = footprint(box)
      reach = { kind: 'box', area: { x0: area.x0 - Math.abs(d * along.x), x1: area.x1 + Math.abs(d * along.x), z0: area.z0 - Math.abs(d * along.z), z1: area.z1 + Math.abs(d * along.z) } }
      by = name(scene, slider.id)
    }
    out.push({
      id, name: name(scene, id), low: box.min.y, high: box.max.y, reach, by, shove, hurt,
      knockback: shove ? (Number.isFinite(knockback) ? knockback : UNKNOWN_KNOCKBACK) : 0
    })
  }
  return out
}

function distanceToReach(reach: Reach, x: number, z: number): number {
  if (reach.kind === 'disc') return Math.max(0, Math.hypot(x - reach.x, z - reach.z) - reach.radius)
  const { x0, x1, z0, z1 } = reach.area
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))
}

function reaches(reach: Reach, r: Rect): boolean {
  if (reach.kind === 'disc') {
    const x = Math.min(Math.max(reach.x, r.x0), r.x1)
    const z = Math.min(Math.max(reach.z, r.z0), r.z1)
    return Math.hypot(x - reach.x, z - reach.z) <= reach.radius
  }
  return reach.area.x0 <= r.x1 && r.x0 <= reach.area.x1 && reach.area.z0 <= r.z1 && r.z0 <= reach.area.z1
}

function what(h: Hazard): string {
  return `${h.hurt && h.shove ? 'hurts and shoves' : h.hurt ? 'hurts' : 'shoves'} players${h.by === undefined || h.by === h.name ? '' : `, swept by "${h.by}"`}`
}

export const raisedEdgeOpen: SceneCheck = (ctx) => {
  const scene = sceneOf(ctx)
  const { rects } = scene
  const shoves = hazards(scene).filter((h) => h.shove)
  const stops = stopsOf(scene)
  const out: SceneFinding[] = []
  for (const edge of openEdges(scene)) {
    const height = top(edge.surface)
    const away = rects === null ? null : edge.points.map((p) => toSceneEdge(rects, p))
    const outside = away === null ? null : away.reduce((a, b) => Math.min(a, b), Infinity)
    const runs = away === null ? null : runOut(stops, edge, away)
    const throws = shoves
      .filter((h) => h.low <= height + 2 && h.high >= height && reaches(h.reach, footprint(edge.surface.box)))
      .map((h) => ({ h, gap: least(edge.points, (p) => distanceToReach(h.reach, p.x, p.z)), metres: throwMetres(h.knockback) }))
      .filter(({ gap, metres }) => gap <= metres)
    if (runs === null && throws.length === 0) continue
    const floor = name(scene, edge.surface.id)
    const reasons = [
      ...(runs === null ? [] : [`it faces the scene's edge ${runs.toFixed(1)} m away, and a player jogging off it comes down up to ` +
        `${landing(height).toFixed(1)} m out, outside the scene, where nothing respawns them`]),
      ...throws.map(({ h, gap, metres }) => `"${h.name}" can throw a player over it${outside !== null && gap + outside < metres ? ' and out of the scene' : ''} ` +
        `(its reach comes ${gap.toFixed(1)} m from the edge, and knockback ${h.knockback} throws about ${metres.toFixed(1)} m)`)
    ]
    const fixes = [
      'put a wall or rail at least 0.8 m high along that edge',
      ...(runs === null ? [] : ['build a wall at least 0.8 m higher than the floor just inside the scene\'s edge beyond it', 'move the floor further from the scene\'s edge']),
      ...(throws.length > 0 ? ['keep the hazard\'s reach and knockback short of the edge'] : [])
    ]
    out.push({
      id: FALL_CHECK_IDS.openEdge,
      level: 'warning',
      title: `"${floor}" has an open ${edge.side} edge ${height.toFixed(1)} m up`,
      detail: `"${floor}" is a floor ${height.toFixed(1)} m up, and ${edge.open.toFixed(1)} m of its ${edge.side} edge has ` +
        `no wall, rail or floor beyond it: ${reasons.join('; ')}. To keep players on it, ${fixes.join(', or ')}.`,
      entityId: edge.surface.id
    })
  }
  return out
}

function listed(value: unknown): string[] {
  const names = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  return names.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter((item) => item !== '')
}

function targets(scene: Scene): Target[] {
  const { snapshot } = scene.ctx
  const byName = new Map<string, string[]>()
  for (const id of scene.built) {
    const key = nameKey(entityName(snapshot, id) ?? '')
    if (key !== '') byName.set(key, [...(byName.get(key) ?? []), id])
  }
  const out: Target[] = []
  for (const [, rows] of scene.rows) {
    const run = rows.filter((row) => row.path.includes('run-progress'))
    if (run.length === 0) continue
    for (const { param: key, role, fallback } of RUN_PROGRESS_TARGETS) {
      const value = param(run, key)
      for (const wanted of listed(value === undefined ? fallback : value)) {
        for (const id of byName.get(nameKey(wanted)) ?? []) {
          const label = `the ${role === 'spawn' ? 'spawn marker' : role} "${name(scene, id)}"`
          if (snapshot[id]?.TriggerArea !== undefined) {
            const box = scene.space.bounds(id)
            out.push({ role, label, area: footprint(box), low: box.min.y, high: box.max.y })
          } else {
            const at = scene.space.position(id)
            out.push({ role, label, area: square(at), low: at.y, high: at.y + PLAYER_HEIGHT })
          }
        }
      }
    }
  }
  for (const [i, at] of (scene.ctx.spawnPoints ?? []).entries()) {
    out.push({ role: 'spawn', label: `the scene's spawn point ${i + 1}`, area: square(at), low: at.y, high: at.y + PLAYER_HEIGHT })
  }
  return [...out, ...exits(scene)]
}

function square(at: Vec3): Rect {
  return { x0: at.x - MARKER_HALF, x1: at.x + MARKER_HALF, z0: at.z - MARKER_HALF, z1: at.z + MARKER_HALF }
}

// the strip inside an open edge that players cross to jump to another floor
function exits(scene: Scene): Target[] {
  const floors = surfaces(scene)
  const out: Target[] = []
  for (const edge of openEdges(scene)) {
    const height = top(edge.surface)
    const next = floors.find((other) => other.id !== edge.surface.id && Math.abs(top(other) - height) <= PASSAGE_RISE && edge.points.some((p) =>
      Array.from({ length: PASSAGE_GAP / STEP }, (_, k) => (k + 1) * STEP).some((d) => {
        const x = p.x + p.dx * d
        const z = p.z + p.dz * d
        return other.box.min.x <= x && x <= other.box.max.x && other.box.min.z <= z && z <= other.box.max.z
      })))
    if (next === undefined) continue
    const { x0, x1, z0, z1 } = footprint(edge.surface.box)
    const strip: Record<Side, Rect> = {
      west: { x0, x1: x0 + EXIT_STRIP, z0, z1 }, east: { x0: x1 - EXIT_STRIP, x1, z0, z1 },
      south: { x0, x1, z0, z1: z0 + EXIT_STRIP }, north: { x0, x1, z0: z1 - EXIT_STRIP, z1 }
    }
    out.push({ role: 'exit', label: `the ${edge.side} edge of "${name(scene, edge.surface.id)}" toward "${name(scene, next.id)}"`, area: strip[edge.side], low: height, high: height + PLAYER_HEIGHT })
  }
  return out
}

const EFFECT: Record<Target['role'], string> = {
  collectible: 'players take the hit to collect it',
  finish: 'players take the hit to finish',
  spawn: 'players spawn into it',
  exit: 'players crossing there take the hit'
}

export const hazardReachesTarget: SceneCheck = (ctx) => {
  const scene = sceneOf(ctx)
  const all = targets(scene)
  const out: SceneFinding[] = []
  for (const h of hazards(scene)) {
    for (const t of all) {
      if (t.low > h.high + HEIGHT_SLACK || h.low > t.high + HEIGHT_SLACK || !reaches(h.reach, t.area)) continue
      out.push({
        id: FALL_CHECK_IDS.hazardReach,
        level: 'warning',
        title: `"${h.name}" reaches ${t.label}`,
        detail: `"${h.name}" ${what(h)}, and its reach covers ${t.label}: ${EFFECT[t.role]}. Move the hazard${t.role === 'exit' ? '' : ` or ${t.label}`} ` +
          'so they no longer meet, unless taking that risk is the challenge.',
        entityId: h.id
      })
    }
  }
  return out
}

export const FALL_SCENE_CHECKS: Array<[string, SceneCheck]> = [
  [FALL_CHECK_IDS.openEdge, raisedEdgeOpen],
  [FALL_CHECK_IDS.hazardReach, hazardReachesTarget]
]
