---
prefab: collection-field
claims-state: game.state.collectibles
---

# Collection Field — AI guide

Run through scattered objects to score one point each. Replacements spin and bob in new positions, with sound and sparkles on pickup.

## When to use

For an arena where players race on foot for respawning objects and the highest score wins. Place ONE field on flat open ground, plus Game Flow and Leaderboard. Read their installed guides. The field is normally at custom/collection_field/, check what is on disk.

## API

The root sits at the center of the disk at floor level. Distances are in metres, independent of root scale.

- radius (6) bounds the disk. Keep the whole disk plus model width inside the land.
- count (10, 1–32) divides the disk into sectors, one pickup per sector.
- reach (1.25, 0.25–3) measures horizontal distance. Feet must be within 2 m vertically.
- respawnSeconds (2, minimum 0.25) delays the replacement in that sector.
- lift (0.9) sets the height of each model origin. A centered model bobs by 0.12 m.

The field declares Jump on phones. Movement uses the standard stick. Other actions declared through the HUD layout remain available. No extra controls script is needed.

One direct GLB child with collisions disabled overrides the bundled gold token. The field hides both markers and draws the copies in Play. Model the collectible upright at actual size, centered at its origin, with no collider or baked motion.

The server awards the nearest eligible player, resets scores on each round and stops at the deadline. Read game.state.collectibles for {x,y,z,readyAt}[] and game.state.leaderboard for {player,score}[] sorted highest first. Only walk to a point during a round once game.now() reaches readyAt.

## Do / Don't

Keep the disk clear. Use the default leaderboard key for both the timer and the scores. Never add another writer for the board, a second timer or a collection script. For carrying and delivery choose a different mechanic.

## Example

For a crystal scramble on a flat plaza place the field at its center with radius 12, count 16 and respawnSeconds 1.5. Use a custom faceted crystal GLB child, and put the walls beyond the disk. Walk to a ready point and check the leaderboard.
