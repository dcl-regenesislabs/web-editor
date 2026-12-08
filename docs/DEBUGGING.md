# Debugging

How to see what the editor is doing and diagnose the common failures. The editor
spans three processes (engine, scene, page) plus the in-page shell, so most
debugging is about *which seam* is misbehaving.

---

## Quick toggles

| Tool | How | What you get |
|---|---|---|
| **Bus + scene tracing** | open with `?editorDebug` in the URL | every editor-bus message logged to the page console (timestamped, `page→scene` / `scene→page`), **and** the scene's own debug logs (per-frame picking, highlight, bus poll) |
| **Direct engine command** | `await window.__dclEditorHost.engineConsole('<cmd> <args>')` in the page console | the same console line the editor sends (`packages/ui/src/engine/console.ts`), through the hosting page, with its raw reply |
| **Drive the editor from a script** | open with `?editorAutomation`, then `window.__dclEditorAutomation` | the assistant's tools, a readiness check and a camera aim, for a script that edits the scene the way the assistant does (`packages/web/src/shell/automation.ts`) |
| **Gizmo drawn wrong** | `await window.__euiGizmoDebug()` in the page console, right when it happens | the scene's last ~5 s of gizmo frames (camera, anchor, distance, scale), the gizmo camera's entity and `TextureCamera`, the canvas, and the gizmo camera's own render as a PNG data URL — if that render already shows the glitch, the engine drew the gizmo from a pose other than the camera's; if it looks right, the composite is at fault |
| **Boot timeline** | `[boot]` lines in the page console; `window.__euiBoot.print()` for the table | every step of the attach with timings — the preview, and the editor scene's resolve → `set_scene` → `crdt_snapshot`. The scene's own console only reaches the engine's log buffer, so its steps ride the bus to get here |
| **Logs drawer** | the Logs panel in the editor | two streams: the scene **dev-server / build output** (stack-log) and the **engine scene console** (`cmd.sceneLogs`) |

## The namespaced loggers

Both the scene and the UI log through a small namespaced logger
(`packages/scene/src/log.ts`, `packages/ui/src/log.ts`) instead of swallowing
errors:

- `log.error` / `log.warn` — always printed, prefixed `[editor-scene]` /
  `[editor-ui]`. A failed gizmo write, a failed schema fetch, etc. surface here
  instead of vanishing.
- `log.debug` — opt-in. UI: only with `?editorDebug`. Scene: only when opened
  with `?editorDebug` (wired through `setSceneDebug`). Use it for high-frequency
  call sites you don't want in normal runs.

**Prefer logging a failure over an empty `.catch(() => {})`.** A logged error is
debuggable; a silent one looks like success.

---

## The three seams, and how to tell which is broken

```
 page (DOM, React)  ──console-RPC──▶  engine  ◀──editor bus──  scene (in engine)
        │                              ▲
        └──── window.editorShell (the in-page shell: projects, builds, preview)
```

1. **Console-RPC (page ↔ engine).** The page sends console lines through the
   hosting page's `engineConsole` (`setConsoleTransport` in
   `packages/web/src/main.tsx`). If
   `await window.__dclEditorHost.engineConsole('scene_stats')` returns nothing or
   throws, the engine isn't ready: check it booted (viewport renders) and the
   COOP/COEP headers are present. "engine console API not available yet" from the
   editor means no host was handed over.
2. **Editor bus (page ↔ scene).** A same-origin `BroadcastChannel`
   (`dcl-editor-bus`, see `packages/scene/src/editor-channel.ts`). Turn
   on `?editorDebug` and watch the message trace. If `page→scene` messages send
   but you never see `scene→page` replies (e.g. no `scene-ready`), the editor
   scene isn't running or didn't pin — check the Logs drawer scene console.
3. **The shell (page ↔ `packages/web/src/shell`).** `window.editorShell.*`. If
   project open / servers-ready never fires, the scene's build or preview publish
   failed: check the Logs drawer build stream and the page console.

---

## Common failures

| Symptom | Likely cause | What to check / do |
|---|---|---|
| **Asset catalog shows "0 models"** | the `/opendcl` CORS proxy isn't serving on the port you're on | hit `http://localhost:<port>/opendcl/ping` — should answer JSON. Without it the catalog is fetched directly, which a crossOriginIsolated page refuses (the CDN sends no CORS/CORP headers). See `packages/ui/src/assets.ts`. |
| **Stuck at "Starting... 0%"** | the `dcl-one` checkout and its engine build are from different commits | copy the engine published for that commit (see the [`verify`](../.claude/skills/verify/SKILL.md) skill, section 2). |
| **Viewport shows the scene but the panels never fill in** | the scene's own thread never answered `/crdt_snapshot` | `scene_stats` twice through `engineConsole` (above): `in_flight: true` with `tick:` not advancing means the scene's JS is wedged, so the CRDT can never arrive — nothing the editor can retry. A stuck engine build was the cause once (`bevy-explorer-web` `commit-3fd23b5` froze Genesis Plaza at tick 1); bumping the package fixed it. |
| **Save button disabled / autosave off** | the project's data layer isn't reachable | the in-page shell supplies it (`packages/web/src/seam.ts`, `dataLayer`). Check `dataLayerAvailable()` and the page console. |
| **Edits don't persist after Stop** | you edited while the scene was *playing* | by design — play-mode edits are runtime-only and revert on Stop. Pause (freeze) to make authored edits. |
| **Gizmo drag looks like it works but nothing moves** | the world origin (entity 5) is missing, or the write failed | with `?editorDebug`, watch for `[editor-scene] WARN gizmo transform write failed`. World math needs entity 5. |
| **Stale UI after a change** | old cached bundle, or a missed re-render | hard-reload the page; the `SCENE_BRIDGE_VERSION` mismatch warning in the console flags a stale cached *scene* bundle. |
| **RPC times out** | the scene didn't reply within `RPC_TIMEOUT_MS` (10s) | the scene is wedged or not pinned — check the scene console in the Logs drawer. |

## Tuning the timing knobs

Operational timings (RPC timeout, content-poll retries, restart/autopause
attempts, boot watchdog) are centralized in **`packages/ui/src/config.ts`** —
raise them when debugging on a slow machine or network. Scene-side timing/feel
constants live in their owning modules (`inspector.ts` `SETTLE_MS`,
`page-ui.ts` poll interval, `camera/free-cam.ts` fly/orbit constants).

## Browser-extension / CDP

For scripted inspection you can attach the Chrome extension or drive the editor
over CDP in a headed Chrome on a hardware GPU (a background tab or headless
Chrome stops rendering). The [`verify`](../.claude/skills/verify/SKILL.md) skill
and `scripts/capture/capture.mjs` do exactly this — see
[`AI-AGENT.md`](./AI-AGENT.md).
