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

For a stationary countdown or results screen, keep writing movement each frame with
`pilot.update(dt, { hold: true })`. Pass `jump` too if the button can stay down across
the transition. This clears momentum and buffered jumps while keeping the camera.
Reserve `stop()` for returning to ordinary movement. To test, cross the finish while
holding forward, check the avatar stays on the platform, then retry and accelerate.

## Arena controls

Choose by how input affects velocity. A steering wheel uses `drive` and `turn`. A guided character requests `target` in m/s. A rolling or sliding character uses a scene-space `move` stick every frame, including `{x:0,z:0}` when released. The stick adds acceleration and leaves sideways momentum intact. Tune `airControl` as a multiplier and `jumpGrace` and `jumpBuffer` in seconds. All three default to zero.

```ts
import { createMotionController } from './runtime/motion'
import { createArenaSweep } from './runtime/pure/arena'
import { createGroupCamera } from './runtime/pure/groupCamera'

const pilot = createMotionController({
  sweep: createArenaSweep(0.4, [
    { a: { x: 8, z: 11 }, radius: 0.6, kick: 12, material: 'bell' },
    { a: { x: 4, z: 4 }, b: { x: 4, z: 13 }, bounce: 0.85 }
  ]),
  camera: createGroupCamera({
    targets: () => [{ x: 4, y: 0, z: 4 }, { x: 12, y: 0, z: 13 }],
    aspect: () => 16 / 9
  })
})
pilot.impulse({ x: 0, y: 0, z: 9 })
```

Use the actual canvas aspect on resize. Pass either play-area corners or live actors' feet to `targets`. The camera includes the player automatically. Remove eliminated actors. Use the same positions and radii for art and collision. A moving layout receives the start time of each sweep and returns barriers with horizontal velocity in m/s. Optional `bottom` and `top` filter by the simulated point's height. For a rotating rail, `a` is the pivot, `b` the tip and `spin` the angular velocity in radians per second from +X toward +Z. Supply both endpoints at the start of each interval. A tip transfers more speed than the hinge. Use the same angle function to draw the rail. For loops use a custom solver.

`pilot.impulse` adds velocity once. For a multiplayer push, use `startShove` from `./runtime/shove` on both sides. Filter teammates or players out of play with `allow`, and line of sight with `clear(from,to)` on the server. Score from server positions. [Player physics](https://docs.decentraland.org/creator/scenes-sdk7/interactivity/player-physics) applies forces on the local player. The controller already consumes the reported impulse. Applying it again would double the push.

An unranked solo round can read the local avatar's `Transform` and run its opponents on the same clock. Keep shared results and records on the server. If inputs work but `game.positionOf(player)` stays null, check the runtime log for `SceneListenerIpLimitExceeded`. Pulse can limit scene servers across one IP. Close unused preview tabs, including editors with an in-tab server, and allow time for reconnection. Never substitute a client-reported position for a server check.

For pucks and bots, advance `createSurfaceMotion` instances together with `createFixedClock` from `./runtime/pure/fixedClock`. Call `collideDisks({body,radius,mass}, other, bounce)` once per overlapping pair in the same plane per step. Pairs use discrete contact. Use swept barriers for fast projectiles crossing a thin obstacle.

To replace the movement law, supply `integrate(body,input,dt,emit)`. Update position, velocity, heading, lean and grounded directly. The controller advances time and presents the result. Emit contacts at the physical interaction. A custom camera can provide `update(frame,dt,surface)` returning `{position,yaw,pitch,roll,fov}` in metres and degrees, plus `reset()`. See the [swing and zero-gravity trials](../packages/kit/fixtures/motion-lab/games.ts).

For a narrowing course, share the mesh’s width function with the controller.
The rails follow the slope of the edge. A width of zero removes the floor and both
rails, even when spreading `...road`. Use `road.deck` alone for open sides.

## Replaying the mechanics

Run `npm test -- motion-games playable-course arena motion-runtime shove-runtime`. Each of the [20 trials](../packages/kit/fixtures/motion-lab/games.ts) has a scripted input, a rule for winning and a no-input control. The suite compares outcome, contacts, position and finish tick at 30, 60, 120 and 144 Hz and with 92 ms stalls. It exercises gameplay logic. It does not measure model generation time, visual quality or network latency.

## Wheeled movement

Use a positive `tune.turnRadius` to steer by distance travelled. The default of zero keeps the existing turn rate controls. Use the same track for the road mesh and the controller.

```ts
import { createMotionController } from './runtime/motion'
import { makeCourse } from './runtime/pure/course'
import { courseSurface } from './runtime/pure/courseSurface'

const track = makeCourse([[12, 12, 5], [12, 9, 32, 4], [31, 5, 60, 3], [35, 2, 85, -6]])
const road = courseSurface(track, 10)
const pilot = createMotionController({
  ...road,
  heading: track.at(0).heading,
  footHeight: 0.15,
  tune: { turnRadius: 12, slideAngle: 42, grip: 17, drag: 0.008, friction: 0.23 },
  skidMarks: { track: 0.24, rear: 0.43, width: 0.055 }
})
```

- Start with the player's feet `footHeight` metres above the road. The returned position follows the contact surface. Keep the board at the soles.
- Pass `drive`, `turn`, `brake`, `tuck` and `slide` to `pilot.update`. At full lean the radius is in metres. Available grip and `turnRate` limit cornering at speed. Reversing reverses steering. A stationary board cannot pivot.
- Turn and slide together to swing out the deck and scrub speed. The default `slideAngle` is 42° and must be below 90°. Use `frame.sliding` to select the avatar's pose through recovery. The view follows `frame.travelHeading` while the deck faces `frame.heading`.
- For marks on a solid surface, match the wheel spacing, rear axle offset and tyre width in metres to the model. The marks use up to 48 pooled, collider-free segments. They stop over gaps and disappear on reset or exit. Omit `skidMarks` for other surfaces.

## Change one part

- **Surface** defaults to the entry height. Return `{ height, dx, dz, rise, grip, material }` from `surface(x, z, seconds)`. Only height is required. The derivatives are slopes along X and Z and vertical speed at a fixed point. Grip multiplies the steering grip. Return `undefined` over a gap. Sample the same surface for the visible mesh.
- **Course** uses `const road = courseSurface(track, width, 'snow')` from `./runtime/pure/courseSurface` with a `makeCourse` track and full width. Pass `...road` for banks and side rails. Use `surface: road.deck` alone to let players fall off the ends and sides. For variable width and gaps use a function in metres, e.g. `courseSurface(track, s => s < 20 ? 6 : s < 23 ? 0 : 3)`. Match it in the mesh. `road.surface` extends the height beyond the deck for continuous terrain. `road.locate(x, z)` gives progress and lateral offset as `distance` and `right`. Define finish, out-of-bounds and recovery in the game. For stacked crossings select the surface by game progress.
- **Forces and obstacles** use `force(body, input)` for extra acceleration in m/s² and `sweep(from, to, endTime, dt)` for a blocking point and outward horizontal normal. Supply a material, bounce and fraction of travel before impact to continue along the deflection. Geometry and scene-wide raycasts are up to the game.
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
