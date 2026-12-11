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

Prefer three small responses over one big one. Respect the camera: a burst behind the player is wasted.

## Particle burst

`ParticleSystem` draws in the desktop and the mobile runtime. A one-shot burst is its own entity, removed
after its particles die.

```ts
import { engine, Transform, ParticleSystem } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'

export function burst(at: Vector3, color: Color4, count = 24, speed = 4): void {
  const e = engine.addEntity()
  Transform.create(e, { position: at })
  ParticleSystem.create(e, {
    active: true, loop: false, maxParticles: count, lifetime: 0.6, gravity: 6,
    rate: 0, bursts: { values: [{ time: 0, count }] },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.2 }),
    initialVelocitySpeed: { start: speed * 0.5, end: speed },
    initialSize: { start: 0.18, end: 0.08 }, sizeOverTime: { start: 1, end: 0 },
    initialColor: { start: color, end: color }, colorOverTime: { start: color, end: Color4.create(color.r, color.g, color.b, 0) }
  })
  let left = 1
  engine.addSystem(function clear(dt) { left -= dt; if (left <= 0) { engine.removeEntity(e); engine.removeSystem(clear) } })
}
```

Looping emitters set the mood of an area: embers over a fire (loop, rate 8, negative gravity), mist in a
gully (big slow particles, alpha 0.15), snow on a summit (a wide Box shape high above the area).

## Punch, tip over, rise

```ts
import { engine, Entity, Tween, EasingFunction } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'

// a hit: scale up fast, then settle back
export function punch(target: Entity, size = 1.15): void {
  const up = Vector3.create(size, size, size)
  Tween.setScale(target, Vector3.One(), up, 60, EasingFunction.EF_EASEOUTQUAD)
  let wait = 0.06
  engine.addSystem(function settle(dt) {
    wait -= dt
    if (wait > 0) return
    engine.removeSystem(settle)
    Tween.setScale(target, up, Vector3.One(), 100, EasingFunction.EF_EASEINQUAD)
  })
}
```

For a kill, rotate the body 90° about its side with `Tween.setRotate` over 0.35 s (350 ms: tween durations are milliseconds) with
EF_EASEINQUAD, then remove it. For a pickup, `Tween.setMove` up 0.6 m and `Tween.setScale` to zero
together over 0.15 s.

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
