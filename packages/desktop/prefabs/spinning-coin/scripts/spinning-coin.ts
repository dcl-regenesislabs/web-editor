import {
  AudioSource,
  InputAction,
  MeshCollider,
  Transform,
  VisibilityComponent,
  pointerEventsSystem,
  type Entity,
  type PBMeshCollider
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3, type Quaternion as Rotation } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { mountStatusHud } from '~runtime/statusHud'
import { nextSpin, respawnDelay } from './pure/coin'

// Every placed coin adds to one counter and one HUD line. Each copy of the prefab
// is its own module (custom/spinning_coin_2/…), so they meet on this key.
const TALLY_KEY = '__dclSpinningCoin_v1'

interface CoinTally {
  count: number
  mounted: boolean
}

function isTally(value: unknown): value is CoinTally {
  return typeof value === 'object' && value !== null && typeof (value as { count?: unknown }).count === 'number'
}

function coinTally(): CoinTally {
  const globals = globalThis as unknown as Record<string, unknown>
  const current = globals[TALLY_KEY]
  if (isTally(current)) return current
  const created: CoinTally = { count: 0, mounted: false }
  globals[TALLY_KEY] = created
  return created
}

export class SpinningCoin {
  private angle = 0
  private base: Rotation = Quaternion.Identity()
  private collider: PBMeshCollider | null = null
  private awayFor: number | null = null

  constructor(
    public src: string,
    public entity: Entity,
    /** Seconds a collected coin stays away before it comes back. */
    public respawn: number = 10,
    /** How fast it spins, in degrees per second. */
    public spinSpeed: number = 90
  ) {}

  start(): void {
    if (isServer()) return
    this.base = Transform.getOrNull(this.entity)?.rotation ?? Quaternion.Identity()
    this.collider = MeshCollider.getOrNull(this.entity)
    const tally = coinTally()
    if (!tally.mounted) {
      tally.mounted = true
      mountStatusHud('top right', () => ({ label: 'COINS', value: `${coinTally().count}` }))
    }
    pointerEventsSystem.onPointerDown(
      { entity: this.entity, opts: { button: InputAction.IA_POINTER, hoverText: 'Collect' } },
      () => this.collect()
    )
  }

  update(dt: number): void {
    if (isServer()) return
    if (this.awayFor !== null) {
      this.awayFor -= dt
      if (this.awayFor <= 0) this.reappear()
      return
    }
    const transform = Transform.getMutableOrNull(this.entity)
    if (transform === null) return
    this.angle = nextSpin(this.angle, this.spinSpeed, dt)
    transform.rotation = Quaternion.multiply(Quaternion.fromAngleAxis(this.angle, Vector3.Up()), this.base)
  }

  private collect(): void {
    if (this.awayFor !== null) return
    this.awayFor = respawnDelay(this.respawn)
    coinTally().count += 1
    VisibilityComponent.createOrReplace(this.entity, { visible: false })
    MeshCollider.deleteFrom(this.entity)
    const sound = AudioSource.getMutableOrNull(this.entity)
    if (sound !== null) {
      sound.currentTime = 0
      sound.playing = true
    }
  }

  private reappear(): void {
    this.awayFor = null
    VisibilityComponent.createOrReplace(this.entity, { visible: true })
    if (this.collider !== null) MeshCollider.createOrReplace(this.entity, this.collider)
    const sound = AudioSource.getMutableOrNull(this.entity)
    if (sound !== null) sound.playing = false
  }
}
