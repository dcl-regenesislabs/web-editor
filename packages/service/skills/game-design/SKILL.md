---
name: game-design
description: "Own the player experience, world, action bindings, progression and shared art direction for a game."
---

# Design the experience once

Use this guide for new games and substantial redesigns. The creator's choices come first.
For a new game, start with original level design. Imagine the scene at the scale
of a finished game with room to explore. Discard the obvious prototype. What
spectacular thing does the player get to DO here? Make the environment itself
part of that action. Describe this signature moment in game before naming it.

A fresh project's starting parcels are temporary. Treat them as blank canvas.
When the player travels to win, design a full journey in areas first.
Think in hundreds of metres at avatar speed. Make each objective the payoff
of a distinct location with its own landmark, approach and playable sequence.
The player should have to describe what to do differently at each landmark
to teach a friend how to get there. If you could describe the whole course
as one straight road with some sideways offsets, rethink its shape in 3D.
What do you travel through, around, up or under? Where do routes split
and rejoin? Use the player's movement abilities to make these places
possible. Keep an intimate setting when play calls for it.

Check the current project, kit guides and animations before committing to
dependencies. Summarize the opening and the most important choice. For planning
stop there. For a build continue automatically. For a small edit keep the other
decisions and work intact.

## Promise

In game and firstTenSeconds, name the role, goal, camera and supported players. Describe
the opening from the player's eyes. What moves, what can they do immediately, what
replies? Make the first useful action possible on arrival and on a late join. Separate
inferred choices in assumptions. Give the setting a mechanic only this place suggests.

## What makes it worth learning

Design the most satisfying moment first. Work backwards to a safe way to learn
it, then change the situation so the player must read the world and adapt.
An easy retry means a quick return to the decision. Keep the challenge intact.
Use requested counts for the stated objective only. A collectible can reward
a whole stretch of play. Give each goal a different problem to solve.

Before ordering work, imagine a skilled player using every available ability
from the start, including advanced moves. In playthrough.shortcut estimate the
fastest solution and explain where repeating that tactic fails. Give the
visible cue and new technique in playthrough.change. In playthrough.mastery
describe the payoff when the player combines what they learned. Reference
the binding that implements the change in playthrough.action. More speed,
a higher count or another copy of the same obstacle leaves the tactic intact.
Redesign it before dispatch.
Keep intentional ease or free play. In a quiet experience, show what a curious
player discovers by changing their approach.

For movement games, trace the fastest line through the required objectives
before choosing coordinates. A default running jump can cover about 11 m.
Double jump and glide can carry a player 30–40 m and farther downhill. Compare
takeoff and landing edges, hazard sweep and height, pickup volume and finish
conditions together. Can the same jump skip the danger and still score?
Reward control with a deliberate landing, timing or a change of direction.
Give movement games a signature traversal mechanic native to the setting.
A row or loop of equal surfaces with moving blockers is still a prototype.
Design a ride, transformation or momentum change the player can master.
Vary landing widths, elevation, direction and timing in response to it. Give
the safest line and the daring line different advantages. Keep rewarding
movement abilities and give shortcuts a skill cost.
Use game-feel/movement.md for tuning.

## Player body

Keep the player's Decentraland avatar and wearables visible. Only replace the
player when the creator asks to control a separate character. Build equipment
on its own. Never hide the avatar to fake a pose with a model or an NPC.

For each physical action plan how the player's body moves, where it contacts
equipment and how it returns to normal. Use native motion for ordinary travel.
For a signature stance or action without an exact match, create custom avatar
clips even when the creator only names the game. For riding and balance sports
design a planted stance, weight shifts, takeoff and recovery as the rules require.
Use AvatarMovement on engine.PlayerEntity for motion while travelling.
For gear fixed underfoot share one stance across model and controller jobs.
Specify +Z forward, the support height and both foot positions in metres.
Keep the same plant contacts through turns and jumps. Use ./runtime/ride
for heading and mounting. The gear inherits the player's full motion.

Read game-feel/avatar-motion.md **before plan_game** for custom poses. With
Scene Kit include avatarMotions in the plan alongside the game jobs. Bind each
pose script to an action ID. Use playback movement for custom locomotion. Use emote
for stationary actions or an upper-body gesture over normal walking.
Writers receive the exported paths automatically. Keep bindings.actions[].clip
for the target object's own animation. If plan_game lacks
avatarMotions, generate clips after planning and pass their returned paths
to the controller. Check avatarMotion.issues at build.

## World

Sketch the experience from the player's eyes. Keep the first useful action close.
Frame the view with foreground detail, movement and a skyline that continues
beyond the action. Give the player something striking to discover later. Let
terrain, architecture, light, sound and weather reveal how the world works.

Where travel matters, use areas to place meaningful destinations. Decide what
makes each approach interesting and how an experienced player might cut across
it. Estimate a direct run at 10 m/s and account for double jumps and gliding.
If a shortcut collapses the experience, spread the action farther, change the
terrain or put a consequential decision along the way. Keep frequent actions
convenient. Extra distance needs a reason to cross it. When the brief leaves
scope open, aim for a complete adventure that takes minutes to learn and
rewards mastery on return. If a practiced player can finish in seconds,
expand the playable journey with distinct encounters, reveals and choices.
Design the whole route before counting art jobs. For traversal, sketch the
side view first. Take away the hazards and pickups. Is the shape of the
ground itself still fun to navigate? If it's a flat row of copies, redesign
the playable geometry before adding obstacles. Plan rises, descents, banks
and crossings with different silhouettes. Give each landmark a model brief.
One procedural model can build a varied stretch from a list of centre,
elevation and size tuples shared with gameplay. Use also for identical props.

Choose footprint last. Allow room for the action at full speed, the camera,
the horizon and future exploration. Expand beyond starter parcels whenever
the experience benefits. Preserve land the creator fixed with footprint.fit
set to false. Set spawn on the finished ground facing the opening action.

## Actions

Use loop and feedback for intent. In bindings name the actual targets and equipment
and trace input through the responsible system to a visible change. Include rejection,
interruption and recovery. Use native pointer hover and outlines for aimed interactions.
Equip the first tool visibly at spawn, restore it after reset and replace it on upgrade.
For physical work sync a fitting body motion, prop contact, sound and result. A dance or
celebration cannot represent work. A hazard needs a
reachable trigger, a readable warning, counterplay and a consequence.

## Progression

In session and content decide what changes after the first success. Give a returning
player a different decision, a place changed by their actions or a deeper technique.
A rescue might open a route that competes with saving supplies. In co-op make one
player's work change another's options. In a race declare the authority, tie handling,
recovery and reset. Check both saving and spending against the win condition. Use
one set of prices and rewards for rules and HUD. Preserve a quiet or finite experience
when it fits. Discovery needs no invented clock, shop or score.

For a server-timed run, confirm the player and start state before releasing
controls at the start line. Allow for delayed or batched position samples.
Trace a late first sample and a retry. If timing fails, preserve steering and
offer a clear restart. Keep unverified runs off the leaderboard.

## Art

In look and screen define a shared scale, palette, materials, lighting and silhouette
language. Decide what the camera can read before adding HUD. Give key attractions
distinct moving parts and states. Repeat materials and construction details across
related props. Keep approach lanes, hands and contact points visible.

## Handoff

For a new build, send the design and independent jobs together in plan_game when
the tool offers them. Start gameplay, effects and HUD from one short typed
interface with stable names. Position art relative to named areas where useful.
Set footprint.fit to true to fit land before jobs start. Use defer.models or
defer.modules for a missing job and explain why. Build terrain while writers work.
Wait only to attach or build. Reuse shipped parts before writing custom logic.

- Prefer kit behaviors when their ownership, reset and feedback match the design.
- For a round-local resource economy use via `runtime:pure/roundTrade`. The server
  owns stock, checks range and commits gather, sell and buyLevel results. Reset
  with freshTrade. A balance race supplies this API automatically.
- For player pushes use via `runtime:shove`. Assign startShove once, input to the
  client and consequences to the server. For equipment use the carry module's
  setKindLook and equipItemDisplay. Share a tool across actions and remove it
  when replaced. Ask for other runtime sources only on the files that need them.
