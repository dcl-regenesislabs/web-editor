# Driving the editor with an AI agent

> This doc is about **automating the editor from outside**. For the AI
> assistant built into the app (chat panel / Script Studio), see
> [`AI-ASSISTANT.md`](./AI-ASSISTANT.md).

The editor exposes a clean, typed automation surface: an AI agent (Claude Code,
the Anthropic API, or any script) can inspect and edit a scene by talking to the
same seams the UI uses — no private hooks. This doc covers (1) that surface and
how to drive it safely, and (2) the scripts that already drive the running editor
for testing.

> The editor was deliberately built as *a privileged scene + a thin transport*,
> which is exactly what makes it automatable: every editing action is already a
> typed message or console command. There is **no MCP layer** — these are the
> native seams.

---

## Part 1 — The automation surface

### Two ways in

| Seam | From | Use it for |
|---|---|---|
| **Engine console commands** | the page (`cmd.*`, sent through the host's `engineConsole`) or `window.__dclEditorHost.engineConsole` | direct, synchronous-feeling engine ops: snapshot the scene, set a component, create/delete entities, import content (`scene_content`), freeze/unfreeze, reload |
| **Editor bus** | `sendToScene(msg)` / `sceneRpc(method, args)` | viewport-level intent the scene owns: selection, tool, camera, focus, and scene-computed values (e.g. `cameraDrop`) |

Both are typed in **`@dcl-editor/contract`** and wrapped so an agent never builds
raw strings.

### Typed commands (`makeCommands`)

`packages/scene/src/commands.ts` exposes `makeCommands(rawConsole)` — one typed
method per engine command, with parsed/typed returns. Two bound singletons:

- `packages/ui/src/cmd.ts` — bound to the engine console (use from the page/agent side)
- `packages/scene/src/cmd.ts` — bound to `BevyApi` (scene side)

```ts
import { cmd } from './cmd'

const snapshot = await cmd.crdtSnapshot()        // the whole scene as a typed Snapshot
const names    = await cmd.componentNames()      // available component types
await cmd.setComponent(entityId, 'Transform', json)
const [id]     = await cmd.newEntity(componentId, base64, 1)
await cmd.freezeScene(); await cmd.unfreezeScene()
await cmd.reload(hash)
```

From a browser-console / CDP context you can also call the raw transport directly:
`await window.__dclEditorHost.engineConsole('crdt_snapshot')`.

### Bus RPC (`sceneRpc`)

For things the scene computes (it owns the live camera, selection, gizmos), use
the request/response channel:

```ts
import { sceneRpc, sendToScene } from './bus'

await sendToScene({ type: 'set-selection', selected: ['512'], active: '512' })
await sendToScene({ type: 'set-tool', tool: 'translate' })
const drop = await sceneRpc<{ x: number; y: number; z: number }>('cameraDrop')
```

The message unions (`PageToSceneMessage`, `SceneToPageMessage`) and the RPC method
set are the contract — read `packages/contract/src/bus-protocol.ts` and the scene
handler in `packages/scene/src/page-ui.ts`.

### What's safe to automate

- **Inspect freely.** `crdtSnapshot`, `componentNames`, `componentSchema`,
  `sceneStats`, `sceneContent` are read-only and cheap. Ground the agent in the
  current scene with these before mutating — don't dump the whole scene into a
  prompt; query what you need.
- **Mutations go through the editor's own paths**, which are **undo-backed** and
  honor the edit/play model: edits while *frozen* autosave to the composite; edits
  while *playing* are runtime-only and revert on Stop. Prefer the `ui/actions.ts`
  wrappers (`uiSetComponentValue`, `uiAddEntity`, …) over raw `setComponent` when
  driving the page, so selection sync, undo history, and autosave stay correct.
- **Gate the destructive ops.** `deleteEntity`, overwriting a script/component, and
  bulk edits should be confirmed before an autonomous agent runs them — the same
  boundary that makes the tool trustworthy for a human.
- **Don't fight the frozen/playing state.** Check `state.frozen` (or
  `window.__dclEditorAutomation.ready()` from a script) first; a frozen scene's
  `/crdt_snapshot` is intentionally stale.

### A minimal agent loop (sketch)

An embedded assistant or external script is just a tool-use loop over the surface
above: expose `get_scene` (→ `crdtSnapshot`), `set_component`, `add_entity`,
`select`, `run_preview` (freeze/unfreeze) as tools whose handlers call `cmd.*` /
`sceneRpc`, then let the model plan. This is the path sketched in the project's
origin discussion; the transport already exists, so it's a thin adapter, not new
infrastructure. (An in-product assistant panel is a roadmap item — see
[`PRODUCTION-READINESS.md`](./PRODUCTION-READINESS.md).)

---

## Part 2 — Driving the running editor

The [`verify`](../.claude/skills/verify/SKILL.md) skill is the runbook: start
the stack with `npm run dev`, open the editor headed on a hardware GPU (the
engine is WebGPU; a software adapter proves nothing), and drive it over CDP —
the editor's panels by role and label, the explorer's own canvas screens by
screenshot and position.

Two scripts do it without clicking through:

- **`scripts/capture/capture.mjs`** runs a scenario file (place prefabs, set
  params, Play, a guest window, aim, click, screenshots) through the
  assistant's own tools, which `packages/web/src/shell/automation.ts` puts on
  `window.__dclEditorAutomation` when the page URL has `editorAutomation`. The
  step reference is in the verify skill.
- **`packages/web/validate/smoke.mjs`** (`npm run validate -w @dcl-editor/web`)
  loads the built editor into headless Chromium against a fake host, no engine,
  and walks the hosted path (scene list, new scene, zip, publish).

**Prefer deterministic driving over synthetic input.** Real clicks/keys are
timing-flaky; reach for the engine's own commands and the editor bus first.
Synthetic input is only for the paths that *must* be exercised that way (e.g.
that a key landing on the engine canvas still reaches the editor's shortcuts). Treat a green
run as strong evidence and a red one as "investigate"; the hard gate is
`npm run validate`.

### The command catalog (what you can drive)

Anything `window.__dclEditorHost.engineConsole(line)` reaches — i.e. every engine
console command. The useful ones for tests:

- **Avatar (agent commands, bevy-explorer `agent_commands.rs`):** `walk_player_to x y z [timeout]`, `player_position`, `teleport x y` (parcel), `emote urn`. (`move_player_to` is not in the published engine.)
- **Inspect:** `crdt_snapshot`, `scene_tree`, `scene_entities`, `entity_components <id>`, `scene_stats`, `scene_logs <n>`, `component_names`, `component_schema <Name>`.
- **Edit (super-user writes):** `set_component <id> <Name> <json>`, `delete_component <id> <Name>`, `new_entity <componentId> <base64> [count]`, `delete_entity <id> [-r]`, `save_composite <base64>`.
- **Scene control:** `freeze_scene`, `unfreeze_scene`, `tick_scene <n>`, `set_scene <hash>`, `reload [hash]`, `highlight <ids…>`.

The editor bus (`sendToScene(msg)`) drives: `set-tool`, `set-selection`, `set-camera`,
`focus`, `set-flags`, `refresh` (see `packages/contract/src/bus-protocol.ts`).

Gotchas worth knowing: `select` (`Q`) is a *toggle*; `crdt_snapshot` is stale
while frozen (the editor mirrors writes page-side over the bus); tool letters are
suppressed while a navigation camera owns WASD (set `camMode='none'` first).
