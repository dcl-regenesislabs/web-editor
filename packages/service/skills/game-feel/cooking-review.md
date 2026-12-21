# Cooking game interaction checks

The creator supplies the intent and style. The assistant owns these design decisions without requiring a long questionnaire.

## Opening and teamwork

Follow any specific camera, menu or difficulty the creator supplied. For an open co-op kitchen,
read `scene-ui/SKILL.md` before planning the HUD. Look up Camera Rig with Pickup Item, Work Station
and Game Flow. Import the chosen prefabs together and read their project guides. Default to a fixed
elevated view of the entire workspace, including the serving edge. Frame the art for that angle.
For a moving camera give players a way to track their partner's work and timers out of view.

Plan three local dishes that use at least two different sequences of stations. Start with a short
recipe that one cook can complete. Then change the work itself, for example a cold assembly and a
cooked dish that need different handoffs. A new filling alone leaves the same decisions.
Put the starting ingredient in interaction range or mark it clearly from spawn. Give brief bilingual
help when requested languages call for it, a next step during play and a shift summary with served,
missed, score and an attainable rating. Fit every active ticket on screen or cap the queue to fit.
Let players read instructions before their own timer starts. Preserve the clock for late arrivals.

## Shared parts

Choose original dishes, layout and setting for each request. For carrying, processing and handoffs,
look up Pickup Item and Work Station together before writing scripts. Use their guides. Reserve new
code for rules, progression, game-specific feedback and UI. Give every transformation a distinct
carryable look. Put permanent fixtures in the room model. Keep the interaction itself easy to recognize
from across the room. Coordinate itemHeight, the local surface and the tool's contact point.
For held and timed tool motion, bind workClip and the matching requiredClips entry in the first
model order. Check body and equipment motion separately.

## Design from the setting

For an open request choose a distinctive place and a local specialty first. Derive the equipment,
ingredients, room proportions, lighting and a later strategic change from that choice. Use the
creator's choices when supplied. Treat example names in API documentation as syntax only.

Trace one order through the room. Group related work under a shared worktop, with an exposed
edge at hand height. Frame the destination above the equipment. Leave enough space to pass
another cook. Check what is visible from spawn, from each working edge and on the return trip.

Give the first order a clear starting action. Later make the player decide whether to finish
an active task, start another order or hand work to a teammate. Surface readiness and risk in
the scene itself. Use compact order cards and one contextual next action per player.

## What each moment has to show

Use these states to brief the model writers and wire the matching inputs, effects and rewards.

| Moment | What the player gets |
| --- | --- |
| Arrival | The first target is visible; the player can discover the first action without a developer route. |
| Pickup | The ingredient moves into the hand, is recognizable at gameplay scale, and another cook sees it. |
| Place | The food rests on the modeled work surface, with no invisible station or collider mismatch. |
| Chop | Hold input advances work; the cook and knife visibly cut at the board with sound during work. Release and walk-away stop it. |
| Cook | Active, ready, warning and burnt states are distinguishable without reading debug state. |
| Serve | One matching live order yields one reward. Empty or repeated input yields no extra reward. |
| Reject | A wrong or expired order hands the dish back to the cook with a useful reason; the station stays free. |
| Restart | Clear work, carried items, effects and stale results; show the next valid objective. |

## First delivery LOOP CHECK

For a new scored order game set `orderService:true` in `plan_game`. Use the authoritative
`game.state.kitchen` with numeric `score` and `served`, live `orders` with stable unique `id` fields,
and `lastServedId` set to the removed ticket's id on a successful delivery. Share this contract
with script writers. Omit this check for edits or games without scored orders.

In the desktop gameplay picture call, start the shift if needed and wait for `kitchen.orders.0`
to exist. Check the actual shot before walking. For a fixed view, can you see the first ingredient,
the cook, the work surface and the serving edge together? Tighten excess scenery while keeping
the route clear of the HUD. At 657 px of desktop height, 18 canvas units render at about 11 px.
Try 30–40 units for the next action and dish names. Budget for the longest label and maximum queue in code.
Read `path:"kitchen"` to capture the baseline. With playtest steps, walk to the working
edges and use the actual controls to make and serve that dish. Wait for readiness and then for
`kitchen.served` to change. Read `path:"kitchen"` again. Confirm that the served ticket disappeared
and both counters rose. Do this even for a shared clock. Stop after the first reward.
If blocked, use the failed step and picture for one batch of corrections, rebuild and retry once.
Report precisely where play stopped if the delivery is still unverified.

Trace an actual recipe in the code through serving and rejection. Check who owns the item at
each step. A worker with empty hands may have just started a process or passed an item to a
teammate. Use occupied stations and open orders as well as held items when suggesting the next step.
Use the desktop gameplay picture to judge the food, work surfaces, route and HUD at gameplay
distance. Report which parts still need a human playthrough.

## Avoid repeating this failure

- Do not equate a textured box with a finished workstation. Judge construction, proportions, silhouette,
  scale, material tiling and moving parts from the player's distance before adding surface detail.
- Do not fix unreadable food by adding invisible subdivisions. Improve its silhouette, color separation,
  presentation and camera occupancy first; spend geometry where it changes what the player sees.
- Do not accept a timer and a completion sound as chopping. The work must be visible while it happens.
- Do not infer that an engine cannot animate because this scene has no authored clips. Read the export's
  clips, the Animator or transform animation, the trigger conditions and the stop conditions separately.
- Do not credit a renderer swap for simultaneous camera, lighting, HUD and controller changes. Keep an
  unchanged asset sample and compare one layer at a time before recommending an engine migration.
