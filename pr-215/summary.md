# PR #215 before/after: "six matching animated lanterns"

Prompt (both runs): "Make a short walkway with six matching animated lanterns along it, gently swinging. Keep it small; no game."
Runner: multi-turn.ts, in-process pi.ts, DCL_SCENE_KIT=1 DCL_MODEL_STUDIO=1 DCL_FAST_MODELS=1 (DCL_FAST_COORDINATOR unset).
Web bundle built with DCL_SCENE_KIT=1 for each ref. WebGPU adapter: nvidia / lovelace (real GPU, Chrome on :0).

| | before (origin/main 47769aa1) | after (feat/scene-planning e302b6a4) |
|---|---|---|
| build_models calls | 1 (Walkway + Lantern 1) | 1 (Walkway + Lantern 1) |
| model writers ("model build into=") | 2: Walkway, Lantern 1 | 2: Walkway, Lantern 1 |
| Lantern `also` | `[{into:"Lantern 2"}..{into:"Lantern 6"}]`, into only, no at/face | `[{into:"Lantern 2",at,face}..{into:"Lantern 6",at,face}]` |
| Placing copies | Coordinator made an extra scene_request ("Placing five more lantern spots") to create Lantern 2-6 | All 7 targets created in the one "Placing model targets" batch from build_models; no extra call |
| Tool calls / model messages / time / cost | 11 / 8 / 53.7 s / $0.59 | 8 / 4 / 37.5 s / $0.48 |
| Lantern review | edited=false (1 export) | edited=true (2 exports) |
| Walkway review | edited=true (2 exports) | edited=true (2 exports) |
| GLBs in models/ (besides terrain) | lantern-1-4eceed47, walkway-afbcbcdc, walkway-1c9b602d | lantern-1-2a5487b9, lantern-1-70be183c, walkway-a697b755, walkway-0149ba26 |
| Lantern 1-6 GltfContainer src | all models/lantern-1-4eceed47.glb | all models/lantern-1-70be183c.glb (the reviewed revision) |
| Animator | each Lantern 1-6: Swing, playing, loop | each Lantern 1-6: Swing, playing, loop |
| Walkway src | models/walkway-1c9b602d.glb | models/walkway-0149ba26.glb |

Note: on main the coordinator already shared one lantern GLB across six entities (into-only `also`
plus a separate createEntity call). The visible difference with #215 is that each copy's
position/facing rides in the `also` entry itself, so the copies are placed with the order and the
extra placement round-trip disappears. The extra GLB files after are first-export/review pairs,
not separate lantern builds; the first exports are left in models/ unreferenced.

Files: scene-before.jpg / scene-after.jpg are the engine's own `view` renders from the same vantage
(from 38,4.5,24 to 32,1,35). hierarchy-*.jpg are full editor screenshots, Lantern 6 selected,
Gltf Container expanded. state-*.json = list_files + outline + scene_request inspect. run-*/ = calls.json, turns.json, session.json.
