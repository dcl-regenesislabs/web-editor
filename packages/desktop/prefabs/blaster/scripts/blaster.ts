// Left click fires at whatever sits under the centre reticle. The client sends
// only a direction; the Multiplayer Server takes the shooter's eyes from its own
// view of where players stand (game.positionOf), limits the rate, finds the
// nearest player in the line of fire and calls Health & Respawn's damage(). A
// kill adds a point to the shooter's Leaderboard row.
//
// health.ts is Health & Respawn's documented API. Placing the Blaster copies
// that folder into the project when it is not there yet, so the scene builds
// either way; without a placed Health & Respawn nobody has hit points, and the
// Game strip says so.
import { InputAction, PointerEventType, PointerEvents, Transform, engine, inputSystem, type Entity, type RaycastHit } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game, reportProblem, type Player } from '~runtime/game'
import { localPlayerPosition, playerPositions } from '~runtime/playerPositions'
import { HEALTH_KEY, damage, healthOf, lifeOf } from '~prefab/health-respawn/scripts/health'
import {
  EYE_HEIGHT,
  addKill,
  aimDirection,
  aimFrom,
  clampFireRate,
  firstHit,
  spendShot,
  type ShotBucket,
  type Target,
  type Vec3
} from './pure/blaster'

const SHOT = 'blaster.shot'
const BOARD_KEY = 'leaderboard'
const SETUP_CHECK_S = 3
// A pointer listener with no maxDistance of its own reaches this far.
const DEFAULT_CLICK_REACH = 10

let claimed = false

type ShotResult = { hit: Player | null; killed: boolean; refused?: string }

export class Blaster {
  private primary = false
  private cooldown = 0
  private buckets = new Map<Player, ShotBucket>()
  private checked = false

  constructor(
    public src: string,
    public entity: Entity,
    /** Hit points one shot takes. */
    public damage: number = 25,
    /** Shots per second a player can fire, at most. */
    public fireRate: number = 4,
    /** How far a shot reaches, in metres. */
    public range: number = 40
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
    game.onPlayerLeave((player) => { this.buckets.delete(player) })
    game.every(SETUP_CHECK_S, () => this.checkSetup())
  }

  update(dt: number): void {
    if (!this.primary || isServer()) return
    if (this.cooldown > 0) this.cooldown -= dt
    const press = inputSystem.getInputCommand(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
    if (press === null || this.cooldown > 0) return
    const aim = this.aim()
    if (aim === null) return
    if (claimsClick(press.hit, aim.body)) return
    this.cooldown = 1 / clampFireRate(this.fireRate)
    game.request<ShotResult>(SHOT, { direction: aim.direction }).then((reply) => {
      if (reply?.refused !== undefined) console.log(`[blaster] the server refused the shot: ${reply.refused}`)
    }).catch((error: unknown) => {
      console.log(`[blaster] the shot was not answered: ${String(error)}`)
    })
  }

  private aim(): { direction: Vec3; body: number | null } | null {
    const camera = Transform.getOrNull(engine.CameraEntity)
    const feet = localPlayerPosition()
    if (camera === null || feet === null) return null
    const { x, y, z, w } = camera.rotation
    const forward = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
    const eye = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const now = game.now()
    const others = playerPositions()
      .filter((player) => !player.local && canBeHit(player.address, now))
      .map((player) => player.position)
    return aimDirection(camera.position, forward, eye, others, this.range)
  }

  private checkSetup(): void {
    if (this.checked) return
    this.checked = true
    const health = game.state[HEALTH_KEY]
    if (typeof health !== 'object' || health === null) {
      reportProblem('Blaster', 'Shots hit nobody: place Health & Respawn in this scene, it owns the hit points a shot takes.')
    }
  }

  private shot(direction: unknown, shooter: Player): ShotResult {
    if (healthOf(shooter) <= 0 || lifeOf(shooter)?.dead === true) return { hit: null, killed: false, refused: 'not alive' }
    const now = game.now()
    const bucket = spendShot(this.buckets.get(shooter), now, this.fireRate)
    if (bucket === null) return { hit: null, killed: false, refused: 'too fast' }
    this.buckets.set(shooter, bucket)
    const aim = aimFrom(direction)
    if (aim === null) return { hit: null, killed: false, refused: 'no direction' }
    const feet = game.positionOf(shooter)
    if (feet === null) return { hit: null, killed: false, refused: 'the server cannot see where you stand' }
    const origin: Vec3 = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const roster = game.state[HEALTH_KEY]
    const targets: Target[] = []
    for (const player of typeof roster === 'object' && roster !== null ? Object.keys(roster) : []) {
      if (!canBeHit(player, now)) continue
      const at = game.positionOf(player)
      if (at !== null) targets.push({ player, feet: at })
    }
    const victim = firstHit(origin, aim, this.range, targets, shooter)
    if (victim === null) return { hit: null, killed: false }
    const before = healthOf(victim)
    damage(victim, this.damage)
    const killed = before > 0 && healthOf(victim) === 0
    if (killed) game.setState({ [BOARD_KEY]: addKill(game.state[BOARD_KEY], shooter) })
    return { hit: victim, killed }
  }
}

// What damage() would hurt right now: hit points left, not dead, past the
// protection after a respawn. Anyone else neither takes a shot nor stops one.
function canBeHit(player: Player, now: number): boolean {
  if (healthOf(player) <= 0) return false
  const life = lifeOf(player)
  return life === null || (!life.dead && now >= life.protectedUntil)
}

// A left click on a door, a pickup or a button is that object's, not a shot: the
// object listens for a left press and the click is within its reach. A player
// the reticle covers in front of that object takes the shot instead, because the
// scene's raycast cannot see avatars.
function claimsClick(hit: RaycastHit | undefined, body: number | null): boolean {
  if (hit === undefined || hit.entityId === undefined) return false
  if (body !== null && body < hit.length) return false
  const events = PointerEvents.getOrNull(hit.entityId as Entity)?.pointerEvents ?? []
  return events.some((event) => event.eventType === PointerEventType.PET_DOWN &&
    (event.eventInfo?.button === undefined || event.eventInfo.button === InputAction.IA_POINTER || event.eventInfo.button === InputAction.IA_ANY) &&
    hit.length <= (event.eventInfo?.maxDistance ?? DEFAULT_CLICK_REACH))
}
