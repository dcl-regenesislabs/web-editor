# Contributing to the Decentraland Scene Editor

Read [`ARCHITECTURE.md`](./ARCHITECTURE.md) first — it explains the four layers
and the rules. This file is the practical how-to.

## Layout (engine is a prebuilt npm package)

```
…/Decentraland/
  ├─ dcl-editor/       this monorepo
  │    packages/{contract,scene,ui,kit,scene-compiler,web,service,mobile-preview}
  └─ dcl-one/          the explorer (rendering/bevy-explorer/source) that hosts the editor, for `npm run dev`
```

The engine is **stock, unmodified upstream `bevy-explorer`** — we do **not** fork
or patch it. It is published as the `@dcl-regenesislabs/bevy-explorer-web` npm
package (the tarball includes the wasm); for local development you copy that build
into the `dcl-one` checkout ([`docs/WEB-EDITOR.md`](./docs/WEB-EDITOR.md)).

### Packages

| Package | Name | What it is | Built by |
|---|---|---|---|
| `packages/contract` | `@dcl-editor/contract` | Shared cross-process types: the bus protocol + the `EditorShell` backend interface. Zero runtime deps. **Source of truth for both seams.** | tsc (types only) |
| `packages/scene` | `@dcl-editor/scene` | The super-user SDK7 scene — the editor's in-engine agent (gizmos, markers, overlays, CRDT bridge). | `sdk-commands` → `bin/index.js` |
| `packages/ui` | `@dcl-editor/ui` | React host-page UI (panels + orchestration). Bundles itself **and** the scene's logic modules. Its own entry (`main-embed.tsx`) is the direct-attach route; the shipped bundle is `packages/web`'s. | Vite → `packages/ui/dist/` (`editor-app.html` + hashed `assets/*`) |
| `packages/kit` | `@dcl-editor/kit` | What the editor puts into a creator's scene: built-in prefabs, runtime modules, action icons, new-scene templates. | not built (read by the ui, web and scene-compiler builds) |
| `packages/web` | `@dcl-editor/web` | The editor as one ES module for the explorer's Create page, plus the in-page shell (projects, in-browser build, preview). See its README. | Vite → `packages/web/dist/editor.js` |

## Build & run

```bash
# From the monorepo root — no engine compile needed:
npm install
npm run build      # scene → ui → web (packages/web/dist)
npm run dev        # the editor hosted in the explorer, with a local project service (below)

# Inner loops:
npm run build -w @dcl-editor/web   # rebuild the shipped editor bundle (reload the page after)
npm run build:ui   # one-off rebuild of just the UI bundles
npm run build:scene # one-off rebuild of just the editor scene (sdk-commands build)
```

There is **no engine build step** for editor work: the prebuilt npm package serves
both normal play and the editor, and all editor behaviour lives in the scene layer.

### The web editor, with the project service

The web target (`packages/web`) runs inside the explorer's HUD, so it needs a dcl-one
checkout with an engine build (the published one copied in, or `just wasm` there). One command builds the editor, starts the
project service and the HUD's dev server, and stops them all on Ctrl+C:

```bash
npm run dev                                    # dcl-one next to this checkout
npm run dev -- --bevy <dcl-one> --world gate.eth   # also a stand-in Worlds server to publish to
npm run dev -- --slot 1                        # a second stack beside the first: every port +100
```

Open the printed url (`http://localhost:5173/?editor`) and sign in to sync projects to the local
service (`http://localhost:8787`, data in `.data/service`); a guest's projects stay in the
browser. After editing the editor, `npm run build -w @dcl-editor/web` and reload the page.
The assistant stays hidden until the service has a model session: put
`ANTHROPIC_OAUTH_SETUP_TOKEN=<token from claude setup-token>` in `packages/service/.env`
(git-ignored), or sign in once with
`node packages/service/scripts/assistant-login.ts --provider claude --auth .data/assistant/.auth.json`,
then add `--ai-auth .data/assistant/.auth.json` to `npm run dev`.
`node packages/service/scripts/session.ts --url http://localhost:8787 --origin http://localhost:5173`
checks the service on its own.

> **Engine devs only:** if you're building bevy-explorer itself, you need the Rust
> toolchain + `wasm-pack`; build it in the `dcl-one` checkout and `npm run dev`
> picks it up. This is not part of editor development.

## Test / validate

Full guide in [`docs/TESTING.md`](./docs/TESTING.md):
```bash
npm run validate          # the gate: lint + typecheck + unit tests (vitest) + build. Fast, hermetic.
npm run typecheck         # just the type-check, every package (no build)
npm test                  # just the unit tests
npm run validate -w @dcl-editor/web   # build + headless Chromium smoke of the hosted page, no engine
```
To see a change in the running editor and its 3D view, follow the
[`verify`](./.claude/skills/verify/SKILL.md) skill (hardware GPU, headed Chrome).
You never need to compile the engine for editor work — it's a prebuilt npm
dependency. (Engine devs verifying a local engine build do so in their own
`bevy-explorer` checkout; that's outside this repo.)

## The golden rule: don't touch the engine

The engine is shared with production and **we don't own it**. The editor runs on
**stock, unmodified upstream `bevy-explorer`** (the `@dcl-regenesislabs/bevy-explorer-web`
npm package): **no fork, no engine PR, no editor-specific patches.**

So the rule is simple: **don't modify `bevy-explorer` for the editor.** Anything the
editor needs is built **scene-side** in `packages/scene` using upstream-only SDK7
APIs. The patterns the editor already uses (all on stock upstream):

- **Page↔scene bus** — a same-origin `BroadcastChannel`
  (`packages/scene/src/editor-channel.ts`).
- **Click-to-select** — an SDK `Raycast` on an editor-only collider layer
  (`CL_RESERVED6 = 128`), written engine-only and stripped from the logical
  snapshot on ingest (`viewport/click-select.ts` + `pick-layer.ts`).
- **Gizmo on-top + crisp** — a dedicated `TextureCamera` / `CameraLayer` composite
  (no depth-of-field) built in `gizmo.ts`, composited in `overlay.tsx`.
- **Asset import** — the upstream `/scene_content` mechanism.

If you ever hit something genuinely impossible via upstream APIs, the answer is to
upstream a **general** capability to dcl-one `main` (not an editor-specific
patch) — but exhaust the scene-side options first; this is almost never necessary.

## How to add a feature (host UI + scene)

### A new inspector component editor
Most components need **no code** — the component schema drives `SchemaEditor`
automatically. Otherwise:
- New leaf widget (e.g. a curve editor): add a case in `SchemaLeaf`
  (`packages/ui/src/panels/properties.tsx`).
- Dedicated editor for a custom component: add a branch in `ComponentCard`
  (`packages/ui/src/panels/InspectorPanel.tsx`) before the generic `ShapeEditor`
  fallback.
- Hide a read-only/result component: add it to `isResultComponent`
  (`InspectorPanel.tsx`).

### A new tool / gizmo mode
1. Add the literal to `EditorTool` in `packages/contract/src/bus-protocol.ts`
   (the source of truth — the scene re-exports it) and bump `SCENE_BRIDGE_VERSION`
   there.
2. Add a `TOOLS` entry (`packages/ui/src/panels/Toolbar.tsx`).
3. Add the handles + drag logic in `src/viewport/gizmo.ts` (`HandleKind`,
   `hoverId`, `handleColors`, construction, `updateDrag`).

### A new bus message
1. Add it to `PageToSceneMessage` or `SceneToPageMessage` in
   `packages/contract/src/bus-protocol.ts` (the scene re-exports it via
   `bridge-protocol.ts`); bump `SCENE_BRIDGE_VERSION`.
2. Handle it scene-side in `page-ui.ts` `handle()` (page→scene) or send it via
   `send()` and handle it in `packages/ui/src/boot.ts` `handleSceneMessage` (scene→page).
3. Send it with `sendToScene({ type: … })` from the host UI.

### A new shell capability
1. Declare it on the `EditorShell` interface in
   `packages/contract/src/shell.ts` (the single source of truth).
2. Implement it in the in-page shell (`packages/web/src/shell`).
3. Call it from the UI through `window.editorShell`.

## Documentation index

| Doc | What it covers |
|---|---|
| [`docs/SETUP.md`](./docs/SETUP.md) | New-engineer runbook: prerequisites, prebuilt engine from npm, first run. |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | The four layers, the two seams, the unmodified-upstream-engine rule. |
| [`docs/STATE-ARCHITECTURE.md`](./docs/STATE-ARCHITECTURE.md) | The reactive store: `reactive()` + `useStore(selector)`, replace-on-write helpers, why it's hand-rolled (SDK7-safe). |
| [`docs/DECISIONS.md`](./docs/DECISIONS.md) | Why it's built this way + operational gotchas (the "why" log). |
| [`docs/DEBUGGING.md`](./docs/DEBUGGING.md) | Bus tracing, logs, the boot watchdog, common failures. |
| [`docs/TESTING.md`](./docs/TESTING.md) | `validate` vs the web smoke vs the verify skill; unit tests; writing tests. |
| [`docs/AI-AGENT.md`](./docs/AI-AGENT.md) | Driving/testing the editor with an AI agent: the automation surface and the scripts that use it. |
| [`docs/AI-ASSISTANT.md`](./docs/AI-ASSISTANT.md) | The in-app AI assistant: CLI providers (Claude/Codex), SDK7 skills, Script Studio. |
| [`docs/WEB-ASSISTANT.md`](./docs/WEB-ASSISTANT.md) | Web assistant: deployment secrets, OAuth, browser tools and validation. |
| [`docs/WORLDS.md`](./docs/WORLDS.md) | Worlds: publish & manage — inventory, permissions, streaming, storage, logs, the deploy/linker flow. |
| [`docs/RELEASING.md`](./docs/RELEASING.md) | CI (`validate.yml`, `web-package.yml`, `deploy-service.yml`) and the release process for the web editor and the project service. |
| [`docs/NETWORK.md`](./docs/NETWORK.md) | Network request audit: every request per section, hot paths, caching plan. |
| [`packages/ui/CONVENTIONS.md`](./packages/ui/CONVENTIONS.md) | UI architecture: design-system rules, shadow-root styling, where code goes. |
| [`docs/PRODUCTION-READINESS.md`](./docs/PRODUCTION-READINESS.md) | Handoff backlog: what's hardened, what remains (packaging, distribution). |
| [`docs/PREFABS.md`](./docs/PREFABS.md) | Prefabs as shipped: the Creator Hub folder format, `{assetPath}`/ref placeholders, provenance & the global library, instantiation, the admin-tools built-in, known limits. |
| [`docs/PREFABS-RESEARCH.md`](./docs/PREFABS-RESEARCH.md) | Prefabs & the **Script component**: the research pass and the in-editor script authoring design (scripts are written/edited in-app; `@dcl/sdk-commands` runs them). Its prefab-format sketch is superseded by `docs/PREFABS.md`. |
| [`AGENTS.md`](./AGENTS.md) | The modify → build → validate loop and conventions (for agents + humans). |
| [`MIGRATION.md`](./MIGRATION.md) | How we got here (monorepo cutover) + remaining nice-to-haves. |
| [`UPSTREAM-ALIGNMENT.md`](./UPSTREAM-ALIGNMENT.md) | Upstream-engine positioning. |

## Conventions

- Commits: imperative mood, focus on **why**; one logical change per commit; no
  AI-attribution trailers.
- TypeScript: no `as any` (use `unknown` + narrow); static imports only
  (`React.lazy` excepted); comments explain non-obvious *why*, not *what*.
- After a change that affects behaviour/config/structure, update
  `ARCHITECTURE.md` / this file / `README.md` as needed.
