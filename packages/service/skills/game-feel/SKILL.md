---
name: game-feel
description: "Implement camera, controls, held tools, contact feedback and HUD for the accepted game design."
---

# Implement the accepted design

Follow the recorded decisions for role, mechanics, world and progression. Use the
following as implementation references where they fit. Preserve existing scene edits.

## Camera

- Walking keeps the player's own camera. For controlled travel use the controller's follow view and damped `camera.offset`.
  When several actors matter, pass `createGroupCamera({targets:()=>liveFeet,aspect:()=>width/height})`
  from `./runtime/pure/groupCamera` as the controller's camera. Drop eliminated players. For a fixed view include arena corners or use the camera-rig prefab.
  Check takeoff, turns, recovery and camera restoration on exit.
- Size the area around travel time, movement speed and the player's decision. Place a warning far enough
  before a fast turn for the driver to react; at walking pace, use sightlines and sound to invite a detour.
- For a fixed overhead view, import `fitView` from `./runtime/pure/cameraRig`. On entry and resize use `camera.set(fitView(points, width/height, {pitch:52, insets}))` with world-space corners, stations, avatar feet and head. Reserve the fraction of each edge covered by the HUD, e.g. `{top: isMobile() ? .2 : .06}` for a top objective. Check both ends of the playfield and the player's stance.

## Controls and verbs

- One verb per button, and the button says the verb: on a phone the touch button shows its action icon; on a
  desktop the hint shows the key and the verb. Never a bare "E" or "F" on a phone.
- Native hoverText names what pressing does **now**: "Collect", "Place", "Operate", "Deliver".
  A thing you cannot use right now shows no prompt.
- Holding is a verb too: chopping, washing and repairing are hold-to-progress with a progress bar on the
  thing, not a single press. For standard recipes the "work-station" prefab exposes station events. For custom stations
  implement timing and cancellation on the server with immediate visual feedback on the client.
- Select spawned targets through the system that owns them: the game's own enemy registry, or the entity under the pointer. A module-local list kept by a captured script can stay empty while opponents show. Check that the real input changes the selected target or the authoritative score.
- Default to native pointer events with highlight and hover feedback for world objects. Avoid floating action labels.
- Size the target for the player's camera before detailing its mesh. A thin lever or knob needs a usable
  pointer collider; visual geometry alone may be hard to click or tap. Read the SDK's player-distance and
  camera-distance options rather than assuming they mean the same thing.
- Players run 10 m/s, double jump and glide: read [movement](movement.md) before placing goals, bases or
  checkpoints, to decide the moves the rules allow (InputModifier, AvatarLocomotionSettings), and for
  showing each player's team or role. The editor's own 3D view has no glide or double jump, so a rule that
  relies on them being off is checked in the code.
- When the design has one player knock another back, use `./runtime/shove` (read its header) rather than writing
  one. Pick the move from the game: a steal, a block, a tag or a capture can be the answer, and so can none.

## Held things

- For simple carrying consider the built-in "pickup-item" prefab. It handles
  the right-hand attachment (AAPT_RIGHT_HAND), input and shared holder state. A crate that keeps supplying copies uses
  supply "endless". If writing your own, handle concurrent claims, disconnects and late joins.
- For equipment the player starts with, show the default model as soon as the player can act. Apply
  the saved selection when it arrives. Read the installed runtime/carry.ts. When available, call
  equipItemDisplay(kind) after setKindLook(kind, glbPath) on the client. Keep its handle and remove it
  before replacing equipment or playing a built-in action with its own prop. Check null and retry
  after registration. A kind is a string and scale is a positive number.
  In first person, frame the local tool and its working end while
  keeping the target visible. In third person and for other players, show the equipped model on the avatar.
- One held thing at a time unless the genre says otherwise. Putting it down on a station shows it there, on
  the station, at the station's size.
- An item that changes (raw to chopped, clean to dirty) changes its model or its look at once, so the player
  sees the change without reading the HUD.

## Feedback on every action

Respond locally to input while the server confirms it. Match the response to what the player touched.
A turning valve can hiss, release water downstream and fall quiet when closed. A nervous animal may
turn to watch footsteps, then settle as the player steps back. Tie sound, motion and any effects to those
states. Stop loops and emitters when the state ends. Pair an important audio cue with a visible change.
If an action is refused, preserve the player's work when the rules allow and make the reason clear.

Every hit, pickup, landing, death and reveal gets the full response at once: read [juice](juice.md) for
the checklist and the SDK calls. For a worker operating a tool (chopping, hammering, cooking), read
[work animation](work-animation.md). For custom emotes or a riding stance while moving, read
[avatar motion](avatar-motion.md).

## The HUD of a game

The world is the game; the HUD frames it. The HUD's layout rules (L, C) are in scene-ui and apply to the longest supported text.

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

## Binding checks

Trace a spawned target through the first trigger, registered prefab, the visible client
instance and the input that changes game.state. Keep the placement root at unit scale
and put the model and Animator on a visual child before capture. Read the current
runtime signatures. Verify the starting hand, release, interruption, recovery and reset.
