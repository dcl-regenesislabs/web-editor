---
prefab: spinning-coin
claims-globals: __dclSpinningCoin_v1
---

# Spinning Coin — AI guide

A gold coin that spins while playing. A click collects it: it hides, plays a
short chime, adds 1 to the COINS counter at the top right of the screen, and
comes back after a few seconds. Single player: everything happens on the
player's own client, nothing on the Multiplayer Server.

The project copy is normally custom/spinning_coin/ — check what is on disk, a
second copy is custom/spinning_coin_2/.

## When to use

"Add coins to collect", "a coin counter", "something to click for points" in a
game one player plays on their own. Place one Spinning Coin per coin instead of
writing pointer, sound and counter code.

## API

Two script params, set in the inspector or by placePrefab `params`:
- `respawn`: seconds a collected coin stays away (default 10; 0 brings it back
  at once).
- `spinSpeed`: degrees per second it turns about the vertical axis (default 90;
  negative spins the other way).

Every coin in the scene adds to one count, shown once on the HUD as COINS.
A script can read it as
`(globalThis as unknown as Record<string, { count: number } | undefined>).__dclSpinningCoin_v1?.count ?? 0`
(undefined until the first coin starts). The count starts at 0 each time the scene loads and is
not saved.

The coin stands upright at the height it is placed: put it about 1 m above the
floor. Its size is its Transform scale (0.6 x 0.08 x 0.6, the 0.08 is its
thickness).

## Do / Don't

- Do place several coins rather than one with a short respawn.
- Do keep its MeshCollider: the click lands on it, and the script removes and
  restores it while the coin is away.
- Don't use it for scores several players share or compete on: the count is per
  player and never reaches the Multiplayer Server.
- Don't add another HUD line for the coins; the coin draws its own.

## Example

Place three Spinning Coins at (4, 1, 4), (8, 1, 4) and (12, 1, 4) with
`{ "respawn": 5 }` on each. Play, click one: it disappears with a chime and
COINS shows 1; five seconds later it is back.
