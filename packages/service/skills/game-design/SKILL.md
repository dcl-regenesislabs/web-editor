---
name: game-design
description: "Own the player experience, world, action bindings, progression and shared art direction for a game."
---

# Design the experience once

Use this guide for new games and substantial redesigns. The creator's choices come first.
Read the current project, relevant kit guides and available animations before committing
to dependencies. Put each fact in plan_game once. Summarize the opening and the most
important choice in ordinary language. For a planning request stop there. For a build
continue automatically. For a small edit keep the other decisions and work intact.

## Promise

In game and firstTenSeconds, name the role, goal, camera and supported players. Describe
the opening from the player's eyes. What moves, what can they do immediately, what
replies? Make the first useful action possible on arrival and on a late join. Separate
inferred choices in assumptions. Give the setting a mechanic only this place suggests.

## World

Invent the world from the player's fantasy before looking at how much land is
available. In place, describe the moment that makes this setting worth entering.
Push past the first workable idea. What can the player see, reach or change here
that would be impossible in a generic arena? Build the world around that moment.

Sketch the experience from the player's eyes. Keep the first useful action close.
Frame the view with foreground detail, movement and a skyline that continues
beyond the action. Give the player something striking to discover later. Let
terrain, architecture, light, sound and weather reveal how the world works.

Where travel matters, use areas to place meaningful destinations. Decide what
makes each approach interesting and how an experienced player might cut across
it. Estimate a direct run at 10 m/s and account for double jumps and gliding.
If a shortcut collapses the experience, spread the action farther, change the
terrain or put a consequential decision along the way. Keep frequent actions
convenient. Extra distance needs a reason to cross it.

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
celebration cannot represent work. Prefer a matching kit action or verified clip. If a
motion is unavailable, animate the working part and identify the gap. A hazard needs a
reachable trigger, a readable warning, counterplay and a consequence.

## Progression

In session and content decide what changes after the first success. Give a returning
player a different decision, a place changed by their actions or a deeper technique.
A rescue might open a route that competes with saving supplies. In co-op make one
player's work change another's options. In a race declare the authority, tie handling,
recovery and reset. Check both saving and spending against the win condition. Use
one set of prices and rewards for rules and HUD. Preserve a quiet or finite experience
when it fits. Discovery needs no invented clock, shop or score.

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
