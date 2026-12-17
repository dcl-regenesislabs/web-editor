# Decentraland Studio

A web editor for building and publishing [Decentraland](https://decentraland.org)
scenes and worlds, opened from **Create** in the Decentraland web explorer — a modern take on the Creator Hub, powered by the
[Bevy](https://bevyengine.org)-based [bevy-explorer](https://github.com/decentraland/dcl-one/tree/main/rendering/bevy-explorer)
engine. Edit your scene in a live 3D viewport, write scripts with the built-in
assistant, and publish straight to your Decentraland world.

For a public web deployment, follow the [service deployment guide](packages/service/README.md#container-deployment)
and [security policy](SECURITY.md). The web assistant uses server-held OAuth and
browser-scoped tools; it does not run a shell on the service.

## Open it

Open **Create** in the Decentraland web explorer. On `decentraland.zone` and
`decentraland.org` it is offered when the page's URL has
`?editor-features=experimental`; add `advanced` (`?editor-features=experimental,advanced`)
for the full editor — without it, the editor is the assistant alone. There is
nothing to install. You'll want a GPU that can drive a 3D viewport (the engine
uses WebGPU).

## Your first scene

1. On the **Create** page pick **+ New scene**: it creates "My Scene", a 4×4 plot on a
   meadow, and opens it. Rename it from its card.
2. The scene opens paused in the editor: drag in models, move them with the
   gizmos, tweak them in the inspector. The **Assets** panel has a catalog of
   ready-made models, plus a tile to add your own `.glb` / `.gltf` files from
   your computer — if a model keeps its textures in separate files, select
   them together with it and the editor brings them all in. Your sounds show there
   too, with a ▶ button to preview them. Right-click one of
   your files there to delete it; the dialog says what still uses it. The **Prefabs**
   tab next to it holds the prefabs you've saved for reuse — in this scene, in
   your own cross-scene library, or shipped with the editor.
3. Press **▶** to run the scene and walk around in it; **⏹** stops it and puts
   everything back the way you authored it.
4. Your scene is a normal Decentraland scene project. Signed in, it syncs to
   your account; as a guest it stays in this browser. Export it as a `.zip` to
   open it in other Decentraland tools. Export, Duplicate and enabling a share
   link wait for the open scene's pending edits to save.

## Editing a scene

The viewport is a live scene, paused. A few things are worth knowing:

| | |
|---|---|
| **Paused by default** | Opening a scene freezes it, so nothing ticks while you edit and the state you see is the state you save. ▶ runs it (edits made while running last only for that run), ⏹ restarts from the beginning and returns you to the spawn point. |
| **Editing the code** | Saving from Script Studio rebuilds and restarts the scene for you. Code changed anywhere else — your own editor, the assistant — rebuilds too, and ▶ waits for that build and loads it before it runs, so you never have to restart by hand. |
| **Snap** | The grid button snaps gizmo drags to 0.5 m / 15° / 0.1× steps. Hold **⇧** while dragging to invert it — snap once when it's off, or move freely when it's on. Snapping applies to the drag as a whole, so a multi-selection keeps its spacing. |
| **Copy / paste / duplicate** | ⌘C / ⌘V / ⌘D on the selected entity — it brings the entity and everything under it. ⌘Z / ⇧⌘Z undo and redo; one gizmo drag is one undo step. |
| **Prefabs** | Select what you built in the **Scene** tab, right-click it and pick **Create prefab…** (the ▣ button above the hierarchy does the same) to save it — entities, models, scripts and all — into the project's `custom/` folder. It shows up in the **Prefabs** tab of the left panel (`⌥P`): click a card or drag it into the viewport to drop another copy in front of the camera. Copies are independent — editing one doesn't change the others. Rows placed from a prefab carry a ▣ marker, and the inspector says which prefab they came from — with **Compare…** to see what you changed on this copy, then either save your changes back into the prefab or take the prefab's version. |
| **Prefab library** | Small gameplay and UI kits show individual cards; large collections stay grouped. The Prefabs tab groups cards by where they live: **This project**, **My library** (yours, shared by every scene you edit while signed in) and **Built-in** (shipped with the editor). **Save to my library** on a project prefab files it away for the next scene; placing a library or built-in prefab copies it into this project first, so the scene stays complete on its own. When a newer version of a built-in prefab ships with an editor update, its card (and the inspector row of placed copies) shows an **Update** chip — click it to see what changed and bring your copy up to date; script settings you edited are kept. |
| **Admin Tools** | A built-in prefab: drop it in and your scene gets an in-world admin panel — moderation, video screens, smart-item actions, announcements. Only admins see it (in preview, that's everyone); who counts as one is set in the **Admin Tools** section of the inspector, along with which screens and smart items the panel can drive. Placing it adds the scene permissions it needs. |
| **Multiplayer scenes** | New scenes come with their own game server: press **Play** and the scene runs with a live Multiplayer Server behind it — the same one it gets when published. The built-in **Server Clock** prefab shows the server's synced clock, identical for every player — drop it in to see multiplayer working with zero setup. |
| **Trigger Area** | A built-in prefab: an invisible area that knows who is standing in it. Place the **Trigger Area** card from the **Prefabs** tab — the area drops in front of the camera and its hierarchy row opens ready for you to type a name, and that name is what other scripts ask for. Then drag it into place and use the scale handles until it covers the doorway or the arena. Its settings say who it reacts to (just you, or anyone), how often an entry counts, and how long someone may step out before they count as gone. Other scripts react by asking for the area by name, so nothing has to be wired up; ask the assistant to "open this when someone's in Front Hall" and it writes that script for you. Use **Show a message** or **Spawn a prefab** in its inspector for ready-made reactions, then edit their inputs. An area is decided on each player's own client, which is what you want for doors, lights and sound. |
| **Spawner** | A built-in prefab that makes copies of another prefab appear while the game runs — the enemies, the crates, the pickups. The quickest way in is the right-click menu: right-click anything in the scene and pick **Add a spawner**, and a spawner drops onto it already wired — to a Trigger Area it fires when a player walks in, to anything else when a player clicks it. Then pick what appears from its dropdown. The rest of its settings are the whole design: on a timer, or when another script asks for it by name; how many copies may exist at once and how long each one sticks around — several copies spread out on their own so they don't stack. Copies appear the instant the trigger fires, only on this player's client — no wiring, no code. |
| **Camera Rig** | A built-in prefab for games played on a board, an arena or a kitchen you want to see whole. Drop it in the middle of the play area and stretch it with the scale handles until its box covers the floor: while a player stands inside, their view glides to a fixed camera — **isometric** (angled, the default), **top-down**, or **follow** (the same angle, tracking the player) — far enough back that the whole box fits their screen, phones included. Turn it to choose which side is the top of the screen. Walking out gives the normal camera back; set **Active when** to **always** to keep it for the whole scene. |
| **Multiplayer Server prefabs** | In the Prefabs tab, configurable systems for rounds, health, results and timed courses. **Game Flow** supports timed rounds and untimed shared objectives that stay open until a script completes them. It runs the game from start to end — a lobby with a Start button (or one that starts by itself once enough players are in), a countdown, rounds, and the winners between them; set the round length, or hand the ending to your own script and let the length be a ceiling. Choose **2D UI** to show its themed lobby countdown and round timer. **Health & Respawn** gives players hit points the server owns and sends them back to a point you pick, with a "die below height" plane for anything you can fall off; its **Health Bar** setting shows hit points on the Run Progress HUD; turn it off for a game without damage. **Leaderboard** shows scores on a 3D panel or themed screen overlay. Choose **Run best times** and match the Course Id to Run Progress for automatic, persisted rankings; choose **State key** for scores from custom server code. **Enemies** makes copies of an enemy prefab appear at its spot and chase the nearest player — the same enemies for everyone, with hit points the server keeps, touch damage through Health & Respawn, and an optional wait for Game Flow's rounds. **Prop Hunt** runs a whole prop hunt on Game Flow's rounds: hiders turn into one of nine props it ships (decoys of each come placed) or scene props you name, hunters wait blind, then hunt with a gun, and the server counts every hit and decides who won. **Announcer** shows a themed message when a player enters or leaves a Trigger Area selected in its inspector, or receives shared announcements from server code. Each one carries a guide the assistant reads before writing anything that touches it. To go past what they do on their own, [`docs/BUILD-A-MULTIPLAYER-GAME.md`](./docs/BUILD-A-MULTIPLAYER-GAME.md) builds one whole game — Tower of Madness — from these items plus nine files of your own. |
| **Motion Path** | Move decorative child models around an ellipse or figure eight in Play. Adjust the speed, height and starting position. |
| **Ambient Particles** | Place fireflies, bubbles, smoke, sparks or snowfall. Set the source width, drift and density per instance. |
| **Task Point** | Place a nearby E or touch action. Connect points through resources, prerequisites and exclusive choices. Mark one or more endings as wins. Progress can be personal or shared. A replay verb on a finish lets the player or team try again and unlock a different route after a win. Set `readyClip` to loop while an action is available, `successClip` to animate success, and `needHint` to suggest where to find a missing resource. |
| **Run Progress** | A built-in course manager: pick start and finish Trigger Areas, then add and reorder checkpoints, safe spawn markers and collectible visuals in the inspector. Each player gets their own timer, progress, HUD, results and restart button; its **HUD** setting picks the full panel, one big centred timer, or none for a custom HUD. The shared HUD names its text and press targets for mobile layout checks and sizes its results panel for the device’s replay button. Pickups and HUD progress react locally, then reconcile server validation. Pair it with Health & Respawn to return fallen players to their latest checkpoint. Platforms and decorations remain ordinary editable entities. |
| **Pickup Item & Work Station** | Things players carry. A **Pickup Item** is picked up with E (or the phone's main button) and shown in the player's right hand; the Multiplayer Server decides who holds it, and the player sees it in hand at once. Set its kind and make it an endless source. A separate **look only** Pickup Item of the same kind supplies the model for hands and stations, so the fixture stays in place. A **Work Station** holds one carried item and can work on it: hold F (the phone's second button) to chop, or let it cook by itself, with a progress bar over it, turning one kind into another ("Tomato > Chopped Tomato"). Set **workClip** to loop a matching animation on its single direct GLB child during work. Enable **faceWork** with `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE` to turn the worker in place before a held emote. The HUD shows the nearest action in the scene’s language. Scripts can reuse the item model for rewards with [createItemDisplay](docs/SCENE-GENERATION.md#show-a-crafted-object). |
| **Inventory** | Every player's bag: a count per kind ("Wood ×7, Stone ×3"). Press 1 (a bag button on phones) to open it, store what you carry or take one out into your hand to bring it to a Work Station. Set how many kinds fit and how many of each, which kinds it takes, and whether it is kept between visits (on by default) or emptied every round. Scripts add and spend items. The Multiplayer Server decides. |
| **Wallet, Sell Point & Shop** | Money players earn and spend. A **Wallet** gives every player an amount of the scene's currency ("Coins") shown on screen, kept between visits (on by default) or reset every round, with a starting amount for a first visit. A **Sell Point** is a market stall that buys what a player carries: press E holding Gold Ore and get 10 Coins. Its prices say what it buys and for how much. A **Shop** is a stand where they spend it: press E, pick an item and buy it into the bag or the hand, or buy the next level of an upgrade ("Better Pickaxe 2/3") that a player keeps and that makes a Resource Node gather faster for them. Scripts give and spend money. The Multiplayer Server decides. |
| **Resource Node** | A rock, tree or fishing spot players gather from. Press E (or the phone's main button) with empty hands, stay beside it while the bar fills, and what it gives ("Wood") lands in your hand as a carried item, ready for a Work Station. It runs out after a few uses and shows a countdown ("Back in 0:24") until it comes back, or disappears if you prefer. The Multiplayer Server decides, so two players never get the same one. |
| **Terrain** | A new Blank scene is 4×4 parcels (64 m, a 160,000-triangle budget) and opens on a meadow already built, with a spawn point on its flat middle. Ground for the whole scene in one click. Open the **Terrain** group in the built-in Prefabs, pick a theme (meadow, tropical, autumn, desert, canyon, snow, volcanic, spooky, alien), and the editor builds hills, a coast or dunes over every parcel, replacing the terrain it built before, with trees and rocks that fit the theme and a new shape each time. A coast gets the **Sea** over its water, deep enough to swim. The **Sky** prefab sets the time of day and the light's mood (golden, dusk, snow, spooky, alien…) for the whole scene. The ground is a model script in `models/src/terrain.js`: edit it, or ask the assistant to add areas and paths, and build it again; once edited, the card leaves it alone. The assistant builds its ground the same way. The older landscape prefabs, the Ocean and the Island are no longer offered; scenes that placed them keep them. |
| **UI Theme** | Place one from the library and choose an accent color and Dark or Light. Changes preview while paused without advancing gameplay; enable the scene UI toolbar toggle if the HUD is hidden. Run Progress, Announcer, and the 2D displays of Game Flow, Server Clock and Leaderboard share the same palette, including progress, buttons and results. These HUDs respect the Explorer sidebar and other reserved screen margins. Constructor parameters typed as `ColorHex`, `EntityName(s)` or `ZoneName(s)` get color or ordered entity pickers; custom UI can reuse the scene theme and components in `src/scripts/runtime/`. |
| **Window** | A window on the player's screen in Decentraland's own look, or the scene's UI Theme colors when one is placed: a title, a short text, an optional image and up to three buttons. It opens when the scene starts, when a player walks into a Trigger Zone, or when a script asks; a button closes it, opens another window, or tells your scripts. Each player sees their own, and it fits on a phone. |
| **Spawning prefabs** | Every prefab can be spawned by your game — the zombies, the pickups. Build the thing in the scene, right-click it and pick **Create prefab…**: the dialog asks a name and when it appears — *From the start*, or *When spawned* (it moves to the Prefabs tab and the game brings copies in while playing). Pick the prefab in the **Spawner**'s dropdown and that is the whole setup. *From the start* and a Spawner are not the same thing: the folder holds the one you built, placed once; a Spawner brings in a fresh copy each time, capped and timed. The scene tree shows the split: **From the start** holds what players see the moment the game begins, **When spawned** holds what you built for the game to bring in while it plays — ordinary entities either way, edited in place, moved between the folders from the right-click menu. If a model arrives after capture and the saved copy is still invisible, Scene checks flags the source before Play. Use **Save over prefab** to update the copies. The card's chips say what the game guarantees about those copies: what the server owns, and what each player's own client decides. |
| **Scene checks** | A card in the editor that checks entity positions against the live parcels and height limit, reads what you wired together, and says what cannot work — a wave spawning more enemies than the prefab allows alive at once, the same number set in two places, a script added to a spawn-only source that is missing from the copies its spawner makes. It also warns of what players cannot see or survive: a station or carried item that draws nothing, pick-up spots too close together, a roof edge that drops players out of the scene, a hazard over a goal. The serious ones hold Play until they are fixed, with **Play anyway** if you disagree. The assistant's build runs the same checks. When a game references a prefab missing from the generated spawn registry, the check names it and the build cannot count as clean. |
| **Game Config** | A table of the numbers your game runs on — how many enemies in wave 5, how much damage a bite does. Open it from the table button at the top of the **Scene** panel; it is written out as one file every script reads. Change a number and it lands at the next round, without a code edit. |
| **Folders** | Keep the tree tidy: select things that belong together and press `⌘G` (or right-click → **Group into a folder**) — the selection is wrapped in a folder, ready for you to name. Drag rows in or out any time; nothing moves in the world, because a folder organizes without placing: it has no position, no gizmo, nothing to click in the viewport. **Ungroup** (`⇧⌘G`) moves the contents up a level and removes the folder, and the folder button above the tree makes an empty one. Hiding or locking a folder carries everything inside it, and moving a folder between **From the start** and **When spawned** moves its whole group's place in the game. |
| **Lock & hide** | Each hierarchy row has lock and eye toggles (the same flags the official Creator Hub uses, so they carry over). A locked entity can't be picked or dragged; a hidden one isn't drawn. |
| **`code` badge** | Marks an entity the scene's own code spawned rather than one you placed. You can select and inspect it, but changes to it aren't saved — the code recreates it on every run. |
| **`outside` badge** | The entity sits beyond the scene's parcels, where Decentraland won't render it in-world. |
| **Overlays** | The ⋯ menu toggles the invisible collision and trigger shapes, and the scene's spawn points (from `scene.json`). |

On first Play and after Stop, the editor uses the default spawn's camera target when one
is set. Pause and resume keep your position. Stop reloads the client scene. A multiplayer
server can retain progress, so use the game's restart control for a fresh attempt.
The assistant defaults to native pointer feedback and highlighting on interactive objects.
Nearby actions designed to work without aiming use the bottom HUD. Phones omit key names.

**Shortcuts:** ⌘/Ctrl+**Q W E R** switch between the Select / Move / Rotate /
Scale tools, ⌘/Ctrl+**F** focuses the selection, **Del** deletes it — it asks
first, since it takes the whole entity and everything under it (tick *Don't ask
again* if you'd rather it didn't). ⌘Z brings back a deleted entity, or a
component you removed from the inspector. Press **?** in the editor for the full
cheatsheet.

While a scene runs, play mode matches the in-world experience: the game fills
the screen as a player sees it, with the editor's panels, toolbar and topbar out
of the way until you stop, when they come back as you left them. A small bar at
the bottom flags the game when it needs you (waking, asleep, any problems) and
the Trigger Areas you stand in, beside **Logs**, which opens the logs drawer
over the game, **Inspect** and **Stop**; Stop and **F5** (which also starts Play) end the run.
**Inspect** brings the whole editor back over the running game, gizmo
included, so you can select and move things and read their values while it
plays; those changes revert on Stop, so copy the values you want to keep.
You get a
crosshair while the mouse is captured for camera-look, and interaction prompts
(**E**, etc.) on whatever you're pointing at. A logs drawer in the topbar shows your scene's
console output and the local server logs, each in its own tab. With a mouse, the
topbar stays hidden until the pointer enters its band at the top. Menus, dialogs
and keyboard focus keep it open, and a sync problem or a publish in progress
keep it shown. Touch devices show it all the time.

## Preview anywhere

The **Preview** button in the topbar opens the scene you're editing as a phone.
It joins the same live preview, so edits show up as you make them:

- **As a phone** — embeds the mobile preview in the editor's
  center beside the assistant. Its macOS-style traffic lights have hover labels: red closes,
  yellow minimizes and pauses, and green opens in a tab or restores the preview to the editor.
  **Minimize** pauses the preview so you can edit; **Restore preview** resumes the same instance
  and camera. **Close preview** releases its memory. The covered editor viewport runs at up to 5 FPS,
  restoring its configured rate when you minimize, close or move the preview to a tab. With the preview
  in another tab, the editor's viewport and gizmos remain available. Edits hot-reload in either view. Requires the separate
  [`@dcl-regenesislabs/mobile-preview-runtime`](packages/mobile-preview/README.md) npm package, pinned to an exact release and served by
  the editor on its own origin (see [local setup](docs/WEB-EDITOR.md)). Startup stays separate from the editor UI.
  The mobile preview includes the default grass floor under the scene's parcels.
  Its header has sidebar icons to show or hide the hierarchy and inspector/assistant while the preview stays open.
  Its web runtime still has gaps in system APIs; verify final gameplay in the native phone app.

The assistant can photograph the mobile preview with `view({ target: 'mobile' })`.
An unframed `view` captures it automatically while embedded; `target: 'editor'` keeps the
editor camera. Mobile captures include scene UI and touch controls.
A minimized preview briefly resumes for the picture, then pauses again automatically.
When you ask to see the mobile UI, the assistant can open a closed preview and wait for it to load.

## Sign in with Decentraland

Publishing needs a Decentraland account. The editor uses the explorer's
sign-in: Decentraland's page signs your deployments for your wallet, and no
keys ever reach the editor.

## Publish to a world

**What you need:** a Decentraland account (sign in above), plus either a
[NAME](https://decentraland.org/marketplace/names/claim) you own (claiming one
costs MANA) or a collaborator invite from someone who owns one — every world
lives on a NAME. If your Worlds tab is empty, you don't have either yet.

The **Worlds** tab on the **Create** page shows every world you can publish to — worlds on
NAMEs you own, plus worlds where someone added you as a collaborator. It's
always fetched live from the servers, so what you see is what's actually
deployed, no matter which tool or machine deployed it.
Server storage and Analytics only work when the page is served from
decentraland.org.

- **Publish** from a scene card, the in-editor topbar button, or a world's
  page: pick the world, the editor builds and uploads, then offers to jump in.
  Scenes remember the world they publish to and show it as a badge. A world
  can hold several scenes side by side, so publishing adds yours next to
  what's already there — you're only asked to confirm if another scene sits on
  the same parcels. To take one down, right-click it in the world's list of
  published scenes and choose **Remove from world**.
- **Analytics**, on a world's page: how many visitors the scene published
  there has had in the last 30 days, whether that's growing or falling, how
  long a visit lasts, how many came back within a week, how many were on a
  phone — and a week-by-week chart with a dashed line marking when you last
  published, so you can see what shipping something actually did. The numbers
  are per scene and updated once a day; a world hosting several scenes gets a
  list to pick between them.
- **Settings**, on a world's page: give the world its own title,
  description and image — what visitors see for the world itself, in Places and
  anywhere it's listed. A world can host several scenes, each with its own
  title and thumbnail, so this is the one that belongs to the world.
- Each world's page also manages the world itself: **Permissions**
  (who can deploy, enter, or stream), **Streaming** (generate the OBS stream
  key), **Moderation** (admins and bans), and — for multiplayer scenes —
  **Storage** (browse and edit the world's server-side data) and **Logs**
  (a live tail of the world's server output).

## AI assistant (optional)

The floating 🤖 button in the editor (drag it anywhere) opens a chat that
writes and edits your scene's code by prompt — "make this door open when I get
close" — directly in your project's files. Press ▶ to run what it wrote; the
editor builds and loads the new code for you.

Ask for what the selected object should do and it writes a **Script component**,
already attached to that object — nothing for you to wire up. Ask for something
scene-wide ("spin everything", "on start") and it writes into your scene's entry
point, `src/index.ts`. Hit **⤢ Code** to see your project's
files, open any of them side by side with the chat, and edit them yourself.
You can also paste or attach screenshots and reference images — "make the door
look like this" — and the assistant sees them.

For a new game, describe what you want to do. With Scene Kit the assistant can
plan how the first action changes later choices and share the cue with the art,
gameplay and HUD writers. See [gameplay planning](docs/GAMEPLAY-SKILLS.md#how-the-player-changes-strategy)
for the design checks and their limits. For games with a commitment between two
approaches the planner can [simulate both choices](docs/PLAY-DECISIONS.md) before
the script and model jobs start. It checks costs, timing, interruption and replay
locally. For a new scripted game with wins on starter land, the plan also
describes [what opens after victory](docs/PLAY-DECISIONS.md#after-the-first-win).
Earning a title or finishing a personal goal counts as a win. A creator can
still request a short ending or free play without victories.
An open-ended game can offer paths with different abilities and win conditions.
Completing those paths can unlock a challenge that combines two learned skills.
A linear story can keep its intended order. The review checks for a separate
mastery rule after the follow-up goal. For a new sequence the planner asks
which earlier strategy fails even when played perfectly. When that plan calls for
three challenges and the script declares two stages, the reviewer asks how the
player enters mastery. A full restart keeps earned access. Use `selectStage`
to return to an unlocked challenge. Derive the objective from its accepted state.
A fresh game still needs a player to evaluate its decisions. For games with work stations the rules
and HUD can share [the next action when hands are full](docs/PLAY-DECISIONS.md#recovering-from-a-full-work-station).
Test recovery after a spoiled item and a player leaving in Play.

The assistant connects through the editor service. You don't install a coding
tool on your computer: it reads and edits the project open
in your browser, including imported projects, and builds there. Sign in to
Decentraland and use the assistant when the hosting service has enabled it.
If the service was unavailable when you opened the editor, switch back to
the editor tab after it recovers. The editor checks again when the tab
becomes visible or your browser comes back online.
For a new game it first writes a full design of its own (nine headings, each with a bar to meet, every name
and number decided; a design you wrote is copied instead) and then builds the whole requested game in one turn. It asks when a consequential choice cannot be inferred. It validates what it built: a
clean build, the scene check, the phone layout check, one desktop and one phone picture of the running game,
and for a new goal-based game one short scripted check that progress counts and the game's own restart puts
the run back at its start. Nothing else is played, so its rules, feel and presentation still need a human
playthrough. Its playtest tools can walk, click and hold movement, jump and action keys,
then inspect the resulting game state; it uses them when you ask for a test or report a bug.
Parcel changes load the new preview during the same turn, so it can keep building.
Its art guidance covers the assembled gameplay view, construction and object contact,
using effects supported by the target runtime; a model's studio preview shows the model, not the game.
Ask it for a thumbnail and it paints the scene's 16:9 key art in the style you name and sets it as the scene's map image.
If another edit changes a file while it is working, it must read the new version
before saving. Service setup: [Web assistant](./docs/WEB-ASSISTANT.md).
Completed turns resume after reloads and service restarts using encrypted memory
linked to this browser. **New chat** clears the browser's key and, while connected,
deletes the service's copy.
Game-building turns can run for up to an hour, with up to 15 minutes per build or scene edit.
Each reply shows when it started and how long it took, counting up while it runs.
Usage and context meters are hidden; hosting limits are documented in the service guide.
The assistant can import library prefabs, read their code, and place them as they are or copy that code into the game's own scripts and change it. It can also search 45 Creator Hub avatar animation clips. Animation imports
download only a selected catalog entry, verify its content hash and preserve existing project files. They
return a local `_emote.glb` path; the assistant still needs to wire playback and inspect motion in the game.
It can inspect model bounds and animation names, and use viewport images
and runtime diagnostics to refine the result. It can attach prefabs to existing scene objects so visuals
and trigger areas follow their movement. Redone creations remain authored and survive later saves,
including when the earlier undo was already saved. For new games it blocks out with primitives first, then turns
them into catalog models in place; model searches run alongside scene edits.
After UI changes, the web assistant is instructed to inspect a screenshot of an open mobile preview after
building, fix visible layout problems and recheck. It can open **Preview → As a phone** for requested
mobile inspection or game-runtime validation. It reports unavailable checks instead of claiming they passed.
When nothing in the catalog fits, or you ask for something specific, it builds the model in code (three.js,
run in a sandbox with no network) and saves the script next to it in `models/src/`, so "make the roof taller"
edits and rebuilds it. On the web, when a scene needs several built models, the assistant creates a visual target
for each and hands every one a brief: the scripts are written by separate model calls, eight at a time, and each
target receives its model as its build lands while the assistant goes on with the game's code. The assistant can patch that saved script and rebuild by path without
resending all its code; the same sandbox and budget checks apply. Its reply identifies
generated models and catalog imports. Built models can move (a looping clip plays on its own) and share a library of 22
photo-scanned materials (stone, brick, wood, metal, grass, snow and white oak; CC0 from ambientCG and Poly Haven).
Color, normal and packed roughness/metalness maps are stored once in `models/materials/`
as `T_<Name>_D.jpg`, `T_<Name>_N.jpg` and `T_<Name>_RM.png`. Each surface uses three shared textures;
`finish:false` omits the finish map, and `relief:false` omits the normal map.
The assistant reports the scene’s placed textures after generating or replacing a model. A previous
model counts while another entity still uses it. Exceeding the scene recommendation is a warning.
Material warnings recommend reusing model files; identical colors in separate exports still count separately.
Budget counts do not establish runtime performance. Custom models default to believable proportions and natural detail,
while following an explicitly requested art style. Reusable helpers build branched trees, shaped foliage,
irregular rocks, curved parts and turned profiles with less modeling code. For turned profiles,
`turn` takes a center of `[x,y,z]` or `[x,y]` at zero depth. Omit rotation or use `0` for an upright part.
Tubes take one radius for a uniform pipe or one per path point for a taper. Curved parts keep their
directional texture mapping, including when authored UVs are merged. Each build returns two opposing low
views and a 55° elevated view of the exported model for the assistant
to inspect, plus its build time and file size; it is instructed to check placement and lighting in the scene. If studio
preview is unavailable, the saved model remains usable and the assistant is told to inspect it in the scene.
When writers are queued, an exported model yields its slot before visual review.
The batch still waits for those reviews and any edits.
Parallel builds deliver labelled previews with their next tool response or end-of-turn follow-up,
so the assistant can inspect the exported assets before deciding what to revise.
Each tool answer carries at most four model previews within a shared payload limit;
other models remain listed and can be inspected with `view`. Script writes and edits
protect `models/src/` in `.dclignore` even before the first model build.
The assistant uses medium reasoning effort on web and desktop, with model budgets,
preview images and visual-check instructions. Its modeling skill covers camera distance, construction,
material scale and both realistic and stylized art. Usual model budgets (8,000 triangles, six materials,
four custom textures) produce warnings; browser safeguards remain at 100,000 triangles, 16 materials,
16 custom textures and a 20 MB GLB. Custom textures can be up to 1024 pixels per side.
Within one model, finishes with matching relief patterns and resolution share normal and
packed surface images. Paint colors and texture transforms stay independent.
[Model quality analysis](docs/MODEL-QUALITY.md) distinguishes authoring choices from runtime constraints.
Parallel model writers also receive construction and surface-finish guidance: shell
thickness, openings, joined parts and material choices appropriate to paint, bare
metal, ceramic or timber. These instructions require visual validation; they do
not establish a realism guarantee.
A prop the scene repeats is one model: its `also` lists the other targets, and the editor
places the one file on each like `into` (a primitive loses its mesh, material, collider
and scale), with the model's collisions or the target's own. A target that cannot take
it is reported and the others are still placed.
For a targeted art correction, `build_models` accepts the returned saved `script`
path together with the existing `into` target. Add `usePreview: true` to show the
writer that target's last studio export from this creator turn. Any brief can select
a desired design image from the creator's current attachments using `referenceImage`
(1-based). With a text-only request, a batch can use `styleFrom` to share a finished focal asset's
studio image across related model writers in that turn. The editor supplies the saved source for a correction,
saves with a revision check, and rebuilds the same entity; every other entity that showed
the earlier build moves to the new file, and one that had the model's collisions takes the
new ones. A concurrent creator edit
stops the refinement. See the [measured refinement comparison](docs/MODEL-REFINEMENT.md)
for the observed gain and its limits.
Its core geometry and material guidance is included in every turn, so common models
can use those helpers and surfaces without another guide lookup.
Content-map checks stop after ten seconds if Bevy does not confirm a saved file.
The file stays in the project and can be reused after reloading the preview.
For catalog models, the assistant can request a height in metres. The editor fits
the downloaded model and grounds it at the requested spot using its actual bounds,
so an offset pivot or incorrect catalog dimensions do not require a second placement.
For embedded skinned geometry it measures the skeleton in its rest pose. When the
skin data cannot be measured, height fitting reports the missing bounds.
Catalog searches include descriptions and labelled thumbnail sheets, so the assistant
can compare shapes and styles before downloading models into the project.
For sound it has a library of 25 CC0 sounds from Kenney (coin, jump, win, door,
explosion, a few loops and more; credits in `packages/ui/src/sounds/CREDITS.md`), each copied into
`assets/audio/library/` the first time a game uses it and played with an AudioSource. For UI and gamepad prompts it
searches a catalog of about 14,000 free icons (game-icons.net, Tabler, Lucide, Pixelarticons and Kenney's input
prompts; credits in `packages/ui/src/icon-library/CREDITS.md`) and copies each one it uses into `assets/images/icons/`
as a white PNG the scene can tint, with a `CREDITS.md` there naming each icon's license and author. When the choice is yours, the chat shows catalog cards you can
turn around in 3D, beside a "Build it in code" card; a model it built shows in its reply with a 3D view and
**Make changes**, and Assets has a **Create with AI** tile to start one. The toolbar's gauge button opens **Scene insights**: the
engine's frame rate, the scene against its parcel limits, deploy size, each model's triangles, and warnings.
Model files nothing uses, and older builds kept for undo, are counted in a dismissible notice over the viewport whose
**Review** opens Assets.
For self-hosting, use the [service Docker deployment](./packages/service/README.md#container-deployment).
The web assistant includes [Decentraland SDK skills](./packages/service/skills/README.md)
for scene scripting, interactions, UI, animation and other SDK features. The service bundles
reviewed browser-compatible sections. With Scene Kit enabled, the game plan assigns player-visible
outcomes to scripts and models. Writers receive short relevant excerpts locally. Builds report
configured effects and course settings separately from what Play demonstrates.
When the plan names rain or snow for Ambient Particles, the build checks that specific effect.
A Playtest click can target a HUD button by its exact label or element ID, even if it
only appears during play. The editor measures its current position before pressing.
Playtest state checks report whether the value changed from the previous observation.
After a walk, input or click, the next check compares against the value before the action.
When two such actions change the same value and restore it, the next observed wait
reports whether the value stayed at its original setting.
Repeated supports and hitboxes can share dimensions and material in one Scene Kit request.
Use `collider:"physics"` on a solid box when an overlapping model should receive clicks.
During Play the assistant can flag an invisible child box that may intercept its parent's input.
The editor still saves separate entities with ordinary editable components.
For substantial shared games, the assistant can write server rules and client interactions
in parallel. One attached script starts the correct helper on each side. The entry and both
helpers are editable in the project. A separate HUD job can name its no-argument
export in `mountHud` so that the entry starts it once on the client.
When a plan is rejected before dispatch, a retry can replace `modules.files`
while retaining the shared contract and matching symbols. The log identifies
failures in crossing layout, script assignments and terrain preparation.
For assigned encounters and weather the split writers receive the server
arena and client transfer helpers. A reviewed build checks for unplaced names
in direct entity lookups and casts that bypass the game runtime's types.
The script review can flag moves in broadcast handlers, including a call through
a named local function. Check both arrival and return in Play.
Planned terrain reports trail waypoints and differences between planned prop heights and the
generated ground. These measurements help place landmarks and check routes through bends.
Script writers receive the public APIs and usage notes from large shared runtime files.
The full files remain available in the project.
A Pickup Item can use the same name for its root and model because it draws the GLB on the root.
With Scene Kit, a new model copy in `also` can specify `rootName` to repeat the main
prefab’s behavior and settings. Omit it for a decorative copy. Both share the GLB.
Custom interactions can reuse a placed model in a hand or display slot. Pass its entity
to `createItemDisplay` in `./runtime/carry`. Each copy uses the same GLB without collisions.
For a single Start or Retry button, return `action: { label: 'Start', onClick: start }`
from the client’s `mountCompactHud` callback. Return `action: null` to hide it.
For collectibles return `goals: [{ label: 'Leaf', icon: leafPath, done: foundLeaf }]`.
Up to three short labels stay visible with optional icons and completion checks.
Larger sets and long labels use a count. Custom layouts can render `HudGoals` directly.
The compact HUD expands the objective and status panels for wrapped text. Keep hints short
so they leave room for the play area and touch controls.
An optional opening interaction shares spawn and a standing spot with the scenery writer.
Build checks flag solid boxes across that approach. For a named click, the assistant can
check the server request and the expected change to a specific game state field in Play.
For random assignments it can check that a map gained one allowed item. This alone
cannot confirm which player received it or whether the feedback was visible.
For a previously unclaimed object, `assigned: true` checks that its holder changed from
null to a nonempty identifier. If a later input leaves the checked value unchanged,
Play can report a previously observed field returning to its starting value as
`otherReturn`. An immediately following wait checks whether that return held.
Builds warn about unknown literal HUD positions and possible missing symbol glyphs
in scripts importing `addHudItem` from the shared layout.
The [gameplay report](docs/GAMEPLAY-SKILLS.md#what-to-check-in-a-generated-game) records
launches within eight minutes without stopping generation. It tracks named
win conditions across builds. The assistant flags typed action replies with
an `ok` flag that a parameterless success callback ignores. Check the opening
view, scale, refusal feedback and player choices separately.
New Scene Kit script plans list matching objects and catalog icons in `modules.marks`.
Use an empty list for physical clues or games without visible matches. Older plans
that omit this field still load without importing icons.
The client can mount the same image on both surfaces with `surfaceMark` from
`./runtime/surfaceMark`. This works on instances of one shared model. Native pointer
feedback stays on the interactive object. The editor includes the icons and credits in the project.
For timed jobs the server can use `taskDeadline` from `./runtime/pure/taskDeadline`.
It accounts for travel, work and decisions, staggers jobs sharing a worker or station,
and returns `null` when a new job would run into the end of the round.
See [gameplay skills and evaluation](docs/GAMEPLAY-SKILLS.md) and the
[SDK, engine and editor handoff log](docs/GAMEPLAY-FINDINGS.md).

For server-side Trigger Area actions, `game.onEnterArea` waits for a
verified position. If the avatar is still loading or the server sees it
outside, the client retries up to three times during the same visit.
If all attempts fail, leaving and entering starts a new check.

For a moving ride, leave a side boarding point outside the vehicle path.
Check the ride and the HUD at both ends. The [observatory trial](docs/GAMEPLAY-FINDINGS.md#mov-7--riding-a-moving-glb)
records a desktop crossing and a failed approach.

For strict elimination games with a separate lobby, the server can use
`arenaRound` from `./runtime/pure/arenaRound` after a transfer window. It drops
missing or out-of-bounds players on each check. An optional fourth argument
can allow escape routes and exits after the initial entry check. See the
[rounds guide](packages/service/skills/game-systems/references/rounds.md#participation-and-rewards)
for entry and payout rules.
For client transfers, `roundTransfer` from `./runtime/pure/roundTransfer` checks
arrival every tick and stops retrying once a player has reached the destination.
For a race or escape round, set `race:true` on the route moment. Use
`race:"trial"` for separate starts and personal clocks. The server
writer gets `pure/raceRound`, which applies the Run Progress rules to a shared
start, ordered landings and individual finishes. Either path at a fork can
count toward the same checkpoint. A gate's optional `id` is reported once as
`gateId` on crossing so the server can give different effects for each route.
For a checkpoint with `bonusMs`, finishes still report raw elapsed time.
After the race ends, call `takeStandings()` once to award places by adjusted time.
With an absolute `endsAt` deadline in milliseconds, the first sample at or
after that time reports remaining runners in `expired` and closes the race.
With start and finish listed first and last,
terrain generation reserves a view toward the finish through scattered vegetation.
The coordinator and script writers get estimated travel via each branch of
the first fork, including the common approach. These times exclude obstacles.
At the first two-way race fork with separate checkpoint areas, the terrain
can add gold sun and cyan moon pennants at the trail mouths. The two symbols
distinguish the choices without floating text. The terrain reports successful
placement to the script writers before they assign effects and label the HUD.
The pennants share materials and require no extra model writer.
Set a short `sign` on each branch gate. The server can publish
`game.setState({ forkHint: forkHint(gates) })` with the helper from
`pure/raceRound`. Read that string on the HUD. The displayed credit and
the standings use the same `bonusMs`. Travel estimates exclude obstacles.
For live directions pass `game` fifth to `raceRound`. Set `sign` on the
gates and finish and `crossing` on each approach with an exit. The HUD can
then use `raceHint(game, myAddress)` as the objective during the race.
For a personal time trial, register `const record = trialRecords(game)`
once on the server and call `record(player, adjustedMs)` on each finish.
The HUD reads `trialBest(game, myAddress)` from `pure/trialRecords`.

For a visible change after a success, a discovery or motion moment can
name a dedicated visual in `target` and set `reveal` to `rise` (appear),
`lift` (raise 4 m) or `spin` (rotate about local Y). Use a split entry,
`collisions:"none"` and one standalone model without copies or clips.
The entry animates the root. On the server call
`setReveal(game, target, true, player)` from `pure/reveal` after checking
progress. Reset with `false` on retry and leave. Omit the player for a
shared change. Validate gameplay access separately from the animation.
The best is stored per course and wallet, and visible during the visit.

On new terrain `world.lighting` places one editable Sky prefab for a
fixed mood. The `night` preset gets brighter moonlit shadows for gameplay.
New spooky starter worlds default to night. Choose `phase` for a script
to drive changing light, or `preserve` for existing lighting. The planner
skips its automatic placement when a Sky is already in the model plan.

New dry journeys grade an extra grid cell along each side of a trail to
keep steep ground from cutting into bends. Races, time trials and routes
with timed traps also mark both lane edges through bends and into each
clearing. The strips share one material and follow the terrain triangles.
On trap courses the terrain can mark an exit across the outgoing lane.
The planner reports measured stripes as `[area, Gate.exit]`. Set the gate
at the obstacle approach, copy the reported exit onto it and call
`race.sample(now, traps)` on the server. The first zone arms the crossing.
The second earns the checkpoint and any reward. A sampled hit cancels
the pending crossing. Leave `exit` unset for ordinary checkpoints.
Floating and flooded courses keep their existing surfaces.
On journeys, the art and script writers share suggested checkpoint returns
along the trails away from planned solid prop origins. These depend on the
layout. Test walking out after a rescue once the final models are in place.
For recoverable races put a clear landing in each gate's `returnTo`.
`race.recoveryOf(player, game.now())` returns the active runner's last
earned destination or the start before checkpoint one. Without an explicit
landing it uses the gate center raised by half a metre. Inactive players and
expired races return null. The server can send it with `publishTransfer`.
For timed traps, use `race.recoveryOf(player, game.now(), traps)`. The
server rejects landings in a trap's full sweep, including inactive phases.
Set `alternateReturn` when the planner supplies a second approach. If
both spots are unsafe, the server checks earlier earned gates in reverse
order. A null result means no transfer. Keep the player's earned progress.
The client reads `pendingTransfer` and passes it to its `roundTransfer` step.
Arrival requires feet within one metre vertically and two metres overall.
The build review checks for conflicting coordinate fields on custom
events with literal names and payloads. It flags a direct call immediately
after a standalone move for review if that call might announce arrival.
For sky islands, script writers also receive a measured landing on each
bridge for boosts and recovery. If a planned prop fails validation before
any model request reaches the browser, the editor orders the independent
surroundings separately. After a possible partial placement, inspect the
scene before ordering missing pieces.
For a swinging weight or pulsing plume, set `trap` to `swing` or `jet` on an
encounter and target the moving model separately from its support. Give the
art and script writers the same pivot and dimensions. The server can publish
the trap list once. Both sides use `pure/trap` and the round clock for motion
and contact, including the harmless warning before a jet erupts. The server
can call `trapContacts` once per tick for active players and apply a cooldown.
When the project includes `trapMotion`, split scripts for planned traps
automatically animate the server's named roots from `game.state.traps`.
Each jet also emits low warning sparks and a full burst during contact.
The runtime copies the bundled mist and glow sprites to `assets/images/traps`
when importing `trapMotion`, preserving any custom sprites already there.
Use `spray: 'steam'` for vapor or `spray: 'none'` for a custom animated plume.
Keep stationary nozzles separate from the moving roots.
Keep the same names in the server list and on the moving models.

For a barrier on a dry race trail, use a jet encounter with `rowAt`
set to the name of an intermediate checkpoint with one path in and one
out. Omit `target` and use a split entry. The terrain fits a row of vents
across the outgoing trail before the exit stripe. For each confirmed row
put `...jetRow(area, vents, startsAt, { spray: 'steam' })` from `pure/trap`
in the server list. The client draws these jets without a model lookup.
Verify a center run, a timed dodge and a recovery in Play. The terrain
can skip a row on a steep slope, near an edge or without room for an exit.

Build review warns when a script samples a moving hazard and reads player
positions without calling `hits()` or `trapContacts()`. Check each hazard
in Play because the review checks for contact calls at file level.
Review also flags a literal movement broadcast with `pos` and `look` when
no matching listener is visible. Computed event names can prevent this check.
For a traveling hazard, mark the moment with `sweep:true` and set its model
target. The gameplay scripts can use `pure/sweep` to move the visible front
and test contact at the same position, whether written together or separately.
The HUD can read the same sweep and call `front.warning(feet)` to show
contact or the gap to the nearest edge, including after the front passes.
For chases the writers receive a suggested arrival time from the measured
routes and the minimum span across the stops. Adjust for bends and actions.
For moving scenery, `namedMovers` in `./runtime/sceneNames` keeps each object's
original local pose and retries missing bindings independently on the client.
For per-player endings, `pure/roundResult` lets the HUD show the server's public
result after the active roster clears, until the next `game.newRound()`.
For games with changing light, call `bindSky(game, 'phase', { day: 'morning', night: 'night' })`
from `./runtime/sky` once on the client. Use your own state key and phases. For a fixed
time use the Sky prefab on its own.
For generated models the assistant chooses the detail visible from the intended camera. It can assign
an individual asset a triangle target when the scene needs one. If the export exceeds that target, the
browser can simplify a copy while keeping the editable script and original GLB. The assistant can also
reduce an existing generated placement on request. Both GLBs occupy project storage. The result reports
actual triangle counts, file sizes, exported clips and optimization time. A browser modeling helper can bake
flat colors sharing a surface finish into a single material while preserving geometry. Browser authoring limits still apply.
For GLB animation, the browser converts rotation axis keys such as `hinge.rotation[x]` to
quaternions. It adds intermediate samples to preserve complete spins. Use linear or step
interpolation consistently across the axes of each object.
For games, the prompt asks the assistant to build the whole requested game and then validate it once: a
clean build after the last change, which runs the scene check, the phone layout check, and two
pictures of the running game, each taken once (the gameplay camera with its HUD on desktop, and the phone
runtime). For a new goal-based game it also runs one LOOP CHECK script in that play: progress away from spawn,
the game's own restart, and the run back at its start values. It fixes what those show in one batch; otherwise
it plays only when the creator asks for a test or reports a bug. It trusts a clean build and clean checks, and never asks the creator to test the game.
Play and visual testing of generated games are moving to an offline benchmark: see the 2026-12-02 section of
[the generation review](docs/GAME-GENERATION-QUALITY.md) for what this replaced and why, and its 2026-12-15
section for the LOOP CHECK.
Within that check, a click can use a unique entity name. The browser aims through the live camera
and sends a normal pointer press. A state check still has to confirm the result. For screen UI
or an unnamed target, use viewport coordinates.
The shared HUD reserves 80 of its 1080 vertical units below desktop notices to clear the Play bar.
The phone layout keeps its previous margin. Custom HUDs can read the available height with `hudSpace('bottom')`.
The game guidance still covers sustained action feedback, interruption, rejected actions, camera framing and
the HUD. Manual-work guidance calls for coordinated character and tool motion;
automatic processes animate their mechanism or material. Missing required motion is reported as a limitation.
Work Station exposes `stationActivity(name)?.motionId` while equipment should move.
Custom effects can follow this ID to restart for the next item and stop on interruption.
Use server rules for rewards, since a player can resume the same item.
The experimental service flag `DCL_MODEL_STUDIO=1` enables the browser craft toolkit guidance and a visual review of eligible first exports.
Use a matching web build. The toolkit supports textured bands on curved surfaces, tapered fibers,
veined blades, raised circular markings, blended and carved volumes, UV paint, stitched seams,
curved skeletons and two-link inverse kinematics. For furred animals, combine a proportioned
trunk, static paws or a four-leg gait, and a poseable portrait with painted coats and rigged tails.
Use the gait blend to move from rest to a walk or trot. Writers can share finishes and proportions across
batches, then vary details such as branch forks, gear teeth, doorway offsets and roof courses.
Leaves in a `bough` or `frond` use a lighter two-sided mesh so a crown can keep more branches.
Standalone `blade` parts retain their finer surface for close views.
With scene composition enabled, a single new model on level ground can use `nearSpawn: true`
in place of coordinates. This uses the default spawn height and heading and checks the target parcel.
For a small decorative model without size constraints, `showcase: true` with `nearSpawn`
can enlarge the display instance. Reset its scale to 1 to restore the GLB's original size.
Use explicit coordinates for sloped terrain, existing objects and groups. Selected finishes include normal and packed
occlusion, roughness and metalness maps. The preview includes a magnified front view and
three samples per clip for up to two moving clips. Generated models default to looping the first clip
when the entity has no Animator. With `autoplay: false`, the editor still registers
the clips on the original and its copies. All start stopped for script control.
Existing custom animation states are preserved. With the studio enabled, `DCL_FAST_MODELS=1` uses
low reasoning effort for the first text-only model draft and for visual review of a simple
inline prop that exports without visual warnings or animation on the first try. Other visual reviews,
reference images, revisions and retries keep medium effort. Fast mode asks for up to three unique replacements on
saved scripts and rejected model drafts. An explicit retry on the reported entity ID
can still patch a failed draft during the same turn. When the requested change needs a full script or the patch is
ambiguous, it uses the full writer. These settings are independent of the scene coordinator.
For the paired test procedure see [browser scene generation](docs/SCENE-GENERATION.md).

Model writers can join paneled wall sections with `addons.craft` using `wallBay` and `portal`.
In a district, model writers receive the gameplay camera alongside the district layout.
For street views through openings use `addons.architecture(options).frontage` to reuse district buildings on flat ground.
Use `shelf` to fill shelves with books, cases or vessels in the same materials.
Use `pendants` for hanging lights that leave a clear center aisle. The model review
flags low rows of bright fixtures crossing the middle of a floor edge.
For fresh landscapes and settlements, the scene kit can build a district through the normal `buildModel` request
on untouched card terrain. Settlements score six alternatives for the approach, lot count
and balance. Domed cities mix towers and storefronts with smaller rooftop domes.
A landscape leaves the lots open and supports planted borders and a shorter approach.
Ferns and flowers follow bends and frame the clearing. Grassy borders add tufts between clusters.
Choose up to 96 trees. Crowded stands use simpler branches and leaf clusters to fit the ground model.
Both reserve a clearing for a separately authored landmark and set the starting camera after placement.
Use the near approach to start beside a small subject and the vista approach to see a building from the path.
New vista plans give writers a level entrance on the last stretch of the trail. Use `ramp` or
`spiralRamp` from the existing craft tools for raised entrances. The model audit flags geometry
across ramp openings. Scene inspection warns when a model's bounds surround the spawn.
For the largest broad, level model base it also samples the center and four points near the
corners against the generated terrain or an unedited Terrain card. A warning about ground
above the base is a prompt to check the floor in Play. Slopes and buried foundations can be intentional.
A failed decorative street layer is reported separately so weather and spawn can still be applied.
Choose city or village streets independently of the avenue, switchback
or crescent route. Buildings have level foundations. Mix roof, window,
facade, palette, terrain, elevation, pond and weather settings. The district shares scanned
materials and saves editable model scripts for the ground, building groups and street details.
For rain, snow or leaves it attaches `src/scripts/DistrictWeather.ts` and a sprite under
`assets/weather/`. The client runs a particle emitter near the player in Play. Existing projects
keep their authored weather. Model writers receive the shared palette and route. Use explicit terrain
and custom geometry for existing layouts. Omit the seed to get a new layout. The generated
source records the seed used for that layout.

With `DCL_SCENE_KIT=1`, the assistant can use the planned footprint and area table for terrain,
bend paths around other planned areas and create model targets directly in `build_models`.
New game plans share the arrival view, horizon and first visible change with art and script
writers. On the untouched blank meadow, `world.ground` can fit and build a flat site or
a journey between named destinations before dispatch. Use `preserve` for fixed land,
districts, custom ground and edits. Plans without jobs leave the site alone. The initial
summary calls out expandable land. The scene outline includes current meadow dimensions.
On a fresh site with connected areas and a model order, clearings with at least a five-metre radius can receive
scenery jobs alongside gameplay models. An existing planned set in a clearing takes
precedence. The entrance frames the outgoing trail and later sets face the arriving
player. Writers receive the trail openings in local coordinates. When a rejected
draft is patched by ID in the same turn, it keeps the layout and collision choice.
For a set with `setSize`, the existing art review flags static bounds more than
half a metre beyond the planned edges. The assistant can check paths and camera
space without shrinking intentional overhangs or starting another review.
Journey plans can shape the terrain with `world.edge`, `style`, `relief` and `features`.
Use `world.paths` for forks, hubs or loops. On flat sites, explicit paths create straight
lanes at y=0 with the same area scenery and markers. Without paths, a journey
connects areas in order. Flat plans with placed models and room in the batch
get one shared scenic model around the activities. Supply a custom `setSize`
model or set `world.surroundings: false` to skip it. For winding journeys the terrain
generator keeps scattered trees and rocks away from direct views between linked
areas. It reports all overly steep links together with suggested center distances.
For a destination reached from another area, use `face: { area: "Upper Station" }`
with the approach area's name. The editor turns the local −Z front toward that
area and tells the model writer which side needs an entrance.
Set `world.trailMarker` to the name of a decorative model in the same order to
repeat its GLB beside a journey’s trails. The terrain supplies grounded positions.
The copies are editable, share the existing art job and have no collisions.
On a long connection add `via: { name, landmark, action }` to create a level stop
between the two clearings. Use its name as an area for placement. The script writer
receives the action and the computed location. The creator can still edit the result.
The editor can fit up to 1,024 parcels for a new layout. A single terrain can span
512 m per side. The assistant can grow a smaller project without removing its parcels.
These are authoring capabilities. Publishing requirements depend on the destination.
Terrain scatter leaves a sightline toward each first destination. Themes use their own
edges unless a sea would flood a clearing, in which case the implicit coast becomes
hills. An explicit sea requires all area heights to be at least 3.3 m.
On a journey `world.edge: 'sky'` gives each clearing a separate floating island.
Connect them with paths for solid bridges. Allow 3 m between rims and at least
5 m for each radius and height. New sky journeys also build **Sky scenery** as
an editable model with collisions off. It follows the terrain seed and bridge
curves to place clouds, rim clusters and deck lights without another AI call.
Set `world.skyScenery: false` to supply your own backdrop. Use area models
for landmarks and script fall recovery. If you change the route later, update
the saved scenery script to match the terrain's size, areas, seed and paths.
New tropical, meadow and autumn journeys with trees include clusters of low plants.
Tropical canopy mixes broadleaf trees with palms. Set `world.understory: false` for
open parks and beaches. The same option is available on `addons.terrain`.
For dark journeys, `world.nightTrails` lights the path surface and extends it into
the edges of clearings. It defaults on for new spooky journeys. Use `false` for
hidden paths. Custom `addons.terrain` scripts opt in with `nightTrails: true`.

For a new interactive prop it can place a catalog prefab and build the visual under that
root in the same call. The behavior stays editable when the artwork changes.
After a Scene Kit plan fails schema validation, the assistant can retry just the
invalid fields or individual model rows in that turn. The complete plan must pass before any jobs start.
The assistant can also draft one new script or up to four independent files with a shared interface. Including `modules` in `plan_game` starts those writes
when the design is accepted. If a script depends on a catalog lookup the assistant can defer
it to `write_modules`. When target positions on the current land are known, the same plan can
start `models` through `build_models` alongside the scripts. Both share the existing writer pool.
Matching props can [share one animated model](docs/SCENE-GENERATION.md#place-repeated-art-in-the-same-order)
while keeping separate positions and facing directions in the editor.
The model writer can rig a flexible part beneath a moving parent with `spine`.
Supply the joint path in the parent's coordinates so the part follows the parent during animation.
Script attachment and builds wait for pending files. Play also waits for model jobs.
The optional service flag `DCL_FAST_COORDINATOR=1` lowers reasoning effort for the coordinating
assistant and first script drafts when the scene kit is enabled. It leaves model and review effort unchanged.
The browser checks static imports in new top-level game scripts. It corrects a misplaced
`../runtime/` prefix for known kit modules when no matching project module exists there.
These calls use the existing writer pool and subscription. All writes use the editor's normal file tools and run through build review.
In Scene Kit, the model writer can reuse Work Station settings from a prior
placement in the same turn. The browser samples centered work surfaces and
flags large gaps between the model and the configured item height. It also
checks whether a held work animation stays off to one side of the item.
New models and prefab copies can [face a shared approach](docs/SCENE-GENERATION.md#face-an-approach) in their placement batch.
If a target's position or facing is invalid, independent targets can
still start. Check the failed placements before retrying. Copies of a
rejected source wait for the corrected order.
For repeated `createEntity` or `placePrefab` requests, a top-level `name` and `at`
place the original alongside `copies`. If the list includes that name, its entry
wins. Omit the top-level name to supply only shared defaults.
Use `face:"spawn"` to turn a root model toward the planned opening or `face:"center"` to look into its named area.
On newly built terrain a weather moment with `particles:"rain"` or `particles:"snow"` places a traveling Ambient Particles prefab. Add `storm:true` for heavier weather and windblown mist. Omit `particles` for custom effects.
Planned games also get static build feedback on held Work Station
actions and Task Point progression. Checks cover selected clips, emote permission and reachable
reward sources in the same player or team balance. The editor shows sample routes to endings
and flags sequences of purchases or choices that can leave a player stranded. It reports
when a scope exceeds the [search limits](docs/SCENE-GENERATION.md).
The browser checks exported transform keys so automatic art corrections and simplification
preserve previously detected motion. Custom scripts and actual contact still need review.
Art guidance settles scene lighting before compensating with material changes.
The [lighting review](packages/service/skills/game-feel/lighting-review.md) covers a verified mobile
gap: fixed-time metadata alone was ignored, while a scene-root `SkyboxTime` took effect.
It keeps fixed and changing time under one explicit scene controller; builds do not inject lighting overrides.
For new games and substantial redesigns, the assistant records the player's decisions, the setting and
viewpoint, how play develops, feedback and the first action in `plan_game`. It chooses a play structure
suited to the request, including untimed and persistent experiences. The plan includes the ground
footprint in metres. Scene Kit uses `singleView` for a shared workspace, stage or board, with
at most one outdoor clearing. A journey can use multiple areas and an estimate of travel
time from running speed, shortcuts and glide. When more land serves the route and the creator has left the layout flexible,
`sceneSettings.fitArea` adds the intersecting parcels and keeps the existing land and base. For scored
rounds, the assistant checks targets against the supplied opportunities and payouts for each team size.
For collection games with new script jobs, the plan describes how a later find
responds to the opening tactic. During game review, Build flags potential issues
such as changing billboard text competing with the HUD or a dialog that hides
itself during phone preview. Build can also spot a decision that retries even
when the server rejects a claim. For repeated tasks check that another task
can start before resetting. These warnings require an in-game check.
Every model writer receives the recorded art direction, setting and gameplay camera.
For work scenes, writers are reminded to keep carried objects separate from
fixed supports. The client writer gets the display and grip guidance too.
For new pieces in a batch, writers also receive offsets to nearby pieces in the same
coordinate frame. On level ground a scenery model can specify `setSize: [width, depth]`
to frame the playable area around those pieces. It defaults to no mesh collisions.
The service preserves the design across summaries. If the editor rejects a plan before
starting its jobs, the assistant can correct individual fields in the same turn.
In a turn that changes a game the web runner tracks four things: a clean build since the last change, a
passing phone layout check, a desktop gameplay picture and a phone-runtime picture. If the phone check fails,
the assistant repairs the reported issues and checks once more. A successful HUD or input edit makes the previous
phone measurement stale. The runner requests at most two phone measurements per turn. Code edits and newly landed
models require a fresh build. A reply that lacks any of them is sent back once, naming what is
missing; after that the reply stands and the service adds one line naming what was not done. A phone picture
the editor answered it cannot give, because the mobile preview would not open, is not asked for again: the
line names it with that reason. A turn outside a game that changed screen UI or player input is asked the
same way for the phone layout check alone. This tracks that the validation ran, not that the game works,
looks good or is fun. The [cooking brief](packages/service/skills/game-feel/cooking-review.md)
provides a worked example. Passing compilation or automated layout checks alone does not establish game quality.
Dialog layout checks require visible measured content inside that dialog; unrelated
HUD panels cannot stand in for a missing window.
Beside a turn that has written 2,000 characters of scene code, game or not, the service can also have the same model
read that code once, from the turn's first clean build after it with the game stopped. `ASSISTANT_CODE_REVIEW=shadow`
keeps what it finds in the session log only: it is the default with `ASSISTANT_SESSION_LOG=1`, `off` is the default
without, and the service refuses to start with `shadow` and no session log. With `on` the assistant gets the findings
to apply or skip, a reply may wait up to 20 s for a review still running and is sent back once more to decide them,
and a break it saw and left adds one line to the reply ([Web assistant](./docs/WEB-ASSISTANT.md), `apply_review`).

When a creator asks for a test or reports a bug, the playtest tool supports bounded W/A/S/D, Space,
Shift, E/F and 1–4 key combinations for movement, jump and action checks. It reports camera-relative directions and samples movement during
the input, so a dispatched key can be distinguished from an observed response. These observations do
not certify a safe landing or establish mobile touch behavior. Playtest screenshots show the editor
viewport being controlled, even when a separate mobile preview is open.
Standalone keyboard input with `view: true` attempts two staggered captures during holds of at
least 500 ms and one after release, which together fit one tool result. Capture timestamps identify frames inside the actual key hold;
inspect the action itself because a held key can outlast the work. Captures never extend the key hold.
When the assistant starts a playtest and walks, clicks or sends keys, Stop restarts the local
multiplayer round for everyone in that preview. Saved records survive. Switching the simulated
phone layout or taking screenshots alone keeps the round running.
Desktop playtests temporarily restore normal viewport activity while they run, so the embedded
preview's background frame cap does not disrupt walking. The current preview policy resumes afterward.
For the actual mobile runtime,
`playtest` also supports bounded touch gestures on its canvas, including joystick drag-and-hold and
two contacts together. It can return two staggered images during a hold and one after release; inspect these for action
feedback and animation. Cancellation, minimize, close and scene reload request release. These browser
touches follow the mobile input path but do not establish physical-device performance.

With Scene Kit and Model Studio enabled, the assistant's desktop `view` during Play samples a
second frame. It reports changes across the image and includes the second frame when it fits.
Check the moving subject directly because camera and lighting changes count too.

For animated generated props, `build_models.models[].requiredClips` names the clips that must export.
The browser compiler reports calls to missing methods on imported SDK components, with the source line and
matching method names from its pinned SDK. This catches startup failures such as calling `GltfContainer.deleteOrIgnore`.
With the SDK JSX factory, the compiler also flags a missing `ReactEcs` binding in TSX,
including UI branches that appear only after a round starts. The assistant adds the
import to new top-level TSX scripts when unambiguous. It leaves existing files alone.

Client `game.onStateChange` callbacks still run once per changed key. Each callback sees
all values received in that frame, including removals. Group values that must arrive
together in a single `game.state` key. Separate keys may arrive in different frames.

For generated games, the assistant can refresh a previously captured prefab after adding scripts or child models.
When a spawn prefab’s visible GLB and its dedicated box collider differ in height by at least 10×, capture and Scene Checks report both measured heights.
Scene Checks flags a used spawn source whose behavior script is missing from the saved prefab. For Enemies,
client scripts can use `enemyTargets()` to aim at the actual spawned actors.

The model studio shows three poses each from up to two exported clips beneath the regular views. One fixed camera makes changes in shape and scale comparable. A missing clip or one with no tracks or keys gets a repair attempt. The report includes clip duration,
track and key counts when available, and the saved source for gameplay wiring. Refining an existing placed model keeps
its scale, collision settings and separate collider; empty visual targets also preserve their authored
transforms on first placement. Game guidance separates visuals from the gameplay root and proxy colliders.
For an interactive model, `collisions:"pointer"` makes visible meshes clickable without
blocking the player. Use `"model"` for solid interactive meshes and `"none"` for decoration
or a separate hitbox. Copies can override the choice. Build review checks common native
pointer bindings against explicit collision masks. Verify custom hitboxes in Play.
An implicit scale reset of a primitive with children is refused. A floor-based generated model replacing a child box that rests on its
parent's floor retains that floor contact, including copies. Explicit placement overrides still apply.
For combined model and prefab placement, Pickup Item uses its root and Work Station uses the existing surface. Workstation scripts can use
`stationActivity(name)` from the carry runtime to drive active, paused and completed effects without
a second progress clock. Generation quality is evaluated across genres with fresh, unassisted builds;
see [the generation review](docs/GAME-GENERATION-QUALITY.md) and
[reproducible PR evidence](docs/PR118-VALIDATION.md). The
[integrated cooking trial](docs/PR118-COOKING-TRIAL.md) demonstrates desktop
completion and visible corrections; reliable automatic completion, the full
phone loop and convincing action contact remain unverified.

**Script Studio** (the Script component's *Edit code in Studio* button) opens
the full view: your code and the chat side by side, with the 3D scene still
live. Select some code and press **⌘K** to ask about it (one-tap Explain / Fix
/ Comment / Improve). AI edits arrive as an **accept/reject diff** — nothing
touches your scene until you Accept.

The Studio speaks editor: **⌘P** jumps to any file, **⌘F** finds in the open
one, **⌘S** saves, **⌘W** closes the tab, **⌘⇧[** / **⌘⇧]** cycle tabs, and
**Esc** closes the Studio (your unsaved edits are flushed first).

The assistant's visual workflow is organized into a discoverable **art-direction** skill,
**model-building** with a focused material reference, and the existing lighting, animation,
game-feel and scene-UI guides. Materials remain reusable library assets rather than one
skill per texture. [The source mapping and PR scope](docs/MODEL-SKILLS.md) explain how
Meng To's 3D guides and Texel Atlas are adapted to the editor's actual capabilities.

Parallel model builds return labelled studio images, source paths and exported clip names
to the coordinator. Requested animation clips get a repair attempt when missing. Refining
an existing model preserves its transform, separate colliders and model collision masks;
scaled primitives with attachments require an explicit scale or a separate visual target.
Material recommendations do not force otherwise accepted models through simplification.
These changes improve authoring and review; complete-game visual quality remains unproven.

## Staying up to date

There is nothing to update: Create loads the editor's current release each time
it opens ([all releases](https://github.com/dcl-regenesislabs/bevy-editor/releases)).

## Troubleshooting

- **Older web scene fails on `@dcl/asset-packs/dist/events`** — reload the editor
  and reopen the scene. It repairs the missing entry point in older Blank/Example
  runtime stubs automatically and saves the repair with the project.
- **Blank or black viewport** — the 3D engine needs a working GPU with WebGPU;
  update your graphics drivers and browser, and avoid running over remote desktop.

Stuck on something else? [Open an issue](https://github.com/dcl-regenesislabs/bevy-editor/issues) —
it helps us and the next creator.

## Learn more

- [Decentraland creator docs](https://docs.decentraland.org/creator/) — scenes,
  worlds, NAMEs, the SDK
- [Release notes](https://github.com/dcl-regenesislabs/bevy-editor/releases) —
  what's new in each version

## For developers

This repo is an npm-workspaces monorepo (React UI + the web target the explorer
loads + an SDK7 scene that implements the editor gizmos, on top of an unmodified prebuilt
bevy-explorer engine). To build from source or contribute:

- [Browser scene generation](docs/SCENE-GENERATION.md) — model creation, editable districts and gameplay checks
- [`docs/SETUP.md`](./docs/SETUP.md) — clone-to-running runbook
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — dev loop, conventions, docs index
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — how the pieces fit together
- [`AGENTS.md`](./AGENTS.md) — the modify → build → validate loop (for AI
  agents and humans alike)

## License

Apache-2.0: see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE). Copyright 2026 Decentraland Regenesis Labs.
