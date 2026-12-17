---
prefab: sky
---

# Sky — AI guide

## When to use

Use one Sky for fixed lighting. For a game with changing time use the shared lighting
functions in the game's client script and leave the Sky prefab out.

## API

The prefab sets the scene root once. Choose a mood from day, morning, golden, dusk,
night, snow, desert, spooky or alien. Override hour (0–24), ambient (hex),
brightness (0.2–2) or sunFrom (compass bearing in degrees).

For changing light, bindSky(game, key, moods) reads a string from game.state[key].
It applies the matching preset on join and on changes. An unmapped phase keeps the
previous light. Give every possible starting phase a preset.

## Do / Don't

Use a single client lighting owner. Keep interactable silhouettes visible at night.
Don't start a separate timer for the sky. Use the phase that controls play.

## Example

```ts
import { bindSky } from './runtime/sky'
import { game } from './runtime/game'

// Call once in client startup.
bindSky(game, 'phase', { gathering: 'morning', warning: 'dusk', defense: 'night' })
```
