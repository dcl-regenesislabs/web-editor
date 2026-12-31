---
prefab: pickup-item
claims-state: game.state.carry
claims-rpc: carry.act
claims-messages: carry.event
---

# Pickup Item — AI guide

Something a player picks up, carries in the right hand, drops or throws. The
Multiplayer Server decides the one holder; every player sees who holds what.

The project copy is normally custom/pickup_item/ — check what is on disk.

## When to use

Anything a player picks up and carries: a ball, a key, a box, a package, an
ingredient. Place ONE per item, or ONE with `supply` "endless" for a crate that
hands out the same thing forever. Never hand-roll AvatarAttach, a holder map, an
E-key system or an action label. The prefab handles input and HUD hints on desktop and phones.
Putting items on counters, chopping and cooking is the Work Station prefab; if
placed, read custom/work_station/ai.md.

## API

Params (set them in the placePrefab request):

- `kind`: what it is. Stations, recipes and scripts match this word,
  trimmed and case-insensitively.
- `supply`: "one item" (this thing; hidden at home while someone has it),
  "endless" (a crate: each pick makes a new one, the crate stays; past 24 loose
  on the floor the oldest disappear), "look only"
  (hidden; only gives its `kind` a look. Place one for every new kind a station or script creates).
- `pickVerb`, `dropVerb`, `throwVerb`: prompt words. "{item}" marks where the
  kind goes ("Coger {item}"), otherwise it follows the verb. Use the scene's language.
- `throwable`: F (the phone's second button) throws it ~6 m ahead.
- `range`: metres to pick it up (default 2).
- `heldScale`: size in the hand relative to the placed size.

For a large endless dispenser, place a separate Pickup Item with the SAME
kind and supply "look only". That model and its heldScale take priority in the
hand. The same model appears on stations at its natural size. Without this
look the player carries a copy of the entire dispenser.

For custom crafting and displays, put the finished object's GLB on a
"look only" Pickup Item. On the client after registration, use
`createItemDisplay(kind, parent, position, scale)` from `./runtime/carry`.
It returns null if the model is missing. Animate the returned root and call
remove() when done. No inventory or input is added.

The hand holds a copy by its origin. A "look only" item is never seen standing,
so build its model centred on its origin (not standing on it), about
0.15–0.25 m across; the scene checks warn of one that hangs off the hand.
- `returnSeconds`: a "one item" a script used up comes home after this; 0 waits
  for the next round.
- `pickAnimation`: "none" (default), "from a table" (a short reach forward), or
  "from the floor" (a squat; the player can't walk or jump for ~2 s while it
  plays). Set it when the item sits on a counter or lies on the ground and the
  game is not about speed; leave "none" for anything picked up often or in a race.
- `holdPose`: "none" (default) lets the item ride on the swinging hand. "both hands" holds a box or big
  ball in front between the palms: set `heldScale` so it is 0.4 m wide along X in the hand. "one hand"
  closes the fist around a cup, bottle or torch: a handle about 7 cm thick along Y in the hand. Both hold
  the model by its origin, so center it there or place a "look only" item with a centered model.
  The player can walk while carrying. Declare ALLOW_TO_TRIGGER_AVATAR_EMOTE in scene.json.

A game that switches language while it runs keeps these params in its first
language and calls `setWords` from `./runtime/carry` once, with a lookup of the
current language's words: verbs, kinds and the kit lines that module's header
lists.

The look is the entity's own model: give the Pickup Item entity the GltfContainer
(or keep the box and set its Material). Child models are copied too. Its Name is
the item id. Every round start empties all hands and sends items home.

Controls: E / the phone's main button picks up; with nothing near it drops.
The bottom HUD shows the nearest action and omits key names on phones. The player sees the pick at once; if the
server refuses (someone was faster) it rolls back with a short notice.

Phone buttons: each copy declares its own from its client start(), E with the
pick-up icon and jump, plus F with the throw icon when `throwable` ("look only"
declares none). Once anything is declared, the phone hides every button nobody
declared: declare each other button your scripts read with declareTouchButtons
(declarations add up). mobile_check's `touch.used` counts only actions named in
your own scripts; `touch.visible` is what the phone shows, and an open modal
hides every button.

Without a `holdPose` the item rides in the right hand. The pick animation plays once on the
picker's avatar and the carry pose follows it. Never add your own emote on pick or while carrying.

Script API: `src/scripts/runtime/carry.ts`, imported as `./runtime/carry` —
read the module header in that file (heldBy, holderOf, onCarry, giveItem,
takeItem…). Never restate it from memory.

## Do / Don't

- DON'T keep your own "who holds what" state or a `game.onRequest('pickup', …)`;
  read `heldBy(player)` / `holderOf(name)`.
- DO call `giveItem` / `takeItem` only inside `if (isServer())`.
- DON'T move, hide or delete the Pickup Item entity yourself; the module hides
  it and draws a copy in the hand.

## Example

"Players carry the key to the gate to open it": place a Pickup Item named
"Gate Key" (`kind` "Key", the key model on it) and a Trigger Area "Gate Zone".
Then src/scripts/GateKey.ts:

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from './runtime/game'
import { heldBy, takeItem } from './runtime/carry'

export class GateKey {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (!isServer()) return
    game.onEnterArea('Gate Zone', (player) => {
      if (heldBy(player)?.kind !== 'Key') return
      takeItem(player)
      game.setState({ gateOpen: true })
    })
  }
}
```

For carry-to-station flows (chop, cook, deliver), see the Work Station guide.
