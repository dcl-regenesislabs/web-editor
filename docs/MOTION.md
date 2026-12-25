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

## Camera handoffs

Use one client camera for a new view. Keep it for the whole interaction.
For a moving view, update its pose on the same tick as the simulation.

```ts
import { createGameCamera } from './runtime/gameCamera'

const view = createGameCamera()
view.set({ position, rotation, fov: 60 })
// On exit, reset or cancellation
view.release()
```

The engine blends into the view over 0.4 s. Use `createGameCamera(0)` for
an intentional cut. The motion controller already manages its own camera.
Set `cameraTransitionSeconds` there to change its entry time. A temporary
view can take over and release back to the active controller.

For shoulder aiming, keep the same camera and update it each tick. Use the
camera's ray to check the target under the reticle, including during turns.

```ts
import { createGameCamera } from './runtime/gameCamera'

const camera = createGameCamera()
function aim(yaw: number, pitch: number) {
  const view = camera.aimOverShoulder(yaw, pitch)
  if (!view) return
  return { origin: view.position, direction: view.forward, sight: view.pointAt(4) }
}
```

Angles are in SDK degrees. Negative pitch looks up. Pass `'left'` as the
third argument for the left shoulder. The method waits for the avatar's
transform before taking control. Call `camera.release()` on exit.
Keep the camera clear of the floor and walls when choosing the pitch range.

In Harbor Crane, take the controls, leave and repeat three times. With
the same target pose and camera samples about 50 ms apart, the largest
step fell from 5.67 m to 1.05 m and from 13.7° to 2.5°. The camera reached
the same position in each trial. These are sampled steps, not frame times.
Run `npm test -- motion-runtime` to check nested views and instant cuts.

## Stationary actions

Use `lockTravel` from `./runtime/playerControls` in a client script when the
avatar must stay at a launch line, workbench or other fixed location. Store
`const release = lockTravel()` on entry. Call `release()` when the action ends,
including cancellation and reset. The function can be called more than once.

On a flat test scene, holding W for 625 ms moved the avatar 3.50 m with walk
and run disabled. Disabling jog too held it still. The helper covers all three.
It preserves existing input settings. Pass `{ disableJump: true }` to block jumping
as well. Physical impacts and scene-directed motion can still move the body.

The same throw in Copper Curling used E for 520 ms, then W for 1.14 s. With
only walk and run disabled, W moved the avatar 7.15 m and cancelled the throw.
After switching the generated script to `lockTravel()`, the avatar stayed at
z = 20 m, the stone settled and the HUD advanced to stone 2 of 5. Space released
the lock. The next W input moved the avatar 3.44 m.

| Before | After |
| --- | --- |
| ![Off the rink during delivery](motion/delivery-before.jpg) | ![Stone in play after the same input](motion/delivery-after.jpg) |

## Single presses

For a controller that reuses a button across states, keep one
`private pressed = createPressReader()` from `./runtime/playerControls`.
Read `this.pressed(InputAction.IA_PRIMARY)` on update. Use
`inputSystem.isPressed` for held input. Nearby prompts and the inventory
toggle already handle repeated commands.

In Harbor Crane two updates 16 ms apart saw the same E command. A single
130 ms press took control and dropped the crate. After switching the test
controller to the reader, E left the load suspended. Holding D turned the
boom from −17° to 12.66°. The next E dropped the crate 6 cm from the centre.
Run `npm test -- interaction-hold player-controls` to replay duplicate and
successive presses.

| One press before | One press after | Steer and press again |
| --- | --- | --- |
| ![Crate landed without aiming](motion/crane-before.jpg) | ![Crate still swinging](motion/crane-aim.jpg) | ![First attempt scored 97%](motion/crane-drop.jpg) |

## Holding a tool

For a held visual, use `mountHand` from `./runtime/hand` on the client. Put the
model origin at the grip and disable its colliders. Attach once at pickup.

```ts
const release = mountHand(visual, {
  hand: 'right',
  position: { x: 0.03, y: 0.07, z: 0 }
})
```

The offset is in hand space. Adjust it and the optional quaternion `rotation`
to fit the handle. Animate wrist rotation with the clip. For a two-handed grip,
pose the free hand on the same handle. Check grip and impact from the side.

Call `release()` on cancellation, reset or exit. It restores the previous placement
if the visual still belongs to the hand. For a throw, release first, then place
the projectile at its launch point and let its simulation take over.

### Fixed controls

For a fixed handle, leave the model on its mount. Use a grip in the avatar
pose and give the model writer the same handle center, radius and shaft
direction. The telescope below has two brass handles along +Z. The tube
turns above them. Only the pose changed between these captures.

| Wrist target | Handle target |
| --- | --- |
| ![Flat fingers intersect the handle](motion/grip-before.jpg) | ![Fingers close around the handle](motion/grip-after.jpg) |

```js
plant()
const handle = s => ({ at: [s * .23, 1.31, .505], radius: .031, axis: [0, 0, 1], back: [s * .03, 1, 0] })
for (const t of [0, 1.6, 3.2]) pose(t, {
  offset: [0, -.04, 0], Spine: [14, 0, 0], Head: [t === 1.6 ? -26 : -24, 0, 0],
  RightGrip: handle(-1), LeftGrip: handle(1)
})
```

Run `npm test -- avatar-animations/bake` to check finger clearance through
a roll, a vertical handle, release and unreachable targets.

### Continuous grips

When the player can pause partway or reverse direction, use a single
`avatarMotions` job with `playback: "movement"`, `loop: false` and a `control`.
Omit `code` to bake a reach automatically. The following slide covers 2.4 m.
The feet cover 85% of it and the arm covers the rest.

| Left stop | Right stop |
| --- | --- |
| ![Right hand drawn in at the left stop](motion/slide-left.jpg) | ![Right hand extended at the right stop](motion/slide-right.jpg) |

These are inspection views from a modified copy of the hockey game.
The normal play camera shows both goals. The handle reaches back from the
paddle so the player can stand clear of the table collider.

```json
{
  "axis": [1, 0, 0], "range": [-1.2, 1.2], "travel": 0.85,
  "grips": [{ "at": [0.22, 1.18, 0.42], "axis": [0, 1, 0], "back": [1, 0, 0], "radius": 0.027 }]
}
```

Coordinates are relative to the player's neutral feet, +X right and +Z forward.
The range must include zero. Use a `pivot` for degrees about the axis and omit
`travel` for planted feet. Give a wheel two grips, each with a handle direction
and an outward hand back. The hand assigned at rest follows that grip through
the turn. The default pose tries a forward lean if the handle would
otherwise fall out of reach. For custom body language, supply `code` such as
`control.poses(f => ({ Spine: [9, 0, -5 * f.value] }))`.

Import `createControl` from `./runtime/control`. Place the moving model at the
scene root in its neutral pose. The first call to `applyTo` records the model’s
position and orientation. A wheel centered at its hub and a part with an
off-center origin can use the same sample. Leave room for the
avatar collider across the full range. Disable collisions on the handle.

```ts
const station = createControl(sceneDesign.controls.slide)
// After each physics update, including while the handle is stationary
const f = station.sample(displacement, neutralFeet, headingDegrees)
f.applyTo(handle)
if (f.movement) AvatarMovement.createOrReplace(engine.PlayerEntity, {
  ...f.movement,
  animation: { src: 'animations/slide_emote.glb', speed: 0, playbackTime: f.playbackTime,
    loop: false, idle: false, transitionSeconds: .06, sounds: [] }
})
```

Use the actual baked path. Release `AvatarMovement` with `deleteFrom` on
exit, reset or loss of control. Keep input and scoring independent of
`f.movement`, which is absent without a usable renderer step or after a
teleport away from the station. Check both ends of the sweep from the side.

To show the operator and distant play together, set one view on entry and
refit when the canvas changes size. Pass the outermost points of the action
in world metres, including the tops of tall targets. Keep the same points
when an actor moves. Reserve each HUD edge as a fraction of the canvas.

```ts
const view = station.view(neutralFeet, headingDegrees, [leftTarget, rightTarget], {
  insets: { top: .12, bottom: .15 },
  obstacles: [{ center: housingCenter, radius: .55 }]
})
camera.set(view)
```

The view samples the grip path, head and shoulders. It favors angles with
clear sight lines past the head and supplied spheres. It cannot detect
other geometry or guarantee a clear shot in an enclosed space. For an
overhead view use `fitView`. Release the camera on exit.

Run `npm test -- control.test control-view motion-runtime avatar-animations/bake plan-motion action-checks`
to check hand and foot positions in exported clips, seek times, planning and release.

### Moving controls

For a lever, wheel or press, split the moving part from its stand. Author it in
the SDK frame, with the origin at the player's feet, +X right and +Z forward.
Keep a parent at the player's position and yaw. Set the moving child's local
position and rotation from the stroke. Keep collisions off decorative handles.

Set `stroke` on a non-looping emote in `plan_game.avatarMotions`. This one
pulls a lever through 30 degrees, holds it and returns it to rest.

```json
{
  "axis": [1, 0, 0], "pivot": [0.26, 1.07, 0.4],
  "keys": [[0, 0], [0.3, -30], [0.5, -30], [0.9, 0]], "contact": 0.3
}
```

Each key pairs elapsed seconds with degrees around the pivot. Omit `pivot`
to slide along the axis in metres. In the pose script, spread the grip into
the pose. It chooses a hand from the handle's initial X and converts to the
rig's axes. Use two grips for a wheel or specify `hand` for a crossed reach.

```js
plant()
stroke.poses((t, f) => pose(t, {
  offset: [0, -.04, 0], Spine: [6, 0, 0],
  ...f.grip({ at: [.26, 1.27, .4], axis: [0, 1, 0], back: [1, 0, 0], radius: .027 })
}))
```

The controller imports `makeStroke` from `./runtime/pure/stroke` and creates
`const lever = makeStroke(sceneDesign.strokes.pull)` once for action `pull`.
Call `lever.start()` and play the clip on the press. Each tick use
`const f = lever.advance(dt)`, apply `f.position` and `f.rotation`, and process
`f.hit` once for contact. On exit stop the action and apply `lever.reset()`.
Clip loading and playback are asynchronous. Check the first press in Play.

In Prism Junction, switching from holding to pulling used to drop both arms
for a frame. These close-ups show the first right pull in Play with the same
inspection camera. Compatible clips now replace each other directly.

| Before | After |
| --- | --- |
| ![Both hands fall below the handles](motion/lever-drop.jpg) | ![Both hands stay on the handles](motion/lever-steady.jpg) |

For throws, put contact inside the swing. The ends of each eased segment
have zero speed. On `f.hit`, release the hand attachment. Sample
`const hand = lever.at(lever.contact)`, transform `hand.point(local)` and
`hand.velocityAt(local)` into scene space, and simulate the projectile for
`f.afterContact` seconds to account for the part of this tick after release.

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

### Fixed overviews

For an arena, board or puzzle, include the extremes of play and the player
in world coordinates. Refit on resize. Use fixed bounds for moving pieces
to avoid a camera that zooms in and out during a rally.

```ts
import { fitView } from './runtime/pure/cameraRig'
import { isMobile } from '@dcl/sdk/platform'

const points = [...corners, feet, { ...feet, y: feet.y + 2.15 }]
const insets = isMobile() ? { top: .2 } : {}
camera.set(fitView(points, width / height, { pitch: 49, fov: 55, margin: 1.16, insets }))
```

Pitch, yaw and vertical field of view use degrees. Set top, bottom, left and
right insets as fractions of the screen. The margin applies inside the space
left over. In the same rooftop game a vertical view hid the
player's stance. The tilted view keeps the avatar and both goals in frame.

| Original | Fitted to the player and the court |
| --- | --- |
| ![Overhead rally](motion/court-before.jpg) | ![Tilted view of the same court](motion/court-after.jpg) |

### Moving floors

Return `{height, carry: {x, z}, rise}` from the surface sampler for a moving
deck. Use the velocity at the rider's feet in m/s, computed from the motion
that draws the deck. A guided target of zero holds the rider relative to the
deck. Impulses, airborne movement and wall collisions use world velocity.
Return `undefined` over a gap. Reset without a velocity to board at rest.

### Fast pucks and paddles

Use `createDiskArena` from `./runtime/pure/arena` for bodies moving on one
horizontal plane. Create the arena once for a fixed roster. All disks move
in the same step. A driven paddle follows its velocity through contact.

```ts
const puck = { radius: .08, mass: 1, body: { position: { x: 0, z: 1 }, velocity: { x: 0, z: -12 } } }
const paddle = { radius: .25, kinematic: true, body: { position: { x: 0, z: 0 }, velocity: { x: 0, z: 0 } } }
const arena = createDiskArena([puck, paddle], [{ a: { x: -2, z: 3 }, b: { x: 2, z: 3 } }], .9)
const clock = createFixedClock()
clock.advance(dt, seconds => {
  paddle.body.velocity.x = steer * 4
  for (const hit of arena.step(seconds)) flash(hit.point, hit.speed)
})
```

Contacts report disk indices `a` and `b`, or just `a` and a barrier material.
Constrain paddles to leave room for the puck. Keep game rules on the server
for shared matches. Restore positions and velocities, then reset the clock
and arena for replay. Run `npm test -- disk-arena arena-motion stroke`.

## Replaying the mechanics

Run `npm test -- motion-games playable-course arena motion-runtime shove-runtime`. Each of the [20 trials](../packages/kit/fixtures/motion-lab/games.ts) has a scripted input, a rule for winning and a no-input control. The suite compares outcome, contacts, position and finish tick at 30, 60, 120 and 144 Hz and with 92 ms stalls. It exercises gameplay logic. It does not measure model generation time, visual quality or network latency.

## Editing a game

Use `plan_game.settings` for shared dimensions, positions and rules. Game scripts
import `sceneDesign` from `./sceneDesign`. Model scripts read `addons.sceneDesign`
from the same project file at build time. Run the web assistant's `build` after
an edit to refresh linked models and compile the game.

Group repeated objectives in one list such as
`settings.markers = [{ name: "Arch", at: [8, 1, 3] }]`. Iterate the same entries
for placement and scoring. Read the total from `markers.length` in the HUD.
To add a marker, send the updated list in full. Other settings stay in place.

In a blank scene, ask for a reef diving game with three pearl hoops, an air
timer and a return to the surface. In the same chat, ask for a headfirst dive,
25% larger hoops with matching collection, then six more seconds of air with
the maximum shown. Check that all three edits coexist. The Astra 6.3 run below
took 3:58 for the build and 31, 28 and 20 seconds for the edits. The first
hoop still counted and the HUD opened at 36 seconds.

| First build | After three prompts |
| --- | --- |
| ![Small hoops and 30 seconds of air](motion/reef-before.jpg) | ![Larger hoops and a 36 second maximum](motion/reef-after.jpg) |

## Results and replay

Win a round, replay and lose. Check the first frame of the results.
In the minecart game, the failed shift used to show five deliveries and no
mistakes for half a second. It should open with zero deliveries and three
mistakes. Changes while the panel stays open still animate.

In a blank scene ask for a rooftop telescope game. Use E to take control,
A and D to pan, E to photograph three constellations and F to leave.
Individually ask for a double-size sight with matching scoring, a fourth
constellation called Silver Hare and a best streak with replay.

The Astra 6.3 run took 4:53, 0:20, 1:59 and 0:46. A shot 6° off centre
missed. A shot 4.18° off centre scored inside the wider sight. The original
left limit was −40°. The edit extended it to −59° to reach the new target at
−51°. All four photographs counted.

| First photo inside the larger sight | Fourth target beyond the old limit |
| --- | --- |
| ![Swan scores near the rim](motion/moon-swan.jpg) | ![Silver Hare in the sight](motion/moon-hare.jpg) |

The Fantasy theme clipped the score off a long headline. Run
`npm test -- game-screens` to check both layouts. Complete a round and
check the full streak is visible before pressing Try again.
After exporting and importing the project, replay cleared the photos and
kept the session best. A miss cleared the new streak. F returned control
to the avatar. The first build cut the avatar out when aiming. A separate
64-second edit restored the shoulder after import.

| Before | With headline fitting |
| --- | --- |
| ![Result cuts off before the number](motion/moon-results-before.jpg) | ![Result includes the score](motion/moon-results-after.jpg) |

### Check the first camera view

Start a blank scene and use this prompt once.

> Build a short solo stargazing game on a moonlit observatory roof. Start me at a brass telescope. I press E to take the controls, the camera eases over my shoulder and I aim left and right with A and D. Photograph three glowing constellations by lining up a bright star inside a brass sight ring and pressing E. Let me leave the telescope and play again. Make it feel magical.

Enter Play, press E and pan to both limits. Check that the avatar stays
beside the brass sight and the center stays clear. Take a picture outside
the ring, then capture each star and leave. Only the three hits should count.

An earlier run scored all three while cropping the player out. The controller
rotated around the instrument with zero shoulder offset. Run
`npm test -- motion-runtime design-bindings module-writer` to check the
avatar anchor, shared framing and aiming instructions.

## Editing geometry

Each generated model records the settings it read and whether it used the
course. The web assistant rebuilds each affected file once, including its
placed copies. Older models with a matching saved script learn their inputs
on the first design edit. The build reports the scripts in `rebuiltModels`.
If the editor detects a changed source or an optimized model, inspect it
before using `buildModel`. For manual edits outside the assistant, explicitly
rebuild the affected models from their scripts.

In Frost Span, widen the course from 1.8 to 6 m without editing the model
script. Run `build`, reload and skate 1.7 m off the centerline. The skater
should stay on the visible ice. Change an unrelated timer setting and check
that no models rebuild. On one local run the width edit took 4.48 s and the
timer edit took 3.87 s, excluding prompt time.

| 6 m of playable ice with the old mesh | Same edit with automatic refresh |
| --- | --- |
| ![A narrow strip remains after widening the course](motion/bridge-stale.jpg) | ![Ice covers the wider skating lane](motion/bridge-refreshed.jpg) |

## Changing a course

Put the route in `plan_game.course`. Each point is `[x, y, z, bankDegrees?]`.
For example, a straight 30 m bridge with an opening can use this course.

```json
{
  "points": [[12, 5, 2], [12, 5, 32]],
  "width": 8,
  "widths": [[6, 8], [15, 2], [18, 2], [27, 8]],
  "gaps": [[16, 17]]
}
```

The width starts at 8 m. Each pair gives the distance from the start and the
full width there. The sampler interpolates linearly and holds the last value.
Gaps begin at the first distance and end just before the second.

Import `sceneDesign` from `./sceneDesign` in gameplay scripts. Pass
`makeCourse(sceneDesign.course)` to the controller and use its `widthAt` for
collision. In the model script use `addons.makeCourse(addons.sceneDesign.course)`.
Sample the same width at both edges and split the mesh at gaps. Existing point-only
courses with a separate width function still work.

## Timed travel

Use `makeTravel` when the game sets a travel time. For a vehicle steered
by the player, use the movement controller above. Build the route once.

```ts
import { makeCourse } from './runtime/pure/course'
import { makeTravel } from './runtime/pure/travel'

const track = makeCourse([[0, 0, 9], [0, 0, 7], [4, 0, 6], [7, 0, 6]])
const leg = makeTravel(track.length, 1.4, { startSpeed: 2.5 })

function sample(elapsedSeconds: number) {
  const frame = leg(elapsedSeconds)
  return { ...frame, pose: track.at(frame.distance) }
}
```

Pass time since the turn began. Use the same pose for the object and its
collider. For a lift or straight path, apply the distance along its axis.
Speeds are in metres per second. Both ends default to rest. To keep moving,
match `endSpeed` to the next leg's `startSpeed` and align their tangents.
When `done` becomes true, start the next leg at `overflow` seconds to keep
the part of the frame beyond the boundary. Reset elapsed time for replay.

Run `npm test -- timed-travel` to check a cart taking both forks at seven
approach speeds and 30, 60 and 120 fps, plus a four-second lantern crossing.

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
