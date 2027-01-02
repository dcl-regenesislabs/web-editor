---
name: game-design
description: "Plan the player experience and hand one design to every writer."
---

# One design per game

Start from the creator's choices. For a new game or redesign, make these decisions
in plan_game. For edits keep unrelated decisions. For advice stop at the plan.

## Play

What can players do here that feels special? Put the first useful action within
reach on arrival or late join. Show the player's avatar and wearables using
the starter equipment. Restore it after reset.

Default shared outcomes to `bindings.owner: "server"`. Trace a late join, simultaneous input
and one player's fall, retry and departure while the other continues.
Keep the first arrival playable when the rules allow it.

Give each moving object one owner and one clock in the module contract.
Keep the player controller on its client. Trace a direction change while an
old update is in flight. The player and camera must keep following live input.
For player hits, agree on what the client sends at contact and what the server
can deny. Test a late position sample and a hit after the round ends.
Share dimensions, paths and contact times for platforms, hazards and timed actions.

In `bindings.actions` give each action an `id`, `input`, `target`, `via` and
`result` (what changes in the game). Name held or mounted equipment as `tool`.
Choose `avatar` by what happens in the game. Use `ui` for menus, `world` for
automatic events and `walk` for ordinary walking and jumping. For these three,
describe triggers in `input` and `result` and omit `tool`, `motion` and `contact`.

When a tap or keypress makes the player operate an object, animate the player too.
A prop's `clip` moves only the prop. Pair `avatar:clip` with `avatarMotions`
by action ID or use a matching prefab motion. Give physical actions, stances,
continuous controls and reactions four more fields.

- `motion` describes what the avatar does.
- `contact` says what touches what and when. For a continuous action, describe what stays connected.
- Pair `result` with `feedback`. For example, “gain altitude while held” and “thrusters flare on press”.
- `cancel` says what stops the action and how the player regains control.

For human-powered travel trace a start on flat ground, a coast and a restart
after braking. What moves the player forward? In `avatarMotions.cycle` name
the joints doing repeated work. Specify the parts they touch, how effort
changes cadence and what stops it. Preserve intentionally passive travel.

For holding or hanging use `LeftGrip` and `RightGrip` with `at`. Free hands
can use joint angles or `Reach` with `toward`. Share grip, pivot and release time with the model
and script writers, including for spawned equipment. A forced return to a
checkpoint needs an avatar reaction in `playthrough.defeat`.

## Progression

Describe what players repeat in `loop` and what they encounter in `content`
(targets, obstacles, rewards and variations). In `playthrough` trace a whole
match with nobody acting, then try the easiest input from each start. Carry
the score through to the end. In a contest, play both sides. What can a defender block by
standing in the way? How can the attacker get around them? Check a direct
approach from both starts. If one avatar hides the other at contact, frame
the pair from above or to the side. Give mastery a payoff.
In `session` decide what follows success and how to retry. Preserve
free play or finite endings. Share rewards, prices and victory rules across scripts and HUD.

## World

Trace one environmental rule through the whole experience. How does it change
walking, falling off a ledge, riding, loose objects and the signs players see
or hear? Match light, weather and contact effects to the same setting. Check
what the player feels after dismounting, losing and exploring between rounds.
Keep equipment-specific rules on the equipment.

Trace a hard wall hit and a collision with another body. What moves with
the player during a fall? Keep worn equipment on the animated body.
For mounts the player can fall off, set `settings.ejectSpeed` below a
reachable direct impact and above normal scrapes. A temporary fall counts
as defeat. Let the avatar tumble, the mount slide away and the race continue.

For travel, sketch the route in profile before sizing land. Vary elevation,
scale and how players cross between areas. Give each destination a distinct
silhouette and a playable approach with its own geometry job. Reuse parts
across landmarks. Check gaps and shortcuts at playing speed and gravity.
Allow time to react between a cue and the last safe input. See game-feel/movement.md
for defaults. Give paths and ramps
simple colliders and place small details separately with collisions disabled.
Fit land to the journey and horizon unless the creator fixed it.

For a continuous race or ride use `course` for the width and world points [x,y,z,bankDegrees].
Use unevenly spaced bends, a dip and a crest when the terrain calls for them.
Lay out room to see a change of line and to recover after the finish. Share
the exact points with the road and motion writers. Sample by distance for
traffic and markers. When steering matters, the rider keeps their own heading
through a bend until they turn or make contact. A gravity
racer should gain speed downhill, carry momentum over rises and trade speed
for grip when the player brakes or slides. Show weight transfer on the rider,
contact at the wheels and a distinct hard landing or fall with recovery.

For fresh outdoor play, design `world` here even for one area. Pick ground,
path, skyline, mist, ambient light, sun angle and weather from the mood and
the same palette and finish as the playable pieces. Give the air and land
a recognizable identity even with every model hidden. Coordinate mist, cloud
motion and `weatherIntensity` with the mood. Let wind, water or heat affect
something in the scene, such as a snapping rope or swaying fronds. Choose how much the
player discovers gradually. Use named paths for loops and forks. The editor
builds the ground, sky, light, weather and spawn together from these choices.
Preserve existing scenery with `world:"existing"`. Use `world:"interior"`
when the setting is entirely enclosed. Fit the light to the room and compose
what shows through windows. On fresh fitted land the editor hides surrounding
hills and replaces the starter meadow with a plain floor at y=0. Place the
finished floor just above it and match the positions of feet and furniture.

## Art

Compose from the player's camera before ordering models. In firstTenSeconds
describe what frames the near edges, what moves in the middle distance and
what breaks the far silhouette. In place give distances and sightlines on
approach and after a turn. Let the setting hide a reveal when it suits the game.
In `look` describe what makes the style recognizable. Set `palette` and
`direction` on the plan so every model writer shares colors, proportions,
materials, light and motifs. Use `referenceImage` to point each relevant
model at the matching attachment. In each brief describe the shape seen on
approach and one identifying construction or growth detail. Give nearby
pieces a shared scale cue. Spend detail where players get close.

Use `direction.reference` for an observation the whole scene can use, like
how a hull's ribs continue through a broken deck into the wreckage nearby,
or how a reef changes from low plates to branching fans. Carry it from
landmarks into smaller details. In `direction.materials` give matching
surfaces one finish and hex color, and a common repeat size for tile or
boards. Adapt these cues to the requested level of stylization.

Include scenery in the same order. Each `site:"trees"` model repeats one
shape at different sizes and angles. For a natural skyline include two distinct
profiles in the plan, one model entry per silhouette. Pair a tall upright
form with a broad spreading one. They share the available spots. Use one
for deliberate repetition. Group small `site:"cover"` variants where they
would grow or collect. Leave quiet space between clusters. Place distinct
scenic pieces with `at` and `surroundings:true`. Check the camera fits inside rooms.

In third person the avatar covers the middle of the lower frame. If a
nearby control should read immediately, aim past the control so it appears
beside a shoulder. For example, facing along a path with the interaction
on one side keeps it clear of the avatar. Keep deliberate discoveries hidden.
Keep decorative meshes clear of the reach and pointer path. For a small
required target that the avatar can cover, plan a nearby action button
alongside tapping. Route both through one action. Preserve hidden clues
and challenges that depend on aiming.

## Sound

Decide how the game sounds along with how it looks. What does the place sound
like when nobody acts? Which music fits each part of the session, such as
waiting, playing and the end, and where does silence say more? Give each action
in bindings.actions a sound of its own at the moment of contact, and a loss a
different one from a win. Take common sounds from the library, and where a sound
model is available make the ones that give this game its character. As many as
the game needs, none as filler.

Include `soundCues` in the game plan. Use `"silent"` for intentional silence.
Otherwise assign each cue to one client module and specify its clip, emitter,
trigger, volume, playback, stop or rearm condition and fallback. Walk the route
in both directions. Decide what happens on entry, while standing still, on exit
and on return. A moving source carries its own sound.

Use `sounds` for new recordings and match them to cues by name. For music pick
the genre, energy, tempo and instruments for that phase of play. Use the creator’s
brief to decide which characters should speak. A talking parrot can repeat
clues aloud while a shopkeeper with a price list can stay silent.
For spoken parts reuse returning speakers. Search the full public catalog with `find_voices`
for all new roles together before ordering their lines in `plan_game`.
Propose a custom voice only for a genuine gap in the cast or an explicit request
for a new identity. See game-sounds for casting. Keep names and voices consistent
across scenes and edits. Plan the same words as
subtitles, including a text-only version if speech is unavailable.

## People

For human characters (dancers, vendors, guards, a crowd, an audience) it
probably makes sense to use AvatarShape, also when each one has to look
different. Body shape, hair, hats, clothes, colors and a scale from 0.88 to
1.15 give each a silhouette of their own. Headphones or glasses can be worn as
wearables. Then they are not in `models`: put their looks in the modules'
contract and make their dances and gestures as emotes. Models probably make
sense for what an avatar cannot be, like creatures, robots and statues, or
when the creator asks for a body or style that wearables cannot give. Before
the plan read npcs/SKILL.md and game-feel/avatar-motion.md, "On an NPC".

## Handoff

Send ready art and script jobs together with common anchors and action IDs.
Use existing kit behaviors where they fit. Place local lights and ambient sound
while writers work. Check the assembled view and trace actions in edit mode.
