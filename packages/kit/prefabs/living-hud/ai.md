---
prefab: living-hud
claims-globals: __dclLivingHud_v1
---

# Living HUD — AI guide

A HUD made of things from the game's world instead of bars and boxes.

## When to use

When the creator asks for a UI that is special, alive, original or surprising, in a game with health, a countdown or things to collect. Draw it for the game first with the `draw_living_hud` tool, place this prefab and set `art` to exactly what the tool answers. Without that tool, or when it draws nothing, use this prefab only in a candy game (its own pictures are candy); any other game gets the kit's HUD. Place a UI Theme too: its fonts write the words here, and it styles every other piece of UI. One per scene.

## API

`art` (a group, on the placed script) is what it draws with: `drawing` is the id of the pictures the tool saved in `assets/images/living-hud/` ('' for the candy ones), `text`, `accent`, `light`, `rim` and `liquid` are colours measured in them, and `level` and `face` say where the vessel's contents are and where words go on the results. Copy them all from the tool's answer; never change `level` or `face`, or write those files, by hand.

The game drives it from its own client script. Import from `scripts/hud` in the prefab's folder, normally `custom/living_hud/`; check what is on disk.

- `setLivingHud(values)` every frame during play. `values` holds what the game has, and what is left out is not drawn: `health: { now, max }`, `time: { left, total }` in seconds, `goal: { got, of }`. `setLivingHud(null)` hides it: call it in menus and before the game starts. A loss of 4% of the health or more counts as a hit: the vessel shakes and the curtain drops; below 40% the curtain stays.
- `flyToken(position, slot)` once for each thing collected, with its place in the world and its number from 0: it flies to its mark. Call it in the frame `got` goes up.
- `showLivingResult({ won, title, detail, score, unit, got, of, again, onAgain })` once, when the run ends: the parcel drops in, shakes and opens. Only `won`, `title`, `again` and `onAgain` are required; `unit` is the word after the score. The button closes it and calls `onAgain`, where the game starts again.
- `hideLivingResult()` closes it when something else starts the game.

It shows up to 12 marks; for a larger goal, one mark and "3/40".

## Do / Don't

- It replaces what it shows. Turn off the other clock, health bar, counter and results of the game (Run Progress `hud` "Hidden", a Server Clock's 2D display, the game's own HudBar, HudTimer and GameResults): never two of one thing.
- It takes the top centre and the top left. Put notices in the `bottom` slot, and points or coins in the `right` one, with `addHudItem` from `~runtime/hudLayout`.
- Client only: guard the game's calls with `isServer()`. In a multiplayer game show the local player's values.
- Keep `title` under 24 characters and `detail` on one short line, in the creator's language.
- Do not copy or edit its scripts to change the look: call the tool again with `revise`.

## Example

"Make the UI of my pirate game something nobody has seen": draw rum in a bottle, a fuse and its spark, doubloons, tentacles and a chest that opens into a map, place UI Theme and Living HUD, then in the game's script:

```ts
import { flyToken, setLivingHud, showLivingResult } from '../../custom/living_hud/scripts/hud'

// each frame of the run
setLivingHud({ health: { now: health, max: 100 }, time: { left: secondsLeft, total: 90 }, goal: { got: coins, of: 8 } })
// a doubloon picked up
flyToken(Transform.get(doubloon).position, coins - 1)
// the end
showLivingResult({ won: coins === 8, title: coins === 8 ? 'The treasure is yours!' : 'Lost at sea', score: points, unit: 'pts',
  got: coins, of: 8, again: 'Sail again', onAgain: startRun })
```
