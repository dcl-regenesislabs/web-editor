// The Blaster's rules, with no SDK and no I/O: where a shot lands, how often a
// player may fire, who can shoot and be shot, what a hit does to Health &
// Respawn's shared facts, and the score a kill earns. The server runs all of
// them except aimFrom; a client only aims.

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
// A shot fired on the beat can arrive a little early after network jitter.
export const FIRE_JITTER_MS = 40

// The same fields the Leaderboard reads a row with (leaderboard/scripts/pure/board.ts).
const PLAYER_FIELDS = ['player', 'p', 'address', 'wallet', 'name']
const SCORE_FIELDS = ['score', 'points', 'pts', 'value', 'seconds', 'time', 'best']

/** Unit vector from what a client sent, or null when it is not a direction. */
export function aimFrom(value: unknown): Vec3 | null {
  if (!isRecord(value)) return null
  if (![value.x, value.y, value.z].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  return unit({ x: value.x as number, y: value.y as number, z: value.z as number })
}

/**
 * The direction to send from the shooter's eyes so the shot lands under the
 * reticle: toward where the camera ray meets the shooter's floor, or its point
 * at `range` when it never does. A third-person or top-down camera sits away
 * from the eyes, so its own direction would miss what the reticle covers.
 */
export function aimDirection(camera: Vec3, forward: Vec3, eye: Vec3, floorY: number, range: number): Vec3 | null {
  const dir = unit(forward)
  if (dir === null) return null
  const reach = clampRange(range)
  let t = reach
  if (dir.y < -1e-6) t = Math.min(reach, (floorY - camera.y) / dir.y)
  const at = { x: camera.x + dir.x * t, y: camera.y + dir.y * t, z: camera.z + dir.z * t }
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
 * or null when the ray passes wider than the body.
 */
export function rayToBody(origin: Vec3, dir: Vec3, feet: Vec3): number | null {
  const w = { x: origin.x - feet.x, y: origin.y - feet.y, z: origin.z - feet.z }
  const b = dir.y
  const dw = dir.x * w.x + dir.y * w.y + dir.z * w.z
  const denom = 1 - b * b
  let t = denom < 1e-9 ? -dw : (b * w.y - dw) / denom
  let s = Math.min(BODY_HEIGHT, Math.max(0, w.y + t * b))
  t = Math.max(0, s * b - dw)
  s = Math.min(BODY_HEIGHT, Math.max(0, w.y + t * b))
  const dx = origin.x + dir.x * t - feet.x
  const dy = origin.y + dir.y * t - (feet.y + s)
  const dz = origin.z + dir.z * t - feet.z
  if (dx * dx + dy * dy + dz * dz > BODY_RADIUS * BODY_RADIUS) return null
  return t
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

/** Whether a shot at `now` (ms) comes late enough after the shooter's last one. */
export function mayFire(last: number | undefined, now: number, fireRate: number): boolean {
  if (last === undefined) return true
  return now - last >= 1000 / clampFireRate(fireRate) - FIRE_JITTER_MS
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
