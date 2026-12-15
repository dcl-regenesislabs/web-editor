# Juice: every action answers at once

A hit that only lowers a number feels like a spreadsheet. Every action the player takes gets several
responses in the same frame, at the place it happened, scaled to how much it matters. These are client
visuals derived from local input or from the shared state change; they never decide anything.

## The checklist

| Event | Respond with |
|---|---|
| Shot or swing | sound with pitch varied ±5%, a muzzle or swing flash (a light for 0.05 s), the weapon kicks back |
| Hit | a particle burst at the hit point, the target flashes and punches its scale to 1.15 and back in 0.12 s, a short hit sound, a floating number |
| Kill or break | a bigger burst, the body tips over or sinks (Tween) before it is removed, a lower sound, a score kick on the HUD |
| Pickup | the item rises and shrinks into the player over 0.15 s, sparkle burst, a rising chime; remove it after the tween so the pop covers the disappearance |
| Landing, placing | dust burst at the feet, a thud with pitch varied |
| Gate opens, area cleared | the barrier moves away with an eased tween, a light turns on at the next landmark, a sting of music |
| Danger coming | a telegraph before damage: the enemy winds up (scale or lean) for 0.4–0.8 s with a sound, so the player can react |
| Score or value changes | the HUD number scales up and back (a kick), a gain shows +N near it for a second |
| The player attacks, is hit, falls or wins | their own avatar answers too: `asset_request search_animations` in plain words ("punch", "get hit", "knocked out", "celebrate") and play the result on the local player; a built-in plays by id with nothing to import |

Prefer three small responses over one big one. Respect the camera: a burst behind the player is wasted.

## Particle bursts and the win: `./runtime/juice`

Use the kit's module rather than writing emitters: `import { burst, burstOn, punch, celebrate } from './runtime/juice'`
(read its header). It plays one-shot bursts that every runtime draws the same way (desktop, phone, Unity),
keeps at most six alive, and removes them when their particles die.

| Event | Call |
|---|---|
| Hit, a shove landing | `burst(at, 'hit')` and `punch(target)` |
| Pickup, a point scored | `burst(at, 'sparkle')` |
| Kill, something breaks or blows up | `burst(at, 'explosion')` |
| A player is out, something vanishes | `burst(at, 'smoke')` |
| Landing, a placed block, a body on the floor | `burst(at, 'dust')` |
| A round or match is won | `celebrate(winnerWallets)`: confetti over each winner, their emote, a toast with their names |

`color` tints a burst (the team's colour, the item's colour) and `amount` scales it. Call these on the
client, from the input or from the state change or broadcast every client hears; never sync them. A phone on
a low graphics profile turns bursts into a trickle, so pair an important one with `punch()` or a sound.

Looping emitters set the mood of an area: embers over a fire (loop, rate 8, negative gravity), mist in a
gully (big slow particles, alpha 0.15), snow on a summit (a wide Box shape high above the area). Write those
with `ParticleSystem` yourself, and keep a looping emitter's bursts out of it: the desktop fires them once.

## Punch, tip over, rise

`punch(entity)` from `./runtime/juice` scales a thing up and back in 0.15 s: a hit, a press, a score kick.

For a kill, rotate the body 90° about its side with `Tween.setRotate` over 0.35 s (350 ms: tween durations are milliseconds) with
EF_EASEINQUAD, then remove it. For a pickup, `Tween.setScale` to zero over 0.15 s, then remove it.
Give an entity one Tween in its life: a second one on the same entity (`setMove` then `setScale`, or a
scale up then back) stops the whole scene in the editor's 3D view. For a sequence use `TweenSequence`, or
move a child and scale its parent.

## Light flash

A point light that switches on for a moment sells a shot, a spell or an explosion at night:

```ts
LightSource.createOrReplace(flash, { type: LightSource.Type.Point({}), color: Color3.create(1, 0.8, 0.5), intensity: 4000, range: 8 })
// turn it off 0.05 s later: LightSource.getMutable(flash).active = false
```

Keep one reusable flash entity and move it, rather than creating lights per shot; mobile allows few lights.

## Sound

Every event above has its own sound, found with findSounds. Vary pitch slightly so repeats do not grate
(`AudioSource` `pitch` 0.95–1.05). Layer: a hit is a thump plus a short crunch. Keep an ambience loop per
area and a music change at the climax.

## Enemies that read

- Each enemy type has a silhouette, a colour accent, a sound and a movement of its own.
- Telegraph every attack. Give feedback on every hit: flash, punch, knockback a step along the shot.
- Death is a moment: tip over, burst, sound, then remove.
- Play the model's clips when it has them: inspect_model lists them; Animator with idle, walk and attack,
  switched by the enemy's state.
