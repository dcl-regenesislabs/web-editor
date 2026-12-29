# The web editor

The scene editor in the browser: **Create** in the Decentraland web explorer opens it, the
creator builds a scene with the assistant, plays it (with an authoritative server when the
scene has one) and publishes it to a World. Start here; the other docs go deeper.

## Two repositories

| Repo | What lives there |
|---|---|
| `dcl-regenesislabs/bevy-editor` (this one, private) | The editor: UI (`packages/ui`), the in-engine editor scene (`packages/scene`), the web shell (`packages/web`), the project + assistant service (`packages/service`), the shared types (`packages/contract`). |
| `decentraland/dcl-one` | Decentraland's monorepo. The engine (Rust, wasm in the browser) and the web explorer live in `rendering/bevy-explorer/source` (`react-web` is the HUD); `apps/ui3/src/play` is the HUD's copy that `decentraland.org/play` runs. Both host the editor: `features/editorHost` (the host contract, signing, the pin), the preview realm in the service worker (`deploy/web/PREVIEW_REALM.md`), and the headless scene server (`deploy/web/engine/headless.*`, `src/headless`). `decentraland/bevy-explorer` is archived: its PR numbers below are history. |

They meet at one contract, `window.__dclEditorHost` ([`HOST-CONTRACT.md`](./HOST-CONTRACT.md),
`packages/web/README.md`): the explorer gives the editor its services, signing, the engine
console and the preview server; the editor never holds a key.

**Fix things where they belong.** We own the engine, the explorer and the editor. When the
editor hits an engine or host limit, fix it in dcl-one with its own PR instead of working
around it here (example: tweens ignored Pause until the engine fixed it, bevy-explorer #1445).

## How a change reaches players

1. Editor PR merged to `main` here. `web-package.yml` publishes a snapshot of
   `@dcl-regenesislabs/web-editor` (`0.3.x-<run>.commit-<sha>`), which npm shows on `next`: try it
   on zone with `?editor-tag=next`.
2. **Zone:** publishing a GitHub release `vX.Y.Z` publishes that version on `latest`, and
   `decentraland.zone` loads whatever `latest` names the next time Create opens: the release is
   what reaches players there, with no explorer change. The page resolves the tag through the npm
   registry and loads it from unpkg, with no `editor.js` hash.
3. **Org** (dcl-one#288): `decentraland.org` runs one version checked against its hash and ignores
   `?editor-tag`. After a release, `node packages/web/scripts/pin.mjs <version> decentraland.org --integrity <sha384-...> --scene <entity>`
   prints `PINNED_EDITOR`; paste it into dcl-one's `library/explorer-core/features/editorHost/config.ts`,
   record its new hash in the HUD shared inputs (`pnpm --dir rendering/bevy-explorer/source/react-web
   run gen:shared-inputs` from the repository root, after `pnpm install` in `react-web` and its
   `bridge-scene`; CI fails with "Stale HUD input" without it) and open a PR. Nothing reaches org
   without it, and org shares the service with zone: move the pin in the same release.
4. An explorer change merged to dcl-one `main`: CI publishes `@dcl-regenesislabs/bevy-explorer-web`
   and rolls it out at `https://decentraland.zone/play/` (`apps/bevy-explorer/README.md` in dcl-one).
   Check which commit is live: `curl -s https://decentraland.zone/play/ | grep -o 'commit-[0-9a-f]*' | head -1`.

A released page (`decentraland.zone`, `decentraland.org`) offers Create only when the url has
`editor-features=experimental`; add `advanced` for the Advanced button
(`?editor-features=experimental,advanced`). Without `advanced` the web editor is the assistant
alone. [`HOST-CONTRACT.md`](./HOST-CONTRACT.md) "v1.5" has the details. Zone follows the npm `latest`
tag; org runs one version checked against its hash (`PINNED_EDITOR` in dcl-one's
`editorHost/config.ts`, `?editor-tag` ignored), so a release reaches org only with a dcl-one PR
carrying `node packages/web/scripts/pin.mjs <version> decentraland.org --integrity <sha384-...> --scene <entity>`. `?baseDomain=decentraland.org`
on the zone page points the session, and the editor's Worlds server, at org.

**Redeploy the service before releasing a page that needs it.** The page and the service share the
tool contract (`packages/contract`), and a newer page against an older service can break: since #162 the
phone check sends no picture of a state that passed, and a service from before #162 answers that check
with `The editor sent no picture.` A newer service takes an older page. So when a release changes
`packages/contract`, redeploy the service ([below](#the-deployed-project-service)) first, then publish
the release that zone and org load.

## Develop locally (no Docker)

You need Node 24, pnpm, git with [git-lfs](https://git-lfs.com) (the movement scene's animations), and both repos side by side:

```
~/code/dcl-one
~/code/bevy-editor      (this repo)
```

The explorer is `dcl-one/rendering/bevy-explorer/source`; the paths below are relative to it.

1. **The engine.** It is Rust compiled to WebAssembly into `deploy/web/engine/pkg`
   (the engine), `pkg-scene` (the scene runtime) and `pkg-guest` and `pkg-rewrite` (the scene
   sandbox). The page loads them from that folder, so
   whichever way it got there, `npm run dev` runs it. Pick one:

   **a. Not changing Rust: take the compiled one.** CI builds it and publishes all of
   `deploy/web`, wasm included, as `@dcl-regenesislabs/bevy-explorer-web`. Check out the commit it
   was built from (the `commit-<sha>` in its version) so the JS around it matches, then copy it in:

   ```bash
   cd ~/code/dcl-one
   v=$(npm view @dcl-regenesislabs/bevy-explorer-web dist-tags.next)   # e.g. 0.1.0-…commit-7014270
   git checkout ${v##*commit-}
   mkdir -p /tmp/bew && npm pack @dcl-regenesislabs/bevy-explorer-web@$v --pack-destination /tmp/bew
   tar -xzf /tmp/bew/*.tgz -C /tmp/bew
   cp -R /tmp/bew/package/engine/pkg* rendering/bevy-explorer/source/deploy/web/engine/
   ```

   Copy every `pkg*` folder: a missing one leaves the page at "Verifying your account..." while
   the log repeats "scene runtime failed to load".

   **b. Changing Rust: build it.** `just wasm` in `rendering/bevy-explorer/source`, or by hand,
   the same steps without the slow optimisation pass. Once:

   ```bash
   rustup toolchain install nightly-2026-04-15 --component rust-src --target wasm32-unknown-unknown
   cargo install wasm-pack --version 0.15.0
   ```

   Then after each Rust change, from `rendering/bevy-explorer/source` (the first build takes a while; after that
   about 4 minutes on an M-series Mac):

   ```bash
   export RUSTUP_TOOLCHAIN=nightly-2026-04-15
   wasm-pack build --target web --no-opt --out-dir ./deploy/web/engine/pkg --no-default-features --features="livekit,social"
   wasm-pack build crates/dcl_scene_wasm --target web --no-opt --out-dir ../../deploy/web/engine/pkg-scene --no-default-features
   npx --yes esbuild@0.28.1 ./deploy/web/engine/sandbox_worker.js --bundle --format=esm \
     --outfile=./deploy/web/engine/pkg/sandbox_worker.bundle.js
   ```

   These steps build `pkg` and `pkg-scene` only. `pkg-guest` and `pkg-rewrite` come from
   `just wasm` (its `_web-scene-runtime` step), or copy them from the published engine as in a.

   Reload the page to run the new engine. Engine JS (`deploy/web/engine/*.js`) and the HUD
   (`react-web/src`) need no build: vite serves them live. Engine logic that doesn't need a
   browser is quicker to check natively: `cargo test -p <crate>`, `cargo clippy -p <crate>`.

   Either way, once: `cd react-web && pnpm install && (cd bridge-scene && pnpm install) && (cd ../movement-scene && pnpm install)`
   (npm fails there with `EUNSUPPORTEDPROTOCOL` on the `workspace:` dependencies; without the bridge
   scene's install it cannot start `@dcl/sdk-commands`, and without the movement scene's the player
   cannot move), then from the `dcl-one` root
   `git lfs pull --include "rendering/bevy-explorer/source/movement-scene/**"` for the movement
   scene's animations. `npm run dev` checks the engine folders and these installs before it
   starts: a missing engine folder, HUD or bridge-scene install stops it; the movement scene, which
   only moves the player, gets a warning. After
   every checkout `./scripts/gen-ts-bindings.sh` (needs cargo): the HUD imports types generated from
   the Rust structs into the gitignored `react-web/src/engine/generated`, and a stale copy fails the
   page with a missing export such as `LANGUAGES`.

2. **Everything else, one command** (from this repo):

   ```bash
   npm install
   npm run dev -- --bevy ../dcl-one
   ```

   It builds the editor once and starts, as plain Node processes: the project service on `:8787`
   (data in `.data/service`), the explorer's react-web dev server with this checkout as the editor,
   and the bridge scene on `:8100`. Open `http://localhost:5173/?editor`. Add `--world name.eth` for
   a stand-in Worlds server on `:8799` to test publishing, `--no-build` to skip the build.
   `--slot 1` (up to 9) runs another stack beside the first, from another checkout: every port
   moves by 100 and the printed URL carries `editor-projects`, `editor-mobile` and `bridgePort`.

3. **The assistant locally** uses your own Claude session, never an API key:

   ```bash
   node packages/service/scripts/assistant-login.ts --provider claude --auth .data/assistant/.auth.json
   npm run dev -- --bevy ../dcl-one --ai-auth .data/assistant/.auth.json
   ```

4. **After editing the editor:** `npm run build -w @dcl-editor/web`, then reload the page. A change
   under `packages/scene` (the in-engine editor scene) also needs
   `npm run export-static -w @dcl-editor/scene`; the web build leaves `dist/scene` alone.

5. **Phone ▸ Try it here** (Preview ▸ As a phone in Advanced) embeds the Decentraland mobile explorer in the editor's center at a
   1600×720 aspect ratio. The red, yellow and green window controls close, minimize/pause,
   and open in a tab or restore it to the editor. Hover or focus reveals the action labels.
   In another tab, the preview leaves the editor viewport and gizmos available at their normal
   frame rate; only the embedded preview caps the covered viewport at 5 FPS.
   **Minimize** pauses mobile rendering and scene processing, leaving a compact **Restore preview**
   bar while you edit. Restore keeps the same instance and player camera. Minimizing retains its
   memory; **Close preview** releases it. A screenshot briefly resumes a minimized preview and
   pauses it again afterward, keeping the same instance and camera.
   Moving restarts the preview; closing it or leaving the project releases its engine.
   Builds hot-reload the scene in either view. The runtime is a separately published npm package,
   `@dcl-regenesislabs/mobile-preview-runtime`; the explorer does not serve or depend on it.
   `npm ci` installs the exact version pinned in `packages/mobile-preview/package.json`.
   `npm run dev` prepares the editor adapter and starts its server on **127.0.0.1:8788**, separate from the editor's
   localhost origin so runtime startup cannot block the editor's JavaScript thread.
   Production uses the editor service's `/mobile-preview/` endpoint. The service image installs
   the pinned npm package and verifies its artifacts; editor CI never clones or builds Godot.
   For runtime development, `MOBILE_PREVIEW_EXPORT=/path/to/build/web` overrides the installed
   runtime. Releases use npm OIDC in `dcl-regenesislabs/godot-web-preview`, which publishes a
   `next` snapshot on every push to its `main`; the editor requires no source token.
   See [runtime packaging](../packages/mobile-preview/README.md). A fetch bridge relays the active
   scene's HTTP requests through the editor, including requests from scene workers; lifecycle, hot reload and captures use scoped postMessage.
   The local launch skips lobby/account background work and surrounding terrain.
   The assistant's `view` tool accepts `target: 'mobile'` to photograph this preview.
   When the creator asks to see mobile UI, it can also open a closed preview with `openIfClosed: true`.
   Scene JavaScript runs in a web worker. Its system API bridge is still incomplete, including
   renderer RPC calls, so verify final gameplay in the native mobile app.

So one local page runs your editor, your explorer and your engine together: change any of the
three, rebuild that one (editor: `npm run build -w @dcl-editor/web`; engine: step 1b; explorer:
nothing) and reload.

Docker is for the deployed service only (below).

## Test

| What changed | Run |
|---|---|
| Anything here | `npm run validate` (typecheck + unit tests + build). Run vitest from the repo root: `npx vitest run packages/ui/...`; from inside `packages/ui` it has no DOM and the UI tests fail. |
| UI behavior | the flow by hand in `npm run dev`, and say what you checked in the PR |
| The host contract, preview realm, scene server | the explorer's gates, real engine, headed: `WEB_EDITOR_DIR=../bevy-editor npx playwright test --config playwright.gate.config.ts [editor\|preview-realm]` from `react-web/` (`react-web/e2e/README.md`). dcl-one's tree leaves the gate specs and configs out, so without them this is not run: say so in the PR |
| The explorer's editor host | `cd rendering/bevy-explorer/source/react-web && npx vitest run src/test/editorHost*.test.tsx && npx tsc -b` in dcl-one, and `pnpm test` in `apps/ui3` for the `/play` copy |
| The service | `npx vitest run packages/service`; against a running one, `scripts/session.ts` and `scripts/socket-idle.ts` |
| The assistant end to end | [`WEB-ASSISTANT.md`](./WEB-ASSISTANT.md), "Validation" |

The engine needs a real GPU. For background tests, use a muted headless browser with
WebGPU and background throttling enabled. Hide the tab and wait for frames to stop
before starting a scene edit and build. Check that both finish with `document.hidden`
still true and that frames stop again. Repeat with **Run in Background** enabled and
check that the player setting takes effect again after leaving the editor.

## The deployed project service

`https://web-editor-dev.dclregenesislabs.xyz`, a DigitalOcean droplet (`162.243.43.60`, 4 GB)
behind Cloudflare. It stores projects and runs the assistant on the team's Claude subscription.

- **Layout.** `/opt/dcl-editor` holds a copy of `package.json`, `package-lock.json`,
  `packages/contract` and `packages/service` (not a git checkout). The image
  `dcl-editor-service:local` is built there and run with `packages/service/compose.yaml` plus a
  `compose.override.yaml` that sets that image and `mem_limit: 2560m`.
- **Secrets** live in `/opt/dcl-editor/packages/service/.env` (mode 600). Never commit or print it.
  Production refuses to start without `ALLOWED_ORIGINS` (`https://decentraland.zone`), `PUBLIC_URL`,
  `TICKET_SECRET`, `WKC_METRICS_BEARER_TOKEN`, `STORAGE_WALLETS` and, with a model credential,
  `ASSISTANT_WALLETS` (both `*` here). The credential is `ANTHROPIC_OAUTH_SETUP_TOKEN` from
  `claude setup-token` (`sk-ant-oat…`); an empty `ANTHROPIC_OAUTH_SETUP_TOKEN=` line crashes startup.
- **Redeploy:** the image installs the pinned mobile runtime from npm and builds
  `packages/mobile-preview/dist` itself; it rejects missing runtime artifacts.

  ```bash
  rsync -a --delete package.json package-lock.json root@162.243.43.60:/opt/dcl-editor/
  rsync -a --delete --exclude .env --exclude compose.override.yaml --exclude node_modules --exclude dist packages/contract packages/service packages/mobile-preview root@162.243.43.60:/opt/dcl-editor/packages/
  ssh root@162.243.43.60 'cd /opt/dcl-editor && docker build -f packages/service/Dockerfile -t dcl-editor-service:local . \
    && cd packages/service && docker compose up -d && sleep 5 && curl -fsS http://127.0.0.1:8787/health/ready'
  ```

- **nginx** (`/etc/nginx/sites-available/dcl-editor`) comes from
  [`packages/service/deploy/nginx-site.conf.tmpl`](../packages/service/deploy/nginx-site.conf.tmpl)
  with `__HOST__` replaced: TLS, per-IP limits (10 req/s, 20 connections; the assistant 6 new
  sessions a minute, 4 at once), `/metrics` closed, sockets kept 15 minutes. The client IP comes
  from Cloudflare's header (`/etc/nginx/conf.d/cloudflare-real-ip.conf`, Cloudflare's published
  ranges), or every visitor would share Cloudflare's address and its limits.
- **Operations dashboard:** `/admin/` behind its own Cloudflare Access application, with events to
  a Segment source when configured; off until set up. Setup and the event schema:
  [service README](../packages/service/README.md#operations-dashboard-and-telemetry).
- **Firewall:** ufw allows SSH, and 80/443 only from Cloudflare's ranges.
- **Cloudflare:** proxied, with a Configuration Rule setting SSL to **Full (strict)** for this
  hostname. The certificate is Let's Encrypt via certbot (auto-renews).

## Things we ran into

- **Engine writes take whole components.** `set_component` with a partial Transform fails with
  `missing field parent/rotation`: the editor completes assistant writes from the component's
  schema and merges a Transform over its current value.
- **Pause must reach everything that moves.** It freezes the scene; tweens kept running until the
  engine checked the freeze (bevy-explorer #1445). GLTF animations are still held editor-side
  (`scene/src/viewport/animation-hold.ts`). The scene server is not paused, by design.
- **A frozen scene keeps the camera its code set.** The editor freezes a scene a moment after it
  starts (on open and after Stop's reload), so a game camera (`MainCamera`) or a frozen avatar
  (`InputModifier`) written in those frames held for the whole edit session. Pause takes both off in
  the engine and Play writes back exactly what the game had (`scene/src/inspector/game-view.ts`).
  What it held is kept until the scene reloads (Stop, a Play or a build check after a code change),
  not read again on each pause: a Step ticks the delete into the scene's own CRDT, after which a
  fresh read finds nothing. So a camera the game takes off itself during a Step still comes back on
  Play; the next write of the game's own code settles it. Only the camera entity's
  `MainCamera` and the player's `InputModifier` are released; a `CameraModeArea` or
  `AvatarModifierArea` the creator placed still applies while editing.
- **The app runs in a frame without `localStorage`** (the explorer's web shell): reading it
  throws. The identity comes from the shell (`getLogin()`), which also signs. The editor keeps its
  preferences in IndexedDB `dcl-editor-prefs`; `dcl-editor` belongs to the engine's `web_save.js`.
- **The scene server restarts after builds:** the editor calls `previewChanged()` once the bundles
  stop coming for 3 s (an assistant batch saves every second or two), and at once on Play or a
  build's run (`features/editor/scene-health.ts`). It boots on the client's backends (`__bevyBootConfig`).
  The creator's Stop (toolbar, play bar, F5, and Edit in Simple mode's top bar: `uiStop`) restarts it too,
  with no build, so the game starts over; the assistant's playtest and a code save reload the
  client only.
- **The creator and the assistant share one running scene.** An edit, import or build that needs the
  authored scene ends Play in both modes. A creator's run ends through `uiStop` to restore the editing
  camera and restart the server. If the scene keeps running the editor refuses the write.
- **Simple mode has no Stop: its top bar has an Edit | Play switch** (`EditPlaySwitch` in `SceneTopbar.tsx`), with the side
  the creator is in marked. In full-screen Play the switch and chat toggle move to the bottom right to clear the score.
  Edit is `uiStop`, so the scene starts over. It offers no logs either: what they say reaches
  the assistant. Do not call the two sides "modes" in the interface: Simple and Advanced are.
- **The notice at the bottom (`state.saveStatus`) is written for the whole editor.** Simple mode leaves the routine ones out
  and words the scene's failures its own way (`features/editor/simple-notice.ts`). A new failure a creator can meet goes in
  `packages/scene/src/notices.ts` and in its table; until then it is shown as it comes.
- **Simple mode's chat is only the creator's to hide.** The top bar's assistant button does it at any time, playing
  included, and is remembered (`chrome.assistantOpen`); Play, Stop and a turn leave it as it is. What hands the
  assistant a request ("Ask the assistant") opens it. The whole editor's dock still gives way to a game.
- **A failed publish that changing the scene's files gets past offers the assistant, in Simple mode.** The shell names
  those failures (`ScenePublishResult.cause`): `too-large`, its files weigh or number too much, and `build`. Simple
  mode has no Assets panel or code editor to fix them by hand. A refusal that removing files does not get past keeps
  its own reason in `publish/errors.ts` and gets no button: too many parcels is `too-many-parcels`, not `too-large`,
  so the assistant is not sent to delete files for it. "Ask the assistant to fix it" closes the dialog and
  sends the failure as the creator's message (`fixAsk` in `publish-copy.ts`); for size, the assistant measures with
  `deploySize` and deletes with `deleteFiles` (`docs/WEB-ASSISTANT.md`). A guest's assistant is also told the shared
  world's size limit with its land (`[Land]`, from `GET /pool`), so it builds within it. The prompt that teaches the
  two requests ships with the project service and the requests with the editor: redeploy the service first, or the
  button asks an assistant that does not know them yet.
- **Simple mode has one loading screen, from the open to the scene** (`features/editor/SceneOpening.tsx`). `SceneLoader`
  mounts it beside the editor, which attaches behind it. It leaves once the scene is paused and the camera has reached the
  avatar, or 3 s after the scene first draws if attaching takes longer. An error's own screen replaces it.
- **"Reload editor" attaches to the same scene again** (`reattachScene`), without reloading the page: the page asks the
  editor scene for the live scenes and takes the one it is editing (`engine/current-scene-web.ts`). While it does,
  Simple mode's Play stays on the bar, off.
- **A broken build is the assistant's in Simple mode.** The scene keeps running the last build that
  worked and no banner says otherwise; a turn that ended early leaves the error to the next message's
  context (`brokenBuild` in `ai/view-note.ts`). A scene that never built still shows its own screen, with the chat.
- **Services follow the session's base domain,** not the page's host; `?worldsServer=` is ignored
  for deployments so a link can't redirect them (bevy-explorer #1441).
- **A published link needs `&position=<base>`:** a World holds several scenes and otherwise
  lands on its spawn.
- **Cloudflare:** Flexible SSL loops with nginx's HTTPS redirect (use Strict); it closes sockets
  idle for 100 s, so the service pings assistant sockets every 30 s.
- **CI minutes:** this repo is private, so Actions are billed. When the org's limit is reached,
  jobs don't start ("recent account payments have failed or your spending limit…") and nothing
  publishes.
- **Line endings:** some explorer files are CRLF (`deploy/web/service_worker.js`,
  `sandbox_worker.js`). Keep them that way when editing.

## Open issues

- A second engine (the scene server frame) sometimes stalls at 95% in `navigator.gpu.requestAdapter()`.
- Strangers can appear at parcel 0,0 in a local preview: it still opens a global comms session.
