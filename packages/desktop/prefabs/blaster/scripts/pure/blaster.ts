// The Blaster's rules, with no SDK and no I/O: where a shot lands, how often a
// player may fire, who can shoot and be shot, what a hit does to Health &
// Respawn's shared facts, and the score a kill earns. The server runs all of
// them except aimDirection, the client's half. aimFrom is the server's only
// check on the direction a client sends.

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Target {
  player: string
  feet: Vec3
}

export const EYE_HEIGHT = 1.6
// positionOf is sampled about ten times a second, so the body is generous.
export const BODY_HEIGHT = 1.9
export const BODY_RADIUS = 0.6
export const MAX_FIRE_RATE = 8
// Shots in the bucket: one, plus half a shot of slack so a shot that arrives
// early after a late one (network jitter) still counts. The long-run rate stays
// fireRate; two clicks inside half an interval are refused.
export const SHOT_BUCKET = 1.5
// Scene-local coordinates past this are no position inside any scene.
export const MAX_COORD = 10000

// The same fields the Leaderboard reads a row with (leaderboard/scripts/pure/board.ts).
const PLAYER_FIELDS = ['player', 'p', 'address', 'wallet', 'name']
const SCORE_FIELDS = ['score', 'points', 'pts', 'value', 'seconds', 'time', 'best']

/** A position a client reported for itself, or null when it is not a usable point. */
export function pointFrom(value: unknown): Vec3 | null {
  if (!isRecord(value)) return null
  const p = [value.x, value.y, value.z]
  if (!p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAX_COORD)) return null
  return { x: value.x as number, y: value.y as number, z: value.z as number }
}

/** Unit vector from what a client sent, or null when it is not a direction. */
export function aimFrom(value: unknown): Vec3 | null {
  if (!isRecord(value)) return null
  if (![value.x, value.y, value.z].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  return unit({ x: value.x as number, y: value.y as number, z: value.z as number })
}

/**
 * The direction to send from the shooter's eyes so the shot lands on what the
 * centre reticle covers. The camera can sit behind, above or below the eyes
 * (third person, a Camera Rig), so its ray is cast against the other players'
 * bodies first and the eyes aim at the body it meets; with none in front of the
 * shooter, they aim at the camera ray's point `range` past the shooter.
 */
export function aimDirection(camera: Vec3, forward: Vec3, eye: Vec3, others: readonly Vec3[], range: number): Vec3 | null {
  const dir = unit(forward)
  if (dir === null) return null
  // how far along the camera ray the shooter stands: bodies before that are behind them
  const ahead = Math.max(0, (eye.x - camera.x) * dir.x + (eye.y - camera.y) * dir.y + (eye.z - camera.z) * dir.z)
  const reach = ahead + clampRange(range)
  let at: Vec3 = { x: camera.x + dir.x * reach, y: camera.y + dir.y * reach, z: camera.z + dir.z * reach }
  let nearest = reach
  for (const feet of others) {
    const hit = bodyHit(camera, dir, feet)
    if (hit === null || hit.t <= ahead || hit.t >= nearest) continue
    nearest = hit.t
    at = hit.axis
  }
  return unit({ x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z })
}

export function clampRange(value: number): number {
  return Number.isFinite(value) ? Math.min(500, Math.max(1, value)) : 40
}

export function clampFireRate(value: number): number {
  return Number.isFinite(value) ? Math.min(MAX_FIRE_RATE, Math.max(0.1, value)) : 4
}

/**
 * Distance along the ray to a player's body, an upright segment from their feet,
 * or null when the ray passes wider than the body or the body is behind it.
 */
export function rayToBody(origin: Vec3, dir: Vec3, feet: Vec3): number | null {
  return bodyHit(origin, dir, feet)?.t ?? null
}

// Where the ray passes a body: the distance along the ray, and the nearest point
// on the body's axis, which is what an aim at that body should go through.
function bodyHit(origin: Vec3, dir: Vec3, feet: Vec3): { t: number; axis: Vec3 } | null {
  const w = { x: origin.x - feet.x, y: origin.y - feet.y, z: origin.z - feet.z }
  const b = dir.y
  const dw = dir.x * w.x + dir.y * w.y + dir.z * w.z
  const denom = 1 - b * b
  let t = denom < 1e-9 ? -dw : (b * w.y - dw) / denom
  let s = Math.min(BODY_HEIGHT, Math.max(0, w.y + t * b))
  t = s * b - dw
  if (t <= 0) return null
  s = Math.min(BODY_HEIGHT, Math.max(0, w.y + t * b))
  const dx = origin.x + dir.x * t - feet.x
  const dy = origin.y + dir.y * t - (feet.y + s)
  const dz = origin.z + dir.z * t - feet.z
  if (dx * dx + dy * dy + dz * dz > BODY_RADIUS * BODY_RADIUS) return null
  return { t, axis: { x: feet.x, y: feet.y + s, z: feet.z } }
}

/** The nearest target the shot reaches within range, never the shooter. */
export function firstHit(origin: Vec3, dir: Vec3, range: number, targets: readonly Target[], shooter: string): string | null {
  let best: string | null = null
  let bestT = clampRange(range)
  for (const target of targets) {
    if (target.player === shooter) continue
    const t = rayToBody(origin, dir, target.feet)
    if (t === null || t <= 0 || t > bestT) continue
    best = target.player
    bestT = t
  }
  return best
}

export interface ShotBucket {
  tokens: number
  at: number
}

/**
 * The shooter's bucket after a shot at `now` (ms), or null when the shot comes
 * sooner than fireRate allows. It refills at fireRate shots a second up to
 * SHOT_BUCKET, so honest shots that jitter on the wire are not refused.
 */
export function spendShot(bucket: ShotBucket | undefined, now: number, fireRate: number): ShotBucket | null {
  const rate = clampFireRate(fireRate)
  const tokens = bucket === undefined
    ? SHOT_BUCKET
    : Math.min(SHOT_BUCKET, bucket.tokens + Math.max(0, now - bucket.at) / 1000 * rate)
  if (tokens < 1) return null
  return { tokens: tokens - 1, at: now }
}

/** On Health & Respawn's roster with hit points left and not waiting to respawn. */
export function isAlive(health: unknown, lives: unknown, player: string): boolean {
  const points = isRecord(health) ? health[player] : undefined
  if (typeof points !== 'number' || !Number.isFinite(points) || points <= 0) return false
  const life = isRecord(lives) ? lives[player] : undefined
  return !(isRecord(life) && life.dead === true)
}

/**
 * Whether a hit would take hit points right now: alive and past the protection
 * after a respawn. A player who is not is no body to stop the shot either.
 */
export function isHittable(health: unknown, lives: unknown, player: string, now: number): boolean {
  if (!isAlive(health, lives, player)) return false
  const life = isRecord(lives) ? lives[player] : undefined
  return !(isRecord(life) && typeof life.protectedUntil === 'number' && now < life.protectedUntil)
}

/**
 * The health map after a hit, by Health & Respawn's damage() rules (its pure
 * afterDamage plus the dead and protected checks; a test holds the two
 * together). Null means nothing changed; `killed` says this hit took them to 0.
 */
export function afterHit(
  health: unknown, lives: unknown, victim: string, amount: number, now: number
): { health: Record<string, number>; killed: boolean } | null {
  if (!isRecord(health) || !isHittable(health, lives, victim, now)) return null
  const hurt = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0
  if (hurt === 0) return null
  const next: Record<string, number> = {}
  for (const [player, points] of Object.entries(health)) {
    if (typeof points === 'number' && Number.isFinite(points)) next[player] = Math.max(0, Math.floor(points))
  }
  next[victim] = Math.max(0, next[victim] - hurt)
  return { health: next, killed: next[victim] === 0 }
}

/** Leaderboard rows with one more point for `player`, whichever field names the rows use. */
export function addKill(rows: unknown, player: string): Record<string, unknown>[] {
  const list = Array.isArray(rows) ? rows.filter(isRecord) : []
  let found = false
  const next = list.map((row) => {
    if (found || !PLAYER_FIELDS.some((field) => row[field] === player)) return row
    found = true
    const field = SCORE_FIELDS.find((name) => typeof row[name] === 'number' && Number.isFinite(row[name])) ?? 'score'
    const score = typeof row[field] === 'number' ? (row[field] as number) : 0
    return { ...row, [field]: score + 1 }
  })
  return found ? next : [...next, { player, score: 1 }]
}

function unit(v: Vec3): Vec3 | null {
  const length = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
  if (!Number.isFinite(length) || length < 1e-6) return null
  return { x: v.x / length, y: v.y / length, z: v.z / length }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
