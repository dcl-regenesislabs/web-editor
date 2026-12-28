---
prefab: home-screen
claims-globals: __dclHomeScreen_v1
---

# Home Screen — AI guide

The screen a game opens on: a background, its logo, two characters and the button that starts it, all gently moving.

## When to use

When the creator asks for a home, title, start or welcome screen, a menu to begin with or a logo, or wants a game that looks finished. Draw it for the game first with the `draw_home_screen` tool, place this prefab and set `art` to exactly what the tool answers. Without that tool, or when it draws nothing, use this prefab only in a game about ice cream, sweets or space (its own pictures are ice cream in space, with the title in words). Place a UI Theme too: its fonts write the words here. One per scene.

## API

`art` (a group, on the placed script) is what it draws with: `drawing` is the id of the pictures the tool saved in `assets/images/home-screen/` ('' for its own), `text` and `rim` colour the button's word and the line, `spark` the bits that drift by, and `drift` is their way, 'up' or 'down'. Copy them all from the tool's answer.

The game shows it from its own client script. Import from `scripts/home` in the prefab's folder, normally `custom/home_screen/`; check what is on disk.

- `showHomeScreen({ title, line, play, onPlay })` covers the game and holds the player still. `title` is the game's name (drawn as words when there is no drawn logo), `line` one short line under the button, `play` the word on the button. When the player presses it the characters fly out, the screen goes black, `onPlay` runs once behind the black, and the game appears.
- `hideHomeScreen()` takes it away at once without starting: a game the server has already begun.
- `homeScreenOpen()` is true until the game shows again.

## Do / Don't

- Start the game in `onPlay`, never before it: no clock, enemy, music for play or countdown runs behind the home screen. Do not also start it "by itself on Play". Move the player to the start and call `showCountdown` there if the game has them.
- Show it once, from `start()` of the game's client script, guarded with `isServer()`. After a run show the results with their "play again", not the home screen, unless the creator asks for it.
- In a multiplayer game it is each player's own: `onPlay` is where that player asks the server to join. A round in progress goes on without them.
- It covers every HUD, so nothing has to be hidden; a window opened with `addHudItem('modal')` shows over it.
- Keep `play` to one or two short words and `line` under 60 characters, in the creator's language.
- In a playtest the game starts only after a press on the button: `click` at x 0.5, y 0.78, then `wait` 2 seconds.
- It needs this prefab placed: without it `showHomeScreen` logs an error and runs `onPlay` after 2 seconds.
- Do not copy or edit its scripts to change the look: call the tool again with `revise`.

## Example

"Give my pirate game a real start screen": draw "Galeón Maldito" in driftwood letters over a sunken ship, with a ghost captain and a skeleton cabin boy, place UI Theme and Home Screen, then in the game's script:

```ts
import { showHomeScreen } from '../../custom/home_screen/scripts/home'

start() {
  if (isServer()) return
  showHomeScreen({ title: 'Galeón Maldito', line: 'Juntá los 6 doblones antes de que se apague la mecha', play: 'Jugar',
    onPlay: () => this.startRun() })
}
```
