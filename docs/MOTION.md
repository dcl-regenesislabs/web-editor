# Coordinating player movement

A movement clip in the game plan gives script writers a shared controller for local travel on surfaces. The writer chooses the controls, poses, equipment, tuning and game rules. Ordinary walking and upper-body actions can keep the standard player controls.

## One local controller

In a client script under `src/scripts`, create the controller once. Place the player at the starting height before the first update. Use scene coordinates in metres, seconds and headings in degrees clockwise from +Z.

```ts
import { AvatarMovement, engine } from '@dcl/sdk/ecs'
import { createMotionController } from './runtime/motion'
import type { MotionInput } from './runtime/pure/motion'

const pilot = createMotionController({
  tune: { grip: 6, turnRate: 85, jumpSpeed: 4 },
  camera: { distance: 5, height: 2.3, lag: 0.1 },
  onContact(event) {
    if (event.kind === 'land' && event.strength > 0.25) return { burst: 'dust' }
  }
})

export function move(dt: number, input: MotionInput, glide: string, air: string) {
  const frame = pilot.update(dt, input)
  if (!frame) return
  const src = frame.grounded ? glide : air
  AvatarMovement.createOrReplace(engine.PlayerEntity, {
    ...frame.movement,
    animation: { src, loop: true, idle: false, speed: 1, transitionSeconds: 0.12, sounds: [] }
  })
}

export function exit() {
  pilot.stop()
  AvatarMovement.deleteFrom(engine.PlayerEntity)
}
```

Call `move` once per active scene update with the two resolved clip paths. Use signed `drive` and `turn` in [−1, 1], `brake` in [0, 1] and booleans for `jump`, `slide` and `tuck`. Input edges survive updates shorter than a 120 Hz step. A held jump fires once.

For a guided run pass `target: { x: turn * 4, z: 7 }` in place of `drive`. While grounded the controller eases toward that scene velocity in m/s. Tune `response` for how quickly the player changes direction. Use `turnRate: 0` and pass `turn` for lean when the player should keep facing forward. A full brake sets the target speed to zero.

Use `mountGear` from `./runtime/motion` for a collider-free visual at the soles. Run its cleanup, restore any input overrides and call `exit` on dismount or teardown. For a restart, reposition first and call `pilot.reset(heading)`. Keep standard movement available on clients without moving avatar poses. The server still owns rewards and shared outcomes.

## Change one part

- **Surface** defaults to the entry height. Return `{ height, dx, dz, rise, grip, material }` from `surface(x, z, seconds)`. Only height is required. The derivatives are slopes along X and Z and vertical speed at a fixed point. Grip multiplies the steering grip. Return `undefined` over a gap. Sample the same surface for the visible mesh.
- **Course** uses `const road = courseSurface(track, width, 'snow')` from `./runtime/pure/courseSurface` with a `makeCourse` track and full width. Pass `...road` for banks and side rails, or only `surface: road.surface` for free travel. `road.locate(x, z)` gives progress and lateral offset as `distance` and `right`. Define finish, out-of-bounds and recovery in the game. For stacked crossings select the surface by game progress.
- **Forces and obstacles** use `force(body, input)` for extra acceleration in m/s² and `sweep(from, to, time)` for a blocking point and outward horizontal normal. Supply a material and bounce for a custom impact. The simulation handles one horizontal hit per step. It has no rigid bodies or automatic scene-wide raycasts.
- **Camera** follows the actual player, samples terrain and eases back out of obstructions. For a lower view during a tuck, pass `offset: f => ({ up: f.tuck ? -0.65 : 0, side: -0.22 * f.lean })` inside `camera`. Offsets in metres along the camera’s right, up and back axes use critically damped springs. The camera retracts immediately at a terrain hit and eases back when clear. The rider’s pitch and bank settle independently of the simulation so a jump still starts on input. For walls, return the clear fraction of the arm from `camera.clear(pivot, eye)`. Set `camera: false` to keep an authored view.
- **Feedback** uses `onContact` for jump, slide, impact and landing. Each event includes the point, normal, time, material and a strength from 0 to 1. Return a burst name and/or a scene sound path in `{ burst, sound }`. Drive continuous trails or a loop from speed and slip instead.

For example, change the ground to a travelling swell and add a current without touching the input, avatar, camera or event handling.

```ts
const water = {
  surface(x: number, z: number, t: number) {
    const phase = 0.4 * x + 0.2 * z + t
    const c = 0.5 * Math.cos(phase)
    return { height: 1 + 0.5 * Math.sin(phase), dx: 0.4 * c, dz: 0.2 * c, rise: c, grip: 0.3, material: 'water' }
  },
  force: () => ({ x: 0.4, y: 0, z: 0.6 })
}
```

Spread `...water` into the controller options. Use the frame time for the visible wave. Games with a different simulation can reuse the [clock](../packages/kit/runtime-modules/ride.ts) and [camera](../packages/kit/runtime-modules/pure/follow.ts) independently.

## Verify

Run `npm test -- motion-runtime` from the repository root. The replay checks the same inputs at 30, 60 and 120 Hz and with repeated 92 ms gaps. Separate tests exercise ice, a moving wave, banked slopes, gaps, collisions, camera reversal and cleanup. In Play, also check foot placement, view comfort, release and restart with the actual avatar and level.

## Camera checks in Play

An early road test recorded one 2.89 m camera displacement between updates. The camera now limits yaw and has a test for a reversal across ±180°. In the final keyboard run with a jump, rail contact, landing and slide, the largest step after the first 12 updates was 0.27 m. Scripted snow and road runs peaked at 0.32 m and 0.39 m. These are distances between scene updates. Input timing varied and the initial spike lacked a trace, so its cause remains uncertain.

## Surfing trial

> Make a tropical surfing game at sunrise. Let me catch a wave, cut back and duck inside the barrel.

Three fresh Astra 6.3 runs used this same prompt in the muted headless editor. Each time includes planning, generation, repairs and build. Manual playtesting came afterward.

- **5m 02s.** The writer used the clock and implemented steering and camera itself.
- **7m 53s.** After adding guided velocity and changing the planner handoff, the writer used `createMotionController` with a velocity target, the wave height and movement clips. It still wrote a separate camera. This run also hit geometry limits twice and recovered a failed model request. The run times include that extra work.
- **4m 53s.** After the offset guidance and smoother stance transitions, the generated game used the shared controller, camera offsets and avatar animations together. The first playthrough missed the barrel. On the second, I cleared both buoys and the barrel. No game code was edited for that run. These three runs cannot isolate the cost of any single change.

I duplicated the second scene and replaced its chase camera with the shared one. The following frames are from Play on the same course. Timing and the HUD vary between runs.

| Generated camera | Shared camera |
| --- | --- |
| ![Turning near the first buoy using the generated camera](motion/generated.jpg) | ![Turning near the same buoy using the shared camera](motion/shared.jpg) |

The first tuck lowered the camera by 0.65 m. The wave lip covered the rider’s head at entry. I changed just the offset to lower it 1.1 m and shorten the arm by 0.95 m during the tuck.

| Initial tuck | Lower and closer |
| --- | --- |
| ![Wave lip covers the head](motion/shallow.jpg) | ![Rider visible under the wave](motion/lower.jpg) |

Both runs registered the high line, cutback and 3.4 seconds in the barrel for [800 points](motion/score.jpg). Reset returned the player to spawn with ordinary movement and the default view. That was a manual integration check.

### Full-detail replay

I rebuilt the third game's original wave script in a separate guest copy after removing the triangle caps. The exported mesh went from 100,000 to 154,574 triangles. I kept the original game scripts and played through again with the updated runtime and soft particle textures. In this run, E starts the ride, D and A steer through the yellow and red buoys, holding E enters the barrel and F restores the default view. The 4m 53s timing above predates the export change.

| First view | In the barrel | Finish |
| --- | --- | --- |
| ![Sunrise at the starting line](motion/lineup.jpg) | ![The player's avatar inside the wave](motion/ride.jpg) | ![Both buoys and the barrel cleared](motion/ride-end.jpg) |

The crest still has some rigid spray shapes and the start of the wave meets the flat water at a visible seam. More geometry alone did little for these issues. A separate experiment with a transparent edge exposed the back of the wave. I left that experiment out.

### Curved models

I reshaped a previously generated van by hand using `loft` with rounded cross-sections, fitted `surface` trim and `smallParts` for repeated fittings. Both images use the same location and camera. This demonstrates the tools. It does not measure automatic adoption by model writers.

| Original · 34,312 triangles | Revised · 17,230 triangles |
| --- | --- |
| ![Original van with a flat roof and squared cabin](motion/van-before.jpg) | ![Curved roof and wraparound glass with fitted trim](motion/van-after.jpg) |

A separate [96-palm terrain test](motion/grove.jpg) exported 206,578 triangles in a standard browser build. A higher triangle count can increase draw time and download size. Test on the intended devices.

For a new run, prompt the editor, inspect the generated controller for movement and camera ownership, and use the generated controls. Check that the real avatar turns with the board, ducks under the wave, earns points and dismounts. The course and controls can change on each generation.
