// Left click fires at whatever sits under the centre reticle. The client sends
// only a direction; the Multiplayer Server takes the shooter's eyes from its own
// roster, limits the rate, finds the nearest living player in the line of fire
// and takes their hit points through Health & Respawn's shared health facts. A
// kill adds a point to the shooter's Leaderboard row.
//
// Health & Respawn is not imported: a scene without it must still build, so the
// hit writes the same `health` fact its damage() writes, under the same rules
// (pure/blaster.ts afterHit), and its sweep does the dying and the respawn.
import { InputAction, PointerEventType, PointerEvents, Transform, engine, inputSystem, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game, reportProblem, type Player } from '~runtime/game'
import { localPlayerPosition } from '~runtime/playerPositions'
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
  mayFire,
  type Target,
  type Vec3
} from './pure/blaster'

const SHOT = 'blaster.shot'
const HEALTH_KEY = 'health'
const LIFE_KEY = 'healthLife'
const SETUP_CHECK_S = 3

let claimed = false

type ShotResult = { hit: Player | null; killed: boolean; refused?: string }

export class Blaster {
  private primary = false
  private cooldown = 0
  private lastShot = new Map<Player, number>()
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
    game.onPlayerLeave((player) => { this.lastShot.delete(player) })
    game.every(SETUP_CHECK_S, () => this.checkSetup())
  }

  update(dt: number): void {
    if (!this.primary || isServer()) return
    if (this.cooldown > 0) this.cooldown -= dt
    const press = inputSystem.getInputCommand(InputAction.IA_POINTER, PointerEventType.PET_DOWN)
    if (press === null || this.cooldown > 0) return
    // a press on a door, a pickup or a button is that object's, not a shot
    const pressed = press.hit?.entityId
    if (pressed !== undefined && PointerEvents.has(pressed as Entity)) return
    this.cooldown = 1 / clampFireRate(this.fireRate)
    const direction = this.aim()
    if (direction === null) return
    game.request(SHOT, { direction }).catch((error: unknown) => {
      console.log(`[blaster] the shot was not answered: ${String(error)}`)
    })
  }

  private aim(): Vec3 | null {
    const camera = Transform.getOrNull(engine.CameraEntity)
    const feet = localPlayerPosition()
    if (camera === null || feet === null) return null
    const { x, y, z, w } = camera.rotation
    const forward = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
    const eye = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    return aimDirection(camera.position, forward, eye, feet.y, this.range)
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
    if (!mayFire(this.lastShot.get(shooter), now, this.fireRate)) return { hit: null, killed: false, refused: 'too fast' }
    this.lastShot.set(shooter, now)
    const aim = aimFrom(direction)
    const feet = game.positionOf(shooter)
    if (aim === null || feet === null) return { hit: null, killed: false }
    const origin: Vec3 = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const targets: Target[] = []
    for (const player of isRecord(health) ? Object.keys(health) : []) {
      if (!isHittable(health, lives, player, now)) continue
      const at = game.positionOf(player)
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
