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

If a round ends in midair, preserve velocity and keep writing movement through
landing, even with results on screen. Use `pilot.update(dt, {})` when a custom
`integrate` handles contacts or recovery. For built-in physics use
`pilot.update(dt, { coast: 6 })`, which skips `integrate`.
For a stationary countdown or result, keep writing movement each frame with
`pilot.update(dt, { hold: true })`. Pass `jump` too if the button can stay down across
the transition. This clears momentum and buffered jumps while keeping the camera.
Reserve `stop()` for returning to ordinary movement. To test, cross the finish while
holding forward, check the avatar stays on the platform, then retry and accelerate.

Keep the active camera through results and retry. Release it when the player exits.
For fast rebounds, use the controller's movement command even on a late frame.
The engine can carry the previous velocity past a rail. The controller then steers
the avatar back onto the simulated path.

## Animated contact

For a custom non-looping movement clip, add `reach` to its entry in
`avatarMotions`. For example, `{joint:"RightHand",start:.13,end:.28,radius:.09}`
sweeps a 9 cm sphere on the wrist during that interval in seconds.
Use `LeftFootReach` or `RightFootReach` in a pose to aim the ankle.
The editor samples the exported skeleton at 30 Hz and saves the active
part in `sceneDesign.reaches` by **clip name**. Two sides of one action
can have different paths. For target placement the brief gives
`farthestXZ`, the joint's [right, up, forward] offset in metres from
the feet at the point of greatest horizontal reach.

```ts
import { createStrike } from './runtime/pure/strike'
import { sceneDesign } from './sceneDesign'

const strike = createStrike(sceneDesign.reaches.Punch)
// On press, strike.begin(feet). For each active step use the same world transforms as the visuals.
const f = strike.advance(dt, feet)
const contact = f.hit(opponentId, previousCenter, currentCenter, radius)
if (contact) respond(contact.point, contact.time)
AvatarMovement.createOrReplace(engine.PlayerEntity, {
  ...frame.movement, animation: { src: punchPath, ...f.animation }
})
```

Use the player's world position and rotation including lean for `feet`.
Give each target a stable ID, and update both centers over the same tick.
The sweep checks every crossed sample against the moving sphere and returns
the first contact per ID in clip seconds. The sphere approximates the joint
on the standard rig. Wearables and intervening walls need game-specific
clearance checks. Gate damage and rewards on the server for shared games.
Return to locomotion on `f.done`. Call `strike.reset()` on interruption.

For a timed attack, start the local clip immediately and send the press
time from `game.now()`. The server validates the timestamp, cooldown and
round, then waits only for the remaining wind-up. Recheck contact before
awarding damage. A delayed request must never start a second swing.

## Rider collisions

Use `rider: {gear: visual, offset}` for fixed equipment or an enclosed vehicle.
The visual faces +Z with no collider. The offset defaults to the avatar's feet.
The controller mounts the visual and restores its original transform on stop.
For worn gear set `anchorPointId` from `AvatarAnchorPointType` in `@dcl/sdk/ecs`.
The offset and optional rotation are then relative to the animated joint.
For a pack model centred on its origin start with
`rider: { gear: pack, anchorPointId: AvatarAnchorPointType.AAPT_SPINE2, offset: { x: 0, y: 0, z: -.25 } }`.
Joint attachments stay with the avatar through a fall. Use either `anchorPointId`
or `ejectSpeed`. Leave both out for fixed vehicles.

For mounts the player can fall off, choose `settings.ejectSpeed` in m/s along the
contact normal and give `playthrough.defeat` a movement clip and return rule.
Spreading `...road` from `courseSurface` also supplies `cameraBounds` to keep
the follow camera between the rails. For open terrain omit the bounds or
provide your own `camera.bounds` to reposition the eye.

```ts
const pilot = createMotionController({
  ...road,
  rider: {
    gear: vehicle, offset: { x: 0, y: .2, z: 0 },
    ejectSpeed: sceneDesign.settings.ejectSpeed,
    fallRoll: 75, canEject: () => life.vulnerable
  }
})
```

Sweeps and custom `integrate` calls that emit an `impact` with `speed` in
closing m/s trigger ejection automatically. For a separate contact with
`collideDisks`, pass its returned speed and the normal pointing away from that
body to `pilot.impact(speed, normal)`. A glancing blow can leave the rider
mounted even at high travel speed. The first hard hit sends the avatar away
from the contact while the equipment slides on the same surface. `fallRoll`
is in degrees and defaults to zero for flat gear.

While `pilot.crashed`, interrupt attacks, skip scoring for that player and
keep writing movement from `pilot.update(dt, {})` with the fall clip.
Let moving scenery and effects continue independently or settle onto the
collision surface so the camera can see both bodies through the fall.
Follow the [return rule](#defeat-and-respawn) and call
`pilot.reset(heading, .35)` after arrival to remount. Call `pilot.stop()` on
exit even mid-fall. Use a custom solver for equipment with different physics.

In shared play, give every rider a separate visual. For remote riders call
`const release = mountGear(visual, offset, playerAddress)` from `./runtime/motion`
when their server state shows a mount. Call `release()` on ejection, dismount or
departure. For worn gear use `mountAvatar(visual, { avatarId, anchorPointId, position })`
from `./runtime/avatarMount`. Each client controls only its own avatar and camera.

## Momentum after contact

During knockback, a fall or a dismount, preserve the resolved velocity.
Pass `pilot.update(dt, {coast: 6})` for 6 m/s² of deceleration relative to
the supporting surface. This overrides input, force and custom integration
while retaining the surface, gravity and sweep. Use `hold` once stationary.
If a custom solver maintains its own state, seed it from the final motion
before resuming. Keep opponents and secondary bodies on the same clock.

```ts
import { createSurfaceMotion } from './runtime/pure/motion'

const loose = createSurfaceMotion(world)
let detached = false
const pilot = createMotionController({
  ...world,
  afterStep(_, dt) { if (detached) loose.step(dt, {coast: 4}) },
  camera: { focus: () => detached ? loose.body.position : undefined }
})
```

Share gravity, surface and sweep through `world`. On release, unmount the
visual and call `loose.reset(frame.position, frame.heading, frame.velocity, frame.time)`.
Use `loose.impulse(change)` for any extra launch velocity. Set `detached` and
draw the visual from `loose.sample()`, accounting for its pivot. Clear the
flag and remount or remove the visual on recovery, reset and exit.
Set `focus` only while a nearby second subject matters. For a whole arena,
use the group camera. Call `pilot.reset(heading, .35)` on observed arrival at
a checkpoint. The view starts close to the avatar at the destination and
eases out along the clear camera arm. Omit the duration for a cut. For a
custom view call `camera.settle(.35)` once and `camera.set(view, dt, target)`
on each frame, with the target in scene coordinates.

## Defeat and respawn

Set `playthrough.defeat` to `false` when the avatar cannot be knocked out.
Otherwise use an action ID from `bindings.actions` with an avatar reaction,
for example `{ action: "spill", respawn: "checkpoint" }`. Use `checkpoint`
or `start` for automatic return, `retry` for a manual restart and `out`
for elimination. Place checkpoints where the player can resume from rest.
Test a second fall after returning and verify the next objective is still reachable.

For solid actors on a plane, use `createDiskArena` from `./runtime/pure/arena`.
Step it once per fixed tick for the whole group. Its contacts include relative
closing speed in m/s. The default motion solver also reports `speed` on rail
impacts and landings. Use that for damage thresholds. The effect strength
reaches its maximum at 9 m/s. Test a passive collision separately from a
deliberate strike. Recheck the target at the contact frame of the strike.

### Shared play

Keep health, checkpoint and phase per player on the server. Check a hit
against server positions or shared simulation and publish the change in
`game.state` for late arrivals. A client can start its reaction immediately.
Restore control on rejection. Keep other players' runs active during a retry.

Use Health & Respawn or implement custom rules with `./runtime/respawn`.
On the server, call `setRespawnPoint(player, floor)` at a valid checkpoint,
`respawnPlayer(player)` after the reaction or accepted retry and
`clearRespawnPoint(player)` on departure. Keep scoring paused for that player
until the server observes arrival. For elimination keep them out until the next round.

For custom movement register one `onLocalRespawn` handler on the client.
Move the local player with `LocalRestart` and a safe destination, wait for
`pending({ requireArrival: true })` to clear before resetting the controller,
and offer retry if `failed`. Moving the player requires `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`.
Test a second client joining mid-run and watch both views through a crash and retry.

### Solo play

Create one `LocalLife` from `./runtime/localLife`. On a lethal
hit, `life.defeat(fallSeconds, checkpoint)` returns true once. Start the
avatar's fall then. Keep the camera on the player and draw the reaction
while `life.phase` is `down`. Pass a safe floor position for automatic respawn,
or omit it to enter `out` and offer `life.respawn(start)` on retry. Both place
the feet 5 cm above the floor so the first movement clears the collider.

Call `life.update(dt)` each frame before input. It returns true once the
player reaches the destination. Reset the controller, camera smoothing and
any pending attacks then. Accept controls and scoring only while `active`.
During `moving`, hold custom movement. On `failed`, offer retry or exit.
`life.vulnerable` stays false for the first 0.6 seconds after arrival by
default. Call `life.cancel()` on exit. Moving the player requires
`ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`.

## Swinging between anchors

Keep one controller across the entire flight. With `{anchor}` the line takes up
slack as the player approaches a fixed world point. As the player swings away,
tension turns their velocity along the arc. Release to continue with that
velocity. Attach to the next anchor without resetting the controller.

```ts
const pilot = createMotionController({
  tune: { gravity: 13, drag: 0 },
  surface: (_x, z) => z <= 0 ? { height: 12 } : z >= 56 ? { height: 9 } : undefined
})

// Once on push-off from the edge, facing +Z.
pilot.impulse({ x: 0, y: 0, z: 12 })

function fly(dt: number, anchor?: { x: number; y: number; z: number }) {
  return pilot.update(dt, { tether: anchor ? { anchor } : undefined })
}
```

Try anchors at `(0,23,10)`, `(0,23,30)` and `(0,23,50)`. Release about five
metres past each anchor and recast after 0.2 seconds. Check the predicted
landing against the platform before signalling a good release. Adjust the
layout or launch if the jump falls short.

For a fixed rope, pass `{anchor, length}` with the length in metres. A fixed rope
can go slack and catches the player when they reach its full length. Drop the
line on defeat. A custom `integrate` owns all constraints and landing checks.

## Predicting a landing

Use `flightHeight(y, vy, gravity, seconds)` and `landingTime(y, vy, gravity, targetY)`
from `./runtime/pure/motion` for a jump, a rope release or a thrown prop under
constant gravity. Use metres and seconds, with velocity positive up and gravity
positive down. The landing time is the descending crossing, or `undefined` if
the target is unreachable. Without horizontal drag or steering, the landing
point is `(x + vx * t, z + vz * t)`. Check that point against the actual platform
before showing a release cue.

## Gravity on foot

For a world with different gravity, give the walk action one local owner.
Use `sceneDesign.settings.worldGravity` in downward m/s² for falling objects,
the vehicle's `tune.gravity` and debris from impacts. Use a separate takeoff
speed in m/s so a lighter world gives the same push more airtime.

```ts
import { createAvatarGravity } from './runtime/avatarGravity'
import { burst } from './runtime/juice'
import { sceneDesign } from './sceneDesign'

const { jumpSpeed, worldGravity } = sceneDesign.settings
const walk = createAvatarGravity({ jumpSpeed })
let airborne = false

export function onFoot(dt: number, feet: { x: number; y: number; z: number }) {
  const flying = walk.update(dt, worldGravity)
  if (airborne && !flying) burst(feet, 'dust', { worldGravity })
  airborne = flying
}
```

Run this during free exploration too. Call `walk.stop()` and clear `airborne`
before a vehicle takes over, a teleport or departure. Keep the normal camera
and ground controls. Try a jump and a walk off a raised platform after a crash.

In a Moon landing game, the original script applied gravity only after a
successful landing. Compare [before](game-quality/lunar-gravity-before.jpg)
and [after](game-quality/lunar-gravity-after.jpg) 1.7 seconds after pressing
Space following a crash. Both runs used the same 1.6 m test platform. Walking
off it gave about 10.2 m/s² before and 1.63 m/s² with the controller set to
1.62. Run `npm test -- avatar-gravity motion-runtime` to check falls, landing,
control handoff and movement while effects expire.

Keep the collision surface clear of decorative geometry. In a floating-island
game, walking over a raised detail released the avatar with uphill speed
[before](game-quality/cloud-step-before.jpg). With the [same inputs](game-quality/cloud-step-after.jpg)
the avatar now walks without launching. A wall beside a ramp can be the first
hit, so the foot probe checks all nearby contacts for support.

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

Run `npm test -- motion-runtime` to check nested views and instant cuts.

## Stationary actions

Use `lockTravel` from `./runtime/playerControls` in a client script when the
avatar must stay at a launch line, workbench or other fixed location. Store
`const release = lockTravel()` on entry. Call `release()` when the action ends,
including cancellation and reset. The function can be called more than once.

The lock preserves existing input settings. Pass `{ disableJump: true }` to
block jumping too. Physics can still move the player.

## Single presses

For a controller that reuses a button across states, keep one
`private pressed = createPressReader()` from `./runtime/playerControls`.
Read `this.pressed(InputAction.IA_PRIMARY)` on update. Use
`inputSystem.isPressed` for held input. Nearby prompts and the inventory
toggle already handle repeated commands.

Run `npm test -- interaction-hold player-controls` to replay duplicate and
successive presses.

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
direction.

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

On entry and resize, the view samples the grip path. It favors angles that
keep the grip clear of the head, torso and supplied spheres. It cannot detect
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
For a remote tool, sample `lever.at((game.now() - startMs) / 1000)` while
the accepted action is active. A late view can skip to the current pose
without replaying the release or scoring a second hit.

Use SDK coordinates directly in the model script. The exporter converts axes.
For a timed stroke with a named tool, the editor passes fixed grip centers
from the baked clip to the model writer. If the whole mesh is on the wrong
side and reflecting the grip puts it inside the bounds, the editor requests
a correction. This check cannot verify the tip of a tool that spans both sides.

For a moving tool, give the model and collision code the same resting tip
in avatar space. Sample `lever.at(t).point(neutralTip)` at both ends of each
physics step and transform each point by the player's pose at that time.
Sweep between them to catch fast contacts. A tip 1 m ahead of the avatar
that slides forward 0.2 m reaches 1.2 m.

For throws, put contact inside the swing. The ends of each eased segment
have zero speed. On `f.hit`, release the hand attachment. Sample
`const hand = lever.at(lever.contact)`, transform `hand.point(local)` and
`hand.velocityAt(local)` into scene space, and simulate the projectile for
`f.afterContact` seconds to account for the part of this tick after release.
The frame's `point`, `direction` and `velocityAt` return the same shape you
pass in. Use `{ x, y, z }` for SDK vectors or `[x, y, z]` for rig coordinates.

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

`pilot.impulse` adds velocity once. For a multiplayer push, use `startShove` from `./runtime/shove` on both sides. Filter teammates or players out of play with `allow`, and line of sight with `clear(from,to,atMs)` on the server. Score from server positions. [Player physics](https://docs.decentraland.org/creator/scenes-sdk7/interactivity/player-physics) applies forces on the local player. The controller already consumes the reported impulse. Applying it again would double the push.

### Contact between players

For lifts, gates and scripted hazards, share the path and server start time in
`game.state`. Draw the path at `(game.now() - startMs) / 1000` seconds. For
moving cover use `(atMs - startMs) / 1000` in `clear`. The server checks the
path at the press and again before the effect. Clients estimate server time,
so a shared path cannot eliminate remote avatar interpolation delay.

Remote avatars move smoothly between packets. A shove sends the press time, local feet and positions of up to 16 reachable opponents with the action. The client reads the rendered positions of the eight closest nearby avatars with `RQT_NONE` (no collision tests) and falls back to SDK transforms for the rest. There is no extra movement stream.

The server samples positions locally every 50 ms. It matches each reported opponent to a point on their recorded path before the press. If the attacker's movement packet is missing, the server can wait up to 250 ms within the request window. It checks range, angle and height and rejects a hit if the nearest eligible opponent was outside reach on screen. Keep `clear` free of side effects because it checks cover at contact and again before applying the effect. Cooldown starts on receipt.

`rewindMs` allows up to 350 ms for the request and another 350 ms of playback history before the press. A modified client can choose favorable times and points along recent paths. Set `rewindMs: 0` for live checks. Unsynchronized clients omit the view and use live positions. With rewind enabled, expired or future timestamps miss. Give immediate feedback on input and wait for confirmation before scoring.

For other actions such as tag or a relay handoff, call `createContactHistory({ range })` from `./runtime/contactHistory` on both sides. All actions share one sampler. Send `capture(inReach)` with the action. On the server, `await resolve(sender, view)`, apply the game's rules to `atPress`, then check `confirmed(winner)` before awarding anything. Recheck eligibility after waiting. Use `game.onRequest(name, handler, 'player')` for independent actions so one player's missing movement packet doesn't delay others. Keep the default shared queue for operations that must run in order across players.

An unranked solo round can read the local avatar's `Transform` and run its opponents on the same clock. Keep shared results and records on the server. If inputs work but `game.positionOf(player)` stays null, check the runtime log for `SceneListenerIpLimitExceeded`. Pulse can limit scene servers across one IP. Close unused preview tabs, including editors with an in-tab server, and allow time for reconnection. Never substitute a client-reported position for a server check.

For pucks and bots, advance `createSurfaceMotion` instances together with `createFixedClock` from `./runtime/pure/fixedClock`. Call `collideDisks({body,radius,mass}, other, bounce)` once per overlapping pair in the same plane per step. Pairs use discrete contact. Use swept barriers for fast projectiles crossing a thin obstacle.

To replace the movement law, supply `integrate(body,input,dt,emit)`. Update position, velocity, heading, lean and grounded directly. The controller advances time and presents the result. Emit contacts at the physical interaction. A custom camera can provide `update(frame,dt,surface)` returning `{position,yaw,pitch,roll,fov}` in metres and degrees, plus `reset()`. See the [motion trials](../packages/kit/fixtures/motion-lab/games.ts).

For a narrowing course, share the mesh’s width function with the controller.
The rails follow the slope of the edge. A width of zero removes the floor and both
rails, even when spreading `...road`. Use `road.deck` alone for open sides.

The default motion solver preserves speed along a smooth wall. Set
`tune.wallFriction` to a nonnegative coefficient for rough contact. At 0.5,
a 4 m/s change in normal velocity removes up to 2 m/s of sideways slip.
The limit uses the wall's own velocity so a moving barrier can carry the
player along. The default is zero. Custom integrators handle their own friction.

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
left over.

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
Simultaneous free-body hits use their incoming speeds. Repeated pressure on
one wall at the same instant produces one hit. A later rebound counts again.
Constrain paddles to leave room for the puck. Keep game rules on the server
for shared matches. On a snapshot restore all positions and velocities,
including kinematic bodies. Reset the fixed clock and call
`arena.reset((snapshotMs - startMs) / 1000)` before catching up. Exclude
paused intervals. A single fixed-clock advance over 250 ms signals a
discontinuity. Restore a recent snapshot in that case. A new round starts at `arena.reset()`.
Run `npm test -- disk-arena arena-motion stroke`.

Compare the same editor scene [before](game-quality/arena-before.jpg) and
[after](game-quality/arena-after.jpg). On the left, the ball represents a player
approaching a four-metre ledge without jumping. On the right, a paddle pins two pucks to a
rail while a third puck travels at 6 m/s for one second. It should cover all
six metres even while the others are trapped.

## Replaying the mechanics

Run `npm test -- motion-games playable-course arena motion-runtime ride avatar-gravity`. Each of the [24 trials](../packages/kit/fixtures/motion-lab/games.ts) has a scripted input, a rule for winning and a no-input control. For skill challenges, add a `shortcut` input that should lose under the same rules. The suite compares outcome, contact count, position and finish tick at 30, 60, 120 and 144 Hz and with 92 ms stalls. It exercises gameplay logic. It does not measure model generation time, visual quality or network latency.

To adapt a trial, start with the physical interaction you need.

- **Ferry jump** uses `surface.carry` for takeoff speed. The rider brakes on the pier.
- **Flipper shot** uses a pivoting barrier. Its rotation determines the launch speed at contact.
- **Pearl dive** combines a restoring force toward the waterline with damping and a dive input.
- **Airlock** changes gravity in midair as a function of position, preserving velocity across the boundary.

## Editing a game

Use `plan_game.settings` for shared dimensions, positions and rules. Game scripts
import `sceneDesign` from `./sceneDesign`. Model scripts read `addons.sceneDesign`
from the same project file at build time. Run the web assistant's `build` after
an edit to refresh linked models and compile the game.

Group repeated objectives in one list such as
`settings.markers = [{ name: "Arch", at: [8, 1, 3] }]`. Iterate the same entries
for placement and scoring. Read the total from `markers.length` in the HUD.
To add a marker, send the updated list in full. Other settings stay in place.

## Editing geometry

Each generated model records the settings it read and whether it used the
course. The web assistant rebuilds each affected file once, including its
placed copies. Older models with a matching saved script learn their inputs
on the first design edit. The build reports the scripts in `rebuiltModels`.
If the editor detects a changed source or an optimized model, inspect it
before using `buildModel`. For manual edits outside the assistant, explicitly
rebuild the affected models from their scripts.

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
- For manual steering, read progress with `road.locate(frame.position.x, frame.position.z)`. Use `track.at` for markers, resets and guided travel. Setting the rider's heading from the track each frame takes the turns for them.
- Pass `drive`, `turn`, `brake`, `tuck` and `slide` to `pilot.update`. At full lean the radius is in metres. Available grip and `turnRate` limit cornering at speed. Reversing reverses steering. A stationary board cannot pivot.
- Under power a rail deflects velocity while the driver controls heading. Coasting wheels realign after a glancing hit. Let a blocked driver reverse or return to a checkpoint.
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

Start with the [scripted trials](#replaying-the-mechanics). For a generated game,
record the original prompt, time to the first playable build, total generation
time and any manual fixes. Compare clean runs from Blank with the same model.
For a skill challenge, try doing nothing, holding one control and repeating
one move. Compare the result with a run that responds to the cues. Check
the final score or finish order even if the shortcut incurs a penalty.

In Play, press, hold, reverse and release. Check that the hand and prop meet
when the action scores, the camera follows through a turn, and exiting restores
movement. Miss on purpose and replay. Verify that old scores and held inputs
do not carry into the next round. For multiplayer, join as a second player
and compare both scores after the same contact.

To catch a stuck action in a running preview, send the automation `playtest`
tool the actual key and exact hint from your game. This example checks
that a press retires the start prompt even if a timer keeps updating.

```json
{
  "action": "steps",
  "steps": [
    { "action": "input", "keys": ["E"], "waitFor": "Press E to start" },
    { "action": "waitFor", "hud": "Press E to start", "exists": false, "timeoutMs": 3000 },
    { "action": "waitFor", "hud": "Round 1" }
  ]
}
```

For persistent hints, check a specific result such as a score change with
`{ "action": "waitFor", "path": "score", "changes": true }` after the press.
