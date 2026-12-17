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

## Encounters that respond to the player

Separate eligibility, approach, warning, effect and recovery. For a moving gate, show a signal while the
exit is still reachable, then close the gate and allow a safe retry. For a startled animal, trigger the
response by distance on either approach and let backing away calm it. Compare an ordinary approach,
a shortcut and an interruption. Avoid gating an essential encounter on an unrelated checkpoint.
For an interruptible event with a single target, ask the writer for `pure/encounter.ts`.
On the server call `advanceEncounter(previous, eligibleIdOrNull, game.now(), timing)` with
`{warningMs, activeMs, recoveryMs}`. Keep the returned record in shared state. Clients read
`encounterPhase(record, game.now())`. Apply one-time consequences only on entry to active,
clear the record on restart and check eligibility again before committing. A new target gets
its own warning. Use a fixed phase cycle instead for events independent of the player.
Leave decorative actors alone. See `npcs/references/behavior-selection.md` for choosing a controller.

## Elimination rounds

For survival with a separate lobby use `pure/arenaRound.ts` on the server.
Publish the invitation, destination and round ID together. Allow time to enter.
Use `pure/roundTransfer.ts` on the client for entry and return. Check arrival
every frame. See [rounds](references/rounds.md#participation-and-rewards).
After transfer, before players can flee, create `arenaRound(invited, p => game.positionOf(p), inside)`.
Exclude the lobby from `inside`. Call `eliminate(p)` on knockout or leave.
Check `remaining()` at hazard updates and end when empty. Reward only `finish()`.

For races and escape rounds with a finish line use `pure/raceRound.ts`.
Set `race:true` on the route moment. Name the checkpoint landmarks and let
both paths through a fork count. See [rounds](references/rounds.md#participation-and-rewards).

## Traveling hazards

For a moving wall, avalanche or wave set `sweep:true` and name its model as
the moment's target. Use one shared `Sweep` from `./runtime/pure/sweep` to
drive the model, contact and warnings. Publish it at `game.state.sweep`
and clear it on reset. On the client use
`const front = sweepAt(readSweep(game.state.sweep), game.now())`.
Show `front?.warning(feet)` to report the gap to the wall or contact.
For pursuit, tune the wall to the measured trip including required actions.
Give the player a close escape at a steady pace. Check a pause on the way.
Keep the recovery area clear. Sample often enough that the hazard moves
less than its thickness between server checks. A player outside its path
can still lose on time. Give that result its own message.

For a fire or steam barrier across a dry race trail, use a jet encounter
with `rowAt` set to the checkpoint area and a split entry. The terrain
supplies the vent positions for `jetRow` in the shared trap list.
For a moving model, order its active part separately with its origin
at the pivot. Move that entity and test contact with the same equation at
`game.now()`. Internal GLB nodes do not appear as named child entities.
Looping clips can run independently of the player or server clock.

For repeated rescues import from `./runtime/pure/roundTransfer`. On each
impact the server calls `publishTransfer(game, player, position)`. On the
client call the existing transfer step with `pendingTransfer(game, myAddress)`
before any staging target. Targets expire after five seconds or on a new
round. Show a rescue after arrival and check that the player can walk away.

## Timed tasks

For work with deadlines, ask the server writer for `pure/taskDeadline.ts`.
Call `taskDeadline(game.now(), { distanceM, speedMps, workMs, decisionMs }, queued, roundEnd)`
once when offering a job. Use the full playable route, carrying speed and all required holds.
Allow time to read cues and retry. Store the returned absolute time. Skip a null result.
Pass only pending deadlines that compete for the same worker or equipment. Independent
workers can start together. Keep deliberately synchronized challenges on a shared clock.
Start a solo tutorial on acceptance. Preserve the existing clock for late arrivals.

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
