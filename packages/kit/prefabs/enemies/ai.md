---
prefab: enemies
claims-globals: __dclEnemies_v1
claims-state: game.state.enemies
claims-rpc: enemies.hit
claims-messages: enemies.defeated
---

# Enemies — AI guide

A spot where copies of an enemy prefab appear and chase the nearest player — the
same enemies for every player. The Multiplayer Server moves them and keeps their
hit points; each client draws copies where the server says they are.

The project copy is normally custom/enemies/ — check what is on disk, a second
copy is custom/enemies_2/.

## When to use

Zombies, monsters, snowmen, drones: anything that comes after the players in a
survival, defence or shooter game. Never write a chase loop, a distance check
against players or your own enemy list — this prefab owns all three. For enemies
only one player sees (a single-player scene), the Spawner is enough.

Enemies walk in a straight line at their target and do not path around walls:
place the spot with open ground towards the players.

## API

Params — set them in the placePrefab request:
- enemy: the prefab that appears. Give its NAME from the [Spawnable prefabs]
  block. One entity with its model and a collider (a shot needs something to
  hit). Build or find that prefab first, then createPrefab.
- everySeconds: seconds between one enemy and the next (default 3).
- atMostAtOnce: enemies from this spot alive at once (default 5, at most 50 and
  at most the enemy prefab's Max alive).
- speed: metres per second (default 2).
- hitsToDefeat: hits one enemy takes (default 1).
- touchDamage: hit points taken from a player it reaches, once a second
  (default 10). Needs Health & Respawn placed; 0 makes enemies harmless.
- spreadMeters: they appear up to this far around the spot (default 2).
- active: 'always' (while players are in the scene) | 'during a round' (only
  while Game Flow's round runs; needs Game Flow placed).

Several spots are fine: each is its own group, named by its entity Name.

From scripts, `src/scripts/runtime/enemies.ts` (read its header for the full
signatures):

    import { enemyTargets, hitEnemy, onEnemyDefeated } from './runtime/enemies'

- For aim assist or proximity actions, iterate `for (const entity of enemyTargets())` on input. Each root has a live Transform. Choose a target within range and in front of the camera, then pass it to `hitEnemy`. The iterator is empty on the server and while no client clones exist.
- `enemyOf(entity)` resolves an enemy root or its child to its group and id.
- `hitEnemy(entity, amount)` — CLIENT. Pass the entity your shot or click hit;
  the server checks it and the promise answers true when it defeated the enemy.
- `onEnemyDefeated(fn)` — either side; on the server it is where points go.
- `onEnemyTouch(fn)` and `clearEnemies(group)` — server only.
- `enemiesAlive(group)` — either side, a count.

Enemies are cleared at every round start and when no player is left.

## Do / Don't

- DON'T move, hide or delete an enemy copy yourself: the next frame puts it back
  where the server says. Defeat it with `hitEnemy`.
- DON'T call `damage()` for an enemy's touch: touchDamage already does it.
- DO give the enemy prefab a collider, or nothing can hit it.
- DO award points on the SERVER in `onEnemyDefeated` — `by` is the wallet that
  landed the last hit. A client-side score is a score anyone can fake.

## Example

"Zombies come out of the crypt and chase players; shoot them for points":
createPrefab the Zombie model, placePrefab enemies named "Crypt Zombies" at the
crypt door with enemy: "Zombie", everySeconds: 4, atMostAtOnce: 8, speed: 1.5,
hitsToDefeat: 3, touchDamage: 20. Place Health & Respawn. In the gun script's
client branch, on a hit: `hitEnemy(hit.entity, 1)`. For points, a script's
server branch calls `onEnemyDefeated((event) => …)` and adds 10 to `event.by`'s
row of the board Leaderboard reads (if placed, read custom/leaderboard/ai.md).
