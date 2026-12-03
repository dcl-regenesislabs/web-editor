# Cooking game: a worked brief

Use this example for a cooking game; adapt the workflow to the requested genre. The creator supplies the
intent and style. The assistant owns these design decisions without requiring a long questionnaire.

## Example first request

Build a browser cooking game with a polished dockside kitchen. Use believable wood, enamel and steel,
with food and working tools that remain readable from the gameplay camera. Keep the room compact and
the whole cooking route visible on desktop and phone. The representative order is tomato soup: take a
tomato, place it, hold to chop, cook, pick up and serve. The menu also has salad, burgers and a
two-ingredient special. Preserve the requested multiplayer support.

The knife and cook should visibly work during chopping, with repeated cutting sounds and progress at
the board. Cooking should simmer, become visibly ready, warn before burning and become visibly burnt.
Pickups should read as held; valid deliveries should have a visible and audible reward. Releasing the
button or walking away stops chopping. A rejected delivery explains why and goes back to the cook's hands.

Use compact orders with dish and ingredient icons, one clear contextual action, and localized wording.
Teach the first successful order before adding pressure.

## What each moment has to show

Build these into the first pass: they are what the code and the models are written to, not checks to play.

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

Lay out the camera and HUD for these moments, including the farthest station and a full order queue: the
turn's two pictures show the frame at the start of a round, not the moments themselves. A desktop window at
phone dimensions says nothing about touch input. Name the multiplayer, physical-device and avatar-animation
behavior that was not played in the reply.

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
