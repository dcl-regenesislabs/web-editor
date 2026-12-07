# Setup

A step-by-step runbook to go from a clean machine to a running editor. If you
only need the short version, it's in [CONTRIBUTING → Build & run](../CONTRIBUTING.md#build--run);
this page fills in the prerequisites that are easy to miss.

> Good news: **the engine ships prebuilt as an npm package**
> (`@dcl-regenesislabs/bevy-explorer-web`, wasm included). There is **no
> Rust/wasm-pack/engine compile** to run the editor: you copy that build into a
> `decentraland/dcl-one` checkout, whose explorer hosts the editor. Only build the
> engine yourself if you are changing Rust.

---

## 1. System prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js | 24 LTS (engines: `^24 \|\| ^26`) | the monorepo (npm workspaces). `npm run validate` refuses odd-numbered releases. `.nvmrc` is `lts/*`; run `nvm install --lts && nvm use`. |
| npm | 10+ | workspaces (ships with the Node LTS) |
| pnpm | any recent | the explorer's `react-web`, bridge scene and movement scene in `dcl-one` (npm fails on their `workspace:` dependencies) |
| git-lfs | any recent | the movement scene's animations in `dcl-one` (`git lfs install` once) |
| Platform | macOS / Linux / Windows | `npm run validate` runs on all three (CI runs it on Linux). Running the editor with its 3D view needs a hardware GPU with WebGPU. |

> No Rust toolchain is required. (Rust + `wasm-pack` are only relevant if you
> change the engine — see step 3.)

## 2. Clone the repos

```bash
git clone <dcl-editor remote> dcl-editor
git clone https://github.com/decentraland/dcl-one dcl-one   # next to it
cd dcl-editor
```

`npm run validate` needs only this repo. Running the editor needs the sibling
`../dcl-one` (or pass `--bevy <dir>` / set `BEVY_DIR`).

## 3. The engine (no build needed)

The editor runs on **stock, unmodified upstream bevy-explorer**. There is **no
engine fork and no engine-specific patches**: every editor behaviour (selection
raycast, gizmo composite, the page↔scene bus, asset import) is implemented
**scene-side** in `packages/scene` using upstream-only APIs.

The page loads the engine from the explorer's
`rendering/bevy-explorer/source/deploy/web/engine/pkg*` (`pkg`, `pkg-scene`,
`pkg-guest`, `pkg-rewrite`). Take the
published build, at the `dcl-one` commit it was built from, so the JS around it
matches. The exact commands (including the pnpm installs) are in
[`WEB-EDITOR.md` → Develop locally](./WEB-EDITOR.md#develop-locally-no-docker)
and in the [`verify`](../.claude/skills/verify/SKILL.md) skill.

If you are changing the engine itself, build it there instead (`just wasm` in
`rendering/bevy-explorer/source`; toolchain in `WEB-EDITOR.md`).

## 4. Build & run the editor

```bash
cd dcl-editor
npm install            # all workspaces
npm run validate       # lint + typecheck + unit tests + build — confirms your setup is sound
npm run dev            # the editor hosted in the explorer, plus a local project service
```

`npm run validate` is the fast, hermetic confidence check (no engine, no
browser). If it passes, your toolchain and the monorepo are healthy.
`npm run dev` (`scripts/dev-web.mjs`) builds the editor once, starts the project
service on `:8787` and the explorer's dev server with this checkout as its
editor; open `http://localhost:5173/?editor`. See
[CONTRIBUTING → Build & run](../CONTRIBUTING.md#build--run) for its flags.

## 5. Configuration (env vars)

All optional — the defaults work for the sibling layout above.

| Var | Default | Purpose |
|---|---|---|
| `BEVY_DIR` | `../dcl-one` | the `dcl-one` checkout `npm run dev` hosts the editor in (same as `--bevy`) |
| `DEV_WEB_SLOT` | `0` | run a second stack beside the first: every port +100 × slot (same as `--slot`) |

## 6. Checking it runs

Beyond `npm run validate`, the [`verify`](../.claude/skills/verify/SKILL.md)
skill opens the editor and its 3D view in a headed browser on a hardware GPU,
and `npm run validate -w @dcl-editor/web` walks the hosted page in headless
Chromium without an engine. See [`TESTING.md`](./TESTING.md).

## Troubleshooting setup

- **`npm run dev` says the explorer has no engine build.** Copy the engine into
  `dcl-one` as in step 3.
- **The page stops at "Starting... 0%", or vite reports a missing export from
  `./pkg/webgpu_build.js`.** The `dcl-one` checkout and the engine are from
  different commits.
- **`npm run dev` says an engine folder or a `node_modules` is missing.** Copy
  every `pkg*` folder of the published engine, or run `pnpm install` in the folder it
  names (`react-web`, `react-web/bridge-scene`). For `movement-scene` it only warns and
  starts: the player will not move until you run `pnpm install` there.
- **The page stays at "Verifying your account..." and the log repeats "scene
  runtime failed to load".** An engine `pkg*` folder is missing; `npm run dev`
  checks this before it starts.
- **More runtime issues:** see [`DEBUGGING.md`](./DEBUGGING.md).
