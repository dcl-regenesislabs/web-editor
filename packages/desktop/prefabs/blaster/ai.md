---
prefab: blaster
claims-messages: blaster.shot, blaster.at
---

# Blaster — AI guide

Left click shoots other players; the Multiplayer Server decides every hit.

The project copy is normally custom/blaster/ — check what is on disk, a second
copy is custom/blaster_2/.

## When to use

A player-vs-player shooter, "laser tag" or any "click to shoot other players"
request. Place ONE anywhere; it is invisible. A second copy is a no-op (the first
one's params win). It needs Health & Respawn placed too — without it shots hit
nobody and the Game strip says so. For scores place a Leaderboard with the same
`boardKey` (both default to 'leaderboard').

Do NOT write a gun, a raycast-and-report or a hit message of your own — this
prefab owns all three, and a hit a client reports is a hit nobody can trust.

## API

There is nothing to import and no code to write.

- On each player's client, left click sends `blaster.shot` with only a
  direction: from the shooter's eyes toward the player the centre reticle
  covers, in first or third person and under a Camera Rig. With the pointer
  locked, a left click on something that listens for one (a door, a pickup, a
  Spawner button) is that object's, not a shot.
- On the SERVER the shooter's eyes are their own position plus eye height,
  never a number the client sends. Dead players cannot fire. The nearest other
  living, unprotected player within `range` loses `damage` hit points through
  Health & Respawn's `game.state.health`, under the same rules as its
  `damage()`; dead and just-respawned players do not stop the shot. Its sweep
  does the dying and respawn.
- A shot that takes a player to 0 adds 1 to the shooter's row under
  `game.state[boardKey]` (`[{ player, score }]`; a row already written with
  the Leaderboard's other field names is counted in place).
- Each client also reports its own feet on `blaster.at`. The server uses them
  only for a player `game.positionOf` cannot see (the editor's local Play
  server sees no avatars), as an unverified fallback.
- Only players are targets; shots pass through scene objects and walls.

Params of the prefab's script — set them in the placePrefab request:

- `damage`: hit points one shot takes (default 25).
- `fireRate`: shots per second a player may fire (default 4, max 8). The
  server refuses faster shots over time; small network jitter is not refused.
- `range`: how far a shot reaches in metres (default 40).
- `boardKey`: the `game.state` key kills are counted under (default
  'leaderboard'); match the Leaderboard's and Game Flow's `boardKey`.

If Health & Respawn is placed, read `custom/health_respawn/ai.md` for
`maxHealth` and the respawn point; for the board read `custom/leaderboard/ai.md`.

## Do / Don't

- DON'T send `blaster.shot` or `blaster.at` yourself or handle it with `game.onRequest` — this
  prefab owns the name and a second handler replaces its own.
- DON'T write `game.state.health` from a script to "fix" a hit — call
  Health & Respawn's `damage()` in the server branch for other kinds of harm.
- DO reset the `boardKey` rows in `game.onRoundStart` (server branch) if
  scores should start over each round; the Blaster only adds.

## Example

"Make a shooter where players tag each other and the board counts kills": place
Health & Respawn with `respawnAt` on a spawn pad, a Blaster with `damage: 34` so
three hits kill, and a Leaderboard with `title: 'Kills'`. No script at all.
