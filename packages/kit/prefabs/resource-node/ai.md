---
prefab: resource-node
claims-globals: __dclHarvest_v1
claims-state: game.state.harvest
claims-rpc: harvest.act
claims-messages: harvest.event
---

# Resource Node — AI guide

A rock, tree, bush or fishing spot players gather from. The player presses E
beside it, stays while a bar fills, and its kind lands in their right hand as a
carried item. After a few uses it runs out, says when it comes back, and refills. The
Multiplayer Server decides who gathers and what is left.

The project copy is normally custom/resource_node/ — check what is on disk, a
second copy is custom/resource_node_2/.

## When to use

Any gather step: chop a tree for Wood, mine a rock for Stone, fish a pond, pick
berries. Place ONE per node; its Name is its id. What it gives is an ordinary
carried item, so Work Station recipes ("Wood > Plank") and the carry API work on
it unchanged; if placed, read custom/work_station/ai.md and
custom/pickup_item/ai.md. Never hand-roll a gather timer, a charges counter, a
respawn timer or a gather prompt. The prefab handles the HUD hint on desktop and phones.

What it ships with is an example for gold ore: the rock, the gold lump in the
hand, the pickaxe, the mining swing, the strike sounds and the grey chips. For
any other node replace every one of them (see "How gathering feels" below); the
scene checks warn of a node that gives something else but still looks like the
gold rock.

## API

Params (set them in the placePrefab request):

- `kind`: what a player gets ("Wood"), matched trimmed and case-insensitively.
- `gatherVerb`: the prompt word ("Chop", "Mine", "Fish"). "{item}" marks where
  the kind goes, otherwise it follows the verb. Use the scene's language.
- `seconds`: how long the player stays beside it for one; 0 is instant.
- `uses`: how many it gives before it runs out; 0 never runs out.
- `respawnSeconds`: from running out to coming back full; 0 waits for the next
  round.
- `whenEmpty`: "show timer" (default) keeps it in place, solid, with a floating
  countdown; "hide" makes it disappear (its own collider off) until it is back.
- `emptyText`: the countdown line, "{time}" marks where "0:24" goes ("Vuelve en
  {time}"). `emptyRoundText`: the line when `respawnSeconds` is 0. Use the
  scene's language.
- `range`: metres to start gathering; walking further away cancels it.
- `barHeight`: where the progress bar and the countdown float above the node's
  origin.

The look is the node entity's own GltfContainer: it ships as a gold-ore rock
(models/rock.glb, standing on its origin) that gives "Gold Ore", shown in the
hand as a gold lump (`heldModel` "models/ore.glb").

How gathering feels: the player turns to the node, a tool hangs in their hand,
they swing it while the bar fills, each strike sounds and throws chips, and the
item lands with a sound and a pick-up gesture. Match every part to what the
node is:

- the node's own model (its GltfContainer src): a tree, a bush, a pond; find or
  build one. Keep the rock only for a rock that gives ore;
- `kind`, `gatherVerb` and `heldModel`: what it gives, the verb and how that
  looks in a hand ("Wood", "Chop", a log); find or build the model;
- `tool`: the model in the hand ("models/pickaxe.glb" ships here); an axe for a
  tree, a rod for fishing, "" for bare hands (berries). Find or build one and
  give its project path (assets/...);
- `hitSound` / `doneSound`: library sounds that fit (findSounds: chop for wood,
  splash for water), given as their assets/... path; "" for none;
- `swingEmote` / `takeEmote`: the swing is a pickaxe swing; set it to "" for a
  node that is not struck (berries, fishing);
- `chipColor`: what flies off ("#7A5230" wood chips, "#8C847A" stone).

Files in this prefab's folder are named as they are here (models/..., emotes/...,
sounds/...); anything else is a project path starting with assets/.

What the item looks like in the hand is the node's `heldModel`. The hand holds
it by its origin: build it centred on its origin (not standing on it), about
0.15–0.25 m across, as models/ore.glb is; the scene checks warn of one that
hangs off the hand. A Pickup Item
with the same `kind` (`supply` "look only" is enough) overrides it, and gives
that look to a kind no node makes, such as a station's output ("Plank").

Controls: E / the phone's main button starts gathering when the hand is empty;
with something in hand the node offers nothing. One player gathers a node at a
time, and a player one node at a time.

Script API: `src/scripts/runtime/harvest.ts`, imported as `./runtime/harvest`.
Read the module header in that file (onHarvest, usesLeft, isGathering,
refillNode). Never restate it from memory. What lands in the hand is handled by
`./runtime/carry` (heldBy, takeItem).

Every round start refills every node.

## Do / Don't

- DON'T keep your own charges or cooldown map; read `usesLeft(name)`.
- DO call `refillNode`, and count or reward in `onHarvest`, only on the server;
  on a client it is cosmetic.
- DON'T hide, move or delete the node entity yourself, or add your own "empty"
  sign; set `whenEmpty` and the texts instead.
- DO give each node its own Name; two nodes with one Name are refused.

## Example

"Players chop trees and turn the wood into planks at a saw bench": place a
Resource Node named "Oak Tree" with a tree model, `kind` "Wood", `gatherVerb`
"Chop", an axe as `tool`, the chop sound as `hitSound`, brown `chipColor` and a
log as `heldModel`; a Pickup Item "Plank Look" (`kind` "Plank", "look only")
and a Work Station "Saw Bench"
(`mode` "hold to work", `turns` "Wood > Plank", `workVerb` "Saw"). No script is
needed. To count planks, src/scripts/PlankCount.ts:

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from './runtime/game'
import { onStation } from './runtime/carry'

export class PlankCount {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (!isServer()) return
    onStation('Saw Bench', (event) => {
      if (event.type !== 'done') return
      const planks = Number(game.state.planks ?? 0) + 1
      game.setState({ planks })
    })
  }
}
```
