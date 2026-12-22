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
the creator fixed it. Face spawn toward the action.

## Art

Picture the opening without HUD. In firstTenSeconds frame the action against
a recognizable, living setting. In place give camera distances and sightlines.
In look share proportions, exact colors, material finishes, light and a motif.
Give the surrounding world its own models with surroundings:true. Compose
near edges, activity on the sides and a skyline beyond the playable space.
Split dense scenery into reusable sections. Keep sightlines and contact clear.

## Avatar

Keep the player's avatar and wearables unless asked otherwise. Bind every
physical verb, including implied ones. Prefer an exact prefab or catalog
motion. Otherwise read game-feel/avatar-motion.md and author avatarMotions
on the player rig. For riding share stance, foot contacts and +Z forward
with equipment and controller writers. Resolve avatarMotion.blockers at build.

## Handoff

Send ready art and script jobs together with common anchors and action IDs.
Use existing kit behaviors where they fit. Build terrain, lighting and sound
while writers work. Check the assembled view and trace actions in edit mode.
