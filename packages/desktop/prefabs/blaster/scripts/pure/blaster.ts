// The Blaster's rules, with no SDK and no I/O: where a shot lands, how often a
// player may fire and the score a kill earns. Who can be hurt and by how much is
// Health & Respawn's: blaster.ts asks its health.ts. aimDirection is the client's
// half; aimFrom is the server's only check on the direction a client sends.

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

/** Unit vector from what a client sent, or null when it is not a direction. */
export function aimFrom(value: unknown): Vec3 | null {
  if (!isRecord(value)) return null
  if (![value.x, value.y, value.z].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  return unit({ x: value.x as number, y: value.y as number, z: value.z as number })
}

/**
 * The direction to send from the shooter's eyes so the shot lands on what the
 * centre reticle covers, and how far along the camera ray the body it aims at
 * is (null when it aims at no body). The camera can sit behind, above or below
 * the eyes (third person, a Camera Rig), so its ray is cast against the bodies
 * of the players who can be hit and the eyes aim at the nearest one in front of
 * them; with none, they aim at the camera ray's point `range` past the shooter.
 */
export function aimDirection(
  camera: Vec3, forward: Vec3, eye: Vec3, others: readonly Vec3[], range: number
): { direction: Vec3; body: number | null } | null {
  const dir = unit(forward)
  if (dir === null) return null
  const ahead = Math.max(0, (eye.x - camera.x) * dir.x + (eye.y - camera.y) * dir.y + (eye.z - camera.z) * dir.z)
  const reach = ahead + clampRange(range)
  let at: Vec3 = { x: camera.x + dir.x * reach, y: camera.y + dir.y * reach, z: camera.z + dir.z * reach }
  let body: number | null = null
  for (const feet of others) {
    const hit = bodyHit(camera, dir, feet)
    if (hit === null || (body !== null && hit.t >= body)) continue
    // Behind the shooter is a body the camera ray meets before the eyes' depth AND
    // that stands behind the eyes along the way the camera faces. Either alone is
    // wrong: a camera high above meets a near target before the eyes' depth, and
    // a camera facing the shooter faces away from a target between them.
    const fromEye = { x: hit.axis.x - eye.x, y: hit.axis.y - eye.y, z: hit.axis.z - eye.z }
    const facing = Math.hypot(dir.x, dir.z)
    if (hit.t <= ahead && facing > 1e-3 && fromEye.x * dir.x + fromEye.z * dir.z <= 0) continue
    if (Math.hypot(fromEye.x, fromEye.y, fromEye.z) > clampRange(range)) continue
    body = hit.t
    at = hit.axis
  }
  const direction = unit({ x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z })
  return direction === null ? null : { direction, body }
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

/**
 * Leaderboard rows (`[{ player, score }]`, the shape the Leaderboard guide
 * documents) with one more point for `player`. Other rows pass through as they are.
 */
export function addKill(rows: unknown, player: string): Record<string, unknown>[] {
  const list = Array.isArray(rows) ? rows.filter(isRecord) : []
  let found = false
  const next = list.map((row) => {
    if (found || row.player !== player) return row
    found = true
    const score = typeof row.score === 'number' && Number.isFinite(row.score) ? row.score : 0
    return { ...row, score: score + 1 }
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
