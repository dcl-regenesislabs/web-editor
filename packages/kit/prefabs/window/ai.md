---
prefab: window
claims-globals: __dclScreenWindows_v1
---

# Window — AI guide

A window on the player's screen: a title, a short text, an optional image and
up to three buttons, drawn as Decentraland's own Modal (dcl-one's design: the
purple brand surface, centred text, buttons side by side). It takes the scene's
UI Theme colors when one is placed, so it matches the rest of the scene's UI. Each player opens and closes their own; nothing goes through a server.

The project copy is normally custom/window/ — check what is on disk, a second
copy is custom/window_2/.

## When to use

Any message, dialog or choice a player reads and answers: a welcome, the rules
of a game, "You found the key", an NPC line, a quest offer, a results or "Play
again?" screen. Text known only in play (a score, a time, a name) is set from a
script with setWindowText or openWindow's second argument. Place ONE Window per
message and give each its own Name. Not a shop, an inventory or any list or
grid of items: build those from `./runtime/dclKit` (its header is the API).
Prefer this over writing React-ECS UI: the size, colors, phone layout and
cursor handling are already right, and every window in the scene looks the same.

## API

Params: set them all, buttons included, in the placePrefab request, and change
them later with setParams the same way. A list of buttons is a JSON array of
objects, exactly as below; nothing else is needed:

```json
{"type":"placePrefab","slug":"window","name":"Race Rules","params":{
  "title":"Race","text":"Reach the flag first.","opens":"when a player enters a zone",
  "zone":"Start Line","buttons":[{"label":"Not yet","does":"close"},{"label":"Ready","does":"close"}]}}
```

- `title`, `text`: what it says. Type `\n` to start a new line. Keep the text
  short: a phone shows six lines and cuts the rest with an ellipsis; a title
  shows two.
- `image`: an image path in the scene, shown above the text; empty for none.
- `size`: "small", "medium" (default) or "large".
- `opens`: "when the scene starts" (default), "when a player enters a zone"
  (set `zone` to a Trigger Zone's Name) or "from a script".
- `zone`: the Trigger Zone; `closeOnLeave` (default true) closes it when the
  player walks out.
- `showClose`: the X in the corner, and a tap outside, close it (default true).
- `buttons`: up to three `{ label, does, window }`; the last is the main one.
  `does` is "close" (default), "open window" (opens the Window named in
  `window`, closing this one) or "stay open". A field left out keeps its
  default. Every press also tells scripts. A window with no X and no button
  that closes it shows its X anyway, so a player is never stuck.
- An image is drawn in a 16:9 box: use a 16:9 picture, another shape is
  stretched. It shrinks, keeping that shape, or is left out, so the window fits
  a phone screen; the text and the buttons always stay on screen.

Script API: `src/scripts/runtime/screenWindow.tsx`, imported as
`./runtime/screenWindow`. Read the module header in that file (openWindow,
closeWindow, setWindowText, isWindowOpen, onWindowButton). Never restate it from
memory.
Windows are client-side: call them outside `if (isServer())`.

## Do / Don't

- DO chain steps with `does: "open window"` (rules → "Next" → controls) before
  reaching for a script.
- DO react to a choice with `onWindowButton(name, fn)` and the button's label
  or index; send anything the server must decide as a game request from there.
- DON'T draw your own dialog, popup or modal UI for a message this covers.
- DO show a result with the Window and set its text when it is known:
  ``openWindow('Results', { text: `You finished in ${seconds} seconds` })``.
- DON'T use it for a shop or any list of items; it shows one text and up to
  three buttons.
- DON'T put more than about six lines of text in one window; split it.

## Example

"Show the rules when a player reaches the start line, and start the race when
they press Ready": place a Window named "Race Rules" (`opens` "when a player
enters a zone", `zone` "Start Line", `title` "Race", `text` "Reach the flag
first.\nPress Ready when you are set.", `buttons` [{ label "Not yet", does
"close" }, { label "Ready", does "close" }]). Then src/scripts/RaceStart.ts:

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { onWindowButton } from './runtime/screenWindow'

export class RaceStart {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (isServer()) return
    onWindowButton('Race Rules', (event) => {
      if (event.label === 'Ready') console.log('ready to race')
    })
  }
}
```
