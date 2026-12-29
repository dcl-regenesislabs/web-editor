# Emotes in scenes

What a scene can do with avatar emotes today, what the editor ships, and what is still open.
Researched 2026-11-03 from bevy-explorer's source and docs.decentraland.org.

## What the engine plays

| Call | Plays | Notes |
|---|---|---|
| `triggerEmote({ predefinedEmote })` | a base emote by name (`wave`, `clap`, `openChest`, `lever`, `sittingChair1`…) | bevy passes the string through as an emote URN (`crates/dcl/src/js/restricted_actions.rs`), so a marketplace `urn:` probably works too; untested, undocumented |
| `triggerSceneEmote({ src, loop })` | a `*_emote.glb` from the scene's own files | walking can interrupt full-body playback. In Bevy, pass `mask: AvatarMask.AM_UPPER_BODY` to keep walking during a gesture; **no sound** (`crates/avatar/src/animate.rs`), so pair an AudioSource |
| AvatarShape `expressionTriggerId` (NPCs) | a base name, a scene file or a marketplace URN | always full-body and not looping (`crates/avatar/src/lib.rs`). [Avatar motion](../packages/service/skills/game-feel/avatar-motion.md#on-an-npc) has the way to sustain a clip |
| `AvatarAttach` | an entity on any of 26 anchor points | local player, other players or NPCs (`crates/avatar/src/attach.rs`). On mobile not to NPCs: it finds avatars by wallet address (godot-explorer `dcl_avatar_attach.rs`); the Pickup Item already uses it |

A scene emote file: the Decentraland rig (`Armature`, bones `Avatar_*`, 62 of them), one clip named
`<Name>_Avatar`, at most 300 frames at 30 fps, at most 3 MB. A prop emote adds an `Armature_Prop`
and a `<Name>_Prop` clip of the same length (≤3k triangles, 2 materials, 2 textures).

## Actions in generated games

The [game design skill](../packages/service/skills/game-design/SKILL.md#play)
defines the choices. A held chopping action names its Work Station in the
plan. Placement sets its work animation and the station plays it while the
player works. A timed cooker can run without an avatar.

Each physical action in `bindings.actions` defaults to `avatar: 'clip'` when
building a game. Pair its ID with one `avatarMotions` job. Choose playback
from what the player does, regardless of theme.

| Action | Playback |
| --- | --- |
| Control custom movement or hold a stance during it | `movement` on the player's avatar |
| Reach down to pick up a stone | `emote` for a full-body action |
| Throw while walking | `emote` with `upperBody: true` |
| Ordinary travel, menus or automatic world events | Use `avatar: 'walk'`, `'ui'` or `'world'` respectively, without a job |

Use `tool` for equipment. The equipment builder gets the contact points.
A prop clip alone cannot animate the player. The build also flags unconditional
avatar hiding in a modifier area when the game uses player movement clips.
Old plans can retain `native` on edits.

For a custom action such as pulling a lever, the assistant supplies an importable
catalog reference or writes a pose script. The planner resolves the GLB before
script generation. The client calls `playAction` on entry and `stopAction` on
completion or interruption. The shared helper handles rapid transitions.
After a failed stop, the same action can retry cleanup. If the explorer
interrupts a held loop, pass `true` as the fifth argument to `playAction`
once on re-entry.
The build checks the action ID, clip file, loop, upper-body mask and emote
permission. These checks cannot tell whether the action is reachable or
whether the hand actually touches the lever.

While [Godot #3668](https://github.com/decentraland/godot-explorer/issues/3668)
is open, custom actions and Work Stations treat a mobile emote call that
resolves to `undefined` or `null` as queued. This lets release stop the loop
even without a playback confirmation. Explicit refusals and rejected promises
still count as failures. This workaround does not provide `AvatarMovement`.

## Custom avatar motion

Ask the assistant to create an emote, for example “Make a looping bow with a short pause at the bottom.”
It writes [pose keyframes](../packages/service/skills/game-feel/avatar-motion.md) using the avatar mode of
`buildModel`. Hips and free joints carry speed through intermediate poses and
across loop boundaries when motion continues in the same direction.
Repeat a pose to pause. The worker can keep feet planted or
guide a wrist or ankle relative to the ground, hips or head. For a free hand,
`LeftReach: {from: "Hips", toward: [.65,.2,.3]}` eases into the rig's arm limit.
Use `at` to require exact wrist, ankle or grip contact. The editor checks contact
at every key, even between sampled frames. Overhead grips lift the clavicle up
to 25 degrees unless the clip sets that shoulder's rotation.
For explicit `at` contacts held through every frame, read `sceneDesign.fixedHands[clipName]` in
gameplay or `addons.sceneDesign.fixedHands[clipName]` during model creation.
Each available `left` or `right` has an `at` point in SDK metres from the player's
feet (+X right). The `kind` is `grip` for a handle center or `wrist` for a joint.
Keep carried visuals and their connected parts under the same moving parent.
With `engine.PlayerEntity` as parent, use `at` directly and convert any world
endpoint to player space. Detach or remove the visual on release or reset.

For a variable-length part, `MeshRenderer.setCylinder(e,.5,.5)` gives a unit
cylinder centered on its origin. Convert both endpoints to the parent's frame,
place it at the midpoint, align local Y with the span and scale by
`[diameter, length, diameter]`.

Continuous controls and timed strokes have their own paths. A looping ready
pose can reuse a stroke's grip with all key values at zero. This creates a
hold without a timed hit.

For a prop that follows a moving hand, build a visual with the grip at its origin. At runtime
spawn the visual, attach it with `mountHand` from `./runtime/hand` on contact,
and call the returned release function before placing or throwing it. Keep the
collider separate. Use the baked joint path for strikes. An aim point can be
farther away than the avatar's hand.
The editor checks sample counts, rotations, hip positions and loop closure. It reuses the verified Chop file's
rig and replaces all of its animation tracks. There is no separate motion service or Blender step.

The project gets a versioned clip in `animations/` and unpublished JavaScript in `models/src/`.
Editing and rebuilding a script can produce a new path. Bind that path to the action. For moving stances
the Bevy player controller can set `AvatarMovement.animation.src`. This requires a scene that controls
movement. Use literal paths or local variables and call `AvatarMovement.deleteFrom(engine.PlayerEntity)`
when releasing control. The build checks both operations statically. For rigid equipment under the feet, the assistant can import
[`ride`](../packages/kit/runtime-modules/ride.ts) from `./runtime/ride`. It mounts a visual once on
the player and converts scene headings and lean to Bevy angles. Model the gear with +Z forward
and match the sole offset and foot positions to the bindings across all clips.
For worn gear use the [rider joint attachment](MOTION.md#rider-collisions) so the visual follows the pose through turns and tumbles.
Other clients may need a fallback. Hand contact with props still needs individual choreography.

## What ships

The Pickup Item's `pickAnimation`: "from a table" (a reach, 1.2 s) and "from the floor" (a squat,
1.9 s, the player held still with an InputModifier while it plays). Off by default: an
animation on every pick slows a fast game.

The two files are keyframed, not mocap: `packages/kit/scripts/make-pickup-emotes.mjs` writes
them onto the seat emote's rig. Edit the poses there and run it again:

```bash
node packages/kit/scripts/make-pickup-emotes.mjs
```

## TODO

- [ ] **A catalog of emotes for basic game actions.** Pick up, put down, push a button, pull a lever,
  open a chest or door, throw, swing, cheer, lose, sit, dance loops. Ship them like the sound
  library: our own CC0 `_emote.glb` files, tagged, that the assistant searches and copies into a
  scene. Open questions:
  - Where they come from. CMU mocap is free for commercial use. Mixamo forbids redistributing its
    files, and a scene emote is a downloadable file. Rokoko's terms vary by pack.
  - A Node retargeter from Mixamo/BVH skeletons onto `Avatar_*`.
  - A validator for the limits above.
  - A few prop templates (chest, lever, sword) with parametric timing.
- [ ] **Marketplace emotes by URN.**
  - `https://marketplace-api.decentraland.org/v1/catalog?category=emote` (no auth) lists them with
    a thumbnail, URN, loop and prop/sound flags.
  - A URN on an NPC is the platform's sanctioned use.
  - Copying a marketplace GLB into a scene is not allowed (the IP belongs to the creator/holder).
  - Playing a URN on the player through `triggerEmote` needs testing in bevy and Unity first.
- [ ] **Scene emote sound in bevy-explorer.** `triggerSceneEmote` drops the file's audio.
- [ ] **An emote picker in the NPC inspector.** `expressionTriggerId` is free text today.
- [ ] **Face the item.** The avatar reaches the way it already faces; turning it toward the item
  first (movePlayerTo with a look-at, which needs ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE) would aim
  the reach.
- [ ] **The pick moment.** The item jumps to the hand when the pick is predicted, before the hand
  reaches it. Showing it in hand at the grab frame would read better.
