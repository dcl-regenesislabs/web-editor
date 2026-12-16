---
prefab: work-station
---

# Work Station — AI guide

Put down, process and retrieve one carried item. The Multiplayer Server decides.
Read the Pickup Item guide. Check custom/work_station/ for the project copy.

## When to use

Use for counters, prep, cooking, delivery and crafting. Placement, progress,
hold input and phone controls are built in.

## API

Params (set them in the placePrefab request):

- `mode`: "counter" (holds one item), "hold to work" (progress only while a
  player holds F / the phone's second button and stays near; letting go keeps
  the progress), "timed" (progress runs by itself once the item is down —
  cooking; after one turn it continues into the next recipe, so
  "Ready > Spoiled" limits the collection window).
- `turns`: recipes, "Input > Output, Other Input > Other Output".
- `seconds`: seconds each turn takes.
- `accepts`: comma-separated kinds it takes; empty takes anything.
- `combines`: putting one kind on another, "Part A + Part B > Assembly" (either
  order). Without a combine, an occupied station refuses a second item.
- `putVerb`, `takeVerb`, `workVerb`: prompt words ("{item}" places the kind),
  in the scene's language. `workVerb` defaults to "Chop": set "Wash", "Knead"…
- `range`: metres to use it (default 2).
- `workAnimation` defaults to "none". For held prep set "chop" or "stir" and
  declare ALLOW_TO_TRIGGER_AVATAR_EMOTE in scene.json. The local worker plays it
  while active. Keep the working edge
  about 0.4 m in front of the player at hand height (about 1 m).
  Chop repeats every 0.6 s, stir every 1 s.
- Set `faceWork` true for held emotes approached from the side. Declare
  ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE. This turns the worker in place once.
  Keep it false for fixed facing or when the scene cannot request movement.
- For moving equipment set `workClip` to the exact looping clip name on one
  direct GLB child. Use that child for the working surface and moving parts.
  Match the avatar period on held actions. The prop loops for everyone while
  held or timed work is active and resets on release, completion or reset.
  Keep timed processes independent of the avatar. Leave the clip empty if a
  custom script already drives the prop.
- `itemHeight` sets the item origin, 1.05 m by default. The box is 0.9 m tall.
  Center the stroke above local x=0, z=0. Allow for the item's base.

A game that switches language while it runs keeps these params in its first
language and calls `setWords` from `./runtime/carry` once, with a lookup of the
current language's words: verbs, kinds and the kit lines that module's header
lists.

The station's Name is its id. Its look is the "Work Station Top" child: replace
that box, building from floor y=0. Keep the work surface at itemHeight. A progress bar floats over the
station while work runs. Every round start empties every station.

Each kind a station makes needs a look: place a Pickup Item with `supply` "look
only" and that `kind` with a model anywhere.

Script hooks live in `src/scripts/runtime/carry.ts` (`./runtime/carry`) — read
the module header there: `onStation(name, fn)` for put/take/combine/done events,
`setRecipe` / `setCombine` (call on BOTH sides, outside `isServer()`),
`putOnStation` / `takeFromStation` / `stationItem` / `stationProgress`.

For extra effects use `stationActivity(name)`. Stop when empty (null) or inactive.
Paused work retains progress. Check `active` instead. For chained recipes
choose processing, ready and warning effects from `kind` and
`output`. Never add a second timer.

## Do / Don't

- DON'T count progress or swap kinds in your own `game.every`; use `turns` or
  `setRecipe`.
- DO list every dish the game serves in the delivery station's `accepts`. It
  then refuses to take anything else (an empty plate, a raw ingredient): the
  cook keeps it in hand and sees why.
- DO validate a delivery against a live order inside the server's `onStation`
  handler before consuming it with `takeFromStation`. Hand a dish no live order
  wants back to the player who brought it, with the reason (an Announcer shows
  it):

  ```ts
  const kind = takeFromStation('Dispatch')
  if (kind !== null && event.player !== undefined) {
    giveItem(event.player, kind)
    game.broadcast('announce', { text: `No order wants ${kind}` }, event.player)
  }
  ```

  The cook's own screen keeps the dish on the station and their hands empty
  for about 3 s after the press, then it returns; everyone else sees it back
  at once. Left on the station, a rejected dish blocks it: an occupied station
  refuses every later item. A "one item" source with `returnSeconds` comes home
  while the handed-back dish is still held, so the scene then holds that item
  twice.
- DON'T put one Work Station on top of another; give each its own Name.

## Example

Choose the items and actions from the scene's setting. Give each input a
Pickup Item and each output a look. Set the processing station's `turns`,
`seconds`, `workVerb`, `workAnimation` and `workClip` together. A delivery
station in counter mode should accept only finished kinds. Here is a handler
when every accepted item scores immediately.

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from './runtime/game'
import { onStation, takeFromStation } from './runtime/carry'

export class Serving {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (!isServer()) return
    onStation('Dispatch', (event) => {
      if (event.type !== 'put' || event.player === undefined) return
      takeFromStation('Dispatch')
      const rows = (Array.isArray(game.state.served) ? game.state.served : []) as Array<{ player: string; score: number }>
      const mine = rows.find((row) => row.player === event.player)
      const others = rows.filter((row) => row !== mine)
      game.setState({ served: [...others, { player: event.player, score: (mine?.score ?? 0) + 10 }] })
    })
  }
}
```

A Leaderboard with `boardKey` "served" shows it.
