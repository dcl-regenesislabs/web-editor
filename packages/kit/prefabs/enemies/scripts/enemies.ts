// A spot where enemies appear and chase the nearest player — the same enemies for every player. The Multiplayer
// Server decides when one appears, where it walks, its hit points and who defeated it; each client only draws
// copies of the enemy prefab where the server says they are (runtime/enemies.ts).
//
// The pool is opened HERE rather than inside the runtime module: the guarantee scan skips every path under
// runtime/, so a pool opened there would leave the enemy prefab reading "Not used yet".
import { VisibilityComponent, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { registerEnemies } from '~runtime/enemies'
import { pool as openPool, type Pool } from '~runtime/spawner'

/** A prefab id picked in the inspector's prefab dropdown. */
type PrefabRef = string

export class Enemies {
  constructor(
    public src: string,
    public entity: Entity,
    /** The enemy that appears here. Pick a prefab in this project: one entity with its model. */
    public enemy: PrefabRef = '',
    /** Seconds between one enemy appearing and the next. */
    public everySeconds: number = 3,
    /** Enemies from this spot alive at once. At the limit, the next one waits until one is defeated. */
    public atMostAtOnce: number = 5,
    /** Walking speed in metres per second. */
    public speed: number = 2,
    /** Hits it takes to defeat one enemy. */
    public hitsToDefeat: number = 1,
    /** Hit points an enemy takes from a player it reaches, once a second. Needs Health & Respawn. 0 = harmless. */
    public touchDamage: number = 10,
    /** Enemies appear spread around this spot, up to this many metres away. */
    public spreadMeters: number = 2,
    /** 'always' while players are in the scene; 'during a round' only while Game Flow's round runs. */
    public active: 'always' | 'during a round' = 'always'
  ) {}

  start(): void {
    const config = {
      entity: this.entity,
      everySeconds: this.everySeconds,
      atMostAtOnce: this.atMostAtOnce,
      speed: this.speed,
      hitsToDefeat: this.hitsToDefeat,
      touchDamage: this.touchDamage,
      spreadMeters: this.spreadMeters,
      active: this.active
    }
    if (isServer()) {
      if (this.enemy === '') return
      registerEnemies(config, null)
      return
    }
    VisibilityComponent.createOrReplace(this.entity, { visible: false })
    const pool = this.enemyPool()
    if (pool === null) return
    registerEnemies(config, pool)
  }

  private enemyPool(): Pool | null {
    if (this.enemy === '') {
      console.log('[Enemies] no enemy picked — set "enemy" to the prefab that should appear here')
      return null
    }
    // A stale prefab ref (prefab deleted) makes the pool throw, and a throw out of start() aborts every script
    // the runner has not started yet. One dropdown must not kill a scene.
    try {
      return openPool(this.enemy, 'seeded')
    } catch (error) {
      console.log('[Enemies] the "enemy" param is not a prefab in this project —', error)
      return null
    }
  }
}
