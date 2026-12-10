# Health and respawn reference

Per-player health on the server, damage with cooldowns, death, a respawn delay and the HUD bar.

## The placed prefab's guide

Written for the prefab: its params become constructor values or constants in your copy, and placePrefab steps do not apply.

---
prefab: health-respawn
claims-state: game.state.health
claims-messages: respawn
---

# Health & Respawn — AI guide

Hit points the server owns, and a respawn point players come back to.

The project copy is normally custom/health_respawn/ — check what is on disk, a
second copy is custom/health_respawn_2/.

## When to use

Any scene where players can die: a fall, a hazard, a fight. Place ONE anywhere;
it is invisible. A second copy is a no-op (the first one's params win).

Do NOT write your own health map, death check or teleport-home code — this prefab
owns all three, and health a client can edit is health nobody can trust.

## API

    import { damage, healthOf } from '../../custom/health_respawn/scripts/health'

- `damage(player, amount)` — WHICH SIDE: the SERVER, inside the `if (isServer())`
  branch, from a `game.onRequest`, `game.onEnterArea`, `game.every` or
  `game.onRoundStart` handler. Takes the player to a minimum of 0; at 0 this
  prefab refills them and respawns them after respawnDelay, checked every half
  second. A player who is not in the scene is ignored.
- `healthOf(player)` — reads hit points on either side, the client included.
- `heal(player, amount)` and `kill(player)` — SERVER helpers from the same health.ts.
  Healing caps at maxHealth and cannot revive a dead player. kill forces health to zero.
- `lifeOf(player)` — reads life number, death count, dead status, respawnAt and
  protectedUntil, or null before the player joins. Times use game.now().
- Another prefab's harm (Enemies' touchDamage) reaches `damage()` through
  `src/scripts/runtime/harm.ts`; nothing to wire.
- `game.state.health` — the whole `{ wallet: points }` map, readable on every
  client and by late joiners. Read it to draw bars or count who is alive; never
  write it.

Params of the prefab's script — set them in the placePrefab request:

- `respawnAt`: the entity players come back to. Pick a pad or marker that sits at
  the scene root — the position is read straight off its Transform. Until it is
  picked, nothing respawns and the console says so.
- `maxHealth`: hit points a player starts every life with (default 100). Also the
  refill at a new round.
- `dieBelowHeight`: players below this height die (default 0 = off). This is the
  death plane for a climbing or platforming scene; set it under the lowest floor
  a player is allowed to stand on.
- `respawnDelay`: seconds to remain dead before returning (default 0).
- `protectionSeconds`: damage/fall protection after returning (default 1).
- `healthBar`: show hit points on Run Progress's HUD (default on). Set it to
  false when nothing calls `damage()` (falling alone needs no bar) unless the
  creator asks for one. Published as `game.state.healthBar`.

Checkpoint destinations and an explicit restart move use the shared
`src/scripts/runtime/respawn.ts` module; read its header. Health & Respawn must
be placed to receive the move. Each player's destination overrides respawnAt;
leaving clears it. The course owns resetting destinations at a new round or
personal restart; Run Progress does both before requesting the move.
The owner also publishes game.state.healthLife and game.state.healthMax for HUDs.

For a course, read Run Progress and Trigger Area too. Place the start and checkpoint
markers inside the active parcels, above a collidable landing. Enable
`ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE` through sceneSettings.
If the preview still has the old parcels, retry sceneSettings and wait for success;
an outside respawn destination is a broken game, not a task to leave to the creator.

## Hazards

A hurting area is a Trigger Area plus one handler in the server branch — this
prefab deliberately has no area list, because damage belongs to it and detection
belongs to the area. `game.onEnterArea` is a server verb:

    start(): void {
      if (isServer()) {
        game.onEnterArea('Moat', (player) => damage(player, 100))
        return
      }
    }

A moving hazard is checked where the server's own copy has it: move the area, or
what it is parented to, from `game.now()` in code both sides run.

## Do / Don't

- DON'T call `damage` on the client. Only the server changes synced state, so the
  call does nothing there.
- DON'T teleport a dead player yourself. The server broadcasts `respawn` to that
  one player and their own client moves them; a `movePlayerTo` in your code moves
  the wrong avatar or none.
- DON'T handle `respawn` yourself with `game.onBroadcast('respawn', …)`. This
  prefab already listens on it, on the client side.
- DO reset scores in `game.onRoundStart` if you also want a fresh scoreboard —
  this prefab only refills health.

## Example

"Kill anyone who falls off the tower and send them back to the base": place Health
& Respawn, pick the BaseSpawn pad as `respawnAt`, and set `dieBelowHeight` to the
height just under the tower's first floor. No script at all.

## Source

### `prefabs/health-respawn/scripts/pure/health.ts`

```ts
// Health & Respawn's bookkeeping, with no SDK and no I/O.
//
// Health is one shared fact — a wallet → hit points map under `game.state.health`
// — so every player can draw a bar for anyone without asking, and a late joiner
// reads the whole roster from the snapshot. The map is the ONLY place hit points
// live: the server's sweep reacts to a zero, whoever wrote it.

export type HealthMap = Record<string, number>

export const MIN_HEALTH = 1
export const MAX_HEALTH = 100000

export function clampMax(value: number): number {
  if (!Number.isFinite(value)) return 100
  return Math.min(MAX_HEALTH, Math.max(MIN_HEALTH, Math.round(value)))
}

/** Defensive read: the map crossed the wire and a script can clobber the key. */
export function asHealthMap(value: unknown): HealthMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const out: HealthMap = {}
  for (const [player, points] of Object.entries(value as Record<string, unknown>)) {
    if (typeof points === 'number' && Number.isFinite(points)) out[player] = Math.max(0, Math.floor(points))
  }
  return out
}

/**
 * The map after `amount` damage. A player with no entry is not on the roster —
 * hurting them would invent a roster row that never gets cleaned up.
 */
export function afterDamage(map: HealthMap, player: string, amount: number): HealthMap {
  const before = map[player]
  if (before === undefined) return map
  const hurt = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0
  return { ...map, [player]: Math.max(0, before - hurt) }
}

/**
 * The players to respawn right now: at or below zero, or fallen
 * past the death plane. `dieBelowY` of 0 switches the plane off — a scene whose
 * ground sits at y 0 would otherwise kill everyone standing on it.
 */
export function deadPlayers(
  map: HealthMap,
  feetOf: (player: string) => { y: number } | null,
  dieBelowY: number
): string[] {
  const out: string[] = []
  for (const [player, points] of Object.entries(map)) {
    if (points <= 0) {
      out.push(player)
      continue
    }
    if (dieBelowY === 0) continue
    const feet = feetOf(player)
    if (feet !== null && feet.y < dieBelowY) out.push(player)
  }
  return out
}
```

### `prefabs/health-respawn/scripts/pure/life.ts`

```ts
import { clampMax, type HealthMap } from './health'

export interface LifeState {
  life: number
  deaths: number
  dead: boolean
  respawnAt: number
  protectedUntil: number
}

export type LifeMap = Record<string, LifeState>

export function freshLife(): LifeState {
  return { life: 1, deaths: 0, dead: false, respawnAt: 0, protectedUntil: 0 }
}

export function readLives(value: unknown): LifeMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const result: LifeMap = {}
  for (const [player, entry] of Object.entries(value)) {
    if (typeof entry !== 'object' || entry === null) continue
    const row = entry as Record<string, unknown>
    if (typeof row.dead !== 'boolean' || ![row.life, row.deaths, row.respawnAt, row.protectedUntil]
      .every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) continue
    result[player] = {
      life: row.life as number, deaths: row.deaths as number, dead: row.dead,
      respawnAt: row.respawnAt as number, protectedUntil: row.protectedUntil as number
    }
  }
  return result
}

export function advanceLives(
  health: HealthMap, lives: LifeMap, fallen: ReadonlySet<string>, now: number,
  maxHealth: number, delaySeconds: number, protectionSeconds: number
): { health: HealthMap; lives: LifeMap; respawn: string[]; changed: boolean } {
  const nextHealth = { ...health }
  const nextLives = { ...lives }
  const respawn: string[] = []
  const delay = Number.isFinite(delaySeconds) ? Math.max(0, Math.min(60, delaySeconds)) * 1000 : 0
  const protection = Number.isFinite(protectionSeconds) ? Math.max(0, Math.min(30, protectionSeconds)) * 1000 : 1000
  let changed = false
  for (const [player, hp] of Object.entries(health)) {
    let life = lives[player] ?? freshLife()
    if (!life.dead && (hp <= 0 || (fallen.has(player) && now >= life.protectedUntil))) {
      life = { ...life, dead: true, deaths: life.deaths + 1, respawnAt: now + delay }
      nextHealth[player] = 0
      changed = true
    }
    if (life.dead && now >= life.respawnAt) {
      life = { ...life, life: life.life + 1, dead: false, respawnAt: 0, protectedUntil: now + protection }
      nextHealth[player] = clampMax(maxHealth)
      respawn.push(player)
      changed = true
    }
    nextLives[player] = life
  }
  return { health: nextHealth, lives: nextLives, respawn, changed }
}
```

### `prefabs/health-respawn/scripts/health.ts`

```ts
// What other scripts call to read and change a player's hit points. It lives
// beside health-respawn.ts rather than in it because a prefab's script file
// exports exactly one class — the runtime constructs the first function-valued
// export, so a helper sitting next to the class could be built instead of it.
import { game, type Player } from '~runtime/game'
import { afterDamage, asHealthMap } from './pure/health'
import { readLives, type LifeState } from './pure/life'

export const HEALTH_KEY = 'health'
export const LIFE_KEY = 'healthLife'

export function lifeOf(player: Player): LifeState | null {
  return readLives(game.state[LIFE_KEY])[player] ?? null
}

/** Hit points a player has right now. 0 means they are on their way back. */
export function healthOf(player: Player): number {
  return asHealthMap(game.state[HEALTH_KEY])[player] ?? 0
}

/**
 * Hurt a player. Call it from server code — a client cannot change anyone's
 * health. At zero the placed Health & Respawn sends them back to its respawn
 * point on their next sweep.
 */
export function damage(player: Player, amount: number): void {
  const life = lifeOf(player)
  if (life?.dead || (life !== null && game.now() < life.protectedUntil)) return
  game.setState({ [HEALTH_KEY]: afterDamage(asHealthMap(game.state[HEALTH_KEY]), player, amount) })
}

export function heal(player: Player, amount: number): void {
  const map = asHealthMap(game.state[HEALTH_KEY])
  if (map[player] === undefined || map[player] <= 0 || lifeOf(player)?.dead || !Number.isFinite(amount)) return
  const max = typeof game.state.healthMax === 'number' ? game.state.healthMax : 100
  game.setState({ [HEALTH_KEY]: { ...map, [player]: Math.min(max, map[player] + Math.max(0, Math.round(amount))) } })
}

export function kill(player: Player): void {
  const map = asHealthMap(game.state[HEALTH_KEY])
  if (map[player] === undefined || lifeOf(player)?.dead) return
  game.setState({ [HEALTH_KEY]: { ...map, [player]: 0 } })
}
```

### `prefabs/health-respawn/scripts/health-respawn.ts`

```ts
// Players can take damage and respawn. The server owns everyone's hit points and
// decides who died; a client only moves its own player when the server says so,
// because moving an avatar is the one thing only that player's client can do.
//
// Hit points live in `game.state.health` — one wallet → points map every player
// can read, which is what makes a health bar or a "who is still alive" check a
// plain read instead of a message. Other server code hurts a player through
// damage() below; the sweep here notices the zero and respawns them.
import { Transform, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { movePlayerTo } from '~system/RestrictedActions'
import { game, type Player } from '~runtime/game'
import { clearRespawnPoint, onLocalRespawn, onPlayerRespawn, respawnPlayer } from '~runtime/respawn'
import { onPlayerHarm } from '~runtime/harm'
import type { Vec3 } from '~runtime/pure/worldTransform'
import { asHealthMap, clampMax, deadPlayers } from './pure/health'
import { advanceLives, freshLife, readLives, type LifeMap } from './pure/life'
import { HEALTH_KEY, LIFE_KEY, damage } from './health'

const SWEEP_S = 0.5
const NO_POINT = "Players won't respawn anywhere until you pick a respawn point."

// One Health & Respawn owns the roster. A second copy would revive everyone the
// first one just killed, half a second apart.
let claimed = false

export class HealthRespawn {
  private primary = false

  constructor(
    public src: string,
    public entity: Entity,
    /** Where players come back. Pick the pad or marker they should land on. */
    public respawnAt: Entity = 0 as Entity,
    /** Hit points a player starts every life with. */
    public maxHealth: number = 100,
    /** Players who fall below this height die. Leave at 0 to switch it off. */
    public dieBelowHeight: number = 0,
    /** Seconds to remain dead before returning to the latest checkpoint. */
    public respawnDelay: number = 0,
    /** Seconds of protection after a respawn. */
    public protectionSeconds: number = 1,
    /** Show hit points on Run Progress's HUD. Turn off when nothing in the game deals damage. */
    public healthBar: boolean = true
  ) {}

  start(): void {
    // Claimed before the branch: each side keeps its own `claimed`, and the copy
    // that answers a respawn must be the same one whose params drive the sweep.
    this.primary = !claimed
    claimed = true
    if (!this.primary) {
      console.log('[healthRespawn] a second Health & Respawn is placed — only the first tracks health')
      return
    }
    if (this.respawnAt === (0 as Entity)) console.log(`[healthRespawn] ${NO_POINT}`)
    if (isServer()) {
      onPlayerRespawn((player) => this.restore(player))
      // other prefabs (Enemies' touch) hurt players through runtime/harm.ts without depending on this folder
      onPlayerHarm((player, amount) => damage(player, amount))
      game.onReady(() => game.setState({ [HEALTH_KEY]: {}, [LIFE_KEY]: {}, healthMax: clampMax(this.maxHealth), healthBar: this.healthBar !== false }))
      game.onPlayerJoin((player) => this.revive(player))
      game.onPlayerLeave((player) => {
        const map = { ...asHealthMap(game.state[HEALTH_KEY]) }
        const lives = { ...readLives(game.state[LIFE_KEY]) }
        delete map[player]
        delete lives[player]
        clearRespawnPoint(player)
        game.setState({ [HEALTH_KEY]: map, [LIFE_KEY]: lives })
      })
      game.onRoundStart(() => {
        const map = asHealthMap(game.state[HEALTH_KEY])
        const full: Record<string, number> = {}
        const lives: LifeMap = {}
        for (const player of Object.keys(map)) {
          full[player] = clampMax(this.maxHealth)
          lives[player] = freshLife()
        }
        game.setState({ [HEALTH_KEY]: full, [LIFE_KEY]: lives })
      })
      game.every(SWEEP_S, () => this.sweep())
      return
    }
    onLocalRespawn((position) => this.goHome(position))
  }

  private sweep(): void {
    const map = asHealthMap(game.state[HEALTH_KEY])
    const fallen = new Set(deadPlayers(map, (player) => game.positionOf(player), this.deathPlane))
    const next = advanceLives(map, readLives(game.state[LIFE_KEY]), fallen, game.now(), this.maxHealth, this.respawnDelay, this.protectionSeconds)
    if (!next.changed) return
    game.setState({ [HEALTH_KEY]: next.health, [LIFE_KEY]: next.lives })
    for (const player of next.respawn) respawnPlayer(player)
  }

  private get deathPlane(): number {
    return Number.isFinite(this.dieBelowHeight) ? this.dieBelowHeight : 0
  }

  private revive(player: Player): void {
    game.setState({
      [HEALTH_KEY]: { ...asHealthMap(game.state[HEALTH_KEY]), [player]: clampMax(this.maxHealth) },
      [LIFE_KEY]: { ...readLives(game.state[LIFE_KEY]), [player]: freshLife() }
    })
  }

  private restore(player: Player): void {
    const health = asHealthMap(game.state[HEALTH_KEY])
    if (health[player] === undefined) return
    const lives = readLives(game.state[LIFE_KEY])
    const life = lives[player] ?? freshLife()
    const protection = Number.isFinite(this.protectionSeconds) ? Math.max(0, Math.min(30, this.protectionSeconds)) : 1
    game.setState({
      [HEALTH_KEY]: { ...health, [player]: clampMax(this.maxHealth) },
      [LIFE_KEY]: { ...lives, [player]: {
        ...life, life: life.life + (life.dead ? 1 : 0), dead: false, respawnAt: 0,
        protectedUntil: game.now() + protection * 1000
      } }
    })
  }

  private goHome(requested: Vec3 | null): void {
    const point = this.respawnAt === (0 as Entity) ? null : Transform.getOrNull(this.respawnAt)
    const position = requested ?? point?.position
    if (position === undefined) {
      console.log(`[healthRespawn] ${NO_POINT}`)
      return
    }
    void movePlayerTo({ newRelativePosition: { ...position } }).catch((error: unknown) => {
      console.log(`[healthRespawn] could not move the player: ${String(error)}`)
    })
  }
}
```

