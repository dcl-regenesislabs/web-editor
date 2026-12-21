---
name: verify
description: Prove a change to the web editor works by running the real thing - the validate gate, then the editor and its 3D view in a browser on a hardware GPU, with screenshots. Use before reporting any change done, when asked to verify, check, test or reproduce something in the editor, and when reviewing a change someone else made.
---

# Verify a change in the web editor

A change is not done because the code reads right or the unit tests pass. It is done when the
gate is green **and** you have looked at the affected screen in the running editor. Report what
you ran and what you saw; say plainly what you did not check.

## 1. The gate

```bash
npm install
npm run validate        # lint, typecheck, unit tests, build. Must pass.
```

Run `npm run validate -w @dcl-editor/web` as well when the change touches the hosted page
(scene list, new scene, import/export, publish): it builds `packages/web` and walks it in headless
Chromium against a fake host, no engine. Node must be 24 or another even release (`validate`
refuses odd ones). A failing or flaky test is fixed or removed, never retried until it passes.

## 2. Start the editor with its 3D view

The 3D view is the Bevy explorer from `decentraland/dcl-one`. Its engine comes prebuilt from
npm; do not compile Rust for an editor change. Keep the explorer checkout outside this
repository. From a fresh machine, in order:

```bash
# the explorer at the commit the published engine was built from, and the engine itself
mkdir -p /tmp/ext && cd /tmp/ext
v=$(npm view @dcl-regenesislabs/bevy-explorer-web dist-tags.next)
git clone https://github.com/decentraland/dcl-one dcl-one
cd dcl-one && git checkout "${v##*commit-}"
# the movement scene's animations are in Git LFS (needs git-lfs: `git lfs install` once); without them the avatar does not animate
git lfs pull --include "rendering/bevy-explorer/source/movement-scene/**"
mkdir -p /tmp/bew && npm pack "@dcl-regenesislabs/bevy-explorer-web@$v" --pack-destination /tmp/bew
tar -xzf /tmp/bew/*.tgz -C /tmp/bew
mkdir -p rendering/bevy-explorer/source/deploy/web/engine
# every pkg* folder: the engine, the scene runtime and the scene sandbox's (pkg-guest, pkg-rewrite)
cp -R /tmp/bew/package/engine/pkg* rendering/bevy-explorer/source/deploy/web/engine/

# the explorer's HUD, bridge scene and movement scene: pnpm, not npm (npm fails on workspace: dependencies)
cd rendering/bevy-explorer/source/react-web
pnpm install
(cd bridge-scene && pnpm install)
(cd ../movement-scene && pnpm install)

# this repository's stack, in the background, logging to a file
cd <this repository>
npm run dev -- --bevy /tmp/ext/dcl-one > /tmp/stack.log 2>&1 &
```

The first start builds the editor (about a minute); `--no-build` skips that on a restart.
Ready means the log shows the service on `:8787`, the bridge scene on `:8100`, the movement
scene on `:8101` and vite on `:5173`. `npm run dev` refuses to start, and says what to run, when
an engine folder or the HUD's or bridge scene's pnpm install is missing; a missing movement-scene
install or LFS pull is a warning, and the player will not move until it is done. If the page stops at "Starting... 0%" or vite reports a missing export
from `./pkg/webgpu_build.js`, the explorer checkout and the engine are from different commits.

## 3. Open it on a hardware GPU, headed

The engine needs a real GPU and a visible window. Headless Chrome, and a background tab,
fall back to a software renderer or stop rendering. Start Chrome headed with WebGPU enabled
and a DevTools port, then confirm the page's adapter before trusting anything you see:

```js
(await navigator.gpu.requestAdapter()).info   // vendor and architecture
```

A vendor of `google` with architecture `swiftshader`, or `llvmpipe`, is software: stop and
say so. Open `http://localhost:5173/?editor&editor-features=experimental,advanced`.

## 4. Drive it

The editor's panels are HTML: find controls by their role and label. The explorer draws its
own screens (welcome, login, avatar, the Create page) on a canvas with no elements to find:
take a screenshot, read it, and click by position. With
[`agent-browser`](https://github.com/vercel-labs/agent-browser) attached to that Chrome:

```bash
agent-browser --cdp 9222 snapshot -i                  # HTML controls, with refs
agent-browser --cdp 9222 click @e3
agent-browser --cdp 9222 screenshot /abs/path/shot.png # absolute path
agent-browser --cdp 9222 mouse move 245 379 && agent-browser --cdp 9222 mouse down left && agent-browser --cdp 9222 mouse up left
```

From a fresh profile to a scene, with no wallet: **Play as guest**, **Continue**, type a name,
tick the terms box, **Jump in**; on the Create page, **+ New scene**, which opens a new Blank scene in the editor.
Positions depend on the window size, so read them from your own screenshot. The editor is
ready when the left panel shows Scene, Prefabs and Assets, the toolbar is across the top, the
Inspector is on the right and the scene renders between them.

After editing the editor: `npm run build -w @dcl-editor/web`, then reload. A change under
`packages/scene` also needs `npm run export-static -w @dcl-editor/scene`.

## 4b. Capture a feature's screenshots in one command

Clicking through sign-in, a new scene, the prefab library, the inspector and Play by hand is
hundreds of browser calls. `scripts/capture/capture.mjs` runs the same path from a scenario file and saves the
screenshots, printing each path:

```bash
node scripts/capture/capture.mjs scripts/capture/scenarios/health-leaderboard.json \
  --out /abs/path/shots --bevy /tmp/ext/dcl-one
```

It uses the stack on `--page` (default `http://localhost:5173`) and the Chrome on `--cdp` (default
9222) when they answer; otherwise it starts them as sections 2 and 3 do and stops them at the end:
`npm run dev` on the slot `--page` names (port 5173 + 100 × slot), and `fleet-chrome start` where
it exists, else a headed Chrome with fleet-chrome's flags, which on Linux run the GPU process outside
its sandbox. `--keep` leaves the windows, Chrome and the stack up to look
at. It refuses a software WebGPU adapter. Each run signs in a fresh guest in a fresh browser
context and makes a new scene, so runs do not depend on each other. A failed step saves
`failed-step-<n>-<window>.png` and exits 1; Ctrl-C and a crash stop what the run started too. Rebuild after editing the editor before capturing: the
page must carry this checkout's `packages/web/src/shell/automation.ts`.

A scenario is JSON: `scene` (`player`, the host's name; the scene is always a new Blank one, as
"+ New scene" makes) and `steps`, each with one action. Points are metres from the scene's base parcel corner, as
the inspector shows a root entity.

| Step | Does |
| --- | --- |
| `{"place": "leaderboard", "name": "…", "position": {x,y,z}, "params": {…}}` | places a prefab from the library (the folder name, e.g. `health-respawn`) and sets its params |
| `{"set": "Kills Board", "params": {…}}` | sets params on an entity already placed |
| `{"tool": "write_file", "args": {…}}` | runs any of the assistant's tools with those arguments: write a script, then `scene_request` `attachScript` to put it on an entity (`game-screens.json` does) |
| `{"play": true}`, `{"stop": true}` | Play and Stop, as the assistant's playtest does |
| `{"guest": {"at": {x,y,z}}}` | opens a second window as a guest player on the same preview realm (`true` leaves it at spawn) |
| `{"move": {x,y,z}, "window": "guest"}` | walks a player there |
| `{"aim": {x,y,z}, "from": {x,y,z}}` | puts the host at `from` with the camera on the point, and checks the camera faces it |
| `{"click": [0.5, 0.5], "window": "host"}` | a left click at fractions of the view (`[0.5, 0.5]` is the reticle) |
| `{"key": "E", "ms": 200}` | holds E or F on the host |
| `{"wait": 2000}`, `{"waitFor": "HUD text", "ms": 10000}` | waits a time, or for text on the host's HUD |
| `{"shot": "2-hit", "window": "guest"}` | saves `<out>/2-hit.png` of that window; a host shot before Play first waits for the scene's build, so what was placed is drawn |

The worked scenario, `scripts/capture/scenarios/health-leaderboard.json`, uses prefabs on main. It places Health &
Respawn, Run Progress (its HUD shows each player's health), a Leaderboard titled Kills drawn as a 2D
overlay, and a Video Screen as something to aim near, then shoots the editor. It presses Play, waits
for the board's "No scores yet", brings in a guest, turns the host to a point beside the screen,
clicks, and shoots the host and then the guest. It takes about a minute and a half once the stack
is up.

How it works, and its limits:

- The editor's part runs through the assistant's own tools (`scene_request`, `playtest`, `read_file`).
  `packages/web/src/shell/automation.ts` puts them on `window.__dclEditorAutomation` only when the
  page URL has `editorAutomation`. The explorer names that parameter in an "Unrecognised link
  parameters" notice, which the script closes.
- A guest needs the host's preview realm, which lives in the host context's cache. The script copies
  it into the guest's context, then opens `?realm=<preview>&guest=1`.
- On the local preview each window draws only its own avatar: the two players share the game
  server and its state, but neither sees the other's body. Check two-player effects in the game's
  state (`playtest` status) or its HUD, not by looking for the other avatar.
- `aim` turns the player's camera through the editor scene's `movePlayerTo` with a camera target.
  The guest has no editor, so only the host aims. In third person the point aimed at is behind the
  avatar's head on screen: aim beside what a picture has to show.
- The Leaderboard's 3D panel cannot be read in a screenshot; its 2D overlay can, and `waitFor` can
  wait for its text.
- Tool calls run one at a time, each within the assistant's own deadline for that tool, and the run
  ends the way an assistant turn does (a mobile playtest is left). Moves walk with `/walk_player_to`; the published
  engine has no `/move_player_to`.

## 5. Evidence

For anything a person would see:

- a screenshot of the affected screen **before** the change, on the base commit;
- the same screen, same steps, **after**;
- a pixel difference of the two when the change is small
  (`agent-browser --cdp 9222 diff screenshot --baseline before.png`).

Look at your own screenshots before describing them. Then report: the commands you ran and
their result, the adapter the page had, what each image shows, console errors that matter,
and what you did not verify. Stop what you started.

## What failure looks like

| You see | It means |
| --- | --- |
| `EBADENGINE` on `npm install` | Node is not 24 |
| the welcome screen, never the editor | the canvas clicks did not land; screenshot and re-read positions |
| a grey or black centre with the panels around it | the engine did not start, or it is not rendering: check the adapter and that the window is visible |
| "Starting... 0%" forever | engine and explorer checkout from different commits |
| "Verifying your account..." forever, the log repeating "scene runtime failed to load" | an engine `pkg*` folder was not copied |
| a software adapter | the screenshot proves nothing about rendering |
