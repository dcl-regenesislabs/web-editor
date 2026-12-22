# Web assistant

The browser owns the open project. A Node service runs pi's agent loop with Claude or
Codex OAuth and asks the browser to execute tools over a WebSocket. It never creates
a server workspace. Files imported from a computer follow exactly the same path as
projects created in the browser; the original folder on the computer is unchanged.

```mermaid
sequenceDiagram
    participant B as Browser editor
    participant S as Assistant service
    participant M as Model provider
    B->>S: Signed connection request
    S-->>B: One-use connection ticket
    B->>S: Authenticate WebSocket, send prompt
    S->>M: Prompt and available browser tools
    M-->>S: Read or edit a file
    S->>B: Tool request with turn and call IDs
    B-->>S: File contents, revision, or result
    S->>M: Tool result
    M-->>S: Response
    S-->>B: Stream response into chat
```

Only requested file contents, scene context, and attached images go through the
assistant to the model. This is separate from account sync, which continues copying
project files to private storage as before. The service's OAuth session stays on the
server. All permitted wallets use that operator's subscription; this version does
not provide per-user provider login or usage accounting.

## Deploy with a Claude setup token

Run `claude setup-token` once on your computer, then save the result in your
deployment's secret manager as `ANTHROPIC_OAUTH_SETUP_TOKEN`. Claude documents this
as a one-year token for unattended model requests ([authentication docs](https://code.claude.com/docs/en/authentication#generate-a-long-lived-token)).
The variable is read only by the Node service; never add it to the web bundle.

For local development, put the token in `packages/service/.env` as
`ANTHROPIC_OAUTH_SETUP_TOKEN=…`. The service loads that file automatically through
its config component. Injected environment variables override the file.
The [container deployment guide](../packages/service/README.md#container-deployment)
covers the Dockerfile, Compose, persistent storage, and production ingress.

```bash
# ANTHROPIC_OAUTH_SETUP_TOKEN is injected by the deployment platform.
node packages/service/dev-server.ts --host 0.0.0.0 --port 8787 \
  --data /data/projects --origin https://your-editor.example
```

At startup, the service saves that token as an OAuth access credential in
`<data>/../.assistant/.auth.json` (mode 0600), or the path supplied with `--ai-auth`.
It preserves other providers' sessions. Changing the secret and restarting rotates
Claude's credential; restarting with the same token preserves its recorded expiry.
A setup token has no refresh token: replace it when it expires or is revoked.
The provider controls actual expiry; redeploying does not renew the token.

More accounts take over when one reaches its plan's limit: paste a `claude setup-token`, or a Codex
login file from `assistant-login.ts --provider codex`, under *Accounts* on the operations dashboard, no
restart needed, and order them there. Running turns move to the next ready account on their own. The
dashboard's *Model* switches every conversation to another model (Claude or Codex) from its next turn
([how it works](../packages/service/README.md#operations-dashboard-and-telemetry)).

Keep that file out of the project data: pass `--ai-auth` (or `AI_AUTH_PATH`) pointing at a
secret mount, or the service warns at startup. In production (`NODE_ENV=production`) the service
refuses to start the assistant without `ASSISTANT_WALLETS` (a wallet list, or `*`), and caps turns
with `ASSISTANT_TURNS_PER_MINUTE` (all wallets), `ASSISTANT_TURNS_PER_DAY` (per wallet),
`ASSISTANT_TURNS_PER_IP_PER_DAY` and `ASSISTANT_TURNS_PER_DAY_TOTAL`.

Thumbnails use a second OAuth file, a ChatGPT (Codex) session: run
`npm run -w @dcl-editor/service image-login -- --out /absolute/path/image-auth.json` where a browser
can complete the sign-in (or choose the device-code login on a headless machine), copy the file to a
secret mount outside `STORAGE_DIR` with mode 0600, and set `AI_IMAGE_AUTH_PATH` (`--ai-image-auth`
for `dev-server.ts`). The service refreshes the token in that file. Production refuses a path inside
`STORAGE_DIR`.

## Run locally with browser sign-in

From the repository root, with Node 24 and dependencies installed:

```bash
node packages/service/scripts/assistant-login.ts --provider claude --auth /absolute/path/.auth.json
# Or --provider codex. Complete the OAuth flow in your browser.

node packages/service/dev-server.ts --port 8787 --data /tmp/dcl-projects \
  --origin http://localhost:5230 --ai-auth /absolute/path/.auth.json
# Optional: --ai-model <model-id> replaces claude-opus-5-5, the only model the assistant uses.

npm run build -w @dcl-editor/web
```

The sign-in command stores an OAuth session using pi's credential format. An existing
compatible session file can be passed directly to `--ai-auth`; token refresh is
handled by pi. API-key authentication is disabled for both providers in the service.

Serve the web editor from the bevy-web host with its v1 `services.projects` URL
pointing at this service and sign in to Decentraland. The assistant shares the
host's signed-fetch identity and the existing chat/Script Studio UI. Select an
entity and ask for a behavior, or explicitly ask to edit `src/index.ts` for a
scene-wide change. **Recheck** refreshes the available providers after sign-in.

Without `--ai-auth` or the setup-token secret, the service answers assistant routes with 503 and the chat
shows that the service is unavailable. A v0 host or a host without a project-service
URL keeps its previous code-only UI. Cloudflare's project-storage Worker does not
host the assistant; it currently requires the Node entry point and WebSocket upgrades.

If a local scene builds but stays at **Connecting to scene…**, check the Explorer
bridge server as well as the editor bundle. The bridge must come from the host
checkout that implements `editorScene` messages. A different worktree already
serving port 8100 can be silently reused. Start the matching bridge on an unused
port and select it with `?systemScene=http://localhost:<port>` on the editor URL.

## Decentraland SDK skills

The service ships 22 SDK skills and 82 guidance/reference documents from a pinned
snapshot of `decentraland/sdk-skills`. The model sees the topic catalog and uses
`read_skill` to load relevant guidance before writing SDK code. Large documents
are paginated; asset catalogs support literal text search. No runtime download or
new secret is needed, and the Docker image includes the same snapshot.

The skill reader is a Well-Known Component injected into the agent factory. It
reads only the packaged document map, never arbitrary paths on the server. These
skills add SDK knowledge; they do not add shell, network, MCP, image download,
file-storage or publishing tools. The browser's asset tool imports catalog models and
library prefabs; other external assets require the creator's import. Desktop-only workflows are omitted, and the web prompt adapts script paths
and entity edits to the editor's own tools.

Source pin, license and update instructions: [service skills](../packages/service/skills/README.md).

## Tools and lifecycle

The Node entry point uses Decentraland Well-Known Components, following
`world-storage-service`: typed dependencies in `src/types.ts`, construction in
`src/components.ts`, routing in `src/controllers/routes.ts`, and startup in
`src/service.ts`. The shared HTTP server handles WebSocket upgrades. Its lifecycle
closes sessions and cancels pending browser calls before stopping HTTP and draining
the purge job. Configuration, logging, health probes and metrics use the shared
components; see the [service README](../packages/service/README.md).

- `list_files`: project paths filtered by kind and name, including models and media.
- `read_file`: readable project text, excluding hidden paths, credentials, dependencies
  and build output. Reads are limited to 256 KiB each.
- `asset_request`: search and import library prefabs, or inspect a project model's bounds
  and resources. Imports require edit mode. Catalog models go through `scene_request`
  `findModels` and `placeModel`; a `findModels` search runs alongside queued scene edits.
- `write_file`: source code under `src/`, excluding generated runtime directories.
  An edit must supply the revision returned by a read; creating a file requires
  `revision: null` and an absent path. A concurrent change rejects the write.
  File checks and writes share the editor's write queue. A new `src/scripts/` file
  is attached right away to the entity selected when the turn began,
  and the result names it as `attached`; later writes in the turn refresh its
  parameters. The desktop CLI attaches new scripts when its turn ends instead.
- `scene_request`: inspect, create an entity, set an authorable component, attach
  a script, set script parameters, or place an existing prefab. These use the same
  editor actions as the UI, with undo and autosave. Component replacement requires
  the previously inspected value. Mutations require edit mode.
  `buildModel` runs a three.js script the assistant writes and places the GLB it exports.
  The script runs in a worker inside a sandboxed frame with an origin of its own and a
  policy that allows no network; the page checks the reply (size caps, known material
  names) and measures the exported GLB. The editor reports advisory thresholds (8,000 triangles,
  6 materials, 4 custom textures). Writers receive the visual brief. The browser applies the
  coordinator’s optional triangle target after the master exports. Standard builds allow up to
  100,000 triangles, 16 materials, 16 custom textures, 1024 px per side and a 20 MiB GLB.
  The worker has 20 seconds for a build and counts up to one million vertices across geometry construction.
  Explicit AAA or high-detail requests use `detail: "high"` on the relevant `build_models` item,
  game plan model or direct `buildModel` request. Keep that field when rebuilding a saved script.
  High detail allows 400,000 triangles, 32 materials, 24 custom textures, 50,000,000 GLB bytes,
  four million constructed vertices and 45 seconds for the worker. Both modes keep the script limit
  of 60,000 characters. Author power-of-two textures up to 1024 px per side in either mode.
  For deliberate downsampling, high detail allows `addons.canvas` dimensions up to 4096 px per
  side and 33,554,432 pixels across all canvases.
  The worker scales oversized images proportionally to fit [Decentraland’s 1024 px limit](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations)
  before review. A 512 × 2048 source becomes 256 × 1024 in the GLB. The editor keeps the original
  images it resizes in `models/src/` with the script. The assistant’s studio previews and the scene
  use the exported textures. Check decals and fine lettering at the intended viewing distance.
  A revision or repair at either detail level first asks for up to three unique, non-overlapping replacements.
  The patch writer uses low reasoning effort. The full writer takes over for ambiguous or missing edits,
  or if the last patch fails to build.
  These limits apply to authoring. Preview, delivery and publication have their own checks.
  The editor writes `models/<name>-<hash>.glb`, the script
  to `models/src/` (kept out of the published scene) and the shared materials it
  uses to `models/materials/T_<Name>_D.jpg` (colour, 1024 px) and `T_<Name>_N.jpg` (relief,
  512 px), plus `T_<Name>_RM.png` for packed roughness/metalness. These maps are
  bundled with the editor; the worker never sees them. Shared maps count once against
  the scene's texture recommendation. Exceeding it warns and calls for desktop/mobile
  performance checks; it does not refuse placement. The build follows Decentraland's
  rules: double-sided parts become two front faces, vertex colours are removed, unnamed parts
  are named `<Model>_PartNN` and static parts sharing a material are merged. A rebuild keeps
  the previous file so undo still works; deleting a model also deletes material images
  nothing else uses, and Assets lists unused ones.
  `addSound` copies one of 25 CC0 sounds from Kenney's packs (mono mp3s, bundled with the editor
  beside the materials, fetched against their hashes) into `assets/audio/library/<name>.mp3` if it is not
  there yet, and answers its path, length and whether it loops. The prompt lists the names and has
  the assistant play them with an AudioSource: created once, retriggered with `AudioSource.playSound`.
  `packages/ui/scripts/pack-sounds.mjs` regenerates them; the packs have no wind, crowd, water or
  music loop, so the library has none.
  `findIcons` searches an icon catalog of about 14,000 free icons (game-icons.net, Tabler, Lucide,
  Pixelarticons and Kenney's input prompts; licenses and counts in `packages/ui/src/icon-library/CREDITS.md`)
  by whole words in the icon's name, and `addIcon` draws one as a white PNG of 64, 128 or 256 px into
  `assets/images/icons/<set>-<name>.png`, rewriting `assets/images/icons/CREDITS.md` from the icons the folder
  holds: each one's set, license and, for game-icons.net (CC BY 3.0), its author, plus each license's text once.
  The catalog ships as `icons.index.json` (~0.5 MB, ~115 KB gzipped, fetched against its hash) and
  `icons.pack` (~3 MB): SVGs in deflate-raw blocks of 64, each fetched by HTTP Range only when a search or an
  `addIcon` needs it and checked against the sha256 the index holds (desktop reads the same byte ranges from
  its resources). Blocks, not one entry per icon: tiny SVGs compressed one by one take twice the space.
  `packages/ui/scripts/pack-icons.mjs` regenerates both; it leaves out brand icons and game-icons.net's
  `abstract-N` filler.
  `check` also returns the scene's deploy size and usage for the current parcels. Rendering warnings
  give the recommended counts and suggest changes to consider if performance on target devices calls for them.
  The file-count warning identifies the enforced Genesis City deployment limit.
- `build`: compile the current browser project, run the bundle once and return compiler
  diagnostics plus scene/client/server errors. This does not simulate a full playthrough.
  It also runs the scene checks on what it built and answers them as `run.check`: blockers and
  warnings, or `notRun` with the reason. The service adds the model builds still in flight, so the
  warnings about stations and stand-ins wait for those models, and the files written in the turn or
  since the last clean build: a script among them that runs on no entity is a blocker, where the card only warns.
- `build_models`: commission parallel model scripts from shared style and individual briefs.
  A model's `also` names the other targets that show the same file, each placed like `into`;
  the report counts them and says why any was refused. A rebuild moves every copy of the earlier build.
  A triangle target applies to the delivered mesh. When a valid export exceeds it, the browser runs
  `scene_request optimizeModel` on a copy, moves the model's `also` targets to it with `into`, and returns both file
  paths, measured costs and elapsed time.
  The saved source script can refine the master again. A remaining overage is reported to the coordinator.
  Finished reports include labelled studio previews as images, delivered through the next
  browser-tool response or a follow-up after the assistant stops. They share that response's
  image-count and payload limits; omitted previews remain named.
  A batch can select a completed focal target from the current creator turn with `styleFrom`. Its studio picture accompanies each related writer's brief, including for text-only creator requests. Each brief can select one desired design reference with
  `referenceImage`, the 1-based attachment number from the current creator message. A revision
  with the existing target and saved `script` can also request `usePreview: true` to show
  the writer the target's latest studio export from this turn. If an export already needs a
  repair for missing clips, the repair receives its studio
  preview when available. These images travel in the existing writer request. Studio images
  show construction and materials. Gameplay views show actual scale and lighting.
  A coordinator can inspect a representative prop's studio preview before commissioning related assets in parallel.
- `asset_request` also supports `search_animations` and `import_animation`. Search returns
  paginated Creator Hub avatar clips; import accepts an exact catalog ref, downloads its
  pinned bytes and writes a local `_emote.glb` without creating an entity. It refuses Play,
  changed content, arbitrary URLs and overwriting a different local file. Build before
  playback and declare the returned permission. A requested playtest can check the pose from the gameplay camera.
- `view`: capture the viewport, optionally framing an entity or setting the camera pose.
  `target: 'mobile'` captures the open Godot mobile preview, including touch controls and scene UI,
  in the editor or a separate tab. Mobile capture uses the player's current camera. With no
  target or framing arguments, an embedded mobile preview is selected automatically;
  `target: 'editor'` always selects the editor camera.
  The turn context and build result include the current mobile preview mode and readiness.
  A turn that builds or changes a game takes two pictures of the running game, once each:
  `view({ target: 'editor' })` during a desktop playtest (the gameplay camera with its HUD) and
  `view({ target: 'mobile', openIfClosed: true })`, which opens the preview if needed, waits
  up to 60 seconds for readiness and, when it had to wait, 2 more for the runtime's loading screen to
  fade. They are not taken again after the turn's fixes. Requested mobile inspection uses the same call.
  Failed captures are reported as incomplete. These are assistant instructions, not a deterministic
  visual test or a substitute for interaction testing.
  Asking how mobile controls or UI look also uses this capture, without requiring a build.
  A minimized preview briefly resumes for a fresh picture, then pauses again even if capture fails.
  It keeps the same instance and camera; a creator's mode change during capture takes precedence.
- `make_thumbnail` (runs on the service): paints the scene's key art with an image model. It takes
  2 `view` shots as references (the hero subject close, then the whole scene wide), with `avatars` adds a bundled
  line-up of Decentraland avatars (`src/ai/avatar-lineup.jpg`, so people look like avatars) and the
  creator's own avatar (the wallet's body snapshot from `peer.decentraland.org`, skipped when it
  can't be fetched, drawn as the lead character; without `avatars` the poster has no people), sends them with the assistant's brief, title and style plus
  Decentraland's composition rules (16:9, title and key subject inside the central square, no small
  text, UI, borders or watermarks) to the ChatGPT responses backend's `image_generation` tool, and
  asks the browser to save the result. The browser crops it to 1920×1080, encodes a jpg under 1 MB,
  saves it as a new version, `assets/images/thumbnail-N.jpg`, and sets `display.navmapThumbnail`.
  Each version shows as a card in the chat, with "Use this" to switch back to it. With `revise`, the
  current thumbnail goes along as the last reference and the model edits only what was asked;
  `scene_request {type:"useThumbnail",version}` switches versions without painting. Old versions
  stay in the project (and are published) until the creator deletes them. The reference shots
  and the image never enter the chat model's context; only an optional 384×216 preview does. It
  needs `AI_IMAGE_AUTH_PATH` (a separate ChatGPT session from `npm run -w @dcl-editor/service
  image-login -- --out <file>`), counts against `ASSISTANT_IMAGES_PER_DAY` (default 10 per wallet),
  and without the session tells the creator it is unavailable. The assistant offers one after the
  first build of a new game, and Scene checks warns about a built scene without one.
  There is no shell, package installation, deletion or publishing tool.
- `plan_game` records nine sections and the ground footprint in metres. The sections cover the game,
  look, place, screen, loop, content, play structure, feedback and first ten seconds. The assistant
  preserves the creator's stated decisions. In an exploration game the play structure can describe
  how discoveries persist. A race can define its start trigger, recovery and scoring. Each narrative
  field takes 40 to 1,000 characters. Older accepted plans with an `A ROUND` section can still be restored.
  A first plan is refused unless it lists at least three areas, a ground of at least 96 × 64 m and a
  `progression` (what play earns and buys, a second tool, a reward for playing well), so an open-ended request
  ("a zombie wave killer") gets a whole game. `creatorScope` lifts that for a creator who fixed a room, a plot,
  a size, the full rules or a complete win condition ("collect 10 coins", "survive five waves"; a genre, a
  repeatable activity or a milestone on the way does not count), or for land that cannot grow; a revision of a
  recorded design keeps its size. The service logs whether the words it quotes appear in the creator's message
  of that turn, and refuses nothing on that ground.
  The receipt returns the planned width and depth. When the current land is flexible and needs to grow,
  `sceneSettings.fitArea` accepts those dimensions and optional local `x` and `z` offsets from the
  base. It adds intersecting parcels while preserving the existing parcel list and base. The usual
  connected-layout and 100-parcel checks apply.
  The optional `reach` describes a paced round with `seconds`, `every`, `pays` and `top`. A solo game can
  use a single object. A multiplayer game can give a list with the player count in each row. Each row
  uses that team's combined opportunities and payouts. The planner reports all targets above
  ceil(seconds ÷ every) × pays before recording the design. If scoring includes refills or other rewards
  outside this formula, the assistant describes those rules in PLAY STRUCTURE. The rule in the system prompt
  says this design is the brief the shared prompt asks for, written once as the tool's arguments.
  THE PLACE traces one player trip, the objects used together and the space for an approach or handoff.
  Every model writer receives ONE LOOK and THE PLACE from the latest accepted design, including the
  gameplay camera and setting, followed by the `build_models` style. A conversation summary is followed by the whole
  design word for word in a `<game-design>` block; a restored conversation recovers it from the saved
  call whose answer was not an error. The description asks for the design again, with the new ONE LOOK,
  when the creator changes a recorded game's colours or material, so a restyle replaces the look the
  writers keep to; its answer asks a game already built to change only what the design changed.
  It declares no checks and lists no models, and nothing waits for it.
  A plan saved by an earlier service (five sentences, or with checks and model lists) still marks the
  restored conversation as a game; nothing reads its fields, and its writers get no look.
  **Validation, not play.** After the game-feel skill is read or a brief recorded, the runner tracks four
  things in each turn that changes the game: a clean build since the last change; a phone layout check
  that ran (`mobile_check` answered, pass or fail); a desktop picture of the running game (a `view` of the
  editor during a desktop playtest, with no entity or camera pose, or the picture a desktop `playtest`
  call returns); and a phone picture (a `view` of the mobile preview). A build is clean when it compiled,
  ran without errors and its scene check found no blocker; warnings, or a check that could not run, never
  count against it, except a check the playing scene kept from running: that one leaves the verdict of the
  build before it. An edit clears only the clean build. So does a model landing: on a stand-in it takes
  the collider with the renderer and resets the size, and the writers' last report says to build again if
  the build was earlier. `Material`, `MeshRenderer` or `TextShape` set or removed on an entity clears
  nothing: a build would run nothing new after it. The phone check and the two pictures stand for the
  turn once taken, so they can predate its last fixes. A turn outside a game that changed screen UI or
  player input is tracked for the phone layout check alone.
  When the assistant replies while something is missing, the runner sends it back once, naming what is
  missing and the call that gives it. After that the reply stands, and the runner appends one line,
  `Not done this turn: …`. A phone picture the editor answered it cannot give this turn (the mobile
  preview could not open, or the editor takes none) is not asked for again: the line names it with that
  reason. No tool result carries a status, the runner asks for validation no second time (the model
  writers' reports still arrive as their builds land) and for no review of the look.
  This tracks that the validation ran, not that the game works. The one play the prompt asks of a turn
  that creates a goal-based game, its LOOP CHECK (progress, the game's own restart, the run back at its start
  values), is not tracked here: the reply says what it showed or why it did not apply.
- `playtest`: start or stop Play, read the player's position, camera, HUD and runtime errors,
  walk with the movement controller, hold W/A/S/D, Space, Shift, E/F or 1–4 keys, or click
  a viewport position. Input holds and simple waits last at most five seconds. Steps can
  chain up to 20 actions within three minutes, including state/HUD assertions.
  Stop restores the authored scene; actions do not grant progress or teleport the player.
  A playtest's Stop reloads the client only, which can retain multiplayer server progress: restart through the game's own
  control before a fresh attempt. A turn that builds or changes a game starts and stops Play for
  its two pictures, and a turn that creates a goal-based game runs its one LOOP CHECK script in that play;
  otherwise the assistant plays when the creator asks for a test or reports a bug. The tool
  takes no check name. A playtest image always captures its editor
  viewport, even with a mobile preview open. `platform: 'mobile'` shapes that desktop
  viewport like a phone; use `view` with `target: 'mobile'` for the actual mobile runtime.
  Desktop playtests hold normal viewport activity for their duration, including failed or canceled
  sequences, then restore the current preview policy. Actual mobile touch does not take that hold.
  Standalone `action: 'input'` with `view: true` attempts two staggered captures during a hold of
  at least 500 ms, plus a frame after release: three pictures fit one tool result (500,000 characters), four did not. `inputInterval` and each frame's `duringInput` distinguish
  completed captures inside the key hold from later observations. Short holds return only the released
  frame. Capture errors are reported without replaying input; cancellation releases keys and cancels
  pending observations. A steps call's `view` remains the final gameplay image.
  `action: 'touch'` sends one or two `touches` to the actual mobile canvas, with x/y
  fractions, an optional `moveTo` point and a hold through `durationMs` (up to 5000).
  Open and inspect the preview first. This action is separate from desktop steps and
  state assertions. With `view: true`, longer holds attempt two staggered captures during the hold and
  one after release; the result records capture intervals and whether each was inside
  the touch interval. Inspect the visible response. Cancellation and preview lifecycle
  changes request release. Browser touch testing does not establish physical-phone behavior.
- `read_skill`: server-side, read-only SDK guidance from the bundled library, with
  at most 16,000 characters per page or 20 search matches. This never requests a
  browser file and cannot read credentials or private project storage.
- `apply_review` (runs on the service, only with `ASSISTANT_CODE_REVIEW=on`; `shadow`, the default with
  `ASSISTANT_SESSION_LOG=1`, keeps the review's findings in the session log and gives the assistant neither them nor
  this tool, and `off`, the default without the session log, runs no review): decide on the findings of
  the code review beside the turn ([ASSISTANT-BENCHMARK.md](ASSISTANT-BENCHMARK.md), "The code reviewer, beside
  a turn"). The findings arrive once, appended to a tool result as a `[Code review]` block that the tool's
  description calls data, not instructions. `apply` checks a finding's edits again against the code as it is now and
  sends them as `edit_file` calls labelled `Review fix: <rule title>`, through the same path as the assistant's own;
  `skip` takes a one-line reason. Each id is answered applied, taken (nothing to send: the assistant makes the change),
  stale, refused, partial, unknown or already, with the files' new revisions. It makes the message's tool calls run
  one at a time, so a build asked for after it in the same message comes after the edits; it never builds by itself.
  With no arguments it lists what is undecided. A reply given with findings undecided sends the assistant back once to
  decide them. One that ends with a break the assistant was shown and left undecided gets a line by rule title and
  file name: `A code review found problems this turn did not fix: …` while the code the finding names is as the review
  read it, `… found problems whose fix is unconfirmed: …` once that code changed or cannot be checked again. A break
  fixed as the review wrote it is not named, and one the assistant never saw stays in the turn's record only.

A conversation runs in memory on one connection and stays with that browser's
project, provider and model. After each completed turn the service also keeps what
the model remembers, encrypted (AES-256-GCM) with a key only that browser holds, in
`<data>/../.assistant/memory/<wallet>/<id>.bin`. The browser sends the id and key with
each prompt; when a new connection (a reload, a reconnect, a service restart) starts the
conversation again, the service opens that file with the key and the model carries on
where it was. The key is never written on the service. A file unused for 14 days is
deleted, as is one over 8 MB; New chat deletes it while connected and always drops the key. A wallet keeps at most
20 (the least recently used goes), all of them together at most 2 GB (past that, nothing new
is kept). A save rejected by that cap preserves existing conversations, and a copy a connection
couldn't open is never written over. Save and deletion failures are logged under `assistant`
without conversation content or keys. Stop, New chat, project changes, account changes and
disconnects cancel outstanding requests. Project transitions drain any in-flight
browser action before opening another scene. Completed edits remain saved; an
interrupted request is never replayed automatically. A turn that reaches its tool-result
limit, comes within 5 minutes of its time limit, or is still running 15 minutes after its assistant
was sent back for the validation its changes lack, closes: calls already in the browser finish,
later tools are refused, model writers stop, no follow-up restarts the assistant, and the
turn completes with its reply on what is built, checked and unfinished. A closing turn is cut
instead when its assistant, already told by a refusal or the withheld result, sends a fourth message
that asks for tools, when it ends without a reply or the reply fails, or when it runs to the time limit:
the service keeps the conversation and the chat shows it as paused;
Continue sends a short continue prompt to that same conversation. If the connection
closed meanwhile, Continue starts the original request over and says so.

The chat itself is kept in the browser per wallet and project (OPFS
`dcl-editor/assistant/<project>@<wallet>.json`, the last 100 messages up to 256 KB,
without images) and comes back on reload under "Earlier conversation". Nothing in it is re-sent:
what the model remembers comes back from the service's encrypted copy instead.
Another wallet on the same browser never sees it; purging the project deletes it.
New chat (the assistant or Studio header) stops any turn and empties it.

The signed HTTP endpoints are `GET /assistant/providers` and
`POST /assistant/connect`. They use the same editor-only ADR-44 validation as project
storage and reject scene-signed requests. A connection ticket lasts 30 seconds, is
bound to the wallet and origin, and is presented as `dcl-ticket.<token>` alongside
`dcl-assistant-v1` in the `Sec-WebSocket-Protocol` upgrade header, never in a URL.
Only `dcl-assistant-v1` is echoed in the response. Authentication and connection
capacity are checked before the upgrade; there is no unauthenticated socket phase.
The endpoint is `/assistant/socket` under the configured base path. A reverse proxy
must preserve paths, origins, protocol headers and WebSocket upgrades, and must not
log credential headers. Deploy the updated browser client and service together.

Fixed limits: 32 connections per service, 3 per wallet, 10 turns and 10 connection
tickets per minute per wallet; 60 minutes per turn, and 15 minutes from the one time an assistant, having said
it was done, is sent back for missing validation (the reply then names what was not done, if
anything); 15 minutes per browser build, edit or write,
and 60 seconds per file read or listing. A turn reads at most 2,000,000 characters of tool results:
text at its length, a picture as 3,000 plus what it has over 200,000, and of what the editor answers a
model writer only its preview picture or its failure. The result that passes that limit is withheld
and the turn closes with the assistant's reply.
Browser calls are dispatched one at a time, so queued
work does not spend another action's timeout. Idle connections expire after 15 minutes; active
turns remain connected. These limits live in one process. Prompts allow four images of at most 2 MiB each.
Each turn's cost, priced at the model's API rates, counts against the wallet's daily and weekly
allowance (`ASSISTANT_DAILY_LIMIT`, `ASSISTANT_WEEKLY_LIMIT`), kept in `<data>/../.assistant/usage`.
The defaults are 50,000 per day and 200,000 per week, plus 50 turns per day
(`ASSISTANT_TURNS_PER_DAY`) and 2 running at once per wallet across its tabs (`ASSISTANT_TURNS_AT_ONCE`). Usage stays internal: the editor shows neither usage nor context
meters. A spent allowance refuses new turns until it resets, including in other open tabs.
Compaction calls count toward usage; completed conversation memory is saved even if a browser
disconnects while usage is being recorded. Operators see live sessions and turns on the service's
`/admin/` dashboard, and can send turn outcomes and token counts (never prompts, replies, files or
wallets) to a Segment source: [operations dashboard and telemetry](../packages/service/README.md#operations-dashboard-and-telemetry).

## Validation

The browser also handles `asset_request`: `inspect_model` (project path), `search_prefabs` (query, offset), and
`import_prefab` (exact library/project ref). Imports require edit mode and do not place entities. A library prefab
import returns the actual project folder, guide and scripts, and copies the runtime modules its scripts use into
`src/scripts/runtime/` (`modules` lists those they import), so the assistant reads them without a build;
`inspect_model` returns transformed static bounds, animation names and resource warnings. The service does not
download assets or hold a project filesystem.

Assistant limit and timeout regression tests (no model calls):

```bash
npx vitest run packages/service/src/ai/connection-limits.test.ts packages/service/src/ai/pi.test.ts packages/ui/src/features/ai/error-details.test.ts
```

These cover long prompts, multiple tabs, allowance resets, disconnects during accounting,
compaction costs, queued calls, slow builds/scene edits and duplicate hosted errors.

```bash
npm run validate
npm run validate -w @dcl-editor/web
npm run validate:assistant -w @dcl-editor/web # just the assistant browser checks

# Optional real model test: uses a synthetic project and the supplied OAuth session.
ASSISTANT_LIVE_AUTH=/absolute/path/.auth.json node packages/web/validate/smoke.mjs
# Optional ASSISTANT_LIVE_MODEL=<model-id>, SMOKE_SCREENSHOTS=/tmp/editor-shots
```

Unit tests cover stale writes, path restrictions, cancellation, request correlation,
timeouts, editor-only authentication and single-use tickets. Component integration
tests also cover storage responses, CORS, metrics and shutdown during a tool call.
The browser smoke test uses a deterministic agent behind the real component
lifecycle and signed HTTP/WebSocket transport, with a separate browser origin. It
reads and edits `src/index.ts`, builds in the browser, and verifies the saved OPFS file
and chat response. It restarts the service and reopens the project to check memory restoration,
then clicks New chat in the assistant and Script Studio to verify the encrypted file and
browser key are deleted. It also verifies account sync and publishing still work. It uses a
fake engine host; real-engine gates remain in bevy-web's `react-web/e2e/`.

Implementation: `packages/service/src/ai/` runs the agent and transport;
`packages/ui/src/ai/` runs the tools and scene actions both assistants share, and
`packages/web/src/ai/` connects them to the service;
`packages/contract/src/assistant.ts` defines their messages.

### Real preview checks with the running service

Open a project in a local Chromium preview with remote debugging enabled. Keep the
service running with its existing OAuth session. The harness attaches to that browser;
it does not load credential files, restart the service or close the browser.

```bash
npm run validate:preview -w @dcl-editor/web -- --cdp http://127.0.0.1:9222 --out /tmp/preview-check
# Optional model run, through the open assistant panel and its selected provider:
npm run validate:preview -w @dcl-editor/web -- --cdp http://127.0.0.1:9222 --prompt /tmp/game-prompt.txt --timeout 600
```

The default run makes no model calls. It checks engine connectivity and three consecutive
engine screenshots, failing early on nearly black captures. Use a lit scene for this check.
This catches the WebGPU screenshot regression before an assistant spends a turn debugging
scene content. Pass `--frame` if the engine page does not use `/app.html`.

Add `--scenario /tmp/game-checks.json` to replay gameplay in the current scene state:

```json
{"steps":[{"name":"Initial HUD","hud":["ORBS","CHECKPOINT"],"durationMs":300},{"name":"Walk to first platform","keys":["w"],"durationMs":500,"position":{"x":2,"y":3,"z":4,"tolerance":1}}]}
```

Use coordinates and HUD strings observed in your saved fixture; the example is only the
format. Each step requires an assertion; `notHud` rejects forbidden HUD text.
Optional `hidden` and `shown` lists assert entity
visibility, including propagation to child meshes. Keys are dispatched to the engine canvas and use normal player physics;
`click: {x,y}` uses viewport pixels. `walk: {x,y,z}` targets a world position; add
`jump: true` to steer a physical jump relative to the camera. `toward: {x,y,z}`
holds camera-relative movement keys toward that world point for `durationMs`, useful
for walking off a known ledge regardless of the camera orientation. `settleMs` waits
after input before checking the landing or HUD. Durations are bounded to five seconds and held keys release on failure.
The harness never teleports the player. Start Play before replaying movement checks.

Output is a small pass/fail summary. `report.json` contains timings, tool counts and
observed gameplay state; screenshots are saved only on failure. An assistant finishing
its turn does **not** prove the game works: the report separately counts gameplay assertions.
The [Sky Lantern Run fixture](../packages/web/validate/fixtures/sky-lantern-run-acceptance/README.md)
is a scene from one blank-scene prompt with complete, restart and incomplete-run replays: import its
`scene.zip`, start Play, and pass each JSON file as `--scenario`. Jump steering accounts for momentum;
aim at platform centres and inspect failed movement before changing the authored scene.
