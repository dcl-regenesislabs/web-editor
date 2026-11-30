// Left click fires at whatever sits under the centre reticle. The client sends
// only a direction; the Multiplayer Server takes the shooter's eyes from its own
// roster, limits the rate, finds the nearest living player in the line of fire
// and takes their hit points through Health & Respawn's shared health facts. A
// kill adds a point to the shooter's Leaderboard row.
//
// Where the server has no position for a player (game.positionOf is null: the
// editor's local Play server never sees avatars), it falls back to the feet each
// client reports for itself on `blaster.at`, the same fallback the game module's
// own area checks make: unverified rather than nothing.
//
// Health & Respawn is not imported: a scene without it must still build, so the
// hit writes the same `health` fact its damage() writes, under the same rules
// (pure/blaster.ts afterHit), and its sweep does the dying and the respawn.
import { InputAction, PointerEventType, PointerEvents, PointerLock, Transform, engine, inputSystem, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game, reportProblem, type Player } from '~runtime/game'
import { localPlayerPosition, playerPositions } from '~runtime/playerPositions'
import {
  EYE_HEIGHT,
  addKill,
  afterHit,
  aimDirection,
  aimFrom,
  clampFireRate,
  firstHit,
  isAlive,
  isHittable,
  pointFrom,
  spendShot,
  type ShotBucket,
  type Target,
  type Vec3
} from './pure/blaster'

const SHOT = 'blaster.shot'
const AT = 'blaster.at'
// Feet reports: at most five a second while moving, one every two while still,
// and one is trusted for three seconds.
const REPORT_S = 0.2
const REPORT_IDLE_S = 2
const REPORT_MOVE_M = 0.1
const REPORT_TTL_MS = 3000
const HEALTH_KEY = 'health'
const LIFE_KEY = 'healthLife'
const SETUP_CHECK_S = 3

let claimed = false

type ShotResult = { hit: Player | null; killed: boolean; refused?: string }

export class Blaster {
  private primary = false
  private cooldown = 0
  private buckets = new Map<Player, ShotBucket>()
  private reported = new Map<Player, { at: Vec3; ms: number }>()
  private sinceReport = 0
  private sinceSent = 0
  private lastSent: Vec3 | null = null
  private reportFailed = false
  private checked = false

  constructor(
    public src: string,
    public entity: Entity,
    /** Hit points one shot takes. */
    public damage: number = 25,
    /** Shots per second a player can fire, at most. */
    public fireRate: number = 4,
    /** How far a shot reaches, in metres. */
    public range: number = 40,
    /** The game.state key of the Leaderboard that counts kills. */
    public boardKey: string = 'leaderboard'
  ) {}

  start(): void {
    this.primary = !claimed
    claimed = true
    if (!this.primary) {
      console.log('[blaster] a second Blaster is placed — only the first one fires')
      return
    }
    if (!isServer()) return
    game.onRequest<{ direction?: unknown }>(SHOT, (data, shooter) => this.shot(data?.direction, shooter))
    game.onRequest<{ at?: unknown }>(AT, (data, player) => {
      const at = pointFrom(data?.at)
      if (at !== null) this.reported.set(player, { at, ms: game.now() })
      return at !== null
    })
    game.onPlayerLeave((player) => {
      this.buckets.delete(player)
      this.reported.delete(player)
    })
    game.every(SETUP_CHECK_S, () => this.checkSetup())
  }

  update(dt: number): void {
    if (!this.primary || isServer()) return
    this.report(dt)
    if (this.cooldown > 0) this.cooldown -= dt
    const press = inputSystem.getInputCommand(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
    if (press === null || this.cooldown > 0) return
    if (clicksSomething(press.hit?.entityId)) return
    this.cooldown = 1 / clampFireRate(this.fireRate)
    const direction = this.aim()
    if (direction === null) return
    game.request<ShotResult>(SHOT, { direction }).then((reply) => {
      if (reply?.refused !== undefined) console.log(`[blaster] the server refused the shot: ${reply.refused}`)
    }).catch((error: unknown) => {
      console.log(`[blaster] the shot was not answered: ${String(error)}`)
    })
  }

  private report(dt: number): void {
    this.sinceReport += dt
    this.sinceSent += dt
    if (this.sinceReport < REPORT_S) return
    this.sinceReport = 0
    const feet = localPlayerPosition()
    if (feet === null) return
    const last = this.lastSent
    const moved = last === null || Math.hypot(feet.x - last.x, feet.y - last.y, feet.z - last.z) > REPORT_MOVE_M
    if (!moved && this.sinceSent < REPORT_IDLE_S) return
    this.sinceSent = 0
    this.lastSent = { x: feet.x, y: feet.y, z: feet.z }
    game.request(AT, { at: this.lastSent }).catch((error: unknown) => {
      if (this.reportFailed) return
      this.reportFailed = true
      console.log(`[blaster] the server did not take this player's position: ${String(error)}`)
    })
  }

  private positionFor(player: Player): Vec3 | null {
    const seen = game.positionOf(player)
    if (seen !== null) return seen
    const told = this.reported.get(player)
    return told !== undefined && game.now() - told.ms <= REPORT_TTL_MS ? told.at : null
  }

  private aim(): Vec3 | null {
    const camera = Transform.getOrNull(engine.CameraEntity)
    const feet = localPlayerPosition()
    if (camera === null || feet === null) return null
    const { x, y, z, w } = camera.rotation
    const forward = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
    const eye = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const others = playerPositions().filter((player) => !player.local).map((player) => player.position)
    return aimDirection(camera.position, forward, eye, others, this.range)
  }

  private checkSetup(): void {
    if (this.checked) return
    this.checked = true
    if (!isRecord(game.state[HEALTH_KEY])) {
      reportProblem('Blaster', 'Shots hit nobody: place Health & Respawn in this scene, it owns the hit points a shot takes.')
    }
  }

  private shot(direction: unknown, shooter: Player): ShotResult {
    const now = game.now()
    const health = game.state[HEALTH_KEY]
    const lives = game.state[LIFE_KEY]
    if (!isAlive(health, lives, shooter)) return { hit: null, killed: false, refused: 'not alive' }
    const bucket = spendShot(this.buckets.get(shooter), now, this.fireRate)
    if (bucket === null) return { hit: null, killed: false, refused: 'too fast' }
    this.buckets.set(shooter, bucket)
    const aim = aimFrom(direction)
    const feet = this.positionFor(shooter)
    if (aim === null || feet === null) return { hit: null, killed: false }
    const origin: Vec3 = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const targets: Target[] = []
    for (const player of isRecord(health) ? Object.keys(health) : []) {
      if (!isHittable(health, lives, player, now)) continue
      const at = this.positionFor(player)
      if (at !== null) targets.push({ player, feet: at })
    }
    const victim = firstHit(origin, aim, this.range, targets, shooter)
    if (victim === null) return { hit: null, killed: false }
    const result = afterHit(health, lives, victim, this.damage, now)
    if (result === null) return { hit: null, killed: false }
    game.setState({ [HEALTH_KEY]: result.health })
    if (result.killed) game.setState({ [this.boardKey]: addKill(game.state[this.boardKey], shooter) })
    return { hit: victim, killed: result.killed }
  }
}

// A left click on a door, a pickup or a button under the reticle is that
// object's, not a shot. Only with the pointer locked is the cursor's hit the
// reticle's, and only an object that listens for a left press claims it.
function clicksSomething(hit: number | undefined): boolean {
  if (hit === undefined || PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked !== true) return false
  const events = PointerEvents.getOrNull(hit as Entity)?.pointerEvents ?? []
  return events.some((event) => event.eventType === PointerEventType.PET_DOWN &&
    (event.eventInfo?.button === undefined || event.eventInfo.button === InputAction.IA_POINTER || event.eventInfo.button === InputAction.IA_ANY))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
