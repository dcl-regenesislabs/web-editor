---
name: game-feel
description: "Make a game feel like its genre from the first build: the camera, the controls and their verbs, what the player holds, the immediate feedback on every action, the effects, the look of the HUD and the first minute of play. Use whenever you build a game or a game mechanic, and above all when the creator names a genre or a known game (\"a co-op cooking game\", \"a kart race\", \"a tower defense\") — the genre decides these things before any code. For the HUD's layout rules see scene-ui; for sounds see game-sounds; for particle payloads see particle-system."
---

# Game feel — what makes it play like the game they meant

A game that compiles, passes its checks and still plays badly fails on what this skill covers. Creators
rarely ask for these things by name: "a co-op cooking game" already says top-down camera, items carried in the
hands, chop by holding a button, orders as small cards. Decide them yourself, before the first script, and
write them in the plan or, when you build without one, at the top of the reply.

For a new game or a substantial redesign, complete one playable loop before expanding its content. When
improving an existing game, play that loop before choosing whether its assets, layout or systems are worth
keeping. A score from an earlier test does not establish how this version feels.

Use construction checkpoints: (1) one objective with readable functional props, player controls, camera,
feedback and a minimal HUD; (2) an observed success, rejection/retry and restart; (3) expanded content and
finished art, followed by those checks and full-game completion. A visual puzzle needs working clue faces in the first
checkpoint; it does not need every wall fitting. A platformer needs a reachable landing and recovery before
a skyline. Keep custom-model batches scoped to the next checkpoint because playtest waits for their builds.
This orders the work; it does not make temporary art acceptable as the final result.

In the web assistant, record this brief with `plan_game` before implementing a new game or substantial
redesign. Declare each check's required starting state and distinct success, rejection/retry or restart
outcome, plus a separate `completion` check for the whole requested game. A first pickup is not a
three-token course and finish; an endless game needs a representative complete round or cycle.
Use the matching `playtest` check name with `waitFor` for that starting state, input/click/walk, then
`waitFor` for the outcome. Walking establishes ground traversal; test jumping and action verbs with their inputs. A timer
tick or a previously earned score cannot prove the action. List only functional first-loop model targets
in `coreModels`, and in `setting` up to three targets that make the place (its ground, its edge, one tall or
overhead piece) so the first play is not on bare ground; other custom models wait for the three first-loop
checks and a desktop gameplay view.
Final review needs all four checks after the latest change that can alter play. A look-only change (a model
answered with `lookOnly:true` or reported as look only; `Material`, `MeshRenderer` or `TextShape` set or removed)
or a build with nothing new to compile keeps the passed checks and needs only new desktop and mobile views.
Changing only the plan clears behavioral/view
evidence but preserves a current build. Assistants without this tool keep the same
brief and evidence in their working plan.

A long round may need several bounded `steps` calls. Keep the same `check` on each call;
`inProgress` retains its observed baseline and input until the declared outcome passes. Do not change
a zero-progress baseline to the last delivery merely to fit one call. Status and views may intervene;
edits, builds, restarts, failures, platform changes, another check or unlabelled input discard partial evidence.

## 1. Read the genre

Name the genre the request implies and what defines it. Answer each row before building:

| Decision | Ask yourself | Examples |
|---|---|---|
| **Camera** (F1) | Must the player see the whole play area at once? | Co-op cooking, party games, puzzles, tower defense: fixed top-down or isometric. Racing, platformers, exploration: the default third person. |
| **Verbs** (F2) | What does the player do, in one word each? | Pick up, drop, chop, cook, serve, throw, jump, shoot. At most three on buttons. |
| **Held things** (F3) | Does the player carry something? | An ingredient, a ball, a key, a box: it is in the hands and every player sees it. |
| **Pace** (F4) | Rounds, a clock, waves, endless? | Co-op cooking: 2–3 minute shifts with stars. |
| **Failure** (F5) | What goes wrong, and how does the player see it coming? | Burning food smokes before it burns; an order's bar turns red before it expires. |
| **First minute** (F6) | How does a new player learn the loop? | The first order is the easiest, and the next step is pointed at in the world. |

Then search the library for the pieces before writing systems: asset_request search_prefabs for "carry",
"pickup", "station", "camera", "timer", "round", "leaderboard". A placed prefab with its guide beats code you
write in the turn; read its ai.md before wiring it.

Add the intended visual style and a compact action contract to these decisions. Choose a coherent look
from the request; realism is a style choice, not a reason to reduce legibility. For each core verb, specify
the valid input, immediate response, visible motion while active, completed state, and interruption or
rejection. A timed action needs feedback throughout its duration, not just a completion sound. Use this
contract when commissioning models: identify moving parts, their pivots, clip names and state variants.
Do not turn the genre examples into a fixed recipe for every game. A puzzle needs readable clues and
causal feedback; a platformer needs reliable landings and immediate retry; a race needs speed cues and
legible turns. Match the camera, pacing, character motion and presentation to the request. Start with the
player's experience, then choose the kit pieces that support it. A prefab's default appearance or timer
is not the art direction or game design.

For cooking, read [the worked acceptance brief](cooking-review.md).

Choose the environment light with the visual style, before judging model materials. When the game
needs a fixed time or controlled day/night changes, read [the lighting review](lighting-review.md)
before the first build. A scene.json time alone did not control the tested mobile renderer; keep one
explicit owner for scene lighting and inspect the result in both runtimes.

## 2. Camera (F1)

- A game where the whole area matters gets a **fixed camera** that frames all of it, on a phone too (a phone
  is wider and shorter than a monitor, so frame for 1600x720). That is the built-in "camera-rig" prefab:
  placePrefab it at the play area's centre with its scale set to the area's size, then read
  custom/camera_rig/ai.md. Never write VirtualCamera or MainCamera code yourself.
- Keep the play area compact enough to fit one frame: a co-op kitchen is about 12 x 8 m, not a parcel
  of scattered stations.
- Look at it from the camera's point of view before you finish: view from the rig's position, and on mobile.
- Frame the playable bounds and avatar height, leaving space for the actual HUD. Test the narrowest target
  aspect and every edge station; an editor overview or studio thumbnail is not the player's camera.
  Inspect the effective camera in each runtime. A property in a newer SDK reference may be absent from the
  scene's pinned SDK. Do not assume the runtime applied a requested lens or projection.

## 3. Controls and verbs (F2)

- One verb per button, and the button says the verb: on a phone the touch button shows its action icon; on a
  desktop the hint shows the key and the verb. Never a bare "E" or "F" on a phone (mobile_check fails it).
- The prompt over a thing names what pressing does **now**: "Pick up tomato", "Put on board", "Chop", "Serve".
  A thing you cannot use right now shows no prompt.
- Holding is a verb too: chopping, washing and repairing are hold-to-progress with a progress bar on the
  thing, not a single press. Anywhere a carried item is put down or worked on (a counter, a board, a sink, a
  stove, a serving window) is the built-in "work-station" prefab: its recipes go in its turns param and a
  delivery is scored from its station events; read custom/work_station/ai.md. Never write your own progress
  timer for it.
- Tap targets on the world (IA_POINTER on an object) work on both platforms; prefer them for anything rare.
- Test the target from the player's camera before detailing its mesh. A thin lever or knob needs a usable
  pointer collider; visual geometry alone may be hard to click or tap. Check the SDK's player-distance and
  camera-distance options rather than assuming they mean the same thing.

## 4. Held things (F3)

- What the player holds is **in the hand**: AvatarAttach to the right hand (AAPT_RIGHT_HAND) with an offset
  that reads as held, not floating at the avatar's position. Every other player sees it too, so who holds
  what is shared state. That is the built-in "pickup-item" prefab, one per item (supply "endless" for a crate
  that hands out copies); read custom/pickup_item/ai.md. Never write AvatarAttach, a who-holds-what map, an
  E-key handler or your own "[E] Pick up" label for it.
- One held thing at a time unless the genre says otherwise. Putting it down on a station shows it there, on
  the station, at the station's size.
- An item that changes (raw to chopped, clean to dirty) changes its model or its look at once, so the player
  sees the change without reading the HUD.

## 5. Feedback on every action

Every action answers on the frame it happens, on the player's own client, before the server confirms:

1. **Show it now**: the item moves to the hand, the progress bar starts, the number ticks. The server's
   answer then confirms it, or rolls it back with a reason the player sees ("Too far", "Nobody ordered that").
   Never leave a press with nothing to see while the request is in flight.
2. **Sound** on the same frame (game-sounds).
3. **Motion**: a scale pop on what changed (Tween scale 1 to 1.2 to 1 in 150 ms), a small hop when something
   lands, a shake when something fails.
4. **An effect where it matters**: steam while cooking, smoke before burning, sparks on a hit, confetti on a
   win. Payloads are in particle-system's references/particle-presets.md; keep maxParticles small (the scene's
   total is about 1000) and stop emitters you no longer need.
5. **Floating text** for gains and losses: "+20" rising from the serving window over half a second.

A failed action is feedback too: the error sound, a short shake, and the reason in a toast. A press that the
server refuses and that the player cannot see is the worst bug a game can have.

For sustained manual work, coordinate the worker's body, tool and contact with the target: hands operate
the knife at the board, or the hammer meets the workpiece. An idle worker beside a moving tool is an
unfinished action. Automatic processes instead animate their mechanism or material, such as a cooker
simmering without a nearby worker. Read animations-tweens for prop motion and the avatar-animation guide
for a player pose. A progress bar or successful state change does not establish either kind of motion.
Choose and test a compatible pose during the first loop. If the available clips cannot perform the action,
report the missing motion as a prototype limitation; do not silently replace it with a floating tool.
For avatar work, first search `asset_request` with `action: "search_animations"` and the action or pose,
then `import_animation` with an exact returned ref. It supplies a local `_emote.glb` for
`triggerSceneEmote`; declare the returned permission and build before playback. These are existing Creator
Hub clips, not generated rigs. Inspect what the clip actually does: an emote called "hammer" can be a dance,
and a working pose may put the hands above or below this game's countertop. Match facing, distance, hand
height and tool motion to the action; a clip name or successful API call is insufficient.
For Work Station props, `stationActivity(name)` from './runtime/carry' reports whether work is active,
its input/output kinds, worker and progress. It distinguishes paused hold work from timed work. Map this
state to named model clips or supported effects; inspect the returned build clips before wiring Animator.
Start and stop effects from the existing gameplay state; do not add a second authority or work timer.
Cancellation, moving away, losing authority and restarting must stop the animation and looping audio.
Avatar playback belongs to the local worker: compare the active station's worker with the local player,
and change playback only when that state changes. Do not animate every player's avatar because one station
is busy. Serialize asynchronous starts/stops so a delayed stop cannot cancel newly resumed work. Inspect
release, walking interruption and rapid resume with real controls in both runtimes; upper-body masking
needs a movement check, not just a stationary pose. Keep gameplay progress independent of emote completion.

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
- **Status that matters most is biggest**: the clock in the last 10 seconds, an order about to expire.
- Instructions do not live in the HUD: a 2–3 line card at the start (section 7) and prompts in the world.

## 7. The first minute (F6)

- The scene makes sense the moment a player arrives: they see the area, the stations are labelled in the
  world (a short sign over each), and the round waits for them or is already running at an easy pace.
- One short card explains the loop in at most three lines with the action icons ("Take, chop, plate, serve"),
  closes with one press and never shows again for that player.
- The first order or goal is the simplest one. Point at the next step in the world (a bobbing arrow over the
  station) until the player has done it once.
- Check that every tutorial target exists, is visibly modeled, and is usable. Advance the guide using the
  item's actual station and work state as well as the player's hands; empty hands after placing an item
  must not send the player back to the supply crate.
- For a newly joined player, explain whether the round is already live. A solo tutorial should not silently
  consume its first deadline behind a welcome screen. Preserve a shared multiplayer clock for late joiners.
- Validate an attempted delivery before consuming the dish or awarding points. A rejected action should
  preserve the player's work unless losing it is an explicit, signposted game rule.
- The end of a round says how it went (stars, served, missed), names the best score, and offers to play again
  with one press.

## 8. Before you say it plays

- Play the core loop once with playtest (on mobile when the game is for phones too) and compare game.state
  before and after each stateful action. For movement, check the observed trajectory and landing instead;
  walking and jumping need not change game.state.
- Name what you checked and how, and what you did not ("I picked up and chopped a tomato; I did not try two
  players at once"). Never say a mechanic works because the code that should make it work compiled.
- Check the action contract against the running scene: input acknowledged, visible active work, completed
  model, reward, rejected action and retry. Observe interruption as well as completion. Capture motion at
  more than one point while the same action is active; a single still does not prove animation.
  For desktop holds, use standalone `playtest` input with `view:true`: it captures early and later work
  plus release without extending the key hold. Check `duringInput` and the visible work state;
  a key may remain held after the action finishes. A steps call only captures its final view.
- Inspect the same gameplay camera with the HUD visible on both target runtimes. Every required station
  and the held item must be readable; no core control may be hidden or covered. Test the first press and a
  sustained action with real input. `mobile_check` passing is layout evidence, not a judgment of fun or art.
- Do the art pass before the final checks, not after them: use model-building/art-direction.md's
  assembled-game review (gameplay, close-up and oblique views), repair the most visible defects and compare
  again. The review the service sends once the evidence is complete only reports: name what still looks
  wrong in your reply and edit, build or play nothing more in that turn. Use techniques the target
  runtime supports; adding a Three.js post-processing pass to a model script cannot change DCL rendering.
- Movement games can use playtest input with W/A/S/D, Space, Shift and numbered actions in bounded holds.
  Use the reported camera.forward/right to choose direction and motion.delta/minY/maxY to inspect the
  response. A zero delta can be blocked input; a height change can be a jump, fall or knockback. Check the
  landing and intended game state, not just that a key was dispatched. A changes assertion immediately after input or click compares with the state before that press,
  including an immediate response. Do not repeat a scored action just to satisfy an assertion.
  Keyboard input and a
  phone-shaped desktop viewport do not verify the mobile runtime's touch controls. Inspect `view` with
  target `mobile`, then use `playtest` action `touch` with one or two `touches` at normalized x/y positions
  from that image. `moveTo` drags a contact before holding it, useful for the joystick or camera. Holds
  last at most 5000 ms. With `view:true`, holds of at least 500 ms attempt three staggered captures
  during the hold, including early work, and one after release. A held button can outlast the action;
  check that the work is still active in each frame. Only frames marked `duringTouch:true` were obtained during the hold; compare
  the visible action and interruption rather than treating dispatch as success. This action uses the
  actual mobile runtime, separately from desktop steps and game.state assertions. Reinspect after a
  timeout before repeating a scored action. It does not replace physical-phone validation.
- Only expand recipes, or scenery beyond the plan's `setting`, after this loop works and reads clearly. Report technical success,
  observed presentation and remaining subjective review separately. If core evidence is unavailable, the
  deliverable is a prototype, not a finished game. Do not replace evidence with a self-awarded quality score.

## Report

List the decisions F1–F6 of section 1 in one line each (the camera you chose, the verbs and their buttons, what
is held and how it shows, the pace, how failure shows coming, the first minute), then what you verified and
how, and what the creator should try first. The system prompt sets the reply's length and its closing block.
