---
prefab: prop-hunt
claims-state: game.state.propHunt
claims-rpc: propHunt.disguise, propHunt.hit, propHunt.fire
claims-messages: propHunt.shot
---

# Prop Hunt — AI guide

A complete prop hunt: two teams, hiders turn into the scene's own props and
hunters find and shoot them. The server splits the teams, counts every hit and
decides the winner.

The project copy is normally custom/prop_hunt/ — check what is on disk.

## When to use

Any "prop hunt", "hide and seek as objects" or "disguise as furniture" game.
Place ONE, plus ONE Game Flow: each Game Flow round is one match. Do NOT write
teams, disguises, guns, hit points or a win check in a script — this prefab
owns all of them.

## API

There is nothing to import. Set these in the placePrefab request:

- `disguises`: the scene models a hider can turn into, by entity name,
  comma-separated (`'Barrel, Crate, Lamp Post, Bench'`). Use props that stand
  around the play area many times over, so a disguised player blends in: place
  several copies of each, named `Barrel 1`, `Barrel 2`…, and list one name per
  look. A name must match exactly one entity with a model or a primitive mesh.
  Hiders start the match as a random one and change with E / F or the arrows.
- `hideSeconds` (30): the head start. Hunters are frozen behind a black screen.
- `huntSeconds` (180): the hunt. Any hider still in at the end: props win.
- `hitsToFind` (10): bullets that find one hider.
- `hidersStart`, `huntersStart`: entities players are moved to at the start of
  each match (empty: they start where they stand). Put hunters somewhere the
  hiders' spots can't be seen from.
- `boardKey` (`'leaderboard'`): the `game.state` key written with each player's
  wins, `{ player, score }` rows. Point a Leaderboard at it.

Place Game Flow with `endsWhen: 'script'`, `roundSeconds` above
`hideSeconds + huntSeconds`, and `minPlayers: 2`. Prop Hunt ends each round
itself, and Game Flow shows the result and takes its break.

`game.state.propHunt` — `{ round, hunters, hiders, hideUntil, huntUntil,
health, disguise, winner }`, `hideUntil`/`huntUntil` as `game.now()` instants,
`health` and `disguise` keyed by wallet. Read it for your own HUD or effects;
never write it.

Teams split at every round: half hunt (rounded down), the rest hide. A player
alone is a hider, so a one-player playtest can try every disguise and the
round runs to its time. While a match runs every avatar but the hunters' is
hidden; a hider is only their prop.

## Do / Don't

- DO place the disguise models before the prefab: names that are not in the
  scene give hiders nothing to turn into.
- DO keep `disguises` to props a player's size or smaller (crate, barrel,
  chair, plant, lamp): a house-sized disguise cannot hide anywhere.
- DON'T add a gun, crosshair or health HUD; the prefab draws them.
- DON'T give disguise models a pointer action; a click is a shot here.

## Example

"A prop hunt in a market square": place crates, barrels, sacks and stalls
around the square, several of each, named `Crate 1`…`Crate 6`, `Barrel 1`…,
two spawn markers far apart, Game Flow with `endsWhen: 'script'`,
`roundSeconds: 260`, `minPlayers: 2`, and Prop Hunt with
`disguises: 'Crate 1, Barrel 1, Sack 1'`, `hidersStart: 'Hider Spawn'`,
`huntersStart: 'Hunter Spawn'`.
