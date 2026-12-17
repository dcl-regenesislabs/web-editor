# Game generation findings for the engine, SDK and editor teams

This is the handoff log for private web editor trials. Keep a row for each workaround,
failed feature and missing API, including resolved ones. Record the client and build,
reproduction, expected and observed behavior, mitigation and the check that would close it.
Keep private project archives, identities and conversation logs out of bug reports.

## SDK and explorer

| ID and owner | How to reproduce and what happened | Current workaround and next check |
| --- | --- | --- |
| CAM-1 · SDK and clients · capability gap | Frame a floor grid with equal tiles near and far. The web scene SDK exposes perspective field of view but no orthographic option on VirtualCamera. Perspective shrinks the far tiles. | Fit a perspective camera to the play bounds and reserve HUD space. If orthographic play is required, add projection type and world height, then compare tile widths on both clients and across aspect ratios. |
| CAM-2 · preview clients · unconfirmed | A creator saw a cropped cooking board. The [desktop replay](COOKING-GAME-REVIEW.md) framed the whole kitchen. The old report's missing FOV field does not apply to the current web SDK. | Record viewport, HUD inset, Camera Rig settings and client build. Compare 35° and 60° on the same scene in desktop and phone Play before filing a rendering issue. |
| MOV-1 · explorer and game rules · investigate | In the creator’s climb, jump boosts let the player reach a summit in seconds. The goal checked only the final position. The editor’s railway screenshot also showed an unrelated Hyper Jump prompt. | Require earned checkpoints and measure shortcuts. Recheck boost input and HUD in an otherwise empty test scene, with and without neighboring scenes. Identify which scene owns the prompt before assigning an engine issue. |
| ART-1 · SDK and renderer · capability gap | Inspect the browser SDK component list for an arbitrary vertex shader component. This build has ParticleSystem and Tween, but no general shader component. | Author rigged or moving GLBs for local animation and use native particles for weather. A portable foliage deformer would need matching depth, shadow and culling behavior on each client. |

### Check the SDK that actually runs

The browser snapshot used in these trials is SDK `7.31.1-40606969412.commit-24c05c3`.
The repository root also resolves an older ECS package. Using that declaration alone
produces a false missing-FOV report. The local desktop explorer reads the field in
`crates/scene_runner/src/update_world/camera_mode_area.rs`. Phone rendering still needs observation.

After building the web package, run this from the repository root.

```sh
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
const { files, meta } = JSON.parse(readFileSync('packages/web/dist/scene-compiler/sdk-snapshot.json', 'utf8'))
const camera = Object.keys(files).find(k => k.endsWith('/dist/components/generated/pb/decentraland/sdk/components/virtual_camera.gen.js'))
console.log(meta.sdkVersion, files[camera].match(/function createBasePBVirtualCamera\(\) \{[^]*?\n\}/)?.[0])
console.log(Object.keys(meta.componentMethods).filter(name => /camera|shader|particle|tween/i.test(name)))
JS
```

## Editor, generation and testing

| ID and owner | How to reproduce and what happened | Current workaround and next check |
| --- | --- | --- |
| IN-1 · authoring and automation | Stack two colliders over the same ferry deck. Pointer input can hit the other box. A close avatar also obscured a target center. | Share one collider for solid input surfaces. Try a visible inset point and check cargo actually changes. [Ferry evidence](GAMEPLAY-SKILLS.md#aiming-after-walking). |
| AN-1 · animation review | Sample a held job twice at the same phase of its loop. A moving tool can appear still, and the first sample can precede emote startup. | Use staggered samples and one after release. [Recorded hold](GAME-GENERATION-QUALITY.md) confirmed arm movement and return to idle. Clip suitability still needs visual review. |
| FX-1 · planner | Request rain on a journey. A previous script produced only audio. A stationary capture cannot establish motion. | Place one traveling Ambient Particles emitter. Check successive frames away from spawn. The rescue replay verified moving storm effects, not every preset. |
| GEO-1 · planner | On `21f8dc6f` a flooded forest contained dry terrain with no water mesh or Sea entity. Sky reflections and fireflies were insufficient. | Read the terrain script and composite together. Require a visible waterline, a dry start and navigable paths in a second setting. |
| GEN-1 · prefab capture | A creator reported that a spawned enemy dealt damage while invisible after capture before its GLB was attached. | Inspect a spawned instance and model attachment order. Reproduce with delayed model completion and an intentional invisible trigger as the control. |
| QA-1 · mobile preview | A bakery phone layout passed while the picture still showed loading. An unserved mobile runtime also prevented the depot capture. | Wait for rendered game content, keep the runtime available, and mark a loading image inconclusive. Confirm touch separately. |
| QA-2 · web test tooling | A signed request can succeed while a guest's panel stays hidden. A direct service run also omits the composer and signed socket path. | Use an isolated temporary test wallet and the actual composer. This verifies signing and delivery. A personal wallet login and two simultaneous players require separate checks. |
| WEB-1 · web shell · fixed in `5cf9ed81` | Return 503 from the first provider request for a signed test wallet, restore service and reconnect. The old editor never asked again. | The shell retries on reconnect or tab return. A browser replay showed 503 → 200 → 200 and the composer returned in the same project without a reload. |

## Private gameplay trials

Use one short prompt per new blank project. Time Send through desktop Play with repairs included.
Record what was seen separately from script inspection and what the assistant said.
For each test check the opening view, an earned result, a consequential next choice,
a mistake and a reason to return. Keep failed runs. Eight minutes is a review target.

### Floating garden · 5cf9ed81

> Make a Roblox-style gardening game where I grow and sell glowing plants on floating islands.

The signed editor took 324.5 s to reply and 327.2 s through desktop Play.
Thirteen Play calls took 61.1 s inside that turn. The first plan took 43.9 s.
Ten generated art jobs finished by 101 s. The four script files ran in parallel with art.
Further repairs and checks account for most of the remaining time.

In a separate replay using known positions, I harvested an existing Moonbloom, planted another
in Bed 1, waited for ripening and collected it. Selling both removed two flowers and awarded
10 coins. The market let me switch from Moonbloom to Sunflare. The code charges at planting.
I did not test that purchase, the 500-coin title, theft or offline growth.

| ID and owner | Reproduction and evidence | Workaround or next check |
| --- | --- | --- |
| IN-2 · editor and input · investigate | The Assistant reported no request on the first bed click. The export has GLB mask 3 on Bed 1 and a new child box at local (0, 0.5, 0), size 2.6 × 1 × 2.6, mask 1. The script now binds the box. | Nine pointer boxes were added during generation. A click from (43.2, 6, 30.7) hit the bed. Isolate model origin, aim, distance and mask using the same ray before blaming the renderer. Test pointer feedback as well as server dispatch. |
| GEO-2 · generator | Inspect the 96 × 96 m terrain. The three named islands are high points of one height field connected by solid ground. An edge drop changes the perimeter only. | Use separate volumes with undersides, visible air under bridges and safe fall recovery. Verify a side view and a deliberate fall. |
| RULE-1 · script writer | Plant, restart and load Play. A mature crop remained available. Restart resets the player record and leaves all bed records intact. | Specify ownership for restart. Preserve teammates' plots. Clear the caller's transient progress or explain exactly what survives in a persistent garden. Test a second player. |
| ART-2 · scene layout | Walk to the middle of Bed 1 from the south. The avatar covers the small flower. The opening HUD also shows an unexplained 1 above the 500-coin goal. | Offset the interaction stance, give growth a visible silhouette change and label or omit redundant counters. Judge from the player camera. |
| PERF-1 · editor and assets | The Assistant reported 75 textures versus a suggested 52. No device performance regression has been established. | Inspect duplicate images and shared materials. Profile a representative device before changing detail. |
| RULE-2 · server writer | The generated range check returns true when the entity, player or transform cannot be resolved. | Missing positions should defer use or fail closed. Cover late joins and unavailable targets with a test. |
