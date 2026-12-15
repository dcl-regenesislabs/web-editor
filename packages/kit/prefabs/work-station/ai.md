---
prefab: work-station
---

# Work Station — AI guide

A spot where a carried item is put down and taken back, and optionally worked
on until it becomes another kind: chop, wash, cook. The Multiplayer Server
decides; the player sees the result at once.

The project copy is normally custom/work_station/ — check what is on disk.
Items come from the Pickup Item prefab; read custom/pickup_item/ai.md too.

## When to use

Counters, chopping boards, sinks, stoves, ovens, delivery windows, crafting
benches: anything that holds one carried item. Never write your own put-down /
progress-bar / hold-F code: this prefab does all of it, on phones too.

## API

Params (set them in the placePrefab request):

- `mode`: "counter" (holds one item), "hold to work" (progress only while a
  player holds F / the phone's second button and stays near; letting go keeps
  the progress), "timed" (progress runs by itself once the item is down —
  cooking; after one turn it continues into the next recipe, so
  "Soup > Burnt Soup" burns it).
- `turns`: recipes, "Tomato > Chopped Tomato, Lettuce > Chopped Lettuce".
- `seconds`: seconds each turn takes.
- `accepts`: comma-separated kinds it takes; empty takes anything.
- `combines`: putting one kind on another, "Bread + Cheese > Sandwich" (either
  order). Without a combine, an occupied station refuses a second item.
- `putVerb`, `takeVerb`, `workVerb`: prompt words ("{item}" places the kind),
  in the scene's language. `workVerb` defaults to "Chop": set "Wash", "Knead"…
- `range`: metres to use it (default 2).
- `workAnimation` defaults to "none". For held prep set "chop" or "stir" and
  declare ALLOW_TO_TRIGGER_AVATAR_EMOTE in scene.json. The local worker plays it
  while active. Keep the working edge
  about 0.4 m in front of the player at hand height (about 1 m).
  Drive the prop from stationActivity too. Chop repeats every 0.6 s, stir
  every 1 s. Keep timed processes independent of the avatar.
- `itemHeight`: where the item sits above the station's origin (the default
  box top is at 0.9).

A game that switches language while it runs keeps these params in its first
language and calls `setWords` from `./runtime/carry` once, with a lookup of the
current language's words: verbs, kinds and the kit lines that module's header
lists.

The station's Name is its id. Its look is the "Work Station Top" child: replace
that box with a model (or put a model on it). A progress bar floats over the
station while work runs. Every round start empties every station.

Each kind a station makes needs a look: place a Pickup Item with `supply` "look
only" and that `kind` (e.g. "Chopped Tomato" with its model) anywhere.

Script hooks live in `src/scripts/runtime/carry.ts` (`./runtime/carry`) — read
the module header there: `onStation(name, fn)` for put/take/combine/done events,
`setRecipe` / `setCombine` (call on BOTH sides, outside `isServer()`),
`putOnStation` / `takeFromStation` / `stationItem` / `stationProgress`.

Use `stationActivity(name)` to drive visible work from the same predicted/shared
state: `{ item, kind, mode, output, active, worker?, progress }`, or null when empty.
Play the tool's animation only while `active`; stop it when work is released,
the worker leaves, the item changes or the round resets. A paused board keeps its
progress, so `progress > 0` does not mean it is working. Timed stations remain
active during a second recipe such as Soup → Burnt Soup; use `kind` and `output`
to choose simmer, ready and warning effects. Do not create another work timer.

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
  const kind = takeFromStation('Serving Window')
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

"A co-op cooking game: chop tomatoes and serve them for points". Place:
Pickup Item "Tomato Crate" (`kind` "Tomato", `supply` "endless"); Pickup Item
"Chopped Tomato Look" (`kind` "Chopped Tomato", `supply` "look only"); Work
Station "Chopping Board" (`mode` "hold to work", `turns` "Tomato > Chopped
Tomato", `seconds` 3); Work Station "Serving Window" (`accepts` "Chopped
Tomato", `putVerb` "Serve"). Then src/scripts/Serving.ts:

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from './runtime/game'
import { onStation, takeFromStation } from './runtime/carry'

export class Serving {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (!isServer()) return
    onStation('Serving Window', (event) => {
      if (event.type !== 'put' || event.player === undefined) return
      takeFromStation('Serving Window')
      const rows = (Array.isArray(game.state.served) ? game.state.served : []) as Array<{ player: string; score: number }>
      const mine = rows.find((row) => row.player === event.player)
      const others = rows.filter((row) => row !== mine)
      game.setState({ served: [...others, { player: event.player, score: (mine?.score ?? 0) + 10 }] })
    })
  }
}
```

A Leaderboard with `boardKey` "served" shows it.
