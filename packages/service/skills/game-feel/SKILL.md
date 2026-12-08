---
name: game-feel
description: "Make a game feel like its genre from the first build: the camera, the controls and their verbs, what the player holds, the immediate feedback on every action, the effects, the look of the HUD and the first minute of play. Use whenever you build a game or a game mechanic, and above all when the creator names a genre or a known game (\"a co-op cooking game\", \"a kart race\", \"a tower defense\") — the genre decides these things before any code. For the HUD's layout rules see scene-ui; for sounds see game-sounds; for particle payloads see particle-system."
---

# Game feel — what makes it play like the game they meant

A game that compiles, passes its checks and still plays badly fails on what this skill covers. Creators
rarely ask for these things by name: "a co-op cooking game" already says top-down camera, items carried in the
hands, chop by holding a button, orders as small cards. Decide them yourself, before the first script, and
write them in the plan or, when you build without one, at the top of the reply.

For a new game or a substantial redesign, decide these things first and build the whole requested game on
them. When improving an existing game, read its code and scene before choosing whether its assets, layout or
systems are worth keeping. A score from an earlier version does not establish how this one feels.

In the web assistant, record the design with `plan_game` before implementing a new game or substantial
redesign: nine headings, each to the bar the tool states, with the camera in THE PLACE and the controls in
THE LOOP, and every name and number decided. It declares no checks and lists no models. Assistants without
this tool keep the same brief in their working plan.

Order the work so nothing waits: place every piece as a named stand-in, order every custom model the game
needs at once and before its code, write the whole game while they build, then build clean and validate
once, as the system prompt's VALIDATE, DON'T PLAY says: machine checks and two pictures, no play. A visual
puzzle needs working clue faces and a platformer a reachable landing and recovery: that is design, built in
the first pass, not a checkpoint to prove. Temporary art is not acceptable as the final result.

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

**The place.** A game opens in a place, not a bare parcel: on its first build, before its props, placePrefab
one landscape at the scene's centre, y 0 (x 16, z 16 in 2×2; else scale by width/32) and build in its flat
middle 20 m. By setting: `landscape-snow` winter; `landscape-desert` desert, western; `landscape-beach` beach,
pirates; `landscape-autumn` autumn; `landscape-spooky` horror, zombies; `landscape-volcano` lava, dragons;
`landscape-canyon` climbing, mining; `landscape-alien` space; `landscape-city` city; else `landscape-meadow`.
One per scene, kept on edits; none indoors or on the creator's own ground.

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

For cooking, read [the worked brief](cooking-review.md).

Choose the environment light with the visual style, before judging model materials. When the game
needs a fixed time or controlled day/night changes, read [the lighting review](lighting-review.md)
before the first build. A scene.json time alone did not control the tested mobile renderer; keep one
explicit owner for scene lighting; the turn's two pictures show it in both runtimes.

## 2. Camera (F1)

- A game where the whole area matters gets a **fixed camera** that frames all of it, on a phone too (a phone
  is wider and shorter than a monitor, so frame for 1600x720). That is the built-in "camera-rig" prefab:
  placePrefab it at the play area's centre with its scale set to the area's size, then read
  custom/camera_rig/ai.md. Never write VirtualCamera or MainCamera code yourself.
- Keep the play area compact enough to fit one frame: a co-op kitchen of 2.4 m stations is about 16 x 12 m,
  not a parcel of scattered stations.
- The turn's two pictures are taken from this camera, on desktop and on the phone: judge the framing there.
- Frame the playable bounds and avatar height, leaving space for the actual HUD, at the narrowest target
  aspect and with every edge station in frame; an editor overview or studio thumbnail is not the player's
  camera. A property in a newer SDK reference may be absent from the scene's pinned SDK. Do not assume the
  runtime applied a requested lens or projection: the two pictures show what it did.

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
- Size the target for the player's camera before detailing its mesh. A thin lever or knob needs a usable
  pointer collider; visual geometry alone may be hard to click or tap. Read the SDK's player-distance and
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
Choose a compatible pose with the game's first build. If the available clips cannot perform the action,
report the missing motion as a limitation; do not silently replace it with a floating tool.
For avatar work, first search `asset_request` with `action: "search_animations"` and the action or pose,
then `import_animation` with an exact returned ref. It supplies a local `_emote.glb` for
`triggerSceneEmote`; declare the returned permission and build. These are existing Creator
Hub clips, not generated rigs. A name does not say what a clip does: an emote called "hammer" can be a dance,
and a working pose may put the hands above or below this game's countertop. Choose by the search result's
description, match facing, distance, hand height and tool motion to the action, and say in the reply that
the pose was not seen in play.
For Work Station props, `stationActivity(name)` from './runtime/carry' reports whether work is active,
its input/output kinds, worker and progress. It distinguishes paused hold work from timed work. Map this
state to named model clips or supported effects; inspect the returned build clips before wiring Animator.
Start and stop effects from the existing gameplay state; do not add a second authority or work timer.
Cancellation, moving away, losing authority and restarting must stop the animation and looping audio.
Avatar playback belongs to the local worker: compare the active station's worker with the local player,
and change playback only when that state changes. Do not animate every player's avatar because one station
is busy. Serialize asynchronous starts/stops so a delayed stop cannot cancel newly resumed work. Release,
walking interruption and rapid resume are the cases to write for; upper-body masking matters while moving,
not just in a stationary pose. Keep gameplay progress independent of emote completion.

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
- Instructions do not live in the HUD: one line at the start (section 7) and prompts in the world.

## 7. The first minute (F6)

- The scene makes sense the moment a player arrives: they see the area, the stations are labelled in the
  world (the painted sign with its icon on each), and the round waits for them or is already running at
  an easy pace.
- No rules window: the first goal slides in and one line says what to do ("Grab a tomato"); the action
  icons on the buttons and the prompts in the world teach the rest.
- The first order or goal is the simplest one. Point at the next step in the world (a bobbing arrow over the
  station) until the player has done it once.
- Every tutorial target exists, is visibly modeled, and is usable. Advance the guide using the
  item's actual station and work state as well as the player's hands; empty hands after placing an item
  must not send the player back to the supply crate.
- For a newly joined player, explain whether the round is already live. A solo tutorial should not silently
  consume its first deadline behind a welcome screen. Preserve a shared multiplayer clock for late joiners.
- Validate an attempted delivery before consuming the dish or awarding points. A rejected action should
  preserve the player's work unless losing it is an explicit, signposted game rule: a rejected dish goes
  back to the hand that brought it, not onto the station, where it would block every later delivery.
- The end of a round says how it went (stars, served, missed), names the best score, and offers to play again
  with one press.

## 8. Before you reply

The system prompt's VALIDATE, DON'T PLAY is the whole of it: a clean build with its scene check, `mobile_check`,
and two pictures taken and looked at once, on desktop and on the phone runtime. A turn that builds a game
sends it no input: its rules are read in the code, not played.

- In the two pictures, look for what a player would run into first: every required station and the held
  item's place readable from the gameplay camera, no core control hidden or covered by the HUD, the play
  area inside the frame on the phone's wider and shorter screen, materials and silhouettes that read at
  that distance. `mobile_check` passing is layout evidence, not a judgment of fun or art.
- When the game opens under a window (one the creator asked for, or an existing game's), judge what shows
  around it, say in the reply that the pictures were taken under it, and do not press it away.
- Fix what the checks and the pictures show in one batch, the art included and with any errors
  `playtest start` answered, then build clean. Use techniques the target runtime supports; adding a Three.js
  post-processing pass to a model script cannot change DCL rendering.
- Read the action contract against the code: input acknowledged, visible active work, completed model,
  reward, rejected action and retry, interruption. Name in the reply the ones the code does not cover.
- Never say a mechanic works because the code that should make it work compiled. Say the game was not played
  this turn, so its rules are untested by play, and do not put a self-awarded quality score in its place.
- When the creator asks for a test or reports a bug, play to reproduce it: `playtest` steps with waitFor on
  game.state for a stateful action; the reported motion for movement, since walking and jumping need not
  change game.state; a standalone input with `view:true` for motion while a key is held; action `touch` on
  the mobile preview for touch controls. Keyboard input and a phone-shaped desktop viewport say nothing
  about the phone's touch controls.

## Report

List the decisions F1–F6 of section 1 in one line each (the camera you chose, the verbs and their buttons, what
is held and how it shows, the pace, how failure shows coming, the first minute), then what was built, what the
machine checks said, what the two pictures showed and what you fixed after them, one sentence that the game
was not played this turn so its rules are untested by play, and what the creator should try first. A turn that
played says instead what it exercised and marks the rest untested. The system prompt sets the reply's length
and its closing block.
