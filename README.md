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
4. Your scene is a normal Decentraland scene project. Signed in, a Decentraland
   guest included, it syncs to your account; signed out, it stays in this
   browser. Export it as a `.zip` to open it in other Decentraland tools.
   Export, Duplicate and enabling a share link wait for the open scene's
   pending edits to save.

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
| **Task Point** | Place a nearby E or touch action. Connect points through resources, prerequisites and exclusive choices. Mark one or more endings as wins. Progress can be personal or shared. A replay verb on a finish lets the player or team try again and unlock a different route after a win. Set `successClip` to play a named animation on the child model when the action succeeds. |
| **Run Progress** | A built-in course manager: pick start and finish Trigger Areas, then add and reorder checkpoints, safe spawn markers and collectible visuals in the inspector. Each player gets their own timer, progress, HUD, results and restart button; its **HUD** setting picks the full panel, one big centred timer, or none for a custom HUD. The shared HUD names its text and press targets for mobile layout checks and sizes its results panel for the device’s replay button. Pickups and HUD progress react locally, then reconcile server validation. Pair it with Health & Respawn to return fallen players to their latest checkpoint. Platforms and decorations remain ordinary editable entities. |
| **Pickup Item & Work Station** | Things players carry. A **Pickup Item** is picked up with E (or the phone's main button) and shown in the player's right hand; the Multiplayer Server decides who holds it, and the player sees it in hand at once. Set its kind and make it an endless source. A separate **look only** Pickup Item of the same kind supplies the model for hands and stations, so the fixture stays in place. A custom script can also use [createItemDisplay](docs/SCENE-GENERATION.md) to hold a copy of a placed model. A **Work Station** holds one carried item and can work on it: hold F (the phone's second button) to chop, or let it cook by itself, with a progress bar over it, turning one kind into another ("Tomato > Chopped Tomato"). Set **workClip** to loop a matching animation on its single direct GLB child during work. Enable **faceWork** with `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE` to turn the worker in place before a held emote. The HUD shows the nearest action in the scene’s language. Scripts can reuse the item model for rewards with [createItemDisplay](docs/SCENE-GENERATION.md#show-a-crafted-object). |
| **Inventory** | Every player's bag: a count per kind ("Wood ×7, Stone ×3"). Press 1 (a bag button on phones) to open it, store what you carry or take one out into your hand to bring it to a Work Station. Set how many kinds fit and how many of each, which kinds it takes, and whether it is kept between visits (on by default) or emptied every round. Scripts add and spend items. The Multiplayer Server decides. |
| **Wallet, Sell Point, Shop & Daily Reward** | Money players earn and spend. A **Wallet** gives every player an amount of the scene's currency ("Coins") shown on screen, kept between visits (on by default) or reset every round, with a starting amount for a first visit. A **Sell Point** is a market stall that buys what a player carries: press E holding Gold Ore and get 10 Coins. Its prices say what it buys and for how much. A **Shop** is a stand where they spend it: press E, pick an item and buy it into the bag or the hand, or buy the next level of an upgrade ("Better Pickaxe 2/3") that a player keeps and that makes a Resource Node gather faster for them. A **Daily Reward** is a chest that pays each player once a day, more for every day in a row they come back. Scripts give and spend money. The Multiplayer Server decides. The **Gold Mine** example (`packages/kit/templates/mining`, opened with Import → A scene folder) puts them together with params alone: mine ore, sell it, buy a better pickaxe, mine faster, claim the daily chest. After editing a prefab or runtime module it carries, run `node scripts/sync-mining-template.mjs`. |
| **Resource Node** | A rock, tree or fishing spot players gather from. Press E (or the phone's main button) with empty hands, stay beside it while the bar fills, and what it gives ("Wood") lands in your hand as a carried item, ready for a Work Station. It runs out after a few uses and shows a countdown ("Back in 0:24") until it comes back, or disappears if you prefer. The Multiplayer Server decides, so two players never get the same one. |
| **Terrain** | A new Blank scene is 4×4 parcels (64 m, a recommendation of 160,000 triangles) and opens on a meadow already built, with a spawn point on its flat middle. Ground for the whole scene in one click. Open the **Terrain** group in the built-in Prefabs, pick a theme (meadow, tropical, autumn, desert, canyon, snow, volcanic, spooky, alien), and the editor builds hills, a coast or dunes over every parcel, replacing the terrain it built before, with trees and rocks that fit the theme and a new shape each time. A coast gets the **Sea** over its water, deep enough to swim. The **Sky** prefab sets the time of day and the light's mood (golden, dusk, snow, spooky, alien…) for the whole scene. The ground is a model script in `models/src/terrain.js`: edit it, or ask the assistant to add areas and paths, and build it again; once edited, the card leaves it alone. The assistant builds its ground the same way. The older landscape prefabs, the Ocean and the Island are no longer offered; scenes that placed them keep them. |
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
Play restores HUD panels the editor hid automatically and respects a manual choice to hide them.
Closing one project keeps previews open in other tabs. If the server cannot locate
a player for 10 seconds after a game requests their position, check the runtime log.
Close unused preview tabs and reconnect before retrying pickups or checkpoints.

Publishing omits superseded generated models when the editor can identify their source and active versions.
The project and downloaded ZIP retain the originals for editing. When the editor detects
constructed model paths or an explicit include rule in `.dclignore`, it keeps all versions in the upload.

The assistant defaults to native pointer feedback and highlighting on interactive objects.
For small, easy-to-obscure objectives, it also suggests a nearby action using E
or the phone’s main button. Aiming challenges keep their intended controls.
In narrow HUD counters, a short label can sit above the value to keep both legible.
Objectives and status messages wrap to two rows. Adding a hint on a new line
allows up to four rows at the same text size.

**Shortcuts:** ⌘/Ctrl+**Q W E R** switch between the Select / Move / Rotate /
Scale tools, ⌘/Ctrl+**F** focuses the selection, **Del** deletes it — it asks
first, since it takes the whole entity and everything under it (tick *Don't ask
again* if you'd rather it didn't). ⌘Z brings back a deleted entity, or a
component you removed from the inspector. Press **?** in the editor for the full
cheatsheet.

In either editor mode, you can ask the assistant for changes during Play.
When an edit or build needs the saved scene, the editor ends the current run
automatically. Press **Play** again to try the changes from the start.

In Simple mode, Play moves the **Edit / Play** switch and the assistant button
to the bottom right. Hide the chat to see the whole game. Choose **Edit** or
press **F5** to return.

In Advanced mode, the game fills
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

The assistant connects through the editor service. You don't install a coding
tool on your computer: it reads and edits the project open
in your browser, including imported projects, and builds there. Sign in to
Decentraland and use the assistant when the hosting service has enabled it.

You can switch tabs while the assistant edits or builds your scene. Keep the
editor tab open. The hidden engine runs at up to 10 FPS while a tool needs it and
pauses again when idle. Leaving the editor restores your **Run in Background**
setting for play. If the browser freezes the tab, work that needs the editor
waits until the tab resumes.

For a new game the assistant plans the opening, world, actions, progression and art together.
Simple mode shows the authored arrival when a scene opens or its starting view changes.
Play starts there again. Advanced mode keeps your editing camera.
Describe the mood, materials and silhouettes you want, or attach a reference image.
The first models can share a palette and art direction that carry over to later edits.
The design can include a physical reference, such as how ribs join the hull of a ship,
and specify matching finishes and texture scale across the scene.
For nearby actions the editor can frame the subject beside the avatar. It shares the
applied starting view with gameplay writers so they can use the same angle on reset.
During generation, adding permissions at that same starting position keeps the framed
view. The assistant can change the camera separately or move the starting position.
For an intentionally centered close interaction, the planner can specify the viewpoint
in `framing`. Single-view games keep their authored aim.
For physical actions the assistant animates your own Decentraland avatar and
models equipment separately. The [gameplay runtime](docs/MOTION.md) coordinates
movement, camera and contact effects. It supports custom physics, courses,
moving platforms, arena collisions and hands that follow a moving control.
For worlds with different gravity, the on-foot controller can use the same
acceleration as vehicles and props for both jumps and falls from ledges.
Unranked practice runs locally. The server validates shared results.
If the assistant asks you to reload an older tab, reopen the editor before building custom terrain.
It checks the build and scene in edit mode. Play and phone previews stay under your control.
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
return a local `_emote.glb` path. For [custom avatar motion](docs/EMOTES.md) the assistant writes editable
pose scripts and the browser bakes a new clip using the editor's rig. Playback requires separate scene code.
It can inspect model bounds and animation names, and use viewport images
and runtime diagnostics to refine the result. It can attach prefabs to existing scene objects so visuals
and trigger areas follow their movement. Redone creations remain authored and survive later saves,
including when the earlier undo was already saved. For new games it blocks out with primitives first, then turns
them into catalog models in place; model searches run alongside scene edits.
After UI changes, the web assistant is instructed to inspect a screenshot of an open mobile preview after
building, fix visible layout problems and recheck. It can open **Preview → As a phone** for requested
mobile inspection or game-runtime validation. It reports unavailable checks instead of claiming they passed.
If the catalog is unavailable, the assistant can generate models unless you asked for catalog assets only.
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
When you publish a World, generated models can also share identical embedded PNG or JPEG
maps in `models/materials/`. The editor checks for exact matches and keeps small swatches
inline. It leaves the editable models, Play and exported project ZIP unchanged. The publish
size estimate includes the shared files. Ignore rules in `.dclignore` still apply.
The assistant reports the scene’s placed textures after generating or replacing a model. A previous
model counts while another entity still uses it. Exceeding the scene recommendation is a warning.
Material warnings recommend reusing model files; identical colors in separate exports still count separately.
Budget counts do not establish runtime performance. Custom models default to believable proportions and natural detail,
while following an explicitly requested art style. Reusable helpers build branched trees, shaped foliage,
irregular rocks, curved parts and turned profiles with less modeling code. Tubes take one radius for a
uniform pipe or one per path point for a taper. Curved parts keep their
directional texture mapping, including when authored UVs are merged. Procedural wood on box
parts follows the long edge. Separate boards can show different grain while sharing a material.
Procedural patina uses the first color for exposed metal and the second for dull oxidation.
The packed occlusion, roughness and metalness map follows the color pattern.
Fabric alternates the yarns over and under each other. Compact versions of these finishes use color alone.
Leaves with matching vein patterns share their surface detail across colors. If a standard
model exceeds 16 textures, the exporter can replace the least varied generated finish
maps with average roughness. It keeps color, normal, custom and patina maps intact.
High detail skips this adjustment.
Each build returns two opposing low
views and a 55° elevated view of the exported model for the assistant
to inspect, plus its build time and file size; it is instructed to check placement and lighting in the scene. If studio
preview is unavailable, the saved model remains usable and the assistant is told to inspect it in the scene.
Parallel builds deliver labelled previews with their next tool response or end-of-turn follow-up,
so the assistant can inspect the exported assets before deciding what to revise.
Each tool answer carries at most four model previews within a shared payload limit;
other models remain listed and can be inspected with `view`. Script writes and edits
protect `models/src/` in `.dclignore` even before the first model build.
The assistant uses medium reasoning effort on web and desktop, with model budgets,
preview images and visual-check instructions. Its modeling skill covers camera distance, construction,
material scale and both realistic and stylized art. Usual model budgets (8,000 triangles, six materials,
four custom textures) produce warnings. The default browser build accepts up to 16 materials, 16 custom textures, 1024 px per texture side and 20 MiB per GLB.

The editor can combine compatible solid paints into one small palette texture
to meet the material limit or merge static parts into fewer draw calls.
When repeated parts have several solid paints, the editor can group their
faces by paint while keeping shared vertices intact. If a model exceeds the
material limit, unnamed parts under moving pivots can share a color texture
with matching finishes. The pivots and animation tracks stay independent.
Different tints of the same textured finish share surface maps. Stone and wood
boxes sample different patches at one tile per metre, even across different sizes.
Model scripts can call helpers like `rod`, `wire`, `turn` and `loft` directly.
The `loft` profile starts at 2 for an oval. Larger values give squarer
corners with the same number of triangles.
For new drafts the editor converts full-width digits in numeric literals to
ASCII while preserving text, names and existing script files.
On rods, tubes, lathes and lofts, the editor fits positive integer side counts
and tube segment counts to the supported range before building the mesh.
It keeps the supplied path, profile and number of parts. Standard builds
sample wires more densely at bends and changes of thickness. Small matte ovals,
rods and rings use fewer segments than glossy parts of the same size. Narrow leaves
use fewer strips across their width while keeping the centre fold and both edges.
For small scattered stones, `addons.rock({detail: 0})` uses 20 triangles.
On standard-material blades with branching veins, a vein color
bakes the midrib into the same maps. Pass a vein material for a separate raised mesh.
The game plan gives model writers a shared visual direction and asks for the
closest intended view of each piece. Writers inherit that view across batches.
Missing choices default to normal play. For a new standard
model the writer aims for 8,000 triangles, or 24,000 for a focal, interactive,
close-up or standalone piece. The aim includes details repeated inside the
model. It does not reject an otherwise valid model or trigger an extra review.
The editor keeps the editable script. Before applying the standard 20 MiB
delivery limit it trims redundant triangles
from rigid meshes, including rigid parts of animated models. It preserves isolated
triangles and two-triangle strips such as wire or grass blades. It skips tagged
colliders, terrain, atmosphere and geometry driven by skinning or morph targets.
For background and distant pieces the exporter simplifies curves more aggressively
and skips box bevels up to 2 cm. Focal, interactive and close-up pieces keep
their finer geometry even when placed repeatedly.
For repeated standard models, the writer aims for up to 8,000 triangles per copy
within 24,000 for the group. Larger round bodies and posts keep a smoother
outline than tiny trim. The editor checks the actual
cost across placements, including on rebuilds. If the group still exceeds 72,000
triangles, it asks for a lighter script before replacing any copies. An explicit
triangle target or high detail overrides these defaults.
Choose high detail to keep the authored mesh on a new build or rebuild.
The editor keeps the original images when resizing oversized source textures.
If a standard model exceeds 20 MiB, the exporter can halve the dimensions of
its largest 1024 px maps until the file fits. The editable script stays intact.
Worker memory, build time, texture and file size safeguards still apply.
Rebuilding a generated model updates copies that use the same file, including
an optimized version. Copies with their own collision settings keep them.

Ask for an **AAA** or **high-detail** model to opt a focal piece into a larger browser build.
For example, “Make a high-detail offshore pilot boat for inspection from one metre away, with a rotating radar.”
The assistant can set `detail: "high"` per model, including revisions. This enables 32 materials, 24 custom textures and 50,000,000 bytes per GLB.

In both modes the assistant targets [Decentraland’s texture limit](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations)
of **1024 px per side** or smaller. Scripts can draw at exact pixel dimensions with
`addons.canvas`. After drawing, the editor resamples each non-power-of-two side
up to the next power of two, keeping the full image on the same UVs. The canvas
budget is 32 megapixels per model at these sizes. For deliberate downsampling, high-detail scripts can draw
on canvases up to 4096 px per side. The editor saves the original images it resizes alongside
the script in `models/src/`. The assistant reviews the exported GLB with the same downscaled
textures that appear in the scene.

For revisions and failed builds at either detail level, the assistant first requests up to three
targeted replacements.
If an edit is ambiguous or fails the browser build, the writer can still regenerate the model. Both use medium effort.
The script still runs in a sandbox. A larger export can cost more to render or require adjustments for publishing.
See the [assistant guide](docs/WEB-ASSISTANT.md#tools-and-lifecycle) for worker limits.
[Model quality analysis](docs/MODEL-QUALITY.md) distinguishes authoring choices from runtime constraints.

The model writer uses the named area’s mood or the nearest area for a model
placed in world coordinates, even beyond the playable radius. Other landmarks stay in view.
Shared props and ambiguous placements keep the full route.
Parallel model writers also receive construction and surface-finish guidance: shell
thickness, openings, joined parts and material choices appropriate to paint, bare
metal, ceramic or timber. Writers can use `smallParts()` for repeated fittings
while keeping the full curves on close-up features. Steel and brass share the
same brushed grain, with separate colors and reflectivity. Check the result
from the gameplay camera.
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
The assistant plans effects, ambience and optional instrumental music by default.
It can add voices when you ask or when the game clearly calls for speech,
such as a talking companion. Countdowns and results use nonverbal effects by default.
You can also ask for silence or text-only dialogue.
It can use the [CC0 sound library](packages/ui/src/sounds/CREDITS.md)
or existing project files. With [Sound enabled](docs/WEB-ASSISTANT.md#game-audio) it can also create effects,
ambience, instrumental music and spoken dialogue. It remembers the cast across edits and searches the
full public VoiceCaster catalog for new speakers. If none fits, Simple mode asks before saving a fictional voice privately in the editor service’s
Sound workspace. Try “Have the nurse whisper ‘Take the stairs’ and the guard
shout ‘Get out!’” To change one voice, ask “Give the guard a deeper voice and redo his lines.”
The assistant is instructed to subtitle spoken lines
and keep the text if a recording fails. For UI and gamepad prompts it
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
for scene scripting, interactions, UI, animation and other SDK features, loaded on demand.
For generated models the assistant chooses the detail visible from the intended camera. It can assign
an individual asset a triangle target at the creator’s request. If the export exceeds that target, the
browser can simplify a copy while keeping the editable script and original GLB. The assistant can also
reduce an existing generated placement on request. Both GLBs occupy project storage. The result reports
actual triangle counts, file sizes, exported clips and optimization time. A browser modeling helper can bake
flat colors sharing a surface finish into a single material while preserving geometry. Browser authoring limits still apply.
Games importing the burst effects get local glow and mist textures under
`assets/images/particles/`. The editor keeps creator replacements. Confetti retains flat paper shapes.
The game guidance still covers sustained action feedback, interruption, rejected actions, camera framing and
the HUD. Manual-work guidance calls for coordinated character and tool motion;
automatic processes animate their mechanism or material. Missing required motion is reported as a limitation.
Model writers get the browser craft toolkit's guidance, and eligible first exports get a visual review.
The `loft` tool sweeps a smooth outline through a series of cross-sections. Its optional fifth
argument sets the profile from oval (2) to a broad face with rounded edges (3–5).
Use the returned mesh’s `surface(around, along, offset)` to attach trim to the rendered triangles.
For small repeated details, `smallParts().loft` halves both the default sides and steps per section.
For a freeform sheet such as a sail, `patch(parent, material, (u, v) => [x, y, z])` samples
a two-sided surface. Both coordinates run from 0 to 1. Use `surface(u, v, offset)` on the returned
mesh to fit a seam or trim. Scanned and built-in finishes follow the sheet's dimensions.
Custom artwork keeps the full UV square. A patch can sample up to 16,641 points
across both axes, including its edges.
For shallow repeating detail, `relief((u, v) => heightInTexels, size)` returns a
tileable tangent-space normal map. Use a power of two from 16 to 1024 (default 256).
For example, assign `ribbed.normalMap = relief((u, v) => 0.6 * Math.cos(48 * Math.PI * v))`
to a cloned material for 24 ribs along a cylinder.
The toolkit supports textured bands on curved surfaces, tapered fibers,
veined blades, raised circular markings, blended and carved volumes, UV paint, stitched seams,
curved skeletons and two-link inverse kinematics. For furred animals, combine a proportioned
trunk, static paws or a four-leg gait, and a poseable portrait with painted coats and rigged tails.
Use the gait blend to move from rest to a walk or trot. Writers can share finishes and proportions across
batches, then vary details such as branch forks, gear teeth, doorway offsets and roof courses.
A single new model on level ground can use `nearSpawn: true`
in place of coordinates. This uses the default spawn height and heading and checks the target parcel.
For a small decorative model without size constraints, `showcase: true` with `nearSpawn`
can enlarge the display instance. Reset its scale to 1 to restore the GLB's original size.
Use explicit coordinates for sloped terrain, existing objects and groups. Selected finishes include normal and packed
occlusion, roughness and metalness maps. The preview includes a magnified front view and
three samples per clip for up to two moving clips. Generated models default to looping the first clip
when the entity has no Animator. Set `autoplay: false` to initialize all clips
stopped for script-controlled actions. Existing custom animation states are preserved.
The assistant, its writers and its reviewers use medium reasoning effort. A correction first asks for up to
three unique replacements on the saved script or rejected model draft. An explicit retry on the reported entity ID
can still patch a failed draft during the same turn. When the requested change needs a full script or the patch is
ambiguous, it uses the full writer.
For the paired test procedure see [browser scene generation](docs/SCENE-GENERATION.md).

Model writers can join paneled wall sections with `addons.craft` using `wallBay` and `portal`.
In a district, model writers receive the gameplay camera alongside the district layout.
For street views through openings use `addons.architecture(options).frontage` to reuse district buildings on flat ground.
Use `shelf` to fill shelves with books, cases or vessels in the same materials.
Use `pendants` for hanging lights that leave a clear center aisle. The model review
flags low rows of bright fixtures crossing the middle of a floor edge.
For fresh landscapes and settlements, the assistant can build a district through the normal `buildModel` request
on untouched card terrain. Settlements score six alternatives for the approach, lot count
and balance.
A landscape leaves the lots open and supports planted borders and a shorter approach.
Ferns and flowers follow bends and frame the clearing. Grassy borders add tufts between clusters.
Choose up to 96 trees. Crowded stands use simpler branches and leaf clusters to fit the ground model.
Both reserve a clearing for a separately authored landmark and set the starting camera after placement.
Use the near approach to start beside a small subject and the vista approach to see a building from the path.
New vista plans give writers a level entrance on the last stretch of the trail. Use `ramp` or
`spiralRamp` from the existing craft tools for raised entrances. The model audit flags geometry
across ramp openings. Scene inspection warns when a model's bounds surround the spawn.
A failed decorative street layer is reported separately so weather and spawn can still be applied.
Choose city or village streets independently of the avenue, switchback
or crescent route. Buildings have level foundations. Mix
terrain, elevation, pond and weather settings. The district saves editable model scripts for the ground
and paths. Designed worlds save their sky, fog and lighting on the scene root.
After the assistant changes the scene lighting or rebuilds custom terrain, later model
writers in that conversation use the updated lighting and surfaces, even after reopening it.
Villages, cities and invented worlds are designed for each request: `custom` colors build the land, paths, sky,
mist and weather, and the assistant then designs every building, tree, lamp and plant for that world and names a `site` for each in `build_models`. The editor
shares the repeated model budget across the copies ([how it works](docs/SCENE-GENERATION.md#worlds-with-their-own-look)).
For rain, snow, leaves, petals, motes, embers, dust or bubbles it attaches `src/scripts/DistrictWeather.ts` and a sprite under
`assets/weather/`. The client runs a particle emitter near the player in Play. Existing projects
keep their authored weather. Model writers receive the shared palette and route. Use explicit terrain
and custom geometry for existing layouts. Omit the seed to get a new layout. The generated
source records the seed used for that layout.

For new outdoor games, `plan_game.world` builds terrain, paths, a custom sky,
lighting, weather and spawn on untouched starter land. It uses the game's footprint,
area heights and routes, including forks and loops. For third-person openings
the planner angles the view around nearby focal models that line up with the
avatar. Use `world.subjectSide` to show the point at `world.face` on the left
or right. For an exact aim set `center` and specify the viewpoint in
`framing`. Without a requested viewpoint, a close physical interaction
can still move off center to clear the avatar. For a raised floor,
`world.spawnLift` raises the spawn and camera together above the terrain. Model writers get the
player's starting position and daytime sun direction in local coordinates
when available. Painted paths blend into the
ground. To change the mood along the route, use `areas[].atmosphere` to override
`ground`, `path`, `ambient`, `brightness`, `mistColor` or `mist` from the world.
Painted and plain surfaces blend area colors, including with `wear: 0`. Explicit
scanned textures retain their world finish. During play each client blends
ambient light and fog at its avatar’s position under one sky.
Slopes pick up the chosen rock color, and the ground darkens in hollows
and around planned tree sites. Tall scenery groups along trails and frames
the opening where space allows. Near water, trunks need dry ground while
crowns can overhang the shore. Small props cluster along routes and under taller
scenery. Automatic ground cover uses up to 600 clumps per model, reducing
copies to fit the estimated file size and a default 24,000 triangles. Low, wide pieces follow the slope
where there’s room. Set `world.wear` to 0
for crisp edges and use `world.weatherColor` to tint particles. Set `world.weatherIntensity`
from 0.05 to 1 for sparse drift through storms (default 0.5). Use `clear` for still air.
Bevy renders fog by distance when the player has fog enabled. A separate perimeter keeps the player on the terrain.
Single-scene Bevy realms hide the surrounding landscape for these closed maps.
Set `world.skyline` to `coast`, `ridges`, `city` or `none` to shape the background
outside the playable area. New sea edges default to coast. Open exits and drops
stay clear.
Use `world.edge: "open"`
when the game leads onto adjoining land. The same design supplies
the palette and camera to the art writers. Set `world.sky.clouds.opacity` to 0
for a clear sky, or give clouds a color, opacity and drift speed. Choose `world: "interior"` for
enclosed play. Fitting a new interior hides the surrounding landscape and replaces
the untouched starter meadow with a flat floor. Use `world: "existing"` to keep authored land.
Planning stays read-only. Edits keep the world, script assignments and unchanged
poses. [Editing a game](docs/MOTION.md#editing-a-game) explains how scripts and
models share dimensions and rules through `src/scripts/sceneDesign.ts`. Building
refreshes affected placed models. Rebuilding a model with a script that no
longer reads the design removes the link, even if the model looks identical.
Review edited or optimized files before replacing them. The editor keeps
dependency records in `models/src` out of published scenes.

For [custom poses](packages/service/skills/game-feel/avatar-motion.md#pose-script),
use `RightReach: {toward: [x,y,z]}` for a free gesture and `at` for exact
contact. The editor uses the avatar's arm lengths, raises the shoulder for
overhead grips and suggests reachable hand and ankle targets. Hips and free joints carry speed
through intermediate poses and across loops. Repeat a pose to hold it.
Use [continuous grips](docs/MOTION.md#continuous-grips)
for steering and [timed strokes](docs/MOTION.md#moving-controls) for actions with a
contact or release point. The [camera guide](docs/MOTION.md#camera-handoffs)
covers shoulder aiming and returning to the player's view.

For a new interactive prop it can place a catalog prefab and build the visual under that
root in the same call. The behavior stays editable when the artwork changes.
After a plan fails schema validation, the assistant can retry just the
invalid fields or individual model rows in that turn. The complete plan must pass before any jobs start.
The assistant can also draft one new script or up to four independent files with a shared interface. Including `modules` in `plan_game` starts those writes
when the design is accepted. If a script depends on a catalog lookup the assistant can defer
it to `write_modules`. When target positions on the current land are known, the same plan can
start `models` through `build_models` alongside the scripts. Both share the existing writer pool.
Matching props can [share one animated model](docs/SCENE-GENERATION.md#place-repeated-art-in-the-same-order)
while keeping separate positions and facing directions in the editor.
Script attachment and builds wait for pending files. Play also waits for model jobs.
The browser checks static imports in new top-level game scripts. It corrects a misplaced
`../runtime/` prefix for known kit modules when no matching project module exists there.
These calls use the existing writer pool and subscription. All writes use the editor's normal file tools and run through build review.
The model writer can reuse Work Station settings from a prior
placement in the same turn. The browser samples centered work surfaces and
flags large gaps between the model and the configured item height. It also
checks whether a held work animation stays off to one side of the item.
New models and prefab copies can [face a shared approach](docs/SCENE-GENERATION.md#face-an-approach) in their placement batch.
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
For new games and substantial redesigns the service loads the
[game design skill](./packages/service/skills/game-design/SKILL.md) automatically.
Edit that file and restart the service to change the design guidance for new sessions.
The assistant interprets each creator message once, using the conversation, references
and current project. It declares the intent on its first tool call without a separate
classification request. Playable experiences, including exploration and free play,
require an accepted `plan_game` before project changes in any language. Standalone
scenery, assets and targeted edits can proceed directly. Planning stays read-only.
A new game records
the opening strategy, what rewards adapting, the payoff and the responsible
action in `playthrough`. For skill challenges, the planner considers a full
round with everyone idle, then repeating one input from spawn after each reset.
For contests, it also considers how an opponent can block or interrupt that move.
This design step leaves Play closed.
The plan supplies
ready script and art jobs together and explains each missing job in `defer`.
Model writers share the opening view (`firstTenSeconds`), camera (`place`)
and finishes (`look`). In the same order, `site: "trees"` and `site: "cover"`
place custom scenery clear of playable areas, paths and the space behind the
player for the opening third-person camera. For a varied skyline, put two
`site: "trees"` models with different shapes in the same plan. They share
the available spots. Mark hand-placed
scenery with `surroundings: true` or explain existing coverage in `defer.surroundings`.
Game designs default to `bindings.owner: "server"`. Clients drive their own avatar and camera.
The server decides contacts, progress and [respawns](docs/MOTION.md#defeat-and-respawn).
Each action links the input, target and result to its controller. Use `avatar: "walk"`
for native movement, `"ui"` for menus and `"world"` for automatic events.
For physical actions, describe motion, contact, feedback and cancellation.
The editor imports or [bakes the clip](docs/EMOTES.md) on the player's rig.

The same plan drives [moving equipment](docs/MOTION.md#moving-controls),
[body contact](docs/MOTION.md#animated-contact), [riders](docs/MOTION.md#rider-collisions)
and [shared platforms](docs/MOTION.md#moving-floors). A tool that fits its measured grip
only after reflection goes back to the model writer. A strike uses the animated joint path.
For [repeated effort](docs/MOTION.md#repeated-effort), the avatar and moving equipment
sample the same joint paths at a rate the scene controls.
On railed courses, the controller allows 0.6 m per side for the avatar and rail.
Riders can steer out of a slow stop or fall on a hard hit with `ejectSpeed`.
Each client controls its avatar, vehicle and camera. The server can reject a hit
or score without moving a player. Shared platforms and hazards use server
timestamps so a late joiner can sample the current pose.
For a fall, name the reaction and return rule or declare that defeat cannot happen.
Edits reuse resolved clips for unchanged action
IDs. Send `avatarMotions` for new or changed poses.
Static checks look for playback, permissions and cleanup, including the clip
assigned to the player and release of `AvatarMovement`. The assistant also
checks edited scripts for missing or miscapitalized SDK math methods and reads
of `.name` on SDK `Name` records. Use `namedEntity(label)` from
`./runtime/sceneNames` for a unique placed object or read the record’s
`.value`. These checks cannot verify that a controller runs or that
the avatar touches a moving prop. See [how to verify gameplay](docs/MOTION.md#verify).
On mobile, actions and Work Stations can stop a loop even when Godot
omits the emote reply. Moving poses still depend on Bevy’s `AvatarMovement`.
The assistant designs the world before choosing its footprint. Area distances and
shortcut estimates guide the design. With ready jobs the editor fits
the land before dispatch for new games. Set `footprint.fit` explicitly
to request growth or keep existing land. Fitting preserves the base and every
existing parcel. Planning alone does not change the land.
Script writers share the same design and action names. Controller instructions
travel with the relevant runtime files. A `runtime:` binding shares the named
helper with script writers. Balance races also receive `pure/roundTrade` for round-local
inventory, sales and upgrades.

Computed numeric and boolean inspector defaults resolve in the script when no override
is saved. Scene checks flag invalid saved overrides. Refresh the affected script's
parameters to restore defaults while retaining valid edits.

The service checks declared dependencies and scoring assumptions before starting writers. A revision can change one
decision without launching another batch of scripts or models.
The game design guides third-person framing so a nearby control can appear
beside the avatar while distant discoveries stay hidden.
Every model writer receives the recorded art direction, setting and gameplay camera.
For new pieces in a batch, writers also receive offsets to nearby pieces in the same
coordinate frame. The service preserves the design across summaries.
After changes the web runner requests missing build checks once. Art-only changes can
also require an edit-mode view. A clean build cannot establish gameplay or visual quality.
Beside a turn that has written 2,000 characters of scene code, game or not, the service can also have the same model
read that code once, from the turn's first clean build after it with the game stopped. `ASSISTANT_CODE_REVIEW=shadow`
keeps what it finds in the session log only: it is the default with `ASSISTANT_SESSION_LOG=1`, `off` is the default
without, and the service refuses to start with `shadow` and no session log. With `on` the assistant gets the findings
to apply or skip, a reply may wait up to 20 s for a review still running and is sent back once more to decide them,
and a break it saw and left adds one line to the reply ([Web assistant](./docs/WEB-ASSISTANT.md), `apply_review`).

For animated generated props, `build_models.models[].requiredClips` names the clips that must export.
The browser compiler reports calls to missing methods on imported SDK components, with the source line and
matching method names from its pinned SDK. This catches startup failures such as calling `GltfContainer.deleteOrIgnore`.

For generated games, the assistant can refresh a previously captured prefab after adding scripts or child models.
When a spawn prefab’s visible GLB and its dedicated box collider differ in height by at least 10×, capture and Scene Checks report both measured heights.
Scene Checks flags a used spawn source whose behavior script is missing from the saved prefab. For Enemies,
client scripts can use `enemyTargets()` to aim at the actual spawned actors.

The model studio shows three poses each from up to two exported clips beneath the regular views. One fixed camera makes changes in shape and scale comparable. A missing clip or one with no tracks or keys gets a repair attempt. The report includes clip duration,
track and key counts when available, and the saved source for gameplay wiring. Refining an existing placed model keeps
its scale, collision settings and separate collider; empty visual targets also preserve their authored
transforms on first placement. Game guidance separates visuals from the gameplay root and proxy colliders.
The assistant can explicitly disable model mesh collision, and an implicit scale reset of a primitive
with children is refused. A floor-based generated model replacing a child box that rests on its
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

The game plan can name recurring surfaces in `finishes`, for example
`{"rail":{"scan":"white-oak"},"sail":{"kind":"fabric","color":"#F3E6CB"}}`.
Generated models use `mat(addons.sceneDesign.finishes.rail)` to share that choice.
Editing a finish rebuilds the models that read it. Compact background models keep
the color texture with scalar roughness and metalness. Procedural patterns use
half the usual resolution. Custom maps keep their aspect ratio and are exported
at up to 512 px per side on background props. Shared scans keep their source files.
Repeated close-up props retain full-size maps. For smooth creatures, `plush` with
`nap:0` blends volumes into a gradient skin. `onSkin(mesh, inside, direction)`
anchors features to that surface in mesh-local coordinates.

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

- Run `npm run review` on a clean branch for the [shared PR checks](REVIEW.md#shared-checks).
  Preview a prompt offline with `npm run bench:assistant`.
- When an approved contributor requests a GitHub review from `regenesis-claw` on an open
  PR from this repository targeting `main`, the configured runner starts code review, visual
  review and a [paid Codex comparison](docs/ASSISTANT-BENCHMARK.md#pr-comparison).
  The comparison flags increases above 10% in time or total tokens. Each re-request runs
  a fresh paid trial, even on the same commit.
- [Browser scene generation](docs/SCENE-GENERATION.md) — model creation, editable districts and gameplay checks
- [`docs/SETUP.md`](./docs/SETUP.md) — clone-to-running runbook
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — dev loop, conventions, docs index
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — how the pieces fit together
- [`AGENTS.md`](./AGENTS.md) — the modify → build → validate loop (for AI
  agents and humans alike)

## License

Apache-2.0: see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE). Copyright 2026 Decentraland Regenesis Labs.
