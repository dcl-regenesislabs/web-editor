// Left click fires from the centre of the screen. The client sends only where
// the camera points; the Multiplayer Server takes the shooter's position from
// its own roster, limits the rate, finds the nearest player in the line of fire
// and takes their hit points through Health & Respawn's shared health facts. A
// kill adds a point to the shooter's row of the Leaderboard's rows.
//
// Health & Respawn is not imported: a scene without it must still build, so the
// hit writes the same `health` fact its damage() writes, under the same rules
// (pure/blaster.ts afterHit), and its sweep does the dying and the respawn.
import { InputAction, PointerEventType, Transform, engine, inputSystem, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game, reportProblem, type Player } from '~runtime/game'
import {
  EYE_HEIGHT,
  addKill,
  afterHit,
  aimFrom,
  clampFireRate,
  firstHit,
  mayFire,
  type Target,
  type Vec3
} from './pure/blaster'

const SHOT = 'blaster.shot'
const HEALTH_KEY = 'health'
const LIFE_KEY = 'healthLife'
const BOARD_KEY = 'leaderboard'
const SETUP_CHECK_S = 3

let claimed = false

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
    game.onPlayerLeave((player) => { this.lastShot.delete(player) })
    game.every(SETUP_CHECK_S, () => this.checkSetup())
  }

  update(dt: number): void {
    if (!this.primary || isServer()) return
    if (this.cooldown > 0) this.cooldown -= dt
    if (!inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) return
    if (this.cooldown > 0) return
    this.cooldown = 1 / clampFireRate(this.fireRate)
    const direction = cameraForward()
    if (direction === null) return
    game.request(SHOT, { direction }).catch((error: unknown) => {
      console.log(`[blaster] the shot was not answered: ${String(error)}`)
    })
  }

  private checkSetup(): void {
    if (this.checked) return
    this.checked = true
    if (!isRecord(game.state[HEALTH_KEY])) {
      reportProblem('Blaster', 'Shots hit nobody: place Health & Respawn in this scene, it owns the hit points a shot takes.')
    }
  }

  private shot(direction: unknown, shooter: Player): { hit: Player | null; killed: boolean; refused?: string } {
    const now = game.now()
    if (!mayFire(this.lastShot.get(shooter), now, this.fireRate)) return { hit: null, killed: false, refused: 'too fast' }
    this.lastShot.set(shooter, now)
    const aim = aimFrom(direction)
    const feet = game.positionOf(shooter)
    if (aim === null || feet === null) return { hit: null, killed: false }
    const origin: Vec3 = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z }
    const health = game.state[HEALTH_KEY]
    const targets: Target[] = []
    for (const player of isRecord(health) ? Object.keys(health) : []) {
      const at = game.positionOf(player)
      if (at !== null) targets.push({ player, feet: at })
    }
    const victim = firstHit(origin, aim, this.range, targets, shooter)
    if (victim === null) return { hit: null, killed: false }
    const result = afterHit(health, game.state[LIFE_KEY], victim, this.damage, now)
    if (result === null) return { hit: victim, killed: false }
    game.setState({ [HEALTH_KEY]: result.health })
    if (result.killed) game.setState({ [BOARD_KEY]: addKill(game.state[BOARD_KEY], shooter) })
    return { hit: victim, killed: result.killed }
  }
}

// The camera's rotation turned into the direction the centre of the screen faces.
function cameraForward(): Vec3 | null {
  const camera = Transform.getOrNull(engine.CameraEntity)
  if (camera === null) return null
  const { x, y, z, w } = camera.rotation
  return { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
