import { AudioSource, engine, type Entity, GltfContainer, InputAction, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { game } from '~runtime/game'
import { declareTouchButtons } from '~runtime/hudLayout'
import { burst } from '~runtime/juice'
import { entityPosition } from '~runtime/sceneNames'
import { collect, type Drop, running, scatter } from './pure/field'

let claimed = false

export class CollectionField {
  private players = new Set<string>()
  private visuals: Entity[] = []
  private primary = false
  private previous: Drop[] = []
  private model = ''

  constructor(
    public src: string,
    public entity: Entity,
    /** Ground radius in metres. Keep the whole disk inside the scene. */
    public radius: number = 6,
    /** Simultaneous pickups, from 1 to 32. */
    public count: number = 10,
    /** Horizontal distance from a player's feet to collect. */
    public reach: number = 1.25,
    /** Seconds before a replacement appears in the same sector. */
    public respawnSeconds: number = 2,
    /** Height of the spinning model's centre above the ground. */
    public lift: number = 0.9
  ) {}

  private spot(i: number) {
    const center = entityPosition(this.entity)
    if (!center) throw new Error('Place Collection Field at ground level inside the arena.')
    return scatter(center, Math.max(1, this.radius), this.count, i, Math.random)
  }

  start(): void {
    this.count = Math.max(1, Math.min(32, Math.floor(this.count)))
    if (!isServer()) {
      this.model = GltfContainer.get(this.entity).src
      VisibilityComponent.createOrReplace(this.entity, { visible: false })
      for (const [child, transform, gltf] of engine.getEntitiesWith(Transform, GltfContainer)) {
        if (transform.parent !== this.entity) continue
        this.model = gltf.src
        VisibilityComponent.createOrReplace(child, { visible: false })
        break
      }
    }
    if (claimed) return
    claimed = this.primary = true
    if (!isServer()) {
      declareTouchButtons([InputAction.IA_JUMP])
      return
    }
    game.onPlayerJoin(player => { this.players.add(player) })
    game.onPlayerLeave(player => { this.players.delete(player) })
    game.onRoundStart(() => {
      const collectibles = Array.from({ length: this.count }, (_, i) => ({ ...this.spot(i), readyAt: 0 }))
      game.setState({ collectibles, leaderboard: [] })
    })
    game.every(0.1, () => {
      const now = game.now()
      if (!running(game.state.flow, now)) return
      const runners = Array.from(this.players, player => ({ player, feet: game.positionOf(player) }))
      const next = collect(this.drops(), (game.state.leaderboard ?? []) as { player: string; score: number }[],
        runners, now, Math.max(0.25, Math.min(3, this.reach)), Math.max(250, this.respawnSeconds * 1000), i => this.spot(i))
      if (next) game.setState(next)
    })
  }

  private drops(): Drop[] {
    return (game.state.collectibles ?? []) as Drop[]
  }

  update(): void {
    if (!this.primary || isServer()) return
    const now = game.now()
    const drops = running(game.state.flow, now) ? this.drops() : []
    for (let i = 0; i < Math.max(drops.length, this.visuals.length); i++) {
      const drop = drops[i]
      let visual = this.visuals[i]
      if (visual === undefined) {
        visual = engine.addEntity()
        this.visuals.push(visual)
        GltfContainer.create(visual, { src: this.model, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
        Transform.create(visual)
      }
      const visible = !!drop && now >= drop.readyAt
      if (VisibilityComponent.getOrNull(visual)?.visible !== visible) {
        VisibilityComponent.createOrReplace(visual, { visible })
        if (!visible && drop && this.previous[i]) {
          burst(Transform.get(visual).position, 'sparkle')
          AudioSource.playSound(visual, this.src.replace(/\/scripts\/?$/, '') + '/ping.mp3')
        }
      }
      if (!visible) continue
      const transform = Transform.getMutable(visual)
      transform.position = Vector3.create(drop.x, drop.y + this.lift + 0.12 * Math.sin(now / 280 + i), drop.z)
      transform.rotation = Quaternion.fromEulerDegrees(0, (now / 6 + i * 47) % 360, 0)
    }
    this.previous = drops
  }
}
