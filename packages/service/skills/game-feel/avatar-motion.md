# Create an avatar emote

Choose playback by what the body does, independent of theme or input.
- The game controls travel or balance. Use movement on the player for the base stance and each maneuver.
- The player keeps walking while acting. Use emote with upperBody:true and keep hips and legs free.
- The whole body acts in place. Use emote, including the bend, contact and recovery.
Time grabbing, carrying and releasing props to the hands. A moving throw needs
a windup and follow-through. Reach the object before lifting it from the ground.
Use an exact animation match or write the choreography yourself.
For a new game, use `plan_game.avatarMotions` with one
`{action, name, playback:"movement"|"emote", loop, code}` per clip. The editor
bakes them before sending their paths to writers. For a matching importable
catalog clip replace `code` with its exact `ref`. Do not generate them twice.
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

- Start at 0 seconds. Give 2–300 increasing keys through 9.96 s. The browser eases between
  poses at 30 fps. Repeat a pose to hold it. With loop:true end exactly where you started.
  Include anticipation, contact and recovery. Use intermediate keys for turns over 180°.
- Every pose is complete. Omitted joints are at rest with arms lowered
  (LeftArm [0,0,-78], RightArm [0,0,78]). offset is hip displacement in metres.
  +x is the avatar's left, +y up, +z forward. Rotations [x,y,z] are degrees in the
  resting avatar axes, applied Z then X then Y, inherited from the parent.
  Positive Spine x bows forward. Negative arm x raises a lowered arm forward.
  [0,0,0] at the upper arm reaches sideways.
- Use Hips, Spine, Spine1, Spine2, Neck, Head. Prefix the following with Left or Right:
  Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase. Fingers use e.g. LeftHandIndex1
  (Thumb, Index, Middle, Ring, Pinky, segments 1–4).
- Optional plant() before the first pose holds both ankles in place and bends knees toward
  the toes. For a custom stance pass two [x,z,yawDegrees] arrays, left then right,
  e.g. plant([.2,.04,10],[-.2,-.04,-10]). With hip yaw +90°, left is at negative z.
  At the first key the solver swaps reversed contacts to keep the legs uncrossed.
  Keep those feet on their sides for the whole clip. Lower the hips for a wide stance. If a foot
  is out of reach, reduce stance width or lower the hips at the reported time. Omit
  plant for steps, free feet in the air or manual leg rotations. Keep plant through jumps if strapped in. Animate travel in gameplay.
- For contact, use the built-in arm solver instead of calculating angles. Inside a pose use
  `RightReach:{from:"Ground",at:[-.2,1.18,.36],turn:[0,90,0]}` or LeftReach. Target the wrist,
  allowing another 9 cm to the knuckles. From Head or Hips, the offset in metres and turn
  follow that joint. From Ground (default), use absolute avatar coordinates from between
  the feet. The standing head pivot is about 1.735 m high and the hips 1 m. Arm reach
  from the shoulder is 54 cm. Turn sets hand rotation in degrees from the sideways T pose,
  default fingers forward. Omit Arm, ForeArm and Hand on that side. You can still curl
  fingers. Keep the target on consecutive keys to hold contact, omit it to release.
- Edit the returned models/src script and pass its path as script instead of code to rebuild.
  Rebind the returned animations/*_emote.glb path when it changes. Keep existing clips in use.

## Keeping the hands low

Plan shoulders and wrists as well as feet. Arms inherit the entire spine bend.
Adding a large backward arm pitch to a deep bow can lift the hands above
the head. For a speed tuck, anchor both wrists by the hips with Reach.
Keep the eyes ahead. Reuse the same plant contacts while feet stay fixed.
Adapt this example to the equipment and keep hand targets within reach.

```js
plant([.03,-.34,73],[-.03,.34,38])
for (const t of [0,.4,.8]) {
  pose(t, {
    offset:[0,t===.4?-.41:-.39,-.08], Hips:[0,45,0],
    Spine:[32,-33,0], Spine1:[27,0,0], Head:[-48,-12,0],
    LeftReach:{from:"Hips",at:[.14,.16,-.07]},
    RightReach:{from:"Hips",at:[-.14,.16,-.07]}
  })
}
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
Check that players can distinguish moving parts from the ground in the play camera.
Use `surface` for the playable profile, `force` for
extra acceleration and `sweep` for obstacles. The same controller handles
steering, grip, braking, jump edges, recovery and a damped follow camera.
For rolling gear use a full-lean radius in metres, e.g. `tune: {turnRadius:12, slideAngle:42}`.
Use `footHeight` for sole clearance and match `skidMarks: {track, rear, width}` to
wheel spacing, rear axle offset and tyre width in metres. Choose the slide pose
from `frame.sliding` so it follows grip and recovery.
For changes of stance use `camera.offset` on the same sample, e.g.
`offset: f => ({ up: f.tuck ? -0.6 : 0, side: -0.2 * f.lean })`.
Use `camera:false` for an independent view. For a track, share one
`courseSurface(track, width)` from `./runtime/pure/courseSurface` with
the scoring and placement code. For open edges pass `surface: road.deck` alone.
Use the mesh’s full width at each distance, including tapers. Return zero over
missing spans to remove the floor and rails.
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

Use the actual clip paths for those constants. Match stance to speed and lean.
Attach rigid gear at the soles with `mountGear(visual, offset)` from
`./runtime/motion` once on entry. The visual faces +Z with no collider.
Pick sound and particle cues from each contact's kind, material and strength.
Keep rewards on the server. During stationary countdowns and results, keep
writing movement from `pilot.update(dt, { hold: true })` so a held key cannot walk
the player off the platform. On reset call `pilot.reset(heading)` after
placement. On exit call `pilot.stop()`, `AvatarMovement.deleteFrom(engine.PlayerEntity)`
and the gear cleanup. Restore inputs and keep ordinary travel available on
unsupported clients. For unusual physics supply `integrate(body,input,dt,emit)` to
replace the default solver. Advance position, velocity, heading and grounded
at each fixed step. The controller owns time, presentation and cleanup.
For shared objects use a server-owned simulation and `createFixedClock` from
`./runtime/pure/fixedClock`. Apply shoves through `./runtime/shove` once.
Filter teams with `allow`, barriers with `clear`, and score ring-outs on the server.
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
