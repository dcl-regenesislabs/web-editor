# Testing

Four tiers, fastest to slowest. The first two are the everyday gate; the other
two are corroborating evidence.

| Tier | Command | Speed | Needs | Is it the gate? |
|---|---|---|---|---|
| **Unit tests** | `npm test` | ~0.5s | nothing | part of the gate |
| **Validate** | `npm run validate` | ~30–60s | nothing (no engine/browser) | **yes — run after every change** |
| **Web smoke** | `npm run validate -w @dcl-editor/web` | ~1 min | Playwright's Chromium | no — corroborating |
| **Verify** | the [`verify`](../.claude/skills/verify/SKILL.md) skill | minutes | a `dcl-one` checkout + a hardware GPU | no — corroborating |

`npm run validate` runs **lint, typecheck, unit tests and the scene and web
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
4. A test under `packages/service` imports only the service, `packages/contract`
   and the service's own dependencies: the service image typechecks and tests it
   with nothing else installed. One that also needs the page's code (its file
   tools, its script parser) goes in `packages/web/validate/`, listed in that
   folder's `tsconfig.json`, like `code-review-turn.test.ts`.

> Good first targets to grow coverage: `custom-components` codec round-trips,
> `schema` defaults/validation, and the `composite` builder.

---

## Validate (the gate)

```bash
npm run validate
```

Lint + typecheck (all workspaces) + unit tests + both bundles (scene, web).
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
