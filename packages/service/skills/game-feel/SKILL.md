---
name: game-feel
description: "Make a game feel like its genre from the first build: the camera, the controls and their verbs, what the player holds, the immediate feedback on every action, the effects, the look of the HUD and the first minute of play. Use whenever you build a game or a game mechanic, and above all when the creator names a genre or a known game (\"a co-op cooking game\", \"a kart race\", \"a tower defense\") — the genre decides these things before any code. For the HUD's layout rules see scene-ui; for sounds see game-sounds; for particle payloads see particle-system."
---

# Game feel — what makes it play like the game they meant

For a new game or substantial redesign, decide the camera, controls, feedback and opening from the genre.
When the system calls for `plan_game`, record the design before writing scripts, with the camera in THE PLACE and controls in
THE LOOP. Without the tool, keep the brief in the working plan. For an existing game, read its scene and code
before choosing which assets, layout and systems to keep.

Place stand-ins at their real footprints. Trace a first trip and a later choice through them, including where
players approach, turn, pass an item or get in each other's way. Give each model writer the camera, its
asset's neighbors, and the shape that distinguishes its job at that distance. Develop the game while its assets build.
Read the loop and its payoff in the code. Judge the assembled scene in the turn's two pictures.

For new games in Scene Kit use [decisions](decisions.md) to decide what changes between the opening and the next meaningful choice.

## 1. Read the genre

Name the genre the request implies and what defines it. Answer each row before building:

| Decision | Ask yourself | Examples |
|---|---|---|
| **Camera** (F1) | What must be seen together, and what should a player discover as they move? | A board puzzle can frame the whole board. A driving camera looks through the next bend. A walker can discover a courtyard beyond an arch. |
| **Verbs** (F2) | Which actions express the player's role? | Steer, inspect, arrange, dodge, tune, trade. Keep frequent actions within reach on phone and desktop. |
| **Held things** (F3) | What can the player see in their hands from the gameplay camera? | A carried ingredient reads from overhead. A first-person tool stays in frame with room to see its target. |
| **Decisions and pace** (F4) | Why would a player choose one action or route over another? | A fast inside line has less steering room. A visitor can follow a distant song or explore a doorway; each reveals a different part of the place. |
| **Consequences** (F5) | What changes, and what can the player perceive in advance? | A platform flexes before it falls. In a quiet garden, opening a sluice carries water to the bed the player selected. |
| **First minute** (F6) | What makes someone want to take the first action? | A rival leaves the line, an unlit mural catches a reflection, a character responds as the player approaches. |
| **Players on each other** (F7) | When players want the same space, object, role or lead, what can one do to another? What stops a player winning by waiting, hiding or staying out of reach? | Two players reach for one prize: one can block, steal or knock the other back, and the other sees it coming. The leader grows easier to catch the longer they lead. Players who never contest the same thing (a time trial, co-op) need no such move: say why. |
| **Movement** (F8) | Which rules depend on where a player can be, and do run, double jump and glide break them? | A gap that separates two sides, a height limit on a touch, a place a player must not escape to: turn off the move that breaks it for as long as the rule applies, or change the layout. A course about jumping keeps every jump. |

Use original code wherever it fits better. Search `asset_request search_prefabs` when a reusable part
would simplify the mechanic. Read each chosen guide and wire its dependencies. The examples below are optional.

When replay is part of the game, name a decision the player can make differently on the next run.
Show what changed in the world and why it matters. A new approach can trade a safer path for
a higher reward, or make an earlier obstacle a useful tool. Keep the first run winnable. For
Task Point endings, use `finish` and `replayVerb` to let that player or team start again.
An action with `afterWin` can require a previous ending. Read the prefab guide for reset scope.

Choose the visual style from the request. For each core verb, specify valid input, immediate response,
visible motion during work, completion, interruption and rejection. Brief the model writer on the moving
parts, pivots, clip names and states those actions need. Match the presentation to the genre. A puzzle
needs readable clues, a platformer reliable landings and immediate retry, and a race clear speed cues and turns.

Let later play change what the player can do. A bridge they repair can open a return route. A second
instrument can change which harmonies they can arrange. In free play, preserve their choices when they
walk away and let them resume or try another arrangement. Use a deadline or a score when the requested
experience gives it a job. Trace travel, input and recovery time against any deadline in the rules.

For a puzzle with difficulty tiers, choose openings by what solving them takes. Seven shuffle moves can
cancel out and leave a one-move finish. On a small reversible board, work outward from the solved state
to pick positions at known distances. For larger puzzles, use authored starts with checked solutions.
Introduce a new rule or clue as the player progresses, and base any advertised move target on a solution.

For cooking, read [the interaction checks](cooking-review.md).

Choose the environment light with the visual style, before judging model materials. When the game
needs a fixed time or controlled day/night changes, read [the lighting review](lighting-review.md)
before the first build. A scene.json time alone did not control the tested mobile renderer; keep one
explicit owner for scene lighting. Inspect it from the gameplay camera in both runtimes.

Choose a question appropriate to the experience. In a race, can players trade safety for time?
For survival, can shelter from one threat expose you to another? Build the calm setting and visible
hazard. Allow time to react from the worst spawn. Offer immediate solo retry or a useful spectator view.
In management, can players prioritize or
batch work? In cooperation, who can take over an interrupted task? For discovery, which clue changes
a later choice? Give players a chance to learn before combining skills. Avoid mandatory economies.
Read only for unresolved design questions: `dcl-gdd/references/challenge-experiments.md`,
`dcl-gdd/references/social-design.md`, `dcl-gdd/references/core-loop-and-ftue.md`.
Use plan_game moments for explicit mechanics and effects. Keep the trigger and result together.
The relevant sections of `techniques.md` go directly to writers. Do not restate them in the contract.

## 2. Camera (F1)

- A game that travels through a world keeps the player's own camera. A single-screen game where the whole area matters gets a **fixed camera** that frames all of it, on a phone too (a phone
  is wider and shorter than a monitor, so frame for 1600x720). The "camera-rig" prefab supports a fixed view.
  For custom cameras check the pinned SDK and restore the player's camera on exit.
- Size the area around travel time, movement speed and the player's decision. Place a warning far enough
  before a fast turn for the driver to react; at walking pace, use sightlines and sound to invite a detour.
- Frame playable bounds and avatar height with the HUD present on desktop and phone. Check the actual
  runtime frame, including edge stations. The scene's pinned SDK determines the available camera settings.

## 3. Controls and verbs (F2)

- One verb per button, and the button says the verb: on a phone the touch button shows its action icon; on a
  desktop the hint shows the key and the verb. Never a bare "E" or "F" on a phone (mobile_check fails it).
- Native hoverText names what pressing does **now**: "Collect", "Place", "Operate", "Deliver".
  A thing you cannot use right now shows no prompt.
- Holding is a verb too: chopping, washing and repairing are hold-to-progress with a progress bar on the
  thing, not a single press. For standard recipes the "work-station" prefab exposes station events. For custom stations
  implement timing and cancellation on the server with immediate visual feedback on the client.
- Select spawned targets through the system that owns them: the game's own enemy registry, or the entity under the pointer. A module-local list kept by a captured script can stay empty while opponents show. Check that the real input changes the selected target or the authoritative score.
- Default to native pointer events with highlight and hover feedback for world objects. Avoid floating action labels.
- For custom game rules, build one unit and arrange copies with `also`. On the client use
  `createItemDisplay(unitEntity, parent, position, scale)` from `./runtime/carry` for a hand or slot.
  The copy uses the GLB at its original size times scale, without the placed transform, children or collision.
  Reuse it until the item changes, then call its `remove()`. Keep ordinary Pickup Item visuals under prefab control.
  For the right-hand anchor with the arm down, local +Y points along the fingers and +X toward the thigh.
  Check the model pivot, leave room beside the leg and confirm pickup and release in Play.
- Size the target for the player's camera before detailing its mesh. A thin lever or knob needs a usable
  pointer collider; visual geometry alone may be hard to click or tap. Read the SDK's player-distance and
  camera-distance options rather than assuming they mean the same thing.
- Players run 10 m/s, double jump and glide: read [movement](movement.md) before placing goals, bases or
  checkpoints, to decide the moves the rules allow (F8: InputModifier, AvatarLocomotionSettings), and for
  showing each player's team or role. The editor's own 3D view has no glide or double jump, so a rule that
  relies on them being off is checked in the code.
- When F7 has one player knock another back, use `./runtime/shove` (read its header) rather than writing
  one. Pick the move from the game: a steal, a block, a tag or a capture can be the answer, and so can none.

## 4. Held things (F3)

- For simple carrying consider the built-in "pickup-item" prefab. It handles
  the right-hand attachment (AAPT_RIGHT_HAND), input and shared holder state. A crate that keeps supplying copies uses
  supply "endless". If writing your own, handle concurrent claims, disconnects and late joins.
- For equipment the player starts with, show the default model as soon as the player can act. Apply
  the saved selection when it arrives. In first person, frame the local tool and its working end while
  keeping the target visible. In third person and for other players, show the equipped model on the avatar.
- One held thing at a time unless the genre says otherwise. Putting it down on a station shows it there, on
  the station, at the station's size.
- An item that changes (raw to chopped, clean to dirty) changes its model or its look at once, so the player
  sees the change without reading the HUD.

## 5. Feedback on every action

Respond locally to input while the server confirms it. Match the response to what the player touched.
A turning valve can hiss, release water downstream and fall quiet when closed. A nervous animal may
turn to watch footsteps, then settle as the player steps back. Tie sound, motion and any effects to those
states. Stop loops and emitters when the state ends. Pair an important audio cue with a visible change.
If an action is refused, preserve the player's work when the rules allow and make the reason clear.

Every hit, pickup, landing, death and reveal gets the full response at once: read [juice](juice.md) for
the checklist and the SDK calls. For a worker operating a tool (chopping, hammering, cooking), read
[work animation](work-animation.md).

## 6. The HUD of a game

The world is the game; the HUD frames it. The HUD's layout rules (L, C) are in scene-ui and mobile_check
measures them; this is the look:

- **The centre stays clear.** The HUD lives in the corners and along the top edge; together it covers well
  under a quarter of a phone screen.
- **Small cards, not panels.** An order is a card about 120 x 90 with the dish's icon, its ingredients as
  icons and a time bar; a score is one number with a label; a clock is one number. No paragraphs.
- **Icons over words** wherever an icon is clear (ingredients, actions, stars); words for names and results.
- **One look**: the UI Theme prefab's palette and the components in './runtime/uiComponents', with the same
  border, padding and font size everywhere.
- **Name people, not counts.** In a competitive game the HUD says who leads, who holds the flag or the bomb,
  who is out and who won, by name (`playerName` from './runtime/playerPositions'); "3 players left" alone
  leaves a player guessing. Teams and roles also show on the players themselves with
  `showPlayerMarker` from './runtime/playerMarkers', which phones draw, and the win is a moment:
  `celebrate(winners)` from './runtime/juice' (see [juice](juice.md)).
- Give the most relevant state priority. A timed match may emphasize its final seconds. An exploration
  scene may need only a contextual interaction or an optional journal.

Match items and destinations by shape in the darkest playable light. Use `modules.marks`
for one icon per pair. Give both face offsets. Share the icon across `surfaceMark` and HUD.
Use [] for no visible matches or an intentional shape clue. Avoid symbols in HUD text on phones.

## 7. The first minute (F6)

- Let the first camera frame show where to act. In an overhead kitchen, a pot with handles and a visible
  interior distinguishes the stove from the flat cutting surface and blade. Add a prompt where the action
  or its current availability needs explanation.
- For a task-driven opening, teach the simplest useful action first. Derive any HUD prompt and world cue
  from the same active objective. For self-directed play, show an inviting affordance at arrival and let
  the player choose whether to follow it or explore.
- Trace the opening action in code from the starting camera to the target and its response. For a
  spawned target, follow the first spawn trigger and delay, the registered prefab, the visible client
  instance, and the input that changes `game.state`. Check that field with waitFor after the action.
  Frame its arrival or give a cue that leads to it.
- For a spawnable actor, the root Transform belongs to each placement. Give the model and its Animator a
  visual child with the desired local scale and facing. Keep the root at unit scale when capturing it.
- Advance a guided task from the result of its action. After placing an item, its station and work state
  tell the player what to do next.
- For a newly joined player, explain whether the round is already live. A solo tutorial should not silently
  consume its first deadline behind a welcome screen. Preserve a shared multiplayer clock for late joiners.
- Validate an attempted delivery before consuming the dish or awarding points. A rejected action should
  preserve the player's work unless losing it is an explicit, signposted game rule: a rejected dish goes
  back to the hand that brought it, not onto the station, where it would block every later delivery.
- In a round-based game, show the result in the terms the player cared about and offer a quick restart.
  An open-ended experience can leave the world in the state the player created.

## 8. Before you reply

The system prompt's VALIDATE section is the whole of it: a clean build with its scene check, `mobile_check`,
two pictures taken and looked at once, on desktop and on the phone runtime, and the LOOP CHECK of a new
goal-based game with an independent run. Shared progress can survive Stop and Play. If the first goal would change a shared or persistent game, use a reversible interaction or trace the rule in code. Leave the opening for the creator. Disclose any unplayed action or retained test progress. Never reset another player’s progress. Follow each press or checkpoint walk immediately with waitFor on the same earned `game.state` field. Check one player’s milestone rather than a clock or the entire roster. Verify a change away from its starting value and back on restart. A zero that never changed cannot prove a reset. Nothing else is played: the other rules are read in the code.

- In the two pictures, look for what a player would run into first: every required station and the held
  item's place readable from the gameplay camera, no core control hidden or covered by the HUD, the play
  area inside the frame on the phone's wider and shorter screen, materials and silhouettes that read at
  that distance. Confirm the requested scene and expected HUD are present. A loading overlay, default ground
  or an avatar alone leaves phone visibility unverified. A passing `mobile_check` measures layout only.
- When the game opens under a window (one the creator asked for, or an existing game's), judge what shows
  around it, say in the reply that the pictures were taken under it, and do not press it away for them.
- Fix what the checks, the pictures and the LOOP CHECK show in one batch, the art included and with any errors
  `playtest start` answered, then build clean. Use techniques the target runtime supports; adding a Three.js
  post-processing pass to a model script cannot change DCL rendering.
- Read the action contract against the code: input acknowledged, visible active work, completed model,
  reward, rejected action and retry, interruption. Name in the reply the ones the code does not cover.
- For co-op, trace a shared objective from both players' perspectives. When one prepares and another finishes,
  follow the shared state into each player's guidance. Both should see the result and have a useful next move.
  If the game tracks individual contributions, make sure its credit reflects the work each role performs.
- Claim only what a check or a play showed, and give no self-awarded quality score. Trust a clean build and
  clean checks: don't ask the creator to test the game.
- When the creator asks for a test or reports a bug, play to reproduce it: `playtest` steps with waitFor on
  game.state for a stateful action; the reported motion for movement, since walking and jumping need not
  change game.state; a standalone input with `view:true` for motion while a key is held; action `touch` on
  the mobile preview for touch controls. Keyboard input and a phone-shaped desktop viewport say nothing
  about the phone's touch controls.

## Report

List the decisions F1–F8 of section 1 in one line each (the camera you chose, the verbs and their buttons, what
is held and how it shows, the pace, how failure shows coming, the first minute, how rivals act on each other,
the movement allowed), then what was built, what the machine checks said, what the two pictures showed and what
you fixed after them. A turn that played says what it exercised. The system prompt sets the reply's length and
its closing block.
