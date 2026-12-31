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
On reset or hold, feet within 5 cm of the surface count as grounded after subtracting `footHeight`.
Reserve `stop()` for returning to ordinary movement. To test, cross the finish while
holding forward, check the avatar stays on the platform, then retry and accelerate.

Keep the active camera through results and retry. Release it when the player exits.
For fast rebounds, use the controller's movement command even on a late frame.
The engine can carry the previous velocity past a rail. The controller then steers
the avatar back onto the simulated path.

## Animated contact

Give a non-looping movement clip a `reach` such as
`{joint:"RightHand",start:.13,end:.28,radius:.09}`. The editor samples the
joint at 30 Hz, saves the active interval by clip name and supplies the point of
greatest horizontal reach as `farthestXZ` in metres from the feet.

```ts
const strike = createStrike(sceneDesign.reaches.Punch)
strike.begin(feet) // World position and rotation at the press.
```

Each tick, use the same sample for the animation and contact.

```ts
const f = strike.advance(dt, feet)
const contact = f.hit(opponentId, previousCenter, currentCenter, radius)
if (contact) respond(contact.point, contact.time)
AvatarMovement.createOrReplace(engine.PlayerEntity, {
  ...frame.movement, animation: { src: punchPath, ...f.animation }
})
```

`f.hit` reports the first contact per target, including between frames. Check
cover separately. Return to locomotion on `f.done`, or interrupt with `strike.reset()`.
For a shared attack, start the local clip now. The server checks the press
timestamp, cooldown and round, waits only for the remaining wind-up, then
checks contact before awarding damage.

## Repeated effort

For a repeating action give the `avatarMotions` job `playback:"movement"`,
`loop:true`, the working joints in `cycle` and one complete repetition in
`code`. The editor measures each joint on the baked skeleton at 30 Hz.
The cycle belongs to the clip, so the same action can have a separate rest
or reaction pose.

```ts
import { createCycle } from './runtime/pure/cycle'

// Once per actor for a clip named Drive with cycle: ["LeftFoot", "RightFoot"].
const cycle = createCycle(sceneDesign.cycles.Drive)

// After pilot.update, let the same effort that drives physics set the cadence.
const c = cycle.advance(frame.elapsed, effort * maxTurnsPerSecond)
AvatarMovement.createOrReplace(engine.PlayerEntity, {
  ...frame.movement,
  animation: { src: drivePath, playbackTime: c.playbackTime, speed: 0, loop: true, idle: false, sounds: [] }
})
const ankle = c.point('LeftFoot')
```

`point` returns SDK metres from the avatar's feet. Offset the joint to the
contact surface and convert into the equipment's local space. Leave those
moving parts out of the static model. Zero cadence holds the current pose
while momentum continues. Negative rates reverse the motion. Reset the
cycle on restart. For a shared mechanism send phase, rate and server time
on changes. Sample `cycle.at(phase + rate * elapsedSeconds(startMs))` on join.

## Rider collisions

Pass `rider: {gear, offset}` to `createMotionController`. Face the collider-free
gear along +Z. For worn equipment, use `anchorPointId` and offset from the
animated joint. Use `mountGear(visual, offset, playerAddress)` for a remote rider
and call its release function on dismount or departure.

For a breakaway mount, replace the joint with `ejectSpeed` in closing m/s.
Sweeps and custom `impact` events with speed trigger ejection. For a separate
body collision, call `pilot.impact(speed, normal)` with the outward normal.
To disable ejection outside a race, use `canEject: () => active`.
The solver checks each candidate at contact, before any rebound, and uses
the strongest eligible hit. Explicit `pilot.impact` calls supply no hit.
A scrape preserves the ride. A hard hit separates the avatar and gear.
Set `fallRoll` in degrees for equipment that tips over.

## Momentum after contact

Play the fall once. While `pilot.crashed`, skip attacks and scoring and keep
writing movement from `pilot.update(dt,{})`. The camera follows the rider
and loose equipment. Advance additional bodies in `afterStep(body, dt)`.
With built-in physics, `{coast:6}` applies drag and continues resolving
collisions. A custom `integrate` needs empty input because coast bypasses it.
Hold only after landing.

## Defeat and respawn

Link `playthrough.defeat.action` to a reaction clip and choose a return rule.
Set defeat to `false` when the player cannot be knocked out.
`mountResults` pauses native travel while actions are visible. Pass
`{allowTravel:true}` to allow exploration. Pause custom input separately.

### Shared play

Step movement, collisions, animation and camera on the controlling client.
The engine replicates avatars. Send actions such as strikes and checkpoint
crossings to the server. It can deny damage or credit without touching either
player's position, velocity or heading. A confirmed shove adds one local
impulse. Use explicit lifecycle events for spawns and respawns.

For a fall that only costs the caller progress, request a personal reset.
The server checks the active attempt and cooldown, keeps the clock running
and chooses the last earned checkpoint. A rebound can happen between position
samples. Requiring a second collision check here can strand the player.
Validate damage to others, scores and progress separately on the server.

The server tracks health, checkpoint and phase per player. Use Health & Respawn
or call `setRespawnPoint(player, floor)` and `respawnPlayer(player)` from
`./runtime/respawn`. Clear the point on leave. For elimination wait for the next round.
On the client, register one `onLocalRespawn` handler and move only the local avatar
with `LocalRestart`. Wait for `pending({requireArrival:true})` to clear.
Offer retry on failure. Reset the controller on arrival with `pilot.reset(heading,.35)`.
Resume scoring once the server sees the player arrive.

### Solo play

Call `life.defeat(seconds, checkpoint)` on a `LocalLife` instance. Omitting the
checkpoint keeps the player out until `life.respawn(start)`. Tick `life.update(dt)`
before input, reset on arrival, gate damage on `life.vulnerable` and call
`life.cancel()` on exit.

## Swinging between anchors

Use the same controller through launch, catch and release. Pass
`pilot.update(dt,{tether:held && anchor ? {anchor} : undefined})`.
Add `length` in metres for a rope that can go slack. Release preserves velocity.
Drop the line on defeat. A custom `integrate` must implement its own constraints.

## Predicting a landing

`flightHeight(y,vy,gravity,seconds)` and `landingTime(y,vy,gravity,targetY)`
in `./runtime/pure/motion` use positive downward gravity and positive upward
velocity. The descending crossing is `undefined` for unreachable heights.
Check the landing against the platform's position at the crossing time.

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

For anything held, aimed, thrown, carried or steered, plan a `move` in `avatarMotions`.
The poses live in `packages/contract/src/held-moves.ts` and `held-moves.test.ts` bakes each one and
measures the wrists and the object's path. The editor writes their data to `sceneDesign.heldTools`.
`createHeldTool` from `./runtime/heldTool` holds the object, plays its moves and reports contacts.

```ts
const sword = createHeldTool(visual, sceneDesign.heldTools.Sword, 0.9)
// on press: sword.swing()   each frame: sword.update(dt); sword.hit(id, last, now, radius)
```

`update` returns the release point once when a thrown object leaves the hand. `wheel`, `handlebar`,
`lever` and `pedal` become ordinary `control` and `cycle` jobs.

For any other tool with a handle, use `gripTool` from `./runtime/hand` on the client. Put the
model origin at the grip with the shaft along +Y and the edge toward +Z, and disable
its colliders. Attach once at pickup. The clip carries the tool, so scripts never move it.

```ts
const release = gripTool(sword, { hand: 'right', radius: .02 })
```

`at`, `axis` and `back` describe the handle of a model laid out another way.
`pure/handGrip.ts` holds the palm offset. The pose baker reads the same numbers.
For anything without a handle, use `mountHand`.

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

Actions and avatar updates arrive separately. The server samples positions locally every 50 ms. When each reported position is within 25 cm of its observed path, the server uses the player's view at the press for range, angle and height. The current positions stay untouched. If the attacker's movement packet is missing, the server can wait up to 250 ms within the request window. Keep `clear` free of side effects because it checks cover at contact and again before applying the effect. Cooldown starts on receipt.

`rewindMs` allows up to 350 ms for the request and another 350 ms of playback history before the press. A modified client can choose favorable times and points along recent paths. Set `rewindMs: 0` for live checks. Unsynchronized clients omit the view and use live positions. With rewind enabled, expired or future timestamps miss. Give immediate feedback on input and wait for confirmation before scoring.

For other actions such as tag or a relay handoff, call `createContactHistory({ range })` from `./runtime/contactHistory` on both sides. All actions share one sampler. Send `capture(inReach)` with the action. On the server, `await resolve(sender, view)`, apply the game's rules to `atPress`, then check `confirmed(winner)` before awarding anything. Recheck eligibility after waiting. Use `game.onRequest(name, handler, 'player')` for independent actions so one player's missing movement packet doesn't delay others. Keep the default shared queue for operations that must run in order across players.

An unranked solo round can read the local avatar's `Transform` and run its opponents on the same clock. Keep shared results and records on the server. If inputs work but `game.positionOf(player)` stays null, check the runtime log for `SceneListenerIpLimitExceeded`. Pulse can limit scene servers across one IP. Close unused preview tabs, including editors with an in-tab server, and allow time for reconnection. Never substitute a client-reported position for a server check.

For pucks and bots, advance `createSurfaceMotion` instances together with `createFixedClock` from `./runtime/pure/fixedClock`. Call `collideDisks({body,radius,mass}, other, bounce)` once per overlapping pair in the same plane per step. Pairs use discrete contact. Use swept barriers for fast projectiles crossing a thin obstacle.

To replace the movement law, supply `integrate(body,input,dt,emit)`. Update position, velocity, heading, lean and grounded directly. The controller advances time and presents the result. Emit contacts at the physical interaction. A custom camera can provide `update(frame,dt,surface)` returning `{position,yaw,pitch,roll,fov}` in metres and degrees, plus `reset()`. See the [motion trials](../packages/kit/fixtures/motion-lab/games.ts).

For a narrowing course, share the mesh’s width function with the controller.
Rails follow the slope of the edge. The sweep reserves 0.6 m on each side for
the avatar and rail so it catches the impact before the engine stops the rider.
Set `courseSurface(track, track.widthAt, 'road', insetMetres)` to match the
colliders, or pass zero for a point. The inset is capped at a quarter of the
road width per side. The deck keeps its full width. Use `road.deck` alone for
open sides. A width of zero removes both the floor and rails.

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

Store the path, origin and server start time once. The Run Progress platform
and custom controllers can use the same sampler from `./runtime/sharedMotion`.

```ts
const path = { axis: 'x' as const, distance: 2, periodSeconds: 6 }
const t = elapsedSeconds(startMs) // Pass a second timestamp to inspect a past contact.
const { position, velocity } = platformAt(origin, path, t)
Transform.getMutable(deck).position = position
```

Keep the origin fixed. For feet inside the deck return
`{height: position.y, carry: velocity, rise: velocity.y}` from a custom
surface sampler. Return `undefined` over a gap. A guided target of zero
holds the rider relative to the deck. Airborne motion uses world velocity.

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
for shared matches. Restore positions and velocities from snapshots only
for server-owned objects. Read player-controlled disks from live poses.
Reset the fixed clock and call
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
- Under power a rail deflects velocity while the driver controls heading. Below 1 m/s a blocked driver can steer away while applying power. Coasting wheels realign after a glancing hit.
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
