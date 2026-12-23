---
name: game-design
description: "Plan the player experience and hand one design to every writer."
---

# One design per game

Start from the creator's choices. For a new game or redesign, make these decisions
in plan_game. For edits keep unrelated decisions. For advice stop at the plan.

## Play

What can players do here that feels special? Put the first useful action within
reach on arrival or late join. Trace input → target → response → recovery in
bindings.actions. Show contact on the target immediately, then reconcile shared
results. Equip the starter tool visibly and restore it after reset.

## Progression

In playthrough try the easiest winning tactic. Where must the player read a
new cue and change technique? Give mastery a payoff. In session decide what
changes after success and how to retry. Keep deliberate free play or finite
endings. Share rewards, prices and victory rules across scripts and HUD.

## World

For travel, sketch the route in profile before sizing land. Vary elevation,
scale and how players cross between areas. Give each destination a distinct
silhouette and a playable approach with its own geometry job. Reuse parts
across landmarks. Trace shortcuts at 10 m/s with 11 m jumps and 30–40 m
glides (game-feel/movement.md). Fit land to the journey and horizon unless
the creator fixed it.

For a continuous race or ride use `course` for the width and world points [x,y,z,bankDegrees].
Use unevenly spaced bends, a dip and a crest when the terrain calls for them.
Lay out room to see a change of line and to recover after the finish. Share
the exact points with the road and motion writers. Sample by distance, including
for chase camera lookahead, traffic, progress and visible markers. A gravity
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

Picture the opening without HUD. In firstTenSeconds frame the action against
a recognizable, living setting. In place give camera distances and sightlines.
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
would grow or collect. Place distinct scenic pieces with `at` and
`surroundings:true`. Compose near edges, activity on the sides and a skyline
beyond the playable space. Check the camera fits inside rooms.

In third person the avatar covers the middle of the lower frame. If a
nearby control should read immediately, aim past the control so it appears
beside a shoulder. For example, facing along a path with the interaction
on one side keeps it clear of the avatar. Keep deliberate discoveries hidden.
Keep decorative meshes clear of the reach and pointer path. For a small
required target that the avatar can cover, plan a nearby action button
alongside tapping. Route both through one action. Preserve hidden clues
and challenges that depend on aiming.

## Avatar

Keep the player's Decentraland avatar and wearables throughout play. Bind
every physical verb, including implied ones. Use a matching prefab or catalog
motion or author avatarMotions on the player rig via game-feel/avatar-motion.md.
Set bindings.locomotion to onFoot for ordinary travel or remote for remote
devices. For rides and custom travel list the movement action IDs in
bindings.locomotion.actions and any equipment target in locomotion.gear.
Bake the base stance and each maneuver with playback:"movement". Share
contacts and +Z forward with the gear and controller writers. Follow the
actual player. Resolve avatarMotion.blockers at build.

## Handoff

Send ready art and script jobs together with common anchors and action IDs.
Use existing kit behaviors where they fit. Place local lights and ambient sound
while writers work. Check the assembled view and trace actions in edit mode.
