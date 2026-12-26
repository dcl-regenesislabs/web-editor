# AGENTS.md — working in dcl-editor

This file is the playbook for an automated agent (or a new contributor) handed a
feature request — e.g. from Slack: *"add a duplicate-with-children button to the
hierarchy"* or *"make the gizmo snap to a grid"*. It tells you **where things
live, how to make the change, and how to prove you didn't break anything.**

Read [`ARCHITECTURE.md`](./ARCHITECTURE.md) first for the architecture. This file is the how-to.

**The web editor** (Create in the Decentraland web explorer) spans this repo and
`decentraland/dcl-one` (the explorer is `rendering/bevy-explorer/source`; `decentraland/bevy-explorer` is archived). [`docs/WEB-EDITOR.md`](./docs/WEB-EDITOR.md) is its handbook: how the
two connect, local development without Docker, how a change reaches players, the deployed service,
and what we ran into. Read it before touching `packages/web`, `packages/service` or the host contract.

**The product is Simple mode** (decided 2026-12-22, until this note is changed). The web editor has
two modes: Simple (`entryMode()` in `packages/ui/src/features/editor/entry-mode.ts`) is the chat, the scene and a
top bar; Advanced is the whole editor, with the hierarchy, the Inspector and the toolbar. Advanced is in
maintenance: no feature or change is being asked for it.

- Read every request as one for Simple mode, even when it does not name a mode.
- Do not design, extend or restyle Advanced. Put a change of behavior or look behind `entryMode()`, so Advanced
  stays as it is.
- Advanced must keep working: do not remove or break it, and keep its tests passing. A bug fix in code both modes
  share may reach it; say so in the PR.

---

## Review guidelines

Before opening a PR and when reviewing one, follow [REVIEW.md](REVIEW.md#shared-checks).
Apply the repository's [test-audit](.claude/skills/test-audit/SKILL.md) and
[code-simplifier](.claude/skills/code-simplifier/SKILL.md) to the diff. Flag tests
that repeat the implementation and complexity that can change behavior. Cite the
file, line and concrete risk. Authors resolve blockers and record both reviews with
`npm run review` on the final commit. Reviewers report findings without editing.
Keep routine local checks and CI free of live assistant benchmarks. An approved GitHub review
request to `regenesis-claw` includes a [paid comparison](docs/ASSISTANT-BENCHMARK.md#pr-comparison).

## The loop

```
1. LOCATE   → decide which package the change belongs in (table below)
2. MODIFY   → make the change, following the conventions below
3. BUILD    → npm run build        (scene → web)
4. VALIDATE → npm run validate     (lint + typecheck + unit tests + build; the gate — must pass)
5. RUNTIME  → the verify skill     (the editor + its 3D view in a browser on a real GPU, with screenshots)
6. REPORT   → summarize what changed + the validation result
```

**`npm run validate` is the contract.** It lints, type-checks every package, runs
the unit tests, and runs the full build. If it passes, the change is structurally
sound. Never report a change as done without it passing.

Step 5 is **not optional busywork** — if your change touches runtime behavior
(anything a user clicks or sees), follow the
[`verify`](./.claude/skills/verify/SKILL.md) skill: open the affected screen in
the running editor and capture before/after screenshots. It only gets skipped
when the environment genuinely can't run it (no hardware GPU); say so explicitly
when you skip it.

---

## Where does my change go?

| The feature is about… | Edit in | Notes |
|---|---|---|
| A panel, button, dialog, layout, styling, the toolbar, asset catalog | `packages/ui/src` | React + TypeScript. Styles in `src/styles.ts`. Panels in `src/panels/`. Actions in `src/actions.ts`. |
| Selection, gizmos, world-click picking, overlays, the free camera, transform math | `packages/scene/src` | Runs *inside* the engine as an SDK7 scene. Engine input via `inputSystem`/`PrimaryPointerInfo`. |
| Reading/writing the edited scene's entities (components, save, undo) | `packages/scene/src/inspector.ts` (+ `state.ts`) | The CRDT bridge + composite save live here; the UI calls these via `packages/ui/src/actions.ts`. |
| A new message between the UI and the scene | `packages/contract/src/bus-protocol.ts` (single source of truth) | The scene re-exports it via `bridge-protocol.ts`, so you edit the type **once**. Handle it in `scene/src/page-ui.ts`; send it from `ui/src/`. |
| Built-in prefabs, runtime modules, new-scene templates | `packages/kit` | What the editor puts into a creator's scene: `prefabs/`, `runtime-modules/`, `runtime-assets/`, `templates/`. Tests in `src/`. Adding a prefab: the `add-builtin-prefab` skill. |
| Engine or explorer behavior | `decentraland/dcl-one`, its own PR | We own the engine and the explorer. When the editor needs something they don't do, fix it there rather than working around it here (`docs/WEB-EDITOR.md`). |

---

## Conventions (enforced — violating these fails review)

- **No dynamic `import()`** — static `import` at top of file only. (Exception: `React.lazy`.)
- **No `as any`** — use precise types, generics, or `unknown` + narrowing.
- **Sparse comments** — only explain non-obvious *why* (a gotcha, constraint,
  workaround). Don't narrate code.
- **One bus protocol, in `@dcl-editor/contract`** — `bus-protocol.ts` is the
  single source of truth. The scene's `bridge-protocol.ts` is just
  `export * from '@dcl-editor/contract'` (we confirmed `sdk-commands` bundles the
  workspace import fine), so a message-shape change is made **once**, in contract
  — no mirroring. Don't reintroduce a second copy.
- **Don't swallow errors** — log through the namespaced logger (`log.ts` in scene
  and ui), not an empty `.catch(() => {})`. `warn`/`error` always print; `debug`
  is gated by `?editorDebug`.
- **Edit vs play save model** — edits while the scene is *paused* (edit mode,
  `state.frozen`) autosave to `main.composite`; edits while *playing* are runtime
  only and revert on Stop (Unity-style). Don't persist runtime state. See
  `packages/ui/src/autosave.ts`.
- **The suite must pass on Windows too** — and `npm run validate` on macOS or
  Linux cannot tell you it will; CI runs on Linux, and on Windows only when the
  `validate` workflow is run by hand (Actions → validate → Run workflow). This is the most repeated way
  a green run turned red for someone else (`bc1de6e`: CRLF checkouts vs
  byte-exact goldens; `05f469f`: `path.delimiter` on a POSIX `$PATH`). Two rules:
  - **A test must build its expectation the same way the code builds the value.**
    Assert with `path.join(...)`, never a hand-written `'a/b'` — the fixture and
    the assertion then agree on both platforms.
  - **Pick the separator that belongs to the data, not to the host.** A value
    that is POSIX *by origin* — a shell's `$PATH`, a URL, a path inside a
    `.composite` — stays `':'` and `'/'` on every platform. `path.delimiter`
    and `path.sep` are for paths that came from *this* machine. Getting this
    backwards passes locally and fails only on Windows.
  A change to paths, separators, line endings or a Windows-only branch
  (`process.platform === 'win32'`) is worth a hand-run of that workflow, and a
  line in the PR body saying how you convinced yourself.
- **State & re-renders** — write with `state.x = y` (auto-notifies, no `bump()`);
  read in a component with `useStore(() => state.x)` (one per slice; selector must
  return a stable raw value). Sets/Maps and the snapshot are written through
  replace-on-write helpers in `state.ts` — **never** `state.selected.add(...)` or
  `state.snapshot[id][name] = ...` (those don't re-render). Don't pull
  browser-only deps into `state.ts`/`reactive.ts` (they ship in the SDK7 scene).
  Full rules: [`docs/STATE-ARCHITECTURE.md`](./docs/STATE-ARCHITECTURE.md).

---

## Validation in depth

### `npm run validate` — the gate (always run this)
Lints, type-checks all packages, runs the **unit tests** (`vitest`), and builds
every bundle (scene, ui, web). Deterministic, ~30–60s, no engine or browser
needed. Output ends in `✅ ALL CHECKS PASSED` or `❌ VALIDATION FAILED` with a
per-step summary. (`npm test` runs just the unit tests — see [`docs/TESTING.md`](./docs/TESTING.md).)

### The `verify` skill — runtime check (when behavior matters)
[`.claude/skills/verify/SKILL.md`](./.claude/skills/verify/SKILL.md) starts
the local stack (`npm run dev`, which needs a `decentraland/dcl-one` checkout
with the engine build), opens the editor in a headed Chrome on a hardware GPU,
and drives it like a user, with before/after screenshots as evidence.
`scripts/capture/capture.mjs` runs a scripted path (sign in, new scene, place
prefabs, Play) from a scenario file.

- **It needs a real GPU/WebGPU** — a software adapter (`swiftshader`,
  `llvmpipe`) proves nothing about rendering; say so and stop.
- `npm run validate -w @dcl-editor/web` is the engine-free complement: it builds
  `packages/web` and walks the hosted page (scene list, new scene, zip
  import/export, publish) in headless Chromium against a fake host.
- The `validate` gate is the hard requirement; the runtime check is
  corroboration. See [`docs/AI-AGENT.md`](./docs/AI-AGENT.md) for driving the
  editor with an agent.

---

## Gotchas worth knowing

- **The explorer checkout needs an engine build**, or `npm run dev` refuses to
  start. The engine comes prebuilt from the `@dcl-regenesislabs/bevy-explorer-web`
  npm package (no Rust build); copy it into the `dcl-one` checkout's
  `rendering/bevy-explorer/source/deploy/web/engine`, at the commit it was built
  from — the verify skill has the exact steps. A mismatch hangs at "Starting... 0%".
- **Rebuild after editing the editor** — `npm run build -w @dcl-editor/web`, then
  reload; a `packages/scene` change also needs
  `npm run export-static -w @dcl-editor/scene` first.
- **The scene is privileged** ("super-user") so it can read/write other scenes'
  CRDT and use the full SDK7 surface — this is a stock upstream capability (the
  system UI scene uses it too); the editor needs no engine changes to exploit it.

---

## Reporting back

When done, report: (1) what changed and which package(s); (2) the `npm run
validate` result (paste the summary line); (3) anything you couldn't verify
(e.g. "not checked in the running editor: no hardware GPU"). Be honest about what
was and wasn't tested.
