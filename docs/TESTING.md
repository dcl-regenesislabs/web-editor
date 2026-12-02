# Testing

Four tiers, fastest to slowest. The first two are the everyday gate; the other
two are corroborating evidence.

| Tier | Command | Speed | Needs | Is it the gate? |
|---|---|---|---|---|
| **Unit tests** | `npm test` | ~0.5s | nothing | part of the gate |
| **Validate** | `npm run validate` | ~30–60s | nothing (no engine/browser) | **yes — run after every change** |
| **Web smoke** | `npm run validate -w @dcl-editor/web` | ~1 min | Playwright's Chromium | no — corroborating |
| **Verify** | the [`verify`](../.claude/skills/verify/SKILL.md) skill | minutes | a `dcl-one` checkout + a hardware GPU | no — corroborating |

`npm run validate` runs **lint, typecheck, unit tests and the scene, ui and web
builds** concurrently and prints a per-step PASS/FAIL summary. If it's green,
the tree is healthy.

---

## Unit tests (Vitest)

Pure logic — the functions that carry correctness risk and have no engine
dependency — is unit-tested with [Vitest](https://vitest.dev).

```bash
npm test               # run once
npm run test:watch     # watch mode while iterating
```

Current coverage (`packages/scene/src/*.test.ts`):

- **`world-pos`** — transform composition through parent chains, world↔local
  round-trips, `rootLocalForWorld`, the parent-cycle guard, and the
  missing-world-origin (entity 5) case.
- **`save-diff`** — `deepEqual` (including the float32-tolerance at every nesting
  level, which the save flow depends on) and the option-collapse helpers.
- **`composite`** — the authored-entity predicate (root + ≥512).

### Why these resolve under Vitest

The scene modules import `@dcl/sdk/math` and `@dcl/sdk/ecs`, which Vite resolves
the same way the UI build does. The tested functions never call `~system/*`
engine ops, so no engine/runtime is needed. The one dynamic `import('~system/...')`
in the scene is inside a function, so it doesn't run at module load.

### Writing a new unit test

1. Colocate it: `packages/scene/src/<module>.test.ts` (or `packages/ui/src/…`).
   `vitest.config.ts` includes `packages/**/src/**/*.test.ts`.
2. Test files are **excluded from the scene's production build/typecheck**
   (`tsconfig.json` `exclude`), so importing `vitest`/Vite types can't leak into
   the shipped bundle.
3. Keep tests pure — if a function needs `state` or engine ops, either inject a
   minimal fixture (see the `Snapshot` cast helper in `world-pos.test.ts`) or
   leave it for the verify tier.

> Good first targets to grow coverage: `custom-components` codec round-trips,
> `schema` defaults/validation, and the `composite` builder.

---

## Validate (the gate)

```bash
npm run validate
```

Lint + typecheck (all workspaces) + unit tests + every bundle (scene, ui, web).
Fast and hermetic — no engine, no browser, no network. This is the contract:
**a change isn't done until `npm run validate` is green.**

---

## Web smoke

```bash
npm run validate -w @dcl-editor/web                 # build packages/web, then the smoke
SMOKE_SCREENSHOTS=/abs/dir npm run validate -w @dcl-editor/web   # also a screenshot per screen
```

`packages/web/validate/smoke.mjs` loads the built `editor.js` into headless
Chromium with a fake host (no engine) and walks the hosted path: the scene list,
a new scene from a starter, the docked editor, back to the scenes, the trash, a
`.zip` out and in, a scene opened in a second signed-in browser context, and a
publish to a fake Worlds server.

## Verify (the editor with its 3D view)

The [`verify`](../.claude/skills/verify/SKILL.md) skill runs the real thing:
`npm run dev` hosts the editor in the explorer, Chrome opens it headed on a
hardware GPU, and you drive it like a user and capture before/after
screenshots. `scripts/capture/capture.mjs` runs a scripted path (new scene,
prefabs placed, Play, a guest window) from a scenario file. A software WebGPU
adapter proves nothing about rendering.

The Tower of Madness fixture (`packages/kit/fixtures/tower-of-madness`) — five
kit prefabs, eleven chunk prefabs, five creator scripts — is covered in the unit
tier: `packages/kit/src/tower-of-madness.test.ts` boots the same scripts against
the real `game` module under a mocked engine.

It's timing-sensitive and needs a GPU: green is strong evidence, red means
investigate — but the hard requirement remains `npm run validate`.

## Custom model generation

The browser probe runs the actual modeling sandbox, GLB exporter, budget checks
and preview worker with a tree, rock, ceramic planter, curved wooden handle,
paired finish-map spheres, reflective metal and a 1024 px custom texture:

```bash
node packages/web/validate/model-building.mjs --out /tmp/model-building
# Or connect to an isolated Chromium session with remote debugging enabled:
node packages/web/validate/model-building.mjs --cdp http://localhost:9222 --out /tmp/model-building
```

The first form needs a Playwright-compatible Chromium installation. The second
opens and closes its own test tab, leaving the existing browser running. Inspect
`models.png` and the individual JPEG contact sheets for shape, material mapping
and detached parts. `models/` contains the exported GLBs and their shared images;
copy that whole directory into a test scene to inspect them in Bevy.

`report.json` records triangle/material/texture counts, GLB KB, script length,
geometry/export time and preview time. GLB size excludes shared texture files;
the timings use fixed scripts and do not measure assistant response time or
Bevy frame time. Studio lighting also differs from the scene's lighting.

The geometry unit tests cover outward-facing surfaces, directional UV preservation
through the production export passes, repeatable shapes, attached leaf bases,
and the default tree's triangle budget after two-sided leaves are expanded.

### Actual assistant turns in Bevy

`model-assistant.mjs` uses the production assistant provider, prompts and browser
tools. It creates a fresh temporary scene and conversation for each tree, chair,
shed and cartoon chest, then captures each result in Bevy at a fixed camera pose.
The optional `--cases cafe` exercises coordinated counter, machine and cup writers.
Its turn driver and tool queue live alongside it in `packages/web/validate/`, which
owns the Playwright dependency; the service can typecheck with only its own dependencies.
It needs an existing editor OAuth session, an isolated Chromium CDP endpoint and
an installed SDK7 scene to supply its dependencies. It uses that session's model
allowance. It does not send messages to another person.
Browser tools use the service's ordering: catalog searches may overlap; other
calls run sequentially so simultaneous script edits and rebuilds cannot race.

```bash
node packages/web/validate/model-assistant.mjs --auth /path/to/.auth.json --cdp http://localhost:9222 --sdk /path/to/installed-scene --variant baseline --baseline HEAD --out /tmp/model-turns
node packages/web/validate/model-assistant.mjs --auth /path/to/.auth.json --cdp http://localhost:9222 --sdk /path/to/installed-scene --variant current --out /tmp/model-turns
node packages/web/validate/model-report.mjs --baseline /tmp/model-turns/baseline --current /tmp/model-turns/current --out /tmp/model-comparison
```

Run the variants sequentially; they own local ports 3021, 8024 and 8025. Both
servers use `--bevy-web --no-browser`, plus `--no-client` where supported, so
starting SDK content servers cannot auto-launch the native Explorer. Check their
logs for the absence of `Desktop client:`. `--no-browser` alone is insufficient
with SDK versions that default to the native client.
Each temporary scene has a real `node_modules` directory containing links to the
dependency template. Some SDK versions reinstall when the directory itself is a
link and ignore `--skip-install` during `start`. The runner checks that the shared
packages remain linked after startup.

The baseline derives modified production TypeScript modules from `git diff --diff-filter=M`
against `--baseline` and loads their earlier contents plus that revision's skill documents.
Added modules remain available; the runner itself stays current. This is a source overlay,
not a whole-repository checkout. `revision.json` records overridden paths and `gpu.json`
records the browser's renderer. `--cases tree,chair` selects cases. Output directories must be fresh.
`--build-only` prepares bundles without running a provider; `--skip-build` reuses
them only when sources have not changed.
`--effort low|medium|high` overrides reasoning only in the benchmark bundle;
omitting it uses the production setting. Each effort has a separate bundle, and
`turn.json` records the actual setting. Keep code, model, prompts and source the
same when comparing effort, alternate the run order, and inspect every result in
Bevy before accepting a faster setting. This flag does not change the editor default.
`--source code` (the default) requests a generated model; `--source catalog`
requests an existing asset, and `--source auto` lets the assistant choose. Use a
fresh output directory for each source. Comparisons between sources measure
different workflows; baseline/current speed comparisons must keep the source and
prompt identical. Catalog downloads use the desktop host's existing CDN proxy.
`--follow-up "Make the generated model 20% taller by editing its saved script; keep its width, depth, position and materials."`
runs another provider turn against the finished scene and records its time, tools
and screenshot under `revision/`. This turn starts from the current project context,
without the first conversation's history. Its model files remain in the parent `project/`.

Each `turn.json` records total prompt-to-answer time, first saved model time,
whether each placement was generated or imported, generated code, tool errors,
rebuilds and usage. A turn that ends without placing a model fails the run.
`bevy.png` uses the same case camera
for both variants; `frames.json` samples engine heartbeats for five seconds after
the turn. Frame intervals measure the whole capped scene, not isolated model GPU
cost. `index.html` in the comparison directory puts images beside time and size
measurements, including shared texture bytes. Single runs reveal failures and
quality differences; repeated interleaved runs are needed for a speed claim.
