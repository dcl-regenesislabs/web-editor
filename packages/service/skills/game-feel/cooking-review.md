# Cooking game: a worked brief

Use this example for a cooking game; adapt the workflow to the requested genre. The creator supplies the
intent and style. The assistant owns these design decisions without requiring a long questionnaire.

## Shared parts

Choose original dishes, layout and setting for each request. For carrying, processing and handoffs,
look up Pickup Item and Work Station together before writing scripts. Use their guides. Reserve new
code for rules, progression, game-specific feedback and UI. Give every transformation a distinct
carryable look. Put permanent fixtures in the room model. Keep the interaction itself easy to recognize
from across the room. Coordinate itemHeight, the local surface and the tool's contact point.
For held and timed tool motion, bind workClip and the matching requiredClips entry in the first
model order. Check body and equipment motion separately.

## Example first request

Build a browser cooking game with a polished dockside kitchen. Use believable wood, enamel and steel,
with food and working tools that remain readable from the gameplay camera. Keep the room compact and
the whole cooking route visible on desktop and phone. The representative order is tomato soup: take a
tomato, place it, hold to chop, cook, pick up and serve. The menu also has salad, burgers and a
two-ingredient special. Preserve the requested multiplayer support.

A thick end-grain board and steel knife mark the prep area. A deep enamel pot with two loop handles shows
its contents from above. Stacked plates and a heat lamp frame the pass. Carry a worn blue enamel accent
between stations. Size the handles, blade and portions for the actual camera distance.

Group the tomato supply and board into a prep island with an exposed working edge. Across the aisle,
turn the burners and pass into a service counter facing prep. Give the pass enough height to be visible
over the board from spawn. A cook at prep can see the pot, and a teammate can collect the dish without
blocking the board. Trace both approaches using the station footprints and the avatar's clearance.

The first order teaches cooking. Later, while the tomato pot simmers, the cook chooses between chopping
for another order and collecting the soup before it burns. Steam, a rattling lid and the order timer
give time to decide. A second cook can take over the board or receive the dish at the pass.
During chopping the knife contacts the tomato and the cut pieces appear on the board. Releasing the
button or leaving pauses the work. A rejected delivery gives the dish back with a reason.

Use compact order cards with recognizable ingredients, one clear contextual action, and localized wording.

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

Trace one tomato order in the code from pickup through serving. Check the input and its effects, the
single reward for an accepted delivery, and who owns the dish after a rejection. For a co-op order, one
cook chops and passes the tomato while the other tends the pot and serves. While the pot simmers,
derive each cook's next suggestion from open tickets, their hands and free stations. Offer lettuce
prep to an empty-handed cook when a salad is ordered and the board is free. Serving soup clears
the shared ticket and shows both cooks the same team reward, awarded once. Advance the prep cook's
tutorial when they hand off the ingredient.
Use the turn's desktop and phone pictures to judge the food, work surfaces, route and HUD at gameplay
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
