---
name: game-systems
description: "Write a game's own rounds and phases, enemies and waves, and health, damage and respawn, starting from the editor's tested multiplayer implementations. Use for any game with a lobby, rounds, levels that end, a timer that ends play, enemies, waves, combat, health, lives or respawn."
---

# Game systems: start from working code, make it this game's

Rounds, enemies and health are part of the game you design. The Game Flow, Enemies and Health & Respawn prefabs
can be placed unchanged when the design is exactly what they do, which is rare: two games built from the same
three prefabs play the same. Each reference below is complete, server-authoritative code: shared state written only on the server, timing
from `game.now()`, late joiners reading the same state, client visuals derived from that state. Copy what
solves those problems and change everything that should feel specific to this game.

## How to use a reference

These steps work for any prefab too. import_prefab returns its `scripts` and the runtime `modules` they import.
A gameplay prefab's script is often a thin wrapper and its behavior lives in a module (Enemies is
`runtime/enemies.ts`), so copy the module out of runtime/ under this game's name, fix its sibling imports
as in step 3, and import your copy. Keep using shared modules such as game, spawner and the UI ones as they are.

1. From the plan, write down what the system must do in this game. For example: enemies that patrol a
   crypt until the player lights a brazier, a brute that only appears in the last area, lives instead of
   respawns, or a level-to-level progression instead of repeated rounds.
2. Read the reference with read_skill. Copy it into `src/scripts/<name>.ts` (pure helpers can go in
   `src/scripts/pure/`). Rename it for the game.
3. Fix imports for the new location. `~runtime/x` and a runtime module's sibling `./x` become
   `./runtime/x` from `src/scripts`; `./pure/x` inside a runtime module becomes `./runtime/pure/x`.
4. Delete the parts the design does not use, then add what it needs: distinct enemy types with their own
   movement and attacks, per-area waves, gates that open on progress, a boss phase. Keep one owner for each
   piece of `game.state`.
5. Read the numbers a designer tunes from Game Config; only with no [Game Config] block, make them
   constructor params on the Script class.
6. For pooled actors, capture the source with createPrefab and use `./runtime/spawner` as in the
   enemies reference. Keep shared actor state on the server. The Spawner prefab is optional for local copies.
7. Build, then run the checks.

The enemies reference walks in a straight line on flat ground. On terrain, give each enemy the ground's
height where it stands (the same heights the world was built from), keep its spawns and targets inside one
area or on a path between areas, and give each enemy type its own movement: patrol, charge after a
telegraph, keep distance and shoot, guard a spot.

## References

- `references/rounds.md`: lobby, countdown, timed or script-ended rounds, intermission and podium.
- `references/enemies.md`: server-decided enemy movement, client copies, hits, defeats and live targets.
- `references/health.md`: per-player health, damage, death, respawn delay and the HUD bar.

## Shared mechanics

- For a round-local resource economy use `via: "runtime:pure/roundTrade"`. The
  server checks range, owns stock and commits gather, sell and buyLevel.
  Reset with freshTrade. Balance races include this API automatically.
- Use `via: "runtime:shove"` for pushes. For other player contact such as tags or
  handoffs use `via: "runtime:contactHistory"`. React locally on input and send
  `capture(inReach)` at contact. The server checks reach against recent paths.
  A miss cancels only the result. For moving cover,
  sample its shared path in `clear(from, to, atMs)` at the supplied server time.
- For equipment use the carry module's setKindLook and equipItemDisplay.
  Replace the visible item on upgrade.
- For timed runs confirm the player and start before releasing controls.
  Allow delayed position samples, keep steering and retry available after
  sync failures and keep unverified runs off the leaderboard.
