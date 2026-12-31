# Create an avatar emote

Choose playback by what the body does, independent of theme or input.
- The game controls travel or balance. Use movement on the player for the base stance and each maneuver.
- Repeated physical effort drives a cycle. Animate the working joints through a complete push and return. Use the same phase for the body and moving equipment.
- The hands follow the position of equipment. Use a continuous control for the grip.
- The player keeps walking while acting. Use emote with upperBody:true and keep hips and legs free.
- The whole body performs a timed action in place. Use emote, including the bend, contact and recovery.
- For a body strike add `reach:{joint:"RightHand",start:.14,end:.27,radius:.10}` to the custom non-looping movement clip. Pick the contacting joint, seconds and radius in metres. Animate with joint angles and step or lean for range. The baked joint path determines contact. Use `createStrike(sceneDesign.reaches[clipName])` from `./runtime/pure/strike` for hit testing and playback.
- On impact blend into a non-looping reaction. Preserve velocity and frame loose gear with `camera.focus`. Resume from the actual landing or checkpoint.

For anything the player holds or steers, plan `move` and no code. The editor supplies the grip, ready pose, clip and contact.

| The player | `move` |
|---|---|
| Swings with one hand | `slash`, `backhand`, `chop`, `stab` |
| Swings a big weapon or tool with both hands | `heavySlash`, `heavyChop` |
| Cuts on a board | `cut` |
| Throws a ball, bottle or knife | `throw` |
| Holds a torch, cup or wand | `hold`, with `radius` |
| Aims and fires | `aim` and `shoot`, `aimRifle` and `shootRifle` |
| Carries a box or big ball | `carry`, with `width` |
| Turns a wheel, bars or a lever | `wheel`, `handlebar`, `lever` |
| Pedals | `pedal` |

Several jobs on one action make a combo. Name the held object as `tool` in the binding. In the script call
`createHeldTool(visual, sceneDesign.heldTools[toolName], metresFromGripToTip)` from `./runtime/heldTool`.
Fixed gear arrives in `sceneDesign.controls[actionId]` and `pedal` in `sceneDesign.cycles[clipName]`.
Items players pick up, hand over and drop belong to the pickup-item prefab. Set its `holdPose`.
Write your own pose only for a motion this table lacks. Put a stroke's pivot near the shoulder
(X .17, Y 1.4, Z 0). A pivot near the hand folds the wrist.

For any other tool with a handle, call `const release = gripTool(visual, { hand: 'right' })` from `./runtime/hand` once.
Use a collider-free visual with its origin at the grip, the shaft along +Y and the edge toward +Z.
For another layout pass the handle's `at`, `axis`, `back` and `radius` in model metres. Match the pose's `RightGrip` radius.
Do not move the visual from script. The clip carries it, so animate the hand's axis through the swing.
Keep the hand closed between swings: loop a ready clip with the same grip and start and end each swing in its pose.
For a prop without a handle use `mountHand(visual, { hand: 'right', position, rotation })` with hand-local offsets.
For two hands, anchor to one and pose the other on the same handle. Call `release()`
on cancel, reset or before placing a projectile at the release point.
Use an exact animation match or write the choreography yourself.
For a new game, use `plan_game.avatarMotions` with one
`{action, name, playback:"movement"|"emote", loop, code}` per clip. The editor
bakes them before sending their paths to writers. Replace `code` with a matching
catalog `ref` only when `importable:true`. Built-in emotes have no clip file.

For repeated effort use `playback:"movement",loop:true,cycle:["LeftFoot","RightFoot"]`
or list whichever joints do the work. Write `code` for one closed loop. For
opposing contacts use a half-turn phase offset between sides. For example,
sample `a=2*Math.PI*i/30` for i from 0 through 30 and use `pose(i/30,...)`
with moving ankle targets (`LeftFootReach` and `RightFootReach`, no `plant`).
Keep fixed grips on supports. The editor extracts each named joint's actual
path in SDK coordinates. Give the script writer the offset from joint to
contact and leave moving parts out of the static model. Drive the cycle
from the same effort as physics. Let independent parts coast.

For hands that follow a variable control, even when held or reversed, replace
`code` with `control` and use `playback:"movement",loop:false`. Example slide
`{axis:[1,0,0],range:[-.8,.8],travel:.85,grips:[{at:[.22,1.18,.42],axis:[0,1,0],back:[1,0,0],radius:.027}]}`.
Use SDK metres from the neutral feet (+X right, +Z forward). For a wheel use
`axis:[0,0,1],pivot:[0,1.22,.41],range:[-40,40]` in degrees with two grips
at X ±.21, Y 1.22, Z .41 and outward backs. Omit travel for fixed feet.
Place a moving prop at the scene root in its neutral pose (e.g. a wheel centered
on its hub). Clear a player-width strip along the stance path. Use the same
sample for `f.applyTo(prop)` and `animation.playbackTime`.
For a view that includes the operator and distant action, give `station.view`
the extremes of the play area and the bounds of nearby equipment.
For individual clips call `scene_request` with `{type:"buildModel", avatar:true, name:"Lookout", loop:true, code:"..."}`.
This creates an animation for the player's existing body and wearables. No entity or model search.
Use a separate call per clip. Save the returned path before writing playback code.

## Pose script

Plain synchronous JavaScript with Math, pose and plant. For example, a low bow with a pause:

```js
plant()
function bow(t, depth, bend) {
  pose(t, {offset:[0,-depth,0], Spine:[bend,0,0], Spine1:[bend/2,0,0], Head:[-bend/3,0,0]})
}
bow(0,.03,0)
bow(.55,.13,24)
bow(.85,.13,24)
bow(1.6,.03,0)
```

- Start at 0 seconds. Give 2–300 increasing keys through 9.96 s at 30 fps. Carry motion
  through intermediate keys. Repeat a pose to hold it. With loop:true end where you started.
  Match the stance on entry and recovery. Time anticipation and follow-through around
  actual contact. Use intermediate keys for turns over 180°.
- Every pose is complete. Omitted joints are at rest with arms lowered
  (LeftArm [0,0,-78], RightArm [0,0,78]). offset is hip displacement in metres.
  +x is the avatar's left, +y up, +z forward. Rotations [x,y,z] are degrees in the
  resting avatar axes, applied Z then X then Y, inherited from the parent.
  Positive Spine x bows forward. Negative arm x raises a lowered arm forward.
  [0,0,0] at the upper arm reaches sideways.
- Use Hips, Spine, Spine1, Spine2, Neck, Head. Prefix the following with Left or Right:
  Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase. Fingers use e.g. LeftHandIndex1
  (Thumb, Index, Middle, Ring, Pinky, segments 1–4).
- Use `RightFootReach:{at:[-.18,.4,.43]}` or `LeftFootReach` for a moving ankle. Use the same optional `from` and `turn` as for hands. Omit plant and rotations for that leg. A hand on the same side can still grip a handle.
- Optional plant() before the first pose holds both ankles in place and bends knees toward
  the toes. For a custom stance pass two [x,z,yawDegrees] arrays, left then right,
  e.g. plant([.2,.04,10],[-.2,-.04,-10]). With hip yaw +90°, left is at negative z.
  At the first key the solver swaps reversed contacts to keep the legs uncrossed.
  Keep those feet on their sides for the whole clip. Lower the hips for a wide stance. If a foot
  is out of reach, reduce stance width or lower the hips at the reported time. Omit
  plant for steps, free feet in the air or manual leg rotations. Keep plant through jumps if strapped in. Animate travel in gameplay.
- For a free hand use `RightReach:{from:"Hips",toward:[-.6,.2,.35]}` or `LeftReach`.
  The wrist aims at the point and eases into full extension. Use this for balance,
  windup and follow-through. For a strike score the baked joint path, never the aim point.
- For fixed contact use `at` instead of `toward`. To hold a handle use
  `LeftGrip` or `RightGrip`. The shoulder rises for overhead grips unless you key
  that shoulder yourself. When hanging, grip the support with both hands, e.g.
  `LeftGrip:{at:[.09,1.96,.08]},RightGrip:{at:[-.09,1.96,.08]}`. For a horizontal bar use
  `pose(t,{LeftGrip:{at:[.23,1.31,.38],radius:.03},RightGrip:{at:[-.23,1.31,.38],radius:.03}})`.
  `at` is the center of the handle under the palm. Radius is in metres (default .025).
  `axis` points along the shaft toward the thumb (default across the body). Set `axis:[0,1,0]`
  for a vertical lever. Optional `back` points out of the back of the hand, normally up for
  a crossbar and outward for a vertical handle. Keep it perpendicular to the shaft.
  Use the same `from` frames as Reach. Keep the grip on each key until release. Let Grip control
  the whole arm and fingers. Share the handle radius and direction with the model writer.
  For a point held throughout a clip, read `sceneDesign.fixedHands[clipName]`.
  Each `left` or `right` entry gives `at` in SDK metres from the feet (+X right)
  and `kind` identifies the handle center (`grip`) or hand joint (`wrist`).
  For gear fixed to the player, spawn the visual and connected parts under
  `engine.PlayerEntity`. Use `at` directly in that frame. Remove or detach on release.
  For a timed action, give its moving part a separate model with the origin at the player's
  feet, facing +Z. Stroke coordinates follow the SDK (+X right). Keep the mount fixed.
  For a looping ready pose hold the grip still. A neutral stroke with every
  key value zero can reuse `f.grip` without generating an impact.
  For a moving stroke use a non-looping emote with a `stroke` field such as
  `{axis:[1,0,0],pivot:[.26,1.07,.4],keys:[[0,0],[.3,-30],[.5,-30],[.9,0]],contact:.3}`.
  Each key gives seconds and degrees about the pivot. Omit pivot for metres along the axis.
  In the pose script use the supplied stroke to move both the hand and its orientation:
  `plant(); stroke.poses((t,f)=>pose(t,{offset:[0,-.04,0],Spine:[6,0,0],...f.grip({at:[.26,1.27,.4],axis:[0,1,0],back:[1,0,0],radius:.027})}))`.
  Spread `...f.grip(...)` directly. It selects the hand from the resting X and converts to rig
  space. Set `hand:"right"` or `"left"` to override. For a wheel spread both grips.
  Keep both wrists within reach through the entire arc. Turn the torso or shorten the swing
  if an elbow would lock. For throws release at contact time.
- For exact open-hand contact use
  `RightReach:{from:"Ground",at:[-.2,1.18,.36],turn:[0,90,0]}` or LeftReach. Target the wrist,
  allowing another 9 cm to the knuckles. From Head or Hips, the offset in metres and turn
  follow that joint. From Ground (default), use absolute avatar coordinates from between
  the feet. The standing head pivot is about 1.735 m high and the hips 1 m. Arm reach
  from the shoulder is 54 cm. Turn sets hand rotation in degrees from the sideways T pose,
  default fingers forward. Omit Arm, ForeArm and Hand on that side. You can still curl
  fingers. Keep the target on consecutive keys to hold contact, omit it to release.
- If a wrist falls outside the reach of the arm, the editor suggests reachable
  coordinates for each affected key. Keep the original reference frame. Adjust
  the hips or prop if using the suggested point would break contact.
- Edit the returned models/src script and pass its path as script instead of code to rebuild.
  Rebind the returned animations/*_emote.glb path when it changes. Keep existing clips in use.

## Reaching low

Lower the hips and lean before contact. Keep the feet planted. This reaches
a wrist 16 cm above the ground at .54 s. Place the item at the palm and
attach its visual at contact. Mirror X once when converting pose points to SDK space.

```js
plant()
pose(0,{})
pose(.24,{offset:[0,-.25,-.08],Spine:[34,0,0]})
pose(.54,{offset:[0,-.52,-.08],Hips:[27,0,0],Spine:[36,0,0],
  Spine1:[26,0,0],Head:[-26,0,0],RightReach:{at:[-.19,.16,.42]}})
pose(1.1,{})
```

## Playback

For file-only requests stop after generation. For an emote declare
`ALLOW_TO_TRIGGER_AVATAR_EMOTE` in scene.json. In the local player's controller
import `playAction` and `stopAction` from `./runtime/avatarAction`. Use literal
arguments from the resolved plan so the build can check them. For example,
with a one-shot reach at a counter, call
`playAction("reach", "animations/Pickup_Table_emote.glb", false, false)` on
entry and `stopAction("reach")` on completion, interruption and reset.
The third and fourth arguments are loop and upperBody. If movement interrupted a held
loop, pass true as the fifth argument once when resuming. The helper serializes
triggerSceneEmote and stopEmote. See [work animation](work-animation.md).

Walking can interrupt full-body emotes. For a gesture during normal walking
in Bevy set `upperBody:true` in the job. The helper applies
`AvatarMask.AM_UPPER_BODY`. Animate the spine and arms. The player keeps
control of the hips and legs. A rig or prop animation alone does not move
the player's collider.

The web editor's Bevy runtime supports moving poses on AvatarMovement.animation.
For other runtimes check support before relying on it.
For controlled travel create one local `createMotionController` from
`./runtime/motion`. The controller writer receives motion.ts.
For guided travel pass `target:{x,z}` in m/s. For independent momentum
pass `move:{x,z}` every frame, including zero on release. Add launches with
`pilot.impulse({x,y,z})` once. For obstacles request `pure/arena.ts` and
sample the same poses for visible geometry and collisions. A rotating rail
starts each sweep at `{a,b}` with `spin` in rad/s around `a` (+X toward +Z).
For solid rivals on one plane, step `createDiskArena` once per fixed tick with
both bodies. It advances them and returns contact speeds. Keep the resulting
velocities between ticks. Scale the reaction to closing speed. A shove or
attack adds an impulse on a confirmed hit, separate from passive contact.
Play the reaction on the actual avatar and keep rendering it while down.
For shared play, the server decides each player's health and return. Use
`./runtime/respawn` for targeted moves. On each client show gear for every
mounted player and release it when that player falls or leaves.
Use `LocalLife` from `./runtime/localLife` only for solo play.
Use `surface` for the playable profile, `force` for
extra acceleration and `sweep` for obstacles. The same controller handles
steering, grip, braking, jump edges, recovery and a damped follow camera.
For chained swings, put anchors above the travel corridor. Launch once and
pass `tether: {anchor}` while attached. It takes up slack as you approach.
Omit it to fly with the current velocity. Use `tune.drag: 0` for ballistic
flight and `landingTime` from `./runtime/pure/motion` to check the landing.
Tune the geometry until a well-timed release clears the gap on its own.
For rolling gear use a full-lean radius in metres, e.g. `tune: {turnRadius:12, slideAngle:42}`.
Use `footHeight` for sole clearance and match `skidMarks: {track, rear, width}` to
wheel spacing, rear axle offset and tyre width in metres. Choose the slide pose
from `frame.sliding` so it follows grip and recovery.
For changes of stance use `camera.offset` on the same sample, e.g.
`offset: f => ({ up: f.tuck ? -0.6 : 0, side: -0.2 * f.lean })`.
Use `camera:false` for an independent view. For a planned track, import
`sceneDesign` from `./sceneDesign` and `makeCourse` from `./runtime/pure/course`.
Share `const track = makeCourse(sceneDesign.course)` with scoring and placement.
Use `courseSurface(track, track.widthAt)` from `./runtime/pure/courseSurface`.
For manual steering let `pilot.update` move in world space. Read progress from
`road.locate(frame.position.x, frame.position.z)`. Following the track heading
automatically suits guided rides.
Rail sweeps allow 0.6 m per side for the avatar and rail. For thicker barriers
pass the clearance in metres as `courseSurface(track, track.widthAt, 'road', clearance)`.
Set `tune.wallFriction` for rough barriers. Test a scrape, steering out of a stop
and a fast head-on hit against the visible rail.
For open edges pass `surface: road.deck` alone. A zero width removes the floor and rails.
Align the start and recovery points to solid ground.

```ts
const frame = pilot.update(dt, { drive, turn, brake, jump, slide })
if (!frame) return
const src = !frame.grounded ? airClip : frame.sliding ? slideClip : moveClip
AvatarMovement.createOrReplace(engine.PlayerEntity, {
  ...frame.movement,
  animation: { src, idle: false, loop: true, speed: 1, transitionSeconds: .12, sounds: [] }
})
```

Use the actual clip paths for those constants. For a quick strike, reach contact early in the clip.
Select it with `loop:false` each frame through recovery, keeping the controller's velocity and steering.
Return to the stance for the current speed and lean.
Set `rider: {gear: visual, offset}` on the controller for fixed gear.
For worn gear set `anchorPointId` to the animated joint and position the
model relative to it. For the upper back use `AvatarAnchorPointType.AAPT_SPINE2`
from `@dcl/sdk/ecs` and offset `{x:0,y:0,z:-0.25}` for a centred pack.
For breakaway gear add `ejectSpeed` and `fallRoll` (75° on its side, 0° for flat gear).
Sweeps and custom impacts with speed eject the rider automatically.
For separate body contacts call `pilot.impact(closingSpeed, outwardNormal)`
after resolution. During `pilot.crashed` keep updating, show the fall clip and
disable scoring and attacks. Reset on recovery. Face +Z with no collider.
Pick sound and particle cues from each contact's kind, material and strength.
Keep rewards on the server. Continue physics through landing even with results open.
Use `pilot.update(dt, {})` for custom `integrate` and handle recovery there.
Use `pilot.update(dt, { coast: 6 })` for built-in physics. It skips `integrate`. Use `{ hold: true }`
for stationary countdowns and results. On reset call `pilot.reset(heading)` after
placement. On exit call `pilot.stop()`, `AvatarMovement.deleteFrom(engine.PlayerEntity)`
and the gear cleanup. Restore inputs and keep ordinary travel available on
unsupported clients. For unusual physics supply `integrate(body,input,dt,emit)` to
replace the default solver. Advance position, velocity, heading and grounded
at each fixed step. The controller owns time, presentation and cleanup.
For loose objects shared by players use a server-owned simulation and `createFixedClock` from
`./runtime/pure/fixedClock`. Apply shoves through `./runtime/shove` once.
Filter teams with `allow`, sample barriers at the server time in `clear(from,to,atMs)`,
and score ring-outs on the server.
Check hand contact and actual playback on supported clients.

## On an NPC

The same clip plays on an `AvatarShape`. Bake it with `buildModel` and `avatar:true`
(`plan_game.avatarMotions` is for the player's actions), set its path as
`expressionTriggerId` and raise `expressionTriggerTimestamp` to play it again. See npcs/SKILL.md for looks.

A generated clip plays once on an NPC, even with loop:true. Built-in dances such as `dance`
loop by themselves. To sustain your own, write whole cycles plus about 0.6 s of the next one,
with loop:false, and play it again when the whole cycles end. The pose matches there, so no
cut shows. Waiting for the last frame can leave the NPC standing still on phones.

```ts
// cycle: the seconds of whole cycles in that clip, e.g. 4.8 of a clip that lasts 5.4
const dancers = new Map<Entity, { src: string; cycle: number; since: number }>()
function dance(npc: Entity, src: string, cycle: number, since = 0) {
  dancers.set(npc, { src, cycle, since })
  const shape = AvatarShape.getMutable(npc)
  shape.expressionTriggerId = src
  shape.expressionTriggerTimestamp = (shape.expressionTriggerTimestamp ?? 0) + 1
}
// in update(dt)
for (const [npc, d] of dancers) {
  if (!AvatarShape.has(npc)) { dancers.delete(npc); continue } // the NPC was removed
  d.since += dt
  if (d.since >= d.cycle) dance(npc, d.src, d.cycle, d.since - d.cycle)
}
```

Start each NPC's first dance at a different moment so a group is not in step. To change dance
call it with the other path and that clip's own cycle. For clicks see npcs/SKILL.md, Option A.
An accessory worn as a wearable shows on web and phones. One held by AvatarAttach with the
NPC's avatarId shows on web, not yet on phones. Play emotes on people who stand: one who
walks loses the emote on desktop.
