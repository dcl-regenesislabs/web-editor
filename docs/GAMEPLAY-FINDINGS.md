# Game generation findings for the engine, SDK and editor teams

This is the handoff log for private web editor trials. Keep a row for each workaround,
failed feature and missing API, including resolved ones. Record the client and build,
reproduction, expected and observed behavior, mitigation and the check that would close it.
Keep private project archives, identities and conversation logs out of bug reports.

## Where to send a finding

For the engine team, start with the [blank project crash](#ik-1--blank-project-crash)
and [linked model motion](#fx-6--linked-node-stays-still). For SDK requests,
see [camera and material support](#sdk-and-explorer) and verify the
[browser SDK build](#check-the-sdk-that-actually-runs) first. The private
trial notes below include editor and generated game issues that can look
like engine failures.

| Team | Evidence and next action |
| --- | --- |
| Collection, camera and UI | [Tidesong](#tidesong) finished 5/5 on desktop. Check obstructed approaches, duplicate feedback and an unmeasurable phone dialog. |
| Progression, identity and storage | [Skyhook Salvage](#skyhook-salvage) unlocked the bridge with ten earned credits. Check the repeated route, missing held state and final reward. |
| Collection games, HUD and export | [Wildlight Field Journal](#wildlight-field-journal) completed 6/6. A valid rejection never reached the player, the tracker sent them to duplicates and 12 archived GLBs were outside the placed model list. |
| Interaction, movement and world design | [Starfall Observatory](#starfall-observatory) used the shared unlock. Check the collision mask on the first pickup, the held model pivot, ferry boarding and ownership of a shared restart. |
| Multiplayer runtime | [NET-3](#net-3--entry-before-position-loads) reproduced a server entry callback before the avatar was visible. The local fix requires a verified position. Check a slow join on two clients. |
| Animation and SDK integration | [AN-4 and AN-5](#animation-timing-and-reset) cover holding a clip at frame zero and estimating another player's swing. Both come from runtime source. Validate on both clients before filing a renderer issue. |
| Generated race scripts, rendering and model placement | [Summit bathhouse](#summit-bathhouse) tested a full-width steam row, a timed dodge and adjusted scoring. Follow up on the missing personal record, blocky particles and rejected model order. |
| Terrain, effects and scoring | [Bamboo fortress](#bamboo-fortress) reproduced a model budget overrun, invisible damage, an open lane between jets and inconsistent finish times. |
| Lighting and gameplay generation | [Haunted carnival](#haunted-carnival) verified the two-stage gate and exposed a false shortcut claim, independent client hit tests and missing lighting. A controlled Sky comparison restored the night scene. |
| Checkpoints and editor runtime | [Pirate island](#pirate-island) reproduced repeated hits after recovery. GEO-12 has a regression test and a controlled replay. QA-17 explains why a ZIP can run different code after import. |
| Avatar and desktop explorer | [IK-1](#ik-1--blank-project-crash) crashed the entire world before a prompt could be sent. The same panic reproduces in the two-bone solver with coincident joints. A local guard passed four checks. |
| Desktop explorer | [OBS-3](#park-reproduction) lost the first exception when the scene worker stopped. Preserve that error through teardown. The original HUD crash and idle win have separate editor fixes. |
| Mobile explorer | Recheck [LIGHT-2](#flooded-jungle-camp--22972a7b) and QA-5 on the current build. The older client ignored the requested metadata time and displayed a graphics profile that could mislead reviewers. |
| SDK and rendering | CAM-1 and ART-1 are feature requests. Review ART-4 and ART-5 for compatibility before changing material defaults. |
| Model export and rendering | [ART-9](#material-and-preview-differences) removes vertex and instance colors during export. Test an unmodified GLB on current clients before changing that fallback. |
| Editor and game generation | [RULE-6](#seaside-park-repeat--e783ff0c) reproduced a lobby win after rejoining. [RULE-7](#ski-resort--8e6e1555) found bypassed entry and reward checks in generated code. Keep CAM-2 and MOV-1 under investigation until the behavior reproduces in isolation. |
| Gameplay and testing | The [descent replay](#descent-replay) confirmed a retry pulling runners back, a misaligned doorway and a false loss on the results screen. Check MOV-3, GEO-6 and RULE-8 together before treating a successful transfer as a win. |
| Animation and game generation | [Avalanche rescue](#avalanche-rescue--ecba0086) reproduced missing animation bindings and verified the editor fix in Play. Follow up on PLAY-2, FX-3 and UI-5 in generated game logic. |
| Terrain, scripting and HUD | [Floating islands](#floating-islands) reproduced a launch into open air, a false zero finish time and a storm distance inconsistent with the server. Start with GEO-7, FX-4 and UI-6. |
| Explorer preview and world art | [ART-11](#sky-backdrop-and-collision-check) shows red ground and trees beyond the floating course. Compare an empty site and a site with neighbors before assigning ownership. |
| Checkpoints and collision | [GEO-8](#floating-islands-repeat--f7c322b6) returned a shielded player inside a solid shrine. Start with the generated recovery coordinates. An SDK teleport defect has not been established. |
| Hazard feedback | [UI-8](#storm-warning-replay) showed zero distance after the front passed. The shared sweep now reports the side and clearance. Check the generated HUD against the same server state. |
| Generated multiplayer scripts and animation | [Floating ruins](#floating-ruins--d4080b99) confirmed UI-8 on a new HUD. See MOV-5 for an ignored rescue message and FX-5 for animated traps running on different clocks. Both started in generated code. |
| Desktop explorer and SDK integration | [FX-6](#fx-6--linked-node-stays-still) returned a ready GLB node with changing SDK transforms while its visible mesh stayed vertical. A separate moving root worked. Reproduce with a static child before investigating animation priority. |
| Generated timing, contact and terrain | [Volcanic foundry](#volcanic-foundry) reproduced a timer reset on recovery and a poorly marked approach. RULE-14 covers server authority. QA-15 records the unavailable preview command and keyboard fallback. |
| Terrain, game generation and editor testing | [Downhill clockwork](#downhill-clockwork) exposed hidden moving roots, an ignored hit event and a shortcut that skipped a checkpoint. [Foundry replay](#foundry-replay) confirmed the east route and adjusted score on marked terrain. |
| Generated scenery and motion | See the [factory replay](#steampunk-factory--c557ee46) for an obstructed spawn camera, unreachable animation setup and a jump misdiagnosed as a blocked walk. These are editor and generated game findings. |
| Service and gameplay | See the [canyon replay](#canyon--4f375bba) for a missed return, lost persistence and missing effects. Check the [review queue experiment](#review-queue-experiment) before estimating a live time saving. |
| Hazard and course authors | [Harbor replay](#pirate-harbor--ed31eb0a) reproduced damage far ahead of a moving hazard. Check server contact and the visible model together, including on a client joining mid-round. |

When reporting a bug, use the ID and symptom as the title. Include the tested
build, smallest repeatable steps, expected and actual results, workaround and
closure test. Link follow-ups by ID. Mark source-only and creator reports as
such. Retain failed attempts when a retry works.

Use one row per finding during each trial, even when a workaround succeeds.
Use **reported** for a symptom seen by a creator, **source confirmed** for
a code path, **reproduced** for a failing run and **verified** only for the
specific build and client that passed a replay. For a suspected SDK gap,
record the API and version tested. For a rendering bug, include what the
SDK reported at the same location and time as the frame. If the generated
script never made the call, keep the issue with generation.

## SDK and explorer

| ID and owner | How to reproduce and what happened | Current workaround and next check |
| --- | --- | --- |
| CAM-1 · SDK and clients · capability gap | Frame a floor grid with equal tiles near and far. The web scene SDK exposes perspective field of view but no orthographic option on VirtualCamera. Perspective shrinks the far tiles. | Fit a perspective camera to the play bounds and reserve HUD space. If orthographic play is required, add projection type and world height, then compare tile widths on both clients and across aspect ratios. |
| CAM-2 · preview clients · unconfirmed | A creator saw a cropped cooking board. The [desktop replay](COOKING-GAME-REVIEW.md) framed the whole kitchen. The old report's missing FOV field does not apply to the current web SDK. | Record viewport, HUD inset, Camera Rig settings and client build. Compare 35° and 60° on the same scene in desktop and phone Play before filing a rendering issue. |
| MOV-1 · explorer and game rules · investigate | In the creator’s climb, jump boosts let the player reach a summit in seconds. The goal checked only the final position. The editor’s railway screenshot also showed an unrelated Hyper Jump prompt. | Require earned checkpoints and measure shortcuts. Recheck boost input and HUD in an otherwise empty test scene, with and without neighboring scenes. Identify which scene owns the prompt before assigning an engine issue. |
| ART-1 · SDK and renderer · capability gap | Inspect the browser SDK component list for an arbitrary vertex shader component. This build has ParticleSystem and Tween, but no general shader component. | Author rigged or moving GLBs for local animation and use native particles for weather. A portable foliage deformer would need matching depth, shadow and culling behavior on each client. |

### IK-1 · Blank project crash

**Observed in the web explorer.** Open a new blank project on the local
desktop preview as a test user. The first attempt stopped on “The world
crashed” before the editor became ready. Rust reported
`min > max, or either was NaN. min = 0.0001, max = -0.0001` in
`core/src/num/f32.rs:1505`. A fresh page loaded and accepted the prompt.
This is intermittent. Reloading was the only workaround tried.

The served `webgpu_build_bg.wasm` had SHA-256
`74ada9f00760ca3860c2661a1bbb6a53e93daa4bc7d1c38b81e6c6376f4d5198`.
The first WASM stack entries were 171597, 54548 and 106812.
The nearby explorer source checkout was `d0812f8577`. The binary's
source revision and symbolized browser call site remain unverified.

**Independent reproduction.** In `crates/avatar/src/two_bone_ik.rs`,
run this test beside `solve_two_bone` in the avatar crate.

```rust
#[test]
fn coincident_bones() {
    assert!(solve_two_bone(Vec3::ZERO, Vec3::ZERO, Vec3::ZERO,
        Vec3::X, 0.0, 0.0, Vec3::Y).is_none());
}
```

Using the unmodified solver with glam 0.30.10, this panicked with the same
two bounds. A normal chain passed. Line 29 clamps the target distance to
`[1e-4, l_root_mid + l_mid_end - 1e-4]`, which is empty in this case.
An isolated copy returned `None` before clamping when the target distance
or either segment length was non-finite or below 1e-4. Coincident joints,
one bad segment, a NaN target and a regular chain all passed. The explorer
checkout is unchanged. Check both foot and pointing IK during avatar
initialization, then repeat blank-project launches with a symbolized build.

### Material and preview differences

These are [source findings from earlier builds](TEXELATLAS-REVIEW.md#a-real-runtime-boundary).
Compare the same GLB in the model preview and Play with matched framing and light.
Repeat on mobile before assuming both clients convert materials the same way.

| ID and owner | Evidence | Workaround and closure test |
| --- | --- | --- |
| ART-9 · editor export · source confirmed | Run `npm test -- packages/ui/src/three/build-passes.test.ts -t "drops vertex"`. The build worker calls `stripVertexColors` before GLB export. It deletes the color attribute and instance colors with a warning. This prevents relying on a vertex tint for a route cue. Current client behavior remains unverified. | Use distinct silhouettes and shared material colors. Compare a hand-authored GLB containing COLOR_0 and a material-only control in both desktop and mobile explorers. If both preserve it, evaluate lifting the export restriction separately from instancing. |
| ART-4 · desktop renderer | At `bed5ad04`, `gltf_container.rs` cleared the imported occlusion texture for compatibility with existing content. | Keep creases legible through geometry and local color. Compare two copies of a material differing only in the occlusion map. Check existing scenes before opting into the map. |
| ART-5 · desktop renderer | The same conversion set anisotropy strength to zero. A directional highlight in the authoring preview can disappear in Play. | Use roughness and surface markings for brushed finishes. Rotate a light over matched samples with zero and high anisotropy and verify the highlight direction. |
| QA-5 · preview client | In the [local preview source trace](TEXELATLAS-REVIEW.md#same-asset-runtime-check), the footer read a default “Very Low” profile while the dynamic graphics manager skipped initialization. | Record effective resolution, lights and particle settings separately. Have the footer report the applied profile or an unknown state. Compare preview and normal startup with the same settings. |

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

### Existing workarounds to keep when changing the engine

These come from the checked-in runtime, tests and earlier reviews. They have
different evidence from the new Play runs below.

| ID and owner | Reproduction or constraint | Current workaround and closure test |
| --- | --- | --- |
| IN-3 · trigger events | The [membership helper](../packages/kit/runtime-modules/pure/membership.ts) records a bounded trigger buffer. Many STAY events can evict an ENTER. Check the current client with several avatars in a doorway. | Reassert occupancy on STAY and debounce exit. Require one entry per crossing, no duplicate reward and a real exit. See [membership tests](../packages/kit/src/runtime-pure.test.ts). |
| NET-1 · position updates | The client sees a trigger before the server has the new avatar position. Reading local avatar colliders on the server is unreliable. | [Zone claims](../packages/kit/runtime-modules/game.ts) recheck position on the server. Retry a stale outside response up to three times at 250 ms intervals while still inside. Verify a quick exit cancels the retry. Never accept missing coordinates. |
| OBS-1 · runtime diagnostics | Request a large game state with many short strings. Escaping increases the printed size. A missing key in the result may have exceeded the log line size. | The probe budgets 6,000 bytes for state under an 8 KiB line and names omitted fields. Request the specific path. Test large maps and quoted strings with a structured inspector transport. |
| OBS-2 · server log relay | Ordinary notices and errors can share a stream and a similar prefix. | Emit an explicit `[studio] problem` marker. Keep severity and source on each relayed entry. Verify a real error survives while a notice stays informational. See [log classification](../packages/ui/src/features/editor/log-roles.ts). |
| QA-4 · preview shell | A link warning intercepted the first click in earlier [bakery and ferry runs](GAMEPLAY-SKILLS.md#aiming-after-walking). A scene-only screenshot missed the overlay. | Capture the whole window. The private runner dismisses the link warning before sending. Repeat with a creator link and verify the first native interaction reaches the game. |
| GEN-3 · editor · fixed | A child prefab placed with `parent` used to stay at the origin. Hazard triggers needed separate Transform patches. | [Run the parenting fixture](../packages/web/validate/fixtures/prefab-parent/README.md). Move and rotate the parent and confirm both attachments follow. Avoid scaling gameplay children through a deck collider. |
| GEN-4 · model and script integration | The [cooking review](COOKING-GAME-REVIEW.md) found a tutorial target without a GLB and a chop action with sound but no sustained stroke. | Verify each tutorial target on the actual placed entity. Animate the tool during the hold, check contact and stop it on release. Use native pointer feedback for aims. |
| RULE-4 · generated rules | That review also found order expiry checked on a sweep, consumption before validation and a timer running under a welcome screen. | Check the deadline at submission. Validate before consuming inventory. Confirm the user can act before timed scoring starts. Test expired, incorrect and valid deliveries. |
| TOOL-1 · authoring environment | The browser assistant cannot install arbitrary navigation packages or run desktop content pipelines. Ground path tests do not cover flying agents. | Use shipped runtime helpers, authored GLBs, paths and explicit flight logic. Check attacks from the player's route. Add a browser-compatible dependency deliberately if a new capability is needed. |
| RUN-2 · server lifecycle | Let the scene sleep through a daily or weekly reset. A timer in the sleeping process cannot run at the boundary. | [Countdown](../packages/kit/runtime-modules/pure/countdown.ts) derives a period key from the epoch and settles overdue items after wake. Test the last millisecond of one period and the first of the next. Check a real wake with two clients for a single payout. |

### NET-3 · entry before position loads

**Reproduced in the editor runtime harness at `b35b0c13`.** Register
`game.onEnterArea` on a named 4 × 3 × 4 m area at (8, 1, 8). During
join, have the client report entry before its avatar transform reaches
the server. The server returned `ok: true, verified: false` and ran the
entry callback. This contradicted the documented position check. A later
membership sweep could remove the player but could not undo a payout.

The fix defers admission until a fresh claim has a position inside
the area. The client retries a loading or outside reply up to three times,
250 ms apart, during the same visit. Existing members have a separate
10 s grace period for temporarily missing updates. For older scenes,
check `game.positionOf(player)` and the actual range again before paying.
This is an editor runtime bug. No explorer change is required for the fix.

Run the test below. The original callback ran once on the missing position.
After the fix, missing and outside positions give zero callbacks and a
subsequent valid position gives one. On a slow connection, delaying the
first position longer than all retries can still require leaving and
entering again. Check that case in Play before treating late joins as solved.

```sh
npm test -- packages/kit/src/game-module.test.ts -t 'a Trigger Area registered|retries position checks'
```

### Animation timing and reset

**AN-4 · animation reset, source confirmed.** Trigger a one-shot action
on a GLB without an idle clip, interrupt it midway and immediately reuse
it. [Prop motion](../packages/kit/runtime-modules/propMotion.ts) keeps
the action playing at speed zero with `shouldReset` for the rest pose.
A stopped clip has no influence on the pose in this implementation.
The [fixture](../packages/kit/src/prefabs/task-animation.test.ts) checks
the commands. Compare the actual first frame with a stopped clip on both
clients. Verify the next use starts at zero and a prior idle resumes.

**AN-5 · remote swing timing, source confirmed.** Have two players stand
beside a Resource Node. Start gathering, move during a swing and stop again.
[Gathering feedback](../packages/kit/runtime-modules/gatherFeel.ts) times
the local impact from the emote command. The observer estimates the first
impact from the gathering start plus 300 ms settling and 550 ms to contact,
then repeats every 1,033 ms. These are measurements for that emote.
Record tool contact, sound and debris on both clients. If they diverge,
check whether clients can expose remote emote phase or impact markers.
No remote phase is read by this helper. SDK support still needs verification.

## Private gameplay trials

Use one short prompt per new blank project. Time Send through desktop Play with repairs included.
Record what was seen separately from script inspection and what the assistant said.
For each test check the opening view, an earned result, a consequential next choice,
a mistake and a reason to return. Keep failed runs. Eight minutes is a review target.

| New project | Send to reply | Send to Play | Peak sampled browser RSS | Strongest observed result |
| --- | ---: | ---: | ---: | --- |
| Garden | 324.5 s | 327.2 s | 8,348 MB | Two flowers sold, continuous ground |
| Camp | 219.9 s | 222.9 s | 8,777 MB | A player built a wall and enemies damaged an unprotected fire |
| Park | 208.3 s | 251.6 s with retry | 7,938 MB | Lobby visible, scene worker stopped |
| Garden repeat | 234.5 s | 236.9 s | 8,593 MB | Recovery after falling, bridge crossing and sale |
| Park repeat | 199.4 s | 202.8 s | 7,749 MB | Round completed, idle returning player earned a win |
| Park with connected areas | 304.7 s | 307.4 s | 7,651 MB | Two solo meteor knockouts ended promptly. One lobby return failed. |
| Ski resort | 222.3 s | 224.9 s | 8,354 MB | Avalanche caught the player and returned them to the village. No earned escape verified. |
| Canyon | 164.7 s | 167.5 s | 6,755 MB | First finish and HUD award verified. Winner started the next race at the dock. |
| Factory | 161.7 s | 164.5 s | 7,581 MB | First jump landed. Spawn view obscured. Moving obstacle setup never runs. |
| Pirate harbor | 215.0 s | 217.8 s | 7,529 MB | Crossed to the shipyard. The wave penalty preceded visible contact. |
| Avalanche rescue | 178.9 s | 181.9 s | 7,058 MB | Pine Ridge checkpoint, first place in 22.5 s, return to camp and faster next round. |
| Floating islands | 268.4 s | 271.3 s | 7,572 MB | Sun route gave a shield and a 29.6 s win. Moon route launched the player off the bridge. |
| Floating islands repeat | 261.3 s | 264.1 s | 6,979 MB | Gale win in 27.90 s. Lantern shield absorbed the storm, then recovery put the avatar inside a shrine. |
| Floating ruins | 257.5 s | 260.1 s | 7,152 MB | East recorded 23.67 s after its bonus. West spent the shield without moving. The corrected transfer is a separate replay. |
| [Volcanic foundry](#volcanic-foundry) | 264.4 s | 267.1 s | 7,267 MB | A clean opening missed issues with contact and the route. |
| [Downhill clockwork](#downhill-clockwork) | 235.6 s | 238.1 s | 7,514 MB | The bell frame was visible but the moving part was missing. |
| [Pirate island](#pirate-island) | 206.4 s | 208.9 s | 7,329 MB | The anchor hit again after recovery. |
| [Haunted carnival](#haunted-carnival) | 177.4 s | 180.7 s | 7,432 MB | Crossing worked. The advertised shortcut credit was inaccurate. |
| [Bamboo fortress](#bamboo-fortress) | 201.3 s | 203.9 s | 7,516 MB | The original jets dealt damage without flames. |
| [Summit bathhouse](#summit-bathhouse) | 205.7 s | 208.7 s | 7,175 MB | A timed dodge earned credit. The original personal best was blank. |
| [Starfall Observatory](#starfall-observatory) | 300.7 s | 303.3 s | 7,110 MB | Three restorations, spinning orrery, side boarding and a 161 m ride. |

Across these 21 recorded desktop launches, the median time to Play was
224.9 s and the longest was 327.2 s. The rows span different builds
and include broken gameplay. They measure launch time for these projects.
They do not estimate the success rate for a new prompt or cover failed
starts before a project opened.

RSS sums the isolated browser processes sampled about every four seconds during
generation. It can double count shared memory and includes the explorer and editor.
The runs started at different memory levels. These are observations from single
projects. They do not measure the isolated cost of a feature. The separate
replays below used known entity names and coordinates after generation.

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

### Flooded jungle camp · 22972a7b

> Make a Roblox-style survival game where my friends and I build a camp in a flooded jungle and monsters come out at night.

The signed editor took 219.9 s to reply and 222.9 s through desktop Play. A 128 × 128 m
map contained three destinations, one Sea, ten GLB sources and six trail markers.
The Sea placement took 493 ms. Water was visible on both sides of camp. In a separate
desktop replay I collected three wood and one stone and built a wall. Both resources
returned to zero and the wall gained six health. A second run without defenses showed
four approaching creatures and a fire decrease from 100 to 84 during the same night.
These were assisted solo runs. Cooperation, reinforcement and surviving the night are open.

| ID and owner | Reproduction and evidence | Workaround or next check |
| --- | --- | --- |
| GEO-1 · generator · observed improvement | The new plan placed the water at 1.5 m, below the 2 m camp. A player walked across the map to the quarry and back. | Keep the existing Sea and dry paths. Check motion and phone visibility independently. |
| LIGHT-1 · generated client | After the 75 s gathering phase the HUD changed to night, the sky stayed bright and enemies appeared. The client wrote an announcement with a fixed Sky prefab. | Use the same phase key for lighting and enemy spawn. The new bindSky helper applies the initial mood on late join and follows changes. Verify rendered transitions on both clients. |
| LIGHT-2 · mobile explorer · historical | In stock mobile runtime e891546, fixed time in scene metadata alone failed to change the sky. See [lighting reproduction](../packages/service/skills/game-feel/lighting-review.md). | Write SkyboxTime on the scene root. Retest metadata alone on the current phone client before filing. |
| RULE-2 · recurring · server writer | This helper expected a position on the request player. The runtime passes a string address. Unresolved positions allowed the request. | The writer now receives game.positionOf and inReach. Generation flags avatar scans and likely permissive checks. This is advisory and cannot prove a server safe. |
| UI-1 · generated HUD | DAY 33 reads like a day number. It counts down in seconds. The wall hint omits the stone cost in the pointer prompt. Temporary world text still appears on phase changes. | Label remaining time with units. Match native pointer feedback to resource checks. Use a single short HUD cue for events without an aimed object. |
| PERF-1 · assets | The assistant reported 81 textures against a recommendation of 60. | Measure actual image reuse and device cost before drawing a conclusion. |

### Seaside amusement park · 004f101e

> Make a Roblox-style disaster survival game in a seaside amusement park.

The signed editor replied in 208.3 s. The first desktop capture failed. Retrying
Play on the same project returned a readable lobby at 251.6 s from Send, including
the delay before retry. The 64 × 64 m park has 11 GLB sources. The raised spawn
frames a lighthouse, wheel, carousel and coaster. A canopy cuts across the view.
The export contains a flat tropical floor and a temporary tsunami model, with no
permanent Sea. The first view showed a red perimeter beyond the attractions.
The original run did not establish a full round, knockout or earned win.

| ID and owner | Reproduction and evidence | Workaround or next check |
| --- | --- | --- |
| RUN-1 · generated HUD · isolated | Start desktop Play and wait through the 10 s lobby. A frame remained at 0:00 for over a minute. The browser logged repeated `Error running onUpdate: Error: the scene reported an error`. Subsequent snapshots returned `failed to send snapshot request to scene` then `scene has no thread handle`. The scene log exposed only time sync and game startup. | Restarting restored the lobby briefly. The [controlled replay](#park-reproduction) isolated the missing JSX import. The compiler check landed in `3fa389ba`. See OBS-3 for the remaining diagnostics gap. |
| QA-3 · editor diagnostics | The inspector asks the worker for a CRDT snapshot in `scene_inspector/src/active_scene.rs`. A disconnected sender or missing handle lost the final state check even with a visible HUD. In one replay, all 25 samples failed. | Play now names the failed verification and attaches recent scene and server errors if available. It does not repeat inputs. Check a failed worker with empty logs and a thrown client exception. Confirm time and player state advance before claiming success. |
| RULE-3 · generated server and client | A later Play at the same spawn showed eight wins after an earlier two, without a verified drop. The script skips collisions on the lobby deck or without a position. It rewards everyone still in the alive list. The client moves players only on a lobby → warning transition. | Require confirmed entry into the arena before eligibility. Reconcile current phase on join and reconnect. Handle missing positions explicitly. Test idle, disconnected, late, eliminated and active players separately. The counter alone cannot prove why wins accrued. |
| GEO-3 · art and layout | The lobby looks over a compact collection of rides. The surrounding ground does not read as a coastline. | Plan the permanent shoreline independently of temporary hazards. Verify both from spawn and the plaza. Check that the camera clears the canopy and each ride has a playable purpose. |
| GEN-2 · model writer | The build log recorded one dimensions rejection and one size rejection before the final export. The meteor writer also revised event processing after generation. | Capture exact model validation messages in the next trial. Resolve each impact once and expire old IDs. The park script keeps a set of every resolved meteor indefinitely. Test across many rounds. |

### Park reproduction

Keep the initial observations above as the record of the failed build. These
follow-ups used independent local imports of that archive. They do not count
as new generations. The original scene, rule scripts and assets were left intact.

| Test | Observation | Conclusion |
| --- | --- | --- |
| Unchanged archive | Countdown reached 0:00, the scene worker stopped, and the next state request failed. | Reproduced RUN-1. |
| Add only the ReactEcs import to the HUD | The game showed the warning, rising water to 4.2 m, result and next lobby. The avatar stayed at (8, 10, 8) and the counter went from 0 to 1 win. | The deferred JSX path caused the crash. The idle win was a separate defect. |
| Log phase and roster changes in the imported copy | At scene time 11.18 s the phase listener saw an empty roster. At the same timestamp the roster listener saw one participant. The script listened only for phase changes to enter the arena. | The old runtime exposed partial state while walking shared entities. Entity order affected the game. |
| Recreate the HUD via the browser assistant file tool and load the updated runtime | The browser supplied exactly the missing import. At warning the player moved to (33.4, 0, 33.8). The tsunami eliminated the idle avatar, the lobby received them, the round ended with zero survivors and the next lobby showed zero wins. | Verified the knockout and round reset on desktop. Positive survival rewards, late joining and two clients remain unverified. |

**RUN-1 · generated UI and compiler**. To reduce the crash, in a TSX file import
only a HUD component, render null in the lobby and return JSX for that component
in a later phase. The SDK config compiles the latter to a call on ReactEcs.
The assistant now imports the factory when creating ordinary JSX scripts. The
compiler reports the missing value binding with a source location, including
type-only imports. For an existing broken file add
`import ReactEcs from '@dcl/sdk/react-ecs'`. Check the later phase too.

**RULE-3 · shared game runtime** (fixed within a frame in `9c1eb981`). Publish phase and roster on different entities.
Change both in the same client frame, in either entity order. A phase listener
must see the new roster, including its removal. The runtime now applies the full
frame first and still calls listeners once per changed key. Group values required
together under one shared key when they may cross frame boundaries. A server
must still verify actual participation before awarding a win.

**OBS-3 · explorer diagnostics request**. Reproduce a deferred error in a guest
update with the pre-fix build. The browser logged only repeated generic update
errors before shutdown. The inspector then lost its worker handle. Preserve the
first exception, scene source location and stack in the log ring through teardown.
The editor can only display errors that reached that ring. Avoid recording player
identities or request payloads.

**RULE-5 · solo recovery**. In the imported park the eliminated player waited on
the spectator deck for the rest of the hazard, roughly half a minute. End an empty
solo round promptly. With two players, remove the first from reward eligibility
and keep the second player's attempt running. Check both paths before closing.

Run the regression tests for UI imports, deferred JSX, state ordering and worker errors
from the repository root.

```sh
npm test -- packages/web/src/ai/tools.test.ts packages/scene-compiler/src/scene-build.test.ts packages/kit/src/game-module.test.ts packages/ui/src/ai/playtest.test.ts
```

### Floating garden repeat · 5a9a3cd2

Same short prompt, fresh project. Planning took 61.7 s. The terrain call took
1.74 s. Ten art jobs ran alongside the scripts. Five Play calls totaled 11.1 s
and two views totaled 26.5 s. The original garden had 61.1 s of Play calls.
Fewer checks account for some of the difference. The jobs overlap.

The planner chose three floating islands without extra instructions. The opening
showed a glowing mushroom, a path through the beds and a distant crystal island.
I planted a Glowcap in Plot 2 and walked south off the rim. The avatar dropped
from 8 m to 5.06 m and returned to (32, 8, 20). The crop remained planted and
the seed count stayed at two. I harvested it, crossed the winding bridge at
8.49 m, reached the market at 10 m and sold the crop. The basket went from
one to zero and the balance went from 10 to 16. No client or server errors
appeared in these samples. The second bridge, cooperative play and goal remain open.

| ID and owner | Reproduction and evidence | Workaround or next check |
| --- | --- | --- |
| GEO-2 · terrain · verified on desktop | A side view showed separate undersides and clear air below the bridge. Walking confirmed support on the first crossing. | The terrain generator builds closed decks. The generated client returns a falling player below 3 m. Check narrower crossings, phone controls and recovery after later checkpoints. |
| ART-3 · scenery writer | From the bridge, shrubs and a lamp floated beyond the rim. The garden script put a lamp at local (−15, −3) on an island of radius 14 m. Red preview ground was visible below. | The writer now gets a numeric radial limit for supports. This is guidance. Check the bases from the side on a new project. Treat empty-parcel ground separately from the GLB material. |
| IN-4 · batch placement | Nine visible beds had exact click names only for Plot 2 through Plot 9. The client searches for Plot 1 every second. Separately, passing an explicit name and at with additional copies dropped the original in two regression tests. The original placement payload was unavailable. | Named, positioned originals now survive expansion unless listed explicitly in copies. Check the first and last targets. The original failed game was left untouched. |
| LIGHT-3 · terrain | The generated plan selected nightTrails. The new island path initially bypassed the moonlit material used on ordinary paths. | Both paths now share the same material handling. Unit coverage checks emission, unchanged walk points and no changes to shared gravel. A night crossing still needs visual review. |
| UI-2 · mobile review | The Assistant reported overlapping seed controls and small text, then an unresolved warning for keys 1–3 with on-screen equivalents. | Verify all three choices by touch, including the selected state and server effect. Confirm equivalent controls before suppressing a warning. |
| RULE-2 · server writer · improvement | The second garden read game.positionOf, rejected null and called inReach for plot and counter actions. | The replay verified valid actions. Missing positions and a remote sale still need a negative integration test. |

### Seaside park repeat · e783ff0c

> Make a Roblox-style disaster survival game in a seaside amusement park.

This was a fresh project with the JSX and state fixes, before the optional
arena helper. The signed editor took 199.4 s to reply and 202.8 s through
desktop Play. Planning took 56.2 s. Nine parallel art jobs finished within
34.3 s of launching. The turn included two builds, two mobile layout checks,
four Play calls, two views and a HUD edit. Tool durations overlap.

The opening view framed a striped entry arch, carousel, wheel and lighthouse.
The 64 × 64 m park still looked like an open lawn. The generated terrain was flat
with no paths, and the scene had a temporary flood but no separate Sea entity.
The script marked only one low shelter for lightning and meteors. The original
HUD crash did not recur. These observations leave scale and replay value open.

| ID and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| RULE-6 · generated rules and transfer | Stop and restart desktop Play while the server round continues. With 12.2 s of lightning left, the avatar was on the boardwalk at (32, 0.3, 6) and counted as alive. Without input it became the only survivor and the board showed one win. | Send required destinations in shared state, keyed by round. Give time to enter, then verify position on the server. Test reconnect before and after entry, an absent player and a real survivor. |
| RULE-5 · recurring | Reenter during the flood warning. The avatar remained at the start. The flood eliminated it with 30.8 s left. The empty round continued to the scheduled result and the win count stayed at one. | When the last player is out, transition to results. Check that another active player keeps the round alive. |
| GEO-3 · recurring | The same short prompt produced another compact 4 × 4 parcel park. The route from the deck to the center was about 28 m. The wheel was visible, but the opening gave little reason to explore. | Test a route with playable attractions and a permanent shoreline. Verify a meaningful choice between shelters from the player camera. |
| UI-3 · mobile layout | The Assistant reported a center message warning and moved it to the top before a second check. | Verify text and controls during warning, knockout and results on a phone. Passing layout alone leaves readability and input open. |

**Why RULE-6 differs from RULE-3**. Phase and roster were already in one
`game.state.dz` object. The server enrolled present players and sent the move
once by broadcast. The client had no way to recover a missed move. Payout
checked presence and survival without checking arena entry. A late client can
miss an event by design. The observations do not establish packet loss or
immunity to strikes on the boardwalk.

The writer now flags direct broadcast moves for review. For strict elimination,
the [rounds guide](../packages/service/skills/game-systems/references/rounds.md#participation-and-rewards)
uses an optional server helper. It removes players whose position is missing or
outside the playable region when checked. Run the tests below for a missed
move, departure, last knockout, payout and automatic inclusion in a hosted
project. The ski resort below used the helper but bypassed both checks.

```sh
npm test -- packages/kit/src/arenaRound.test.ts packages/service/src/ai/module-writer.test.ts packages/ui/src/prefabs/hosted-runtime.test.ts
```

### Park with connected areas · a6839ed0

> Make a Roblox-style disaster survival game in a seaside amusement park.

This independent desktop run reached Play in **5m 07s**. The Assistant chose
a 96 × 96 m island with five areas, four winding paths and 13 GLB sources.
From the boardwalk I could see a carousel framed by booths, the wheel
on a hill, a lighthouse and water. At the park center, a large carousel and stalls
obscured the way out. The HUD still offered “Back to lobby” in the lobby.

The area centers spanned 185 m along the chain and 70 m directly from the first
to the last. These are horizontal estimates. The round dropped players at the
center, only 38–46 m from each outer attraction. At 10 m/s that leaves little of
the six-second warning for reading the cue or climbing. One straight chain and
more land alone do not demonstrate a compelling choice.

The initial plan failed at 40 s and the retry finished planning at 61.9 s.
The first build returned at about 127 s. Four builds, six Play calls, three
mobile layout checks and one view took 18.7, 47.9, 14.4 and 26.5 s respectively.
Those are summed call times. They can overlap with other work. This run took
104.6 s longer than the previous park, including a model retry and script repairs.
The projects differ in layout and mechanics, so that difference cannot be
attributed to the terrain change alone.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| GEO-4 · terrain planning · fixed | Submit a flat outdoor plan with two named exit paths. The old builder returned an empty path list and omitted the surrounding models. | Explicit level paths now share links with the writers and marker placement. Raycasts check both lanes and the unpaved diagonal. The live park chose a journey. Flat forks have automated coverage only. |
| RULE-5 · solo recovery · observed improvement | In a desktop replay two meteor knockouts took the remaining roster to zero. Results appeared with time still left on each 45 s hazard. | Keep the early finish. Test that a second active player keeps a round alive. |
| RULE-6 · eligibility · still open | The server used its own roster. An absent position bypassed damage and payout only checked presence. No idle win was observed in the two solo meteor attempts. | Split server writers now receive the helper source for assigned encounters. Check the actual payout code for verified entry and final position. |
| MOV-2 · generated transfer · investigate | Remain idle through two meteor rounds. The first elimination returned the avatar to (48, 3.6, 14). After the second, the lobby countdown started at (49.1, 4.2, 50.4) on the carousel. The client recovered arena entry from state but relied on a broadcast to return. | Persist both destinations by transition ID. Verify player position after the HUD changes. The writer review now covers a named wrapper around movePlayerTo. Neither network loss nor an engine failure is established. |
| QA-6 · preview lifecycle · investigate | The first desktop capture after mobile checks showed two living players. A later desktop-only replay showed one. | Compare the roster before, during and after closing mobile Play and waiting for leave events. Establish whether the other preview was still connected before filing a presence bug. |
| GEN-2 · model writer · recurring | The tent failed reference and size checks. Reusing the rejected source in a later repair took another 15.1 s and exported the tent. | Retain the original brief and source for repair. Verify dimensions before placing adjacent scenery. |
| OBS-4 · service diagnostics | The first plan failed before any jobs started. The log identified only execution. The corrected plan took another 19.7 s to arrive. | New logs distinguish crossings, modules and terrain without copying the request. A retry may now replace just the script file assignments and keep the contract. The cause of this earlier failure remains unknown. |
| PERF-2 · writer scheduling | The server and client waited 15.1 and 17.1 s while art occupied the shared slots. | A local eight-slot simulation using six runs' job durations made two earlier park batches slower with unconditional script priority. See the [review queue experiment](#review-queue-experiment) for the change we kept. |
| AUDIO-1 · sound search | The Assistant reported substituting a start cue and an explosion for a siren and wind. The catalog already had alarm and wind loops under ambience. Searching for “siren” missed the alarm. | Search now recognizes “siren” and suggests the matching kind when a filter excludes all hits. Test both filtered and unfiltered searches. The muted run established nothing about the mix. |
| QA-7 · test harness | Signing the isolated test wallet before the editor iframe was available failed. Waiting for the frame and trying again worked before sending the prompt. | Wait for editor readiness before initializing the fixture. Keep browser setup separate from Send-to-Play measurements. |

```sh
npm test -- packages/service/src/ai/{prefab-plan,module-writer,pi}.test.ts packages/ui/src/three/model-terrain.test.ts packages/ui/src/ai/roster.test.ts
```

### Ski resort · 8e6e1555

> Make a Roblox-style survival game where avalanches hit a mountain ski resort every round.

The Assistant built a 128 × 176 m mountain with four locations, four paths,
14 flags and 12 GLB sources. The village view had chalets, gates and distant
lift towers. A tree obscured the center. From the summit a snow bank filled
much of the view. The two routes to shelter were hard to distinguish.

The initial plan failed at 54.7 s. The retry arrived 14.9 s later and planning
finished at 71.4 s. The first build returned around 122 s. Two builds, two
mobile checks, two views and four Play calls took 9.4, 9.0, 22.9 and 34.3 s
in summed call time respectively. Some work overlapped. The desktop game
was running at **3m 45s**. The following checks used the unchanged project.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| RULE-7 · generated rules · source confirmed | In the exported AvalancheGameServer.ts, line 141 accepts any finite position at entry and line 99 accepts every candidate at payout. Both predicates end in `\|\| true`. The game keeps a separate alive list. No free win was observed here. | Server writers now receive the helper for weather as well as encounters. Confirm entry before releasing runners. Use the fourth argument to allow safe exits afterward. A reviewed build flags this literal bypass in inline round and filter predicates. Verify that an idle player, a late join and a missing position earn nothing while a legitimate escape pays once. |
| MOV-3 · generated transfer · source risk | The client first checks arrival after 1.5 s and retries when over 6 m away. Someone running faster than 4 m/s could already have left. The replay did not demonstrate a forced second move. | Watch for arrival immediately and cancel retries on arrival or phase change. Hold forward through transfer and follow the position for at least two retry intervals. |
| GEO-5 · route and harness · unresolved | With Lodge buried and Ridge open, start at (64, 30, 146) and walk toward Ridge Cave (96, 22, 98). The straight walk stopped near (76, 28, 128), 36.12 m short. The harness reported obstruction or timeout. The avalanche caught the player and the next intermission began at (64, 4, 20) with zero coins. | Retry using path bends and measure time to each shelter at each speed. Check beacon colors and sightlines from the summit. The failed direct walk leaves route viability open. |
| QA-1 and QA-6 · preview | The Assistant reported 8 of 17 measured phone elements and a loading picture. The initial desktop HUD showed two players after phone inspection. A solo replay showed one. | Require visible gameplay before assessing phone presentation. Check preview disconnection and the resulting server roster independently. |
| OBS-4 and PERF-2 · service | The new failure category identified terrain. The precise invalid field remains unknown. Server and client writers queued for 14.8 and 15.7 s alongside 11 art jobs. | New local validation logs a category for paths, areas, edges, features or slopes. The writer sees all steep links in one retry. Measure queue changes against the last completed job. |
| UI-4 · generated feedback · Assistant report | The Assistant added a log when Restart is refused. A player without the log may still see nothing. | Force a rejection and verify an actionable cue in the game, then confirm a successful retry. |

**Follow-up on RULE-7.** Running the updated build analysis on the unchanged
export found both bypasses at lines 99 and 141. It does not detect every
equivalent expression or establish that the writer will act on the warning.

**Follow-up on GEO-5.** A separate seeded terrain test placed a tree trunk
0.33 m from the direct view to a destination beyond the first fork. Generated
journeys now reserve that view along every curved link. The same test keeps
trunks at least 5 m away on both branches while retaining over 65 trees.
This addresses scattered vegetation and rocks. Terrain relief and individual
models can still block a view. The resort walk needs independent verification.

Run the regression tests from the editor repository. They exercise the
helper, writer inputs, build warnings and sound discovery. They do not
demonstrate that a future generation will follow the guidance.

```sh
npm test -- packages/kit/src/arenaRound.test.ts packages/web/src/ai/tools.test.ts packages/service/src/ai/{gameplay,module-writer}.test.ts packages/ui/src/{sounds,ai/scene}.test.ts
npm test -- packages/service/src/ai/prefab-plan.test.ts packages/ui/src/three/model-terrain.test.ts
```

### Descent replay

The original resort and a separate diagnostic copy were imported into the
muted desktop web editor. These checks did not generate new scenes. They used
known trail coordinates, so they measure access and timing with a known route.
They leave the player's ability to discover the route unproven.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| MOV-3 · generated client · reproduced | Start walking immediately on landing. At 1.12 s the player was near (60.5, 30, 138.8). The walk failed at 1.33 s. By 1.68 s the player was back at (64, 30, 146). The script first checked arrival at 1.5 s and retried beyond 6 m. | The new client helper checks arrival every frame and retires the transition ID. Repeat with held movement, a missed move and a different return ID. A new move cancels the previous walk in the explorer by design. |
| QA-8 · editor walk command | Wait 1.9 s on landing, then walk directly toward Ridge Cave. The player stopped about 36 m short after 2.89 s of a 15 s allowance. The editor supplied the starting height for a downhill walk. The movement scene uses target height to assess drops. Even with the correct height, direct walks to the lodge stopped twice. | Named walks now pass the lower of the current and destination heights. Follow trail bends on slopes. The editor cannot distinguish interruption, a drop and a timeout from the engine's boolean response. A reason code would help. |
| GEO-6 · generated placement · reproduced | Follow the bends to Ridge Cave. The last approach hit the back of the solid model at (93.18, 22, 102.58). The safe zone ended at z=102. Both shelter meshes opened to local −Z while players arrived from +Z. | Use `face: { area: "Summit Station" }` on these destination roots. For several approaches, plan through passages or a door on each side. Check the arrival from the moving camera and walk into the actual scoring volume. |
| RULE-8 · server and HUD · reproduced | In the diagnostic copy both successful arrivals still showed “BURIED!” and zero coins at intermission. The server cleared the roster on settlement. The HUD inferred elimination from leaving it and awarded local coins only if still on it. Server persistence was not inspected. | Publish the result with the server's actual award, then read it through intermission. The multiplayer test covers victory, loss, duplicate settlement, late observers and expiry. Verify the HUD and saved balance together in a fresh game. |
| MOV-4 · generated return · reproduced | Both intermissions in the copy began at the shelters. The HUD described a village break, yet only caught players were moved back. | Make the return apply to everyone who finished the round. Verify the next spawn after both a win and a loss, including rejoining during the break. |

The diagnostic copy only changed the entrance rotations and client retry
logic. The original server, HUD, models and collisions remained in place.
The player followed all the path samples from the summit starting immediately
after transfer. The cave walk reached (94.71, 22.06, 99.82) in about 8.4 s
and the lodge walk reached (36.85, 16.24, 85.92) in about 10.1 s.
Both positions were inside the server's open shelter bounds. These timings
include command handoffs. The two changes and different waypoint sampling
were tested together. Neither run demonstrates a correctly displayed reward.

```sh
npm test -- packages/kit/src/{roundTransfer,game-harness}.test.ts packages/service/src/ai/{prefab-plan,module-writer}.test.ts packages/ui/src/{ai/playtest,prefabs/hosted-runtime}.test.ts
```

### Canyon · 4f375bba

> Make a Roblox-style game where we race through a collapsing canyon to escape on the last airship each round.

This fresh Assistant run built a 64 × 192 m course, five areas, a fork and
nine GLB sources. Planning took 41.8 s. The first build began at 100 s.
One edit, another build, one phone layout check, three Play calls and two
views were part of the turn. The Assistant reported a successful restart
after being caught. The exported client and server used all three round
helpers. The following observations are from a separate desktop replay.

After seeing a loss, I followed the marked route through the gully
and rope bridge. With 34.8 s left in the 60 s race, the avatar was at
(32, 12, 167.7). The server listed one escape at departure. The HUD showed
“Escaped! +1 win (total 1)” and the displayed total was one. The next lobby
correctly cleared the result. This is a positive check for RULE-8. It does
not prove persistence across sessions or fairness between players.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| MOV-4 and RULE-6 · reproduced | After winning, leave the controls untouched. At 59.1 s left in the next race the avatar was still on the dock, active and told to stay there. Server line 137 used the whole course as both the entry and play region. A second award was not tested. | Return winners during the lobby. Verify a separate start region and require progress before payout. Reviewed builds now flag an identical named predicate for both regions. Some stationary arenas legitimately use the same region. |
| RULE-9 · generated persistence · source confirmed | CanyonRunServer.ts lines 28–49 cast the runtime to an invented interface. It tests for `playerData.get` and `playerData.set` on a function. The cache updates while storage is skipped. | Use `game.playerData(player).get()` and `.set(patch)`. A new build check flags the cast. Restart the server with the same wallet and read back the score before awarding again. |
| NET-2 · generated messages · source confirmed | The same cast looks for nonexistent `sendTo` or `send` methods. Targeted messages disappear. Some effects are also driven by local checks. | Use `game.broadcast(name, data, player)` for transient cues. For a required knockback, use shared state. Verify a real hit and a bystander in a second client. |
| GEN-5 · missing placement · source confirmed | CanyonRunClient.ts line 87 looks for “High Ledge Floor”. The composite contains a surrounding set but no entity by that name. The server can still penalize the area. | Direct literal SDK lookups are now checked against placed names. Verify runtime creation before adding an entity. Test the visible collapse and its collision in Play. |
| PLAY-1 · pacing | The solo player waited about 35 s at the dock. The previous loss also left the avatar waiting for the running clock. | Use travel time and reaction time to set deadlines. Settle each finish immediately, then end when the last runner finishes or is out. Test with two runners so the first finish does not end the other's run. |
| ART-6 · camera | At the finish the gameplay view showed an empty platform and canyon walls. The airship was above the frame. Camp scenery had large smooth columns and flat tent panels. | Check the hero attraction from the final approach and destination as well as spawn. Keep the objective in view while awaiting departure. |
| QA-9 · estimator | The Assistant called High Ledge a shortcut. Summing the 3D segments through the clearing centers gave 172.8 m via High Ledge and 161.6 m via the rope bridge. Only the bridge was played. | Time both routes with the same movement. Include terrain, hazards and avoidance costs before promising a shortcut. |

On the unchanged export, the updated reviewed build found the cast, duplicate
entry test and missing floor. It also found both resort bypasses. The connected
park produced none of those warnings. These checks cannot infer an earned
finish from script text.

### Steampunk factory · c557ee46

> Make a Roblox-style escape game where we race out of a giant steampunk factory before it explodes each round.

The fresh desktop project used 22 parcels within a 64 × 96 m footprint and
five GLB sources. Planning took 32.1 s. The first build began at 69.8 s.
The turn included three builds, five Play calls and two phone layout checks.
Play reported zero client and server errors. A separate replay used the
unchanged project. The exit, payout and a complete second round remain unverified.
Follow-ups `6110791f` and `f07ea70a` add the motion helper and camera guidance.
Their automated checks passed. Adoption and visual improvement in a new prompt
still need a Play check.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| CAM-3 · generated scenery | Start at (24, 0.5, 6) facing +Z. A bright surface fills almost the whole frame. Walk to z = 10.7 and the room becomes visible. The shell has no collision and its glowing boiler sits behind spawn. Which surface obscures the camera still needs isolation. | Move rear scenery aside or move the start forward. Setting writers now receive an estimated trailing view when the approach is known. Check spawn and restart before moving at two camera distances. If a clear camera path still clips, isolate a client repro. |
| AN-2 · generated client · source confirmed | FactoryEscapeClient.ts lines 65–90 initialize empty arrays. The only setup call depends on some element being null. Both empty arrays return false, so the separate gears, pistons, vents and shaking platforms never bind. The shell's embedded clip is independent. | Bind each moving object from the first tick. The new namedMovers helper retains original poses and retries missing props independently. Check a piston at two clock phases, a late prop and an actual vent launch in Play. |
| QA-10 · Playtest | Walk toward (24, 2, 17). Pit logic at line 168 returns the avatar to z = 6 and the walk reports a possible obstruction. On a fresh start walk to (24, 2, 11), then hold W and Space for 630 ms and coast 650 ms. The avatar landed at (24, 2, 13.97). | Check for a reset before diagnosing a wall. Reproduce with a camera-relative jump from the lip. This verifies one crossing only. |
| RULE-10 · generated server · source risk | FactoryEscapeServer.ts accepts an escape using phase, previous escape and current X/Z. It does not verify the start, height or course progress. The server grants points immediately but waits for the deadline to change phase. | Require an earned approach and check elevation. Try reaching the exit from below or by skipping the course, then finish normally. No illicit payout observed in this test. |

### Pirate harbor · ed31eb0a

> Make a Roblox-style game where we race through a pirate harbor to reach the lighthouse before a giant wave hits each round.

The desktop project had five destinations in 96 × 160 m, two branches and
nine GLB sources. Planning took 32.4 s. The first build began at 65.3 s.
One script writer completed in 27.0 s. Six visual reviews queued for
0.89 to 1.75 s each. Three builds, two phone checks, five Play calls and
two views were included. The Assistant reported repairing a HUD crash,
a first-place finish in 52.4 s and a reset. The phone capture only showed
loading. The following desktop replay used the unchanged project.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| FX-2 · generated hazard · reproduced | Walk from Docks through Shipyard and wait at (71.9, 8, 59.8). With 1.27 s left the HUD warned of a wave. The server washed the player away at timeout, returning them to (48, 4, 20) inside the wave. WaveRace.ts only moves the model from z = 2 to 20. It tests every unfinished player below y = 14 anywhere on the map. | Share one traveling volume and clock across client and server. Verify an exposed player is hit at contact, a player ahead stays safe until contact, and the recovery view stays clear. Distinguish a timeout from a hit. |
| GEN-6 · single-script dispatch · source confirmed | This game put all rules in WaveRace.ts. Only split entries received the new server and client helper sources. It imported roundResult but no raceRound or roundTransfer. The finish handler checks the beacon, with no start or checkpoint requirement. | Route both roles to the single gameplay owner. Check the files from a new prompt. Reproduce an attempted shortcut and a valid finish. The logs cannot establish which optional plan fields were set in this run. |
| RULE-11 · generated roster · investigate | The server adds a player on a custom join request and has no leave handler. Two players were marked washed away in a one-browser replay after mobile inspection. The identities of the two clients remain unconfirmed. | Remove departed players on leave. Retry with the phone closed before starting, then connect and disconnect a second player. An absent player must receive no award or loss. |
| QA-9 · branch timing · reproduced | The reply described a shorter Shipyard route. Summing sampled 3D paths from spawn to beacon via the area centers gave 131.50 m through Market and 131.56 m through Shipyard. There is no demonstrated speed advantage. | The new estimate includes bends and shared legs and flags similar lengths. Give each fork a visible risk or a different payoff. Time both branches in Play. |
| ART-7 · framing and route cues | The first view showed a ship, dock and sheds. Trees hid the lighthouse and the HUD gave only a timer and finisher count. A player at the shipyard saw a plain shed, unmarked paths and no apparent wave. | Reserve a view to the final landmark through scattered vegetation on a race route. Test the actual view including scenery, elevation and fog. Show the next landmark after crossing. |
| PERF-1 and QA-1 · Assistant report | The report counted 97 textures against a suggested 59. The phone screenshot showed only loading. | Reuse surface maps across props and check the loaded scene on a device before drawing performance conclusions. |

### Avalanche rescue · ecba0086

> Make a Roblox-style game where we race to a rescue helicopter before an avalanche sweeps us away each round.

The first blank project crashed before Send ([IK-1](#ik-1--blank-project-crash)).
These times start at the first Send on a fresh page. Planning took 42.2 s.
The first build began at 85.5 s. Server, client and HUD writing took 26.7,
29.5 and 16.8 s respectively, with work overlapping. The turn included
two builds, four Play calls, one phone check and two views. The 96 × 192 m
project had four areas on 72 parcels, nine authored model sources plus
terrain, repeated trail beacons and four scripts.

**Assistant report.** Ice Ravine took 21.9 s. The next avalanche ran at 7 m/s.

**Independent desktop replay.** In the unchanged game, waiting at camp gave
“Swept away” and ended the round. On a fresh run from Go, following the
right branch reached Pine Ridge at (69.93, 12, 94.75) with one checkpoint
after 11.57 s. At (48.09, 6.32, 162.75) the server recorded 22.501 s,
the HUD showed “RESCUED #1” and the round ended immediately. The lobby
returned the runner to (48, 16, 22), kept the best time and increased
the next wall speed from 6.5 to 7 m/s. No client or server errors appeared.
Multiplayer, persistence across sessions and phone gameplay remain unverified.

| ID and owner | Reproduction and evidence | Action and closure test |
| --- | --- | --- |
| PLAY-2 · route design | The HUD presents a fast icy path and a safer ridge. Sampled 3D routes measured 154.77 and 158.29 m. Both use the same movement and hazard rules. No route-specific risk or reward appeared in the scripts. | Give each choice a visible consequence. Run both with the same starting state, demonstrate the risk and the advantage, then verify the recovery path. |
| ART-8 · first impression | The camp view showed a blocky cabin, snow and flags. The red helicopter marked the finish, but the fork gave little visual indication of what each route would cost. | Show the difference from the approach to the fork. Test whether a player can choose with the HUD hidden. |
| AN-3 · editor · fixed for new builds | Helicopter #514 exported Spin and Idle without an Animator. AvalancheRaceClient.ts lines 98–108 guard Spin with Animator.has. Building a fresh animated model with autoplay disabled reproduced the missing binding in a regression test. | Register stopped clips on the original and copies. See the [rotor check](#rotor-check). Older saves need an explicit Animator or a model rebuild. |
| FX-3 · generated rules · source review | Client and server use sweepAt. The server also eliminates runners more than 3 m behind the wall regardless of height or lateral position. It samples finishes before checking timeout and calls every timeout a sweep. The client can keep the wall visible during results. | Test out-of-volume positions, late arrivals and the last results frame. Distinguish contact, falling behind and time expiry. Clear the hazard at round end. |
| UI-5 · generated feedback · source review | Restart during a run calls sweepPlayer with “Swept away”. The player receives no visible explanation of a refused restart. | Separate voluntary withdrawal from hazard damage. Check feedback for accepted and refused requests without opening logs. |
| QA-12 · test harness | The first replay waited for the maximum round duration and missed the change of phase after an early elimination. | Read the live round state. Polling every 1.25 s caught the finish and the return to camp. Keep the result even if a round ends early. |

#### Route and deadline follow-up

PLAY-2 and FX-3 exposed two gaps in the editor's race helper. It reported
the same checkpoint count for either branch and accepted a finish even
when sampled at or after a deadline supplied by the game. The editor also
told writers to sample before checking timeout. Three regression cases
failed before the change. Two runners now receive their respective gate IDs
once even after doubling back. The new optional deadline expires only
active runners and leaves an earlier winner alone. Writers receive the
same outcome rules for single and split scripts.

Keep these findings open until a fresh generated game visibly offers
different choices, implements both effects and distinguishes time expiry
from wall contact in Play. The recorded race predates these changes.

#### Rotor check

In a separate blank project build an animated model with Spin and Idle using
`autoplay: false` and place a second entity through `also`. The Assistant's
`read_file` excludes the scene composite. Export the project ZIP and inspect
`assets/scene/main.composite` instead. Both entities had both states with
`playing: false`. Attach a client script only to the original. Five seconds
after Play call `Animator.playSingleAnimation(entity, 'Spin', false)`.
Two earlier frames showed stationary blades. Three later frames showed
different blade angles on the original while the copy stayed still.
There were no client or server errors. The camera at (8, 0.5, 4) clipped
the default meadow rim, partially obscuring the model. For a clean repeat
use the level center of the meadow. This check left the original race unchanged.

### Floating islands

> Make a Roblox-style race across floating islands where you choose between two paths to reach an airship before the storm catches you.

Private desktop run on b9319607 with the first pennant implementation,
before the landing and review changes below. The editor generated 160 × 224 m
of sky terrain on 140 parcels. The plan took 46.0 s. The five prop writers
took 15.0–26.3 s each. The longest script writer took 40.2 s. Jobs overlapped.
The first build began at 90.3 s. Send to Play includes four builds, five edits,
nine Play calls, two phone checks and two views. The Assistant reported fixing
unused phone controls. Our phone capture showed loading, so mobile rendering
remains unverified. No follow-up prompt or manual changes preceded the replays.

**Observed in Play.** A checkered arch framed the choice. Gold suns and
cyan moons at the exits matched the HUD and marked the corresponding
landings. Both paths measured about 192 m through the centers. Follow the
arch center before turning onto either bridge. The left branch registered
Windmill and a shield after 15.0 s. Reaching (79.89, 22, 185.78) awarded
one boarding in 29.6 s. Shield consumption was not tested. The right branch
registered Gust and teleported the player. Both replays logged zero client
or server errors. A clean console missed the following gameplay failures.

| ID and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| GEO-7 · generator and script integration · reproduced | Take the moon bridge and enter the pad at (124, 18, 96). The client targets (108, 30, 140). We observed (107.87, 28.21, 140.35) above open air, then (120, 18, 90) back on Gust. The boost was spent. | Writers now receive measured deck landings. Use the outgoing one and aim along the bridge. Verify the player stays on the deck, advances and can finish after a fall. |
| FX-4 · generated collision · source confirmed | StormRaceServer.ts calls sweepAt but eliminates anyone behind the front edge using a Z comparison. That ignores width and height. The Assistant reported an early catch and moved the start back 12 m. The initial cause is unconfirmed. | Build review now warns on scripts that sample a sweep and player positions without a hits call. Test a player beside the wall, above it, and in contact. Verify shield recovery on solid ground. |
| UI-6 · generated result and warning · reproduced | At the dock the server and boarding message showed 29.6 s, while the ranking said 0.0 s. The server stored seconds and the HUD divided by 1,000 again. After recovering on Gust at z = 90 the HUD showed 0 m with the server wall at z = 80.45. The HUD assumed a starting Z of zero. | Writers now receive a common millisecond convention. Display the published sweep position. Compare results, ranking and gap to live state during a finish and a loss. |
| UI-7 · generated objective · reproduced | After the launch the HUD still said to hit the pad. The lobby described Gust as shorter. Measured walking lengths agree to the nearest metre. | Update the instruction on crossing. Explain the earned boost. Claim a time saving only after completing both routes. |
| ART-10 · world composition · reproduced | The export contained only terrain, arch, pad, storm, windmill and airship. The destination was an empty disk beneath an airship outside the finish camera. The arch blocked a direct diagonal run. | Keep an open approach from spawn to both exits. Put arrival detail at player height and show the boarding action. Check the first frame from each landing, including the finish. |
| GEN-7 · scene assembly · separate reproduction | The original trace shows only five prop jobs. The initial cause is unknown. A separate test with a prop facing its own center reproduced rejection of the entire order, including two valid scenery jobs. | Start independent scenery if the order fails before any model request reaches the editor. Never issue the fallback after a possibly partial placement. Both cases are tested. Check the next fresh order and count the actual placed surroundings. |
| QA-13 · test tooling · observed | Reopening Play on the private stack resumed round four, already 5.6 s into the run. A runner starting late can be caught while the tester expects a fresh countdown. | Observe phase, start time, position and roster before moving. Distinguish rejoining a running server from a clean first launch. |

#### Bridge landing check

The coordinator saw the full terrain notes, but before this change the script
writers saw route lengths without the deck samples. Rebuilding the same layout
in an isolated blank project confirmed there was no surface beneath (108, 140)
in XZ. Each of the four new rounded targets had a surface within 2 cm of the
reported height. Spawning half a metre above each in separate desktop Play
checks left the avatar standing on the bridge. No client or server errors
appeared.

For the actual transfer, start on Gust at (124, 18, 96). With
`ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`, call `movePlayerTo` from a client script
using the reported outgoing bridge center plus half a metre of clearance.
The avatar landed at (95.16, 20.026, 134.87) and stayed there on another
sample 2.8 s later. This establishes the SDK path on a separate terrain
fixture. The original game remains unchanged. Check adoption and play
through a full boost on a future prompt.

#### Sky backdrop and collision check

**ART-11 · desktop preview · source of the background unconfirmed.** In a
blank project on 0cd51c5e with the scenery changes, build the floating
island layout above. Look toward (80, 23, 205) from (95.16, 20.02, 134.87).
The original view included a bright red ground plane and trees beyond the
playable course. The first cloud layer hid the foreground. A strip of red
and neighboring trees remained visible on the horizon. The terrain GLB
had no red plane. Check what draws it before filing a renderer bug.

The editor now builds a separate model for clouds, edge plants and bridge
lamps. The walkable model uses a visible mesh collision mask of 3. Adding
the clouds there would let players land on the backdrop. Set both collision
masks to zero on the scenery model and leave fall recovery in the game.
Use `world.skyScenery: false` to compare the same layout without this layer.
If moving the paths after generation, rebuild both scripts with the same
layout. The scenery does not follow hand edits automatically.

The first isolated fixture took 0.71 s for the scenery request, including
46 ms of geometry and 9 ms of GLB export. The fixture used 40,496 triangles
and eight materials. Three desktop Play starts settled at the intended
heights of 10, 20.026 and 22 m with no client or server errors. Those
measurements predate branching trees and raised perimeter clouds.

To close, repeat from the bridge and the finish with neighboring parcels
visible and hidden. Check the same views on a phone. Walk off the deck
in a test scene with recovery temporarily disabled and verify the avatar
passes through the clouds. Track a request for an isolated preview backdrop
separately if this is expected world content.

#### Cost of the fork markers

The isolated layout had eight standards. Indexing the geometry let static
batching reduce the added mesh draws from six to three, with 3,008 extra
triangles. Across 12 paired runs, median terrain construction plus merging
in Node was 0.9 ms without the standards and 5.0 ms with them. This omits
export, textures and the rest of the game. The browser worker reported
103 ms for one complete terrain model build with the standards. This
does not establish a change in total prompt time.

### Floating islands repeat · f7c322b6

Repeat the [floating islands prompt](#floating-islands) in a new blank
project. The first build started at 114.5 s. Four builds, thirteen edits,
six Play calls and two phone checks preceded the reply. Total time from
Send through desktop Play was 4 min 24 s. No follow-up prompt or manual
model placement. This single sample cannot establish a speedup.

The 176 × 192 m export contained twelve distinct model scripts. Four
surroundings sets and five other models had animation clips. The separate
scenery GLB used 48,992 triangles, eight materials and 2,560,976 bytes.
Both collision masks were zero. The terrain retained its visible mask of 3.
The opening showed a striped arch, route symbols, lit bridges and a
windmill. The airship was visible from Gale. A boarding pad, ramp and
decorations framed the finish. Part of the ship was still above the
camera. A red strip remained visible from the dock approach (ART-11).
Phone rendering and playback of each individual clip were not verified.

**Gale route.** Press Start. At GO cross the left bridge to (44, 12, 92)
and the next bridge to (88, 14, 172). The checkpoint registered at 14.26 s.
The results and award both showed 27.90 s and one finish. This run did
not reproduce UI-6. The new server used the sweep's contact test. Both
routes logged zero client and server errors, including during the failed
recovery below.

| ID and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| GEO-8 · game generation · reproduced | Take the right bridge, stop at (132, 10, 96) and wait for the storm. The shield registered at 14.65 s and was spent by 28.89 s. The server returned the player to (136, 11, 96). The solid shrine at (136, 10, 96) spans 1.5 × 3.14 × 1.5 m. Walking toward (131.19, 10, 103.61) stopped at (135.84, 11.79, 96.28). | In 9aac1093 the writers share suggested returns away from solid model origins. Keep the gate location separate. Confirm the final mesh, trigger a rescue, walk back onto the outgoing deck and finish. Do this again with a copied landmark. |
| UI-8 · generated HUD · observed | Wait at Lantern after the shield fires. The display still read “Storm 0 m behind” at 31.15 s, after the moving front passed the player. | Show whether the front is ahead, behind or in contact. Derive signed separation and contact from the same sweep as the server. Test both sides after a shield hit. |
| PLAY-3 · route balance · observed | The Sun path promised speed. Centerline estimates were 180.7 and 184.7 m. Only the longer branch granted a special ability. A direct Gale run had a 66 m lead approaching the dock. | Treat near-equal lengths as a tie. The updated writer guidance asks for two meaningful benefits. Measure both choices and check that hesitation creates pressure before the finish. |
| ART-12 · opening camera · assistant report | The assistant reported shifting spawn around a tree. In the final frame at (91, 8, 19), the arch post and a foreground roof crowded the right-hand exit. The original obstruction was not independently reproduced. | Check the view before moving spawn. Keep the trailing camera and both exits clear of foreground structures. Confirm the finish landmark is identifiable before the player chooses. |

**Recovery check.** Replaying the layout calculation with the exported
solid model positions gives (133.12, 10, 91.43) as the Lantern floor point.
Add 0.5 m to Y for the transfer. The horizontal clearance from the shrine
is at least 4.34 m using the enclosing circle of its rest bounds. This
checks one prop. An oversized mesh, a child transform, later edits or a
moving hazard could still obstruct the return.

**Controlled replay on 9aac1093.** Import a disposable copy of the same
export. In `SkyRaceServer.ts` change only `LANTERN_SAFE` from (136, 11, 96)
to (133.12, 10.5, 91.43). Repeat the same walk and wait at the checkpoint.
The shield fired. At 28.90 s and 31.14 s the avatar stood at the proposed
point at y=10. Walking to the same bridge succeeded. The player reached
the dock and earned first place in 45.10 s without a client or server error.
UI-8 still appeared. This isolates the recovery coordinate as a sufficient
fix for this walk. The original project is unchanged. Verify that a new
game uses the suggested return before marking generator adoption complete.

#### Storm warning replay

UI-8 is a generated script issue. The server used a sweep six metres deep.
The HUD reconstructed its center from speed and start time, subtracted
the player's Z and clamped the gap at zero after the wall passed. The
separate HUD writer had no reference to the sweep helper.

Replay the recorded server clock, sweep and player feet through
`sweepAt(readSweep(raw), now)?.warning(feet)`. These five desktop samples
compare the observed HUD with a calculation on saved data. The original
projects were left untouched.

| Sample | Displayed | Distance to the nearer edge |
| --- | --- | --- |
| Gale dock approach | 66 m behind | 64 m behind |
| Lantern before the hit | 54 m behind | 51 m behind |
| Lantern after the hit | 0 m behind | 7 m ahead |
| Lantern two seconds later | 0 m behind | 18 m ahead |
| Controlled recovery near the dock | 0 m behind | 8 m ahead |

The warning rounds up to a metre outside the wall. Contact uses the same
width, height and depth as the server. The HUD writer now shares the
runtime source with gameplay writers. Check a new game for the actual
on-screen transition and verify the warning disappears when the pass ends.

### Floating ruins · d4080b99

> Make a Roblox-style escape race across floating ruins with two risky routes and a giant wave of fire chasing you.

One prompt in a blank project created a 96 × 176 m course on 66 parcels.
Five scenery sets framed the launch, fork, two checkpoints and gate. The
export contained twelve distinct model scripts and ten animated GLBs.
The first build started at 135.5 s. Two builds, five edits, four Play
calls and two phone checks preceded the reply. The assistant reported
moving the initial wave and fixing the phone results panel. We checked
desktop Play independently. No phone screenshot or second player confirmed.

**UI-8 follow-up.** The generated HUD and client both read the server's
sweep. From Start Ruin run to (48, 10, 56) and take the gold sun path
to (20, 13, 100). The HUD changed from 47 m behind to 7 m ahead and
then 21 m ahead while the player stood still. This verifies the new
direction display on a fresh game. It also exposed a separate missed rescue.

| ID and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| MOV-5 · generated event · reproduced | Wait at West Spire after earning the shield. The wall passed. The HUD announced a return, but the player remained at (20.19, 13, 99.69). FireEscapeServer.ts line 68 sent x, y, z and reason. FireEscapeClient.ts line 84 accepted to, position or cp and silently returned. The movement permission was present. | Build review now checks literal coordinate events across scripts. Use the [shared transfer replay](#shared-transfer-replay) to distinguish a payload mismatch from a failed SDK move. Verify authoring on a fresh game. |
| FX-5 · generated art and server · source confirmed | Enter East Colonnade. The client searches for Arm and Jet as named ECS children. They exist inside GLBs. The Swing clip uses 3 s, 0.42 rad and a local pivot at y=4.5. Server contact uses 2.4 s, 60 degrees and a pivot 6 m above the platform. Erupt loops every 2 s while geyser hits follow a 3 s cycle. | Build the moving portion as a separately placed root. Share pivot, angle, phase and server time. Verify visible contact and a near miss on a late join. For an SDK or engine change, evaluate clock-driven seeking of GLB clips or addressable node transforms. This mismatch alone does not establish a renderer bug. |
| RULE-12 · scoring · source confirmed | From a fresh start cross the fork and take the moon bridge via (78, 12, 104) to (48, 16, 152). The server subtracted 3 s and recorded 23.673 s. It chose the winner by arrival order, so the bonus cannot change who wins. | For adjusted times settle the reward after all eligible runners finish or expire. Test two runners finishing 1 s apart with the later runner earning a 3 s advantage. |
| QA-14 · desktop Play · observed | Stopping after the west run and starting again resumed the same race over 60 s in, with the west perk even when running east. The 86.36 s win from this attempt is excluded from route timing. | Check startAt, checkpoint and perk before moving. The next east run began at checkpoint zero. At the dock the walk command reported a stop at y=16.6 on the raised gate while the server had already awarded a win. Check the result alongside position. |
| PLAY-4 · pacing · observed | The wave starts 3 s after GO. Its initial center is 10 m outside the south edge. At East Colonnade the runner had a lead of about 52 m. The front leaves the map at 39.5 s while the race runs for 90 s. A runner can wait behind the front after missing a rescue. | Keep the visible start inside the site. Test a deliberate pause, a fall and passage behind a spent front. Decide explicitly whether overtaken players can still escape. Check the deadline and HUD against that rule. |

#### FX-6 · linked node stays still

Observed in muted headless desktop Play on the gameplay branch based on
`b5cf25fd`, local ECS package `7.22.6-25007982108.commit-83012ab`.
Please route to the desktop explorer and SDK integration teams. The SDK
exposes the link. Where the transform stops propagating is still open.

1. Place an unscaled GLB with a fixed frame and a child named Arm. Put its
   pivot 4.5 m above the base and hang a visible weight 3.3 m below it.
   Keep the model in view from the side. Start with no animation tracks.
2. On the client read `GltfContainerLoadingState.getOrNull(root)?.nodePaths`.
   Find the exact path ending in `/Arm`. In this export it was
   `GltfNode0/Arm`, one of 25 paths. Create one link for that path.
3. Run this code after loading, with `root` the GLB entity and `path` from
   step 2. Compare the chain against the fixed frame over three holds.

```ts
import { engine, GltfNode, GltfNodeState, Transform } from '@dcl/sdk/ecs'

const link = engine.addEntity()
Transform.create(link, { parent: root })
GltfNode.create(link, { path })
let elapsed = 0
engine.addSystem(dt => {
  if (GltfNodeState.getOrNull(link)?.state !== 2) return
  elapsed += dt
  const angle = [0, 1, -1][Math.floor(elapsed / 4.5) % 3] * Math.PI / 4
  const t = Transform.getMutable(link)
  t.position.y = angle ? 5.1 : 4.5
  t.rotation = { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }
})
```

Expected the chain to hang down, swing right, then swing left. The link
reported ready (2). SDK samples showed z rotation components of 0 and
±0.38268, and the new pivot heights. The visible chain stayed vertical.
The same symptom occurred with Swing paused and with Animator removed.
All three runs had zero reported script errors. For the original animated
model, use a static export as the control to exclude competing clip writes.

**Workaround verified in Play.** Export just the hanging arm as its own
model with the pivot at its origin. Keep the frame separate. Use
`namedMovers` on the placed root and apply `trapAt` directly. In a copy
of the ruins course the root visibly moved to all three positions. The
server sampled two fixed test points with a 0.5 m contact radius.

| Phase in a 3 s loop | Visible root | Center (78, 12, 101) | Right (80.33, 12, 101) |
| --- | --- | --- | --- |
| 0 ms | Down | Hit | Clear |
| 750 ms | Right | Clear | Hit |
| 2,250 ms | Left | Clear | Clear |

These were held phases with synthetic player positions. Live network
latency, mobile and a second player still need separate checks. To close
FX-6, repeat with a linked child and verify both the raised pivot and
rotation on screen. Check the scene-to-renderer transform update for the
linked entity, then repeat with a paused clip. Ordinary ECS name lookup
cannot resolve an internal mesh. That original authoring error is FX-5.

**Editor checks.** Two regression tests failed before the review changes.
When the planner marked one hazard as both a traveling front and a jet,
the parser dropped the entire requested effect. It now keeps the front
and ignores the conflicting hint. When a script sampled a trap but checked
damage at its base, review returned no warning. Build review now flags a
file that samples a trap and reads player positions without calling
`hits()`. This check can miss a second incorrect hazard if another one in
the file already calls `hits()`. Check each pose in Play.

#### RULE-12 · time bonus settlement

The shared race helper now records checkpoint bonuses once, waits for all
runners to finish, expire or leave, and returns final places once. The
test records finishes at 10 s and 11 s. The second runner earns 3 s at a
fork, wins in 8 s and receives no duplicate credit for waiting at the gate.
A third runner expires. A separate test breaks equal adjusted times by
raw finish time. Check the generated server payout and results HUD in
multiplayer before closing the original report.

#### Shared transfer replay

Keep the exported project untouched. In an imported copy replace the
coordinate broadcast in the server's sendTo with
`publishTransfer(game, player, to)` from `./runtime/pure/roundTransfer`.
Remove the client broadcast handler. During the race feed
`pendingTransfer(game, myAddress)` to the existing transfer step. Keep the
original wave, shield, movement function and course. This temporary
destination is public round state, expires after five seconds and is
ignored on round changes. Keep private data out of it.

Repeat the west run and wait for contact. On the copy, at 27.4 and 28.7 s
the player stood on the measured deck at (30.57, 14.97, 131.38).
Walking along the outgoing bridge reached the gate with an award at
32.859 s, with zero client or server errors. This isolates the transport
fix. The original prompt did not use it. The checker also flagged the
two original source lines when run on the exported scripts. It skips
computed event names, unknown payloads and handlers that forward the
whole object. A clean check does not prove a rescue.

### Volcanic foundry

> Make a huge volcanic foundry obstacle race with swinging hammers, steam jets and a risky shortcut that shaves three seconds off your time.

One fresh Assistant prompt, muted headless desktop, local changes on
`b5cf25fd` including `trapAt` and adjusted standings. The later server
contact helper and gate placement changes were absent. No edits to the
generated project. These are observations from one game.

| From Send | Elapsed |
| --- | ---: |
| First build call | 113.5 s |
| First Play check | 133.5 s |
| Last of three build calls | 222.9 s |
| Final reply | 264.4 s |
| Independent Play start returned | 267.1 s |

The editor produced 112 parcels (128 × 224 m), 13 model scripts including
terrain and a 19,050,187 byte ZIP. Peak sampled browser process RSS summed
to 7,267 MB. Shared pages can count multiple times. The first Play snapshot
had zero client or server errors. Follow-up movement was outside the build
measurement. The Assistant made eleven edits, seven Play calls and two
phone checks. It reported reducing touch buttons and deepening triggers.
It left actual hits and completion untested. It reported 96 textures against
a suggested 68. Profile on a phone before inferring a performance problem.

**FX-5 follow-up.** This new game used `trapAt` on both sides, separate
moving models, four hammers and six jets. The first hammer moved and
returned the avatar to (64, 2, 22) with a hit count of one. After taking
the east route the HUD showed a three-second credit. Server state at
(93.98, 5.49, 134.53) showed shortcut and creditMs 3000. The game chose
individual time trials, so its own leaderboard subtracts the credit before
sorting. No observed finish, jet hit, saved score or live multiplayer result.

| ID and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| RULE-13 · generated start trigger · reproduced | Run through (64, 2, 29) and wait under the hammer at (64, 4, 72). After return cross the start again. Hits went from 1 to 0 and startMs advanced 51,897 ms. FoundryRaceServer.ts lines 116–124 allow an active run at checkpoint start to start again. | Ignore start while running, including before checkpoint one. Reset only on explicit restart or a fresh attempt after finishing. Verify the same startMs and hit count across the second crossing. |
| RULE-14 · generated server · source confirmed | FoundryRaceClient.ts moves locally before asking for a hit. FoundryRaceServer.ts lines 185–206 wait for the request and accept proximity to a pivot or return point even without contact. This makes correction depend on client timing. | Use server tick sampling with `trapContacts` and a cooldown. Publish an accepted return through `publishTransfer`. Tests cover overlap, a missing player, harmless warnings and near misses. In a fresh game verify a hit with no client report and no damage while standing by a retracted jet. |
| GEO-9 · terrain and checkpoints · observed | Hammer Hall is centered at (64, 80) in XZ with radius 12. Its checkpoint center at (64, 95) and return at (64, 96) lie outside. The walk stopped at (68.12, 3.70, 91.97) but the checkpoint registered. At (65.76, 94.33) the measured floor was 1.18 m, well below the intended 4 m. | Keep trigger centers on the landing and use measured returns. Route advice now supplies a suggested inset for approach, fork choices and finish, omitting dead ends. Verify the full trigger footprint and walk both exits. A center suggestion cannot prove traversability. |
| PLAY-5 · guidance · observed | Travel toward the finish from the east checkpoint. At (65.94, 1.02, 182.12) the camera showed dark slopes and the HUD only said to reach the finish. Backtracking south escaped the hollow. Direct approaches fell back in. | Mark the traversable approach through the bends. Offer a way back to the last unlocked landing while preserving elapsed time. Walk to the finish from both sides before claiming either route is complete. |
| QA-15 · desktop automation · observed | In this host `move_player_to 98 6.25 126` returned command not recognized. The local explorer source registers it only for preview. `walk_player_to` stopped on a slope near (75.19, 1.83, 98.81). | Check command availability in this host. Direction keys and Space reached the shortcut. A failed walk alone does not establish a blocked route. Recheck on a preview build. This is a test tool limitation, separate from scene movement permissions. |

#### GEO-10 · steep ground inside marked lanes

On the foundry export the theoretical incline between areas was gentle,
but the terrain mesh sampled steep ground next to the lane. At bends,
grid triangles pulled the edge down toward the ravine. This is an editor
geometry issue. There is no evidence here of a client physics defect.

Replay seed 4127 with the five clearings and links in the test below.
Measure the interpolated mesh every half metre, at least 0.25 m inside
each lane, from 1 m before the ramp to 1 m past it. Estimate rise per
horizontal metre along X and Z with 0.025 m differences. The terrain
generator's own ramp guideline is 0.6. This is a diagnostic threshold,
not a published avatar limit.

| Same layout | Original | Graded and marked |
| --- | ---: | ---: |
| Samples above 0.6 out of 3,263 | 75 | 0 |
| Above 0.6 within 1 m of the center out of 1,874 | 4 | 0 |
| Steepest measured rise per metre | 1.499 | 0.111 |
| Ground, rock, path and stripe triangles | 22,660 | 25,260 |
| Median terrain construction in a local geometry harness | 39.9 ms | 42.5 ms |

Eight timed builds per version followed one warmup. The harness used
stand-in materials and empty tree groups. It measures local terrain work
only. The change adds a shoulder one grid cell wide and cuts the two edge
lines into the existing surface with a single untextured material. It
leaves existing saved terrain unchanged. Check other themes and off-route
cliffs separately. The sample grid cannot prove a whole course playable.

**PLAY-5 follow-up.** Ordering decorative marker copies used to replace
the coordinator's checkpoint-return notes. The editor now appends the
marker count. The race helper tracks each active runner's last accepted
gate and returns the corresponding landing on request. Test two players
on opposite branches, crossing the start after a rescue and an expired
runner. For a return near solid props, supply a separate clear landing.

```sh
npm test -- packages/ui/src/three/model-terrain.test.ts -t 'off-grid bends|two race edges'
npm test -- packages/kit/src/raceRound.test.ts packages/service/src/ai/prefab-plan.test.ts -t 'last earned branch|keeps recovery coordinates'
```

#### Foundry replay

Reimported the original ZIP in isolation. Rebuilt only Terrain through the
editor with the same seed and `raceTrails` on, then with it off. The
original scripts and models stayed in place. These are single measurements
of the browser's model build, separate from the local geometry harness.

| Terrain variant | Browser model build | Triangles | Materials |
| --- | ---: | ---: | ---: |
| Original layout | 223 ms | 46,660 | 8 |
| Graded and marked | 232 ms | 49,260 | 9 |

The camera at approximately (61.8, 2.14, 36) showed two continuous bright
edges through the left bend. Followed the terrain waypoints to Hammer
Hall, skirted the hammers along x=69.25, turned east and crossed the
shortcut at x=96. Followed the last bend through (89.81, 8, 165.64) to the
finish. The HUD and leaderboard showed 30.74 s after a 3 s credit. The
result was still present after Stop and Play. No client or server errors.
This validates a guided path. A player finding the path independently,
avoiding a fall and understanding the reward remains a separate check.

**QA-16 · desktop Play.** Immediately walking on the first import left the
avatar at (61.78, 0, 36.06) below the visible mesh. Repeating with a
settling interval after starting Play put the player at y=2.13 on the
original surface. The first frame was excluded from the visual comparison.
Before filing a collision issue, repeat a cold import with the same GLB and
verify terrain readiness and player height before moving. At the finish
the first sample still showed a running clock. Wait for the server result
before reporting a missing payout.

### Downhill clockwork

> Build a huge downhill race through a frozen clockwork city with swinging bells, a risky shortcut and checkpoints I can return to if I fall.

One fresh prompt on the local branch after adding race lanes, before
independent trial support and automatic trap binding. The 160 × 400 m
course descended 48 m across 250 parcels. Thirteen model scripts. From
Send, first build at 137.9 s, first Play request at 161.5 s, reply at
235.6 s, independent Play at 238.1 s. Two builds and two edits. Peak sum
of browser process RSS was 7,514 MB. No script errors were reported.

Following the terrain waypoints led through the start and to the first
checkpoint in 10.3 s of race time. The west route reached Clock Square.
Clicking Respawn returned the player to (75.18, 10, 119.77) with the
original start time. The finish at (79.96, 0, 34.31) recorded a new best
of 126.373 s including diagnostic pauses. The finish is reproducible,
but the course did not enforce the intended challenge.

| ID and owner | Evidence | Mitigation and next check |
| --- | --- | --- |
| GEO-11 · planner and terrain | The exported script omitted the new markings because an independent time trial did not have the shared race flag. Of 7,291 lane samples, 1,781 exceeded slope 0.6 including 243 near the center. Replaying the field with grading gave zero, maximum 0.416. | Grade new dry journeys independently of the race flag. Mark time trials and timed trap routes too. Keep each clock independent. Verify visually on another prompt. |
| FX-7 · generated client | Stand at (36.13, 24, 206.21). The frame was visible but no swinging bell. DownhillRaceClient looked up each entity in an array initialized entirely to null and never populated it. Every lookup failed and set scale to zero. | Split entries can now bind `trapMotion` to the published names and update the poses every client tick. Test reordering, a late model, changing trap phases and clearing the list. Verify visible travel in Play. |
| MOV-6 · generated messages | Remained under the first bell for over 15 s. DownhillRaceServer used `trapContacts` but only broadcast `bellHit` with pos and look. Neither the HUD nor client registered that handler. The client read pending transfers that the server never published. Manual Respawn did work. | Build review now warns on literal pos and look broadcasts with no matching handler. Use `publishTransfer` for the actual move. Confirm both a visible hit and arrival. This example does not establish an SDK movement failure. |
| RULE-15 · generated gate logic | The shortcut runner went from checkpoint 1 directly to 3. The generated test used `i > run.cp` and only required 3 at the finish. That permits skipping earlier gates even outside the intended shortcut. | For independent time trials create one race per player. Use a nested gate list at the fork and verify a direct attempt at the last checkpoint is refused. |

### Pirate island

> Make a pirate island obstacle race with giant swinging anchors that knock me back to my last checkpoint and a dangerous shortcut to beat my best time.

Fresh desktop Assistant trial on the code saved through 25c44017. One
prompt, 88 parcels, ten model scripts. The first build request was at
103.7 s, first Play request at 118.8 s, reply at 206.4 s and independent
Play at 208.9 s from Send. Three builds and three edits. Peak summed
browser process RSS was 7,329 MB. The Assistant reported reducing trees,
enlarging checkpoint zones after a missed crossing and 89 textures against
a suggested 64. Profile on a phone before attributing any slowdown to
textures. No script errors appeared during the desktop checks.

The trial used marked ground, an independent race per player, a nested
choice of gates and four server traps. The generated client entry bound
`trapMotion`. At the first anchor, near (85, 8, 92), the visible weight
crossed the avatar. The server transfer counter advanced from 1 to 2.
The player landed at (38.82, 6, 64.12) with checkpoint one and the
original start time. This exercises FX-7 and MOV-6. The cliff branch then
earned checkpoint two. The finish recorded 93.729 s including inspection
pauses. Skipping a checkpoint was not attempted on this run.

#### GEO-12 · recovery inside the next swing

**Owner** is editor placement and generated server logic. The SDK moved
the player to the requested point. The original point was unsafe.

1. Place a cliff gate on a flat ledge at elevation 14 m. Swing a weight
   around (42, 21, 122) with length 6 m, radius 1.6 m, 120° arc, 90° yaw
   and a 2.2 s period. Set the return to (41.86, 14.5, 118.4).
2. Earn the gate, walk underneath the weight and release input after
   recovery. Expect one move and time to choose the next direction.
3. The player landed at floor height inside the swing. The server's
   transfer counter went from 5 to 10 in 9.85 s without input. A cooldown
   spaced out the hits. Moving sideways between hits let the player escape.

The planner now reserves a second approach when the paths diverge and
planned prop origins leave room. Supply `alternateReturn` and pass all
traps to `race.recoveryOf(player, now, traps)`. The server excludes the
entire swing or jet volume, checks earlier earned gates when necessary,
and returns null if none is clear. This conservative check covers timed
traps. It cannot guarantee clearance from the final mesh or a moving wall.

**Controlled replay** used the same terrain, models and course in a copy.
The only gameplay changes were the two updated helpers, the generated
alternate point (45.13, 14.5, 123.77) supplied manually to the cliff gate,
and passing the trap list to recovery. The avatar settled at (45.13, 14,
123.77). The counter stayed at one for 11.23 s across five full cycles.
Checkpoint two and the clock survived. Following the trail to the finish
recorded 33.433 s after credit, including the stationary check. These
finish times include different pauses and are unsuitable for comparing
performance. Verify adoption on the next fresh trial.

| Finding and owner | Observation | Workaround and closure check |
| --- | --- | --- |
| GEO-13 · course placement | A straight walk from (77, 8, 92) toward the first weight stopped at x = 79.71 against a gantry post. The marked approach ends beside the support. | Approach via z = 88 and turn under the weight. Check the path from the trail endpoint through the opening after the actual colliders load. |
| PLAY-6 · race design | The cliff trigger awarded the shortcut before the hit. The generated rules kept its 3 s credit after recovery. The fort immediately returned the runner to the dock with only a small best time. | Put the reward beyond the challenge if surviving it is required. Compare a dodge and a hit, then confirm that the result names the route, time and earned credit. |
| ART-11 · preview follow-up | A red band and unrelated tree appeared beyond the water from the dock and cliff. | Compare identical camera positions with the neighboring world disabled before assigning this to sky, scene art or explorer rendering. |
| QA-14 · Play state follow-up | Stop and Play resumed at the dock with checkpoint one and the previous clock still active. A new test project had no transfer record before its first move. | Start a fresh run for each comparison, verify the actual checkpoint and treat missing transfer state as zero. |
| QA-17 · editor runtime sync | Import the ZIP into an older running editor. The changed server script remained, but reading back `runtime/pure/raceRound.ts` and `trap.ts` showed the older bundled helpers. Build passed and the repeated hits persisted. | Rebuild the editor with the intended runtime and verify the loaded files. For this isolated comparison, import the two helpers under a separate test path and verify the source before Play. Keep production projects on the managed runtime. Consider showing its version on import. |

Run `npm test -- packages/kit/src/raceRound.test.ts -t "full swing"` for
the original point and corrected point sampled every 10 ms for one period.
The test also blocks both returns with a jet and checks fallback, no
available landing and the final adjusted time.

#### PLAY-6 · delayed checkpoint credit

The trap course builder now cuts a 90 cm transverse stripe into the
outgoing lane and reports its center, measured height and trigger radius.
This uses the same emissive material as the edges. There is no new model
job or raised collision surface. It assumes the areas are listed in
progression order. It skips starts, finishes, forks, short links and
ambiguous approaches. Sky and flooded layouts retain their existing decks.

The shared race helper can require the approach first, then the exit.
A sampled trap hit clears the pending crossing. The server must supply
the traps and apply the reward only on `passed`. The helper checks server
positions at sample time. It cannot establish continuous contact between
samples or guarantee the model writer placed the hazard across the lane.
Test the trigger height, try the exit first, then hit the obstacle, and
finally clear the same branch without a hit.

| Local geometry replay | Triangles added | Median without / with exit lines |
| --- | ---: | ---: |
| Pirate island | 60 | 33.52 / 33.24 ms |
| Downhill clockwork | 58 | 40.75 / 40.34 ms |
| Volcanic foundry | 62 | 44.51 / 44.37 ms |

These are terrain builds in Node with stand-in materials and empty trees,
two warm-ups and ten timed pairs alternating order. Both variants used
graded, marked trails. Rays through all six coordinates struck the trim
at the reported height within 2 mm. Differences below half a millisecond
here do not demonstrate an improvement in end-to-end generation time.

### Haunted carnival

> Make a huge haunted carnival obstacle race with swinging scythes, a risky shortcut, and checkpoints so I can beat my best time.

One fresh project on the local exit-stripe build, before automatic lighting
and fork text. Muted headless desktop Play on Apple Metal. The 192 × 304 m
course used 228 parcels and 12 model scripts. From Send, first Build
request at 106.6 s, Play request at 114.8 s, final reply at 177.4 s,
independent Play at 180.7 s. One build. The server writer waited 10.2 s
then ran for 49.3 s alongside art. One view took 24.8 s. Peak summed
browser process RSS was 7,432 MB, which includes shared memory.

**PLAY-6 and GEO-12 follow-up.** The generated server used both measured
exits, alternate landings and the full trap list for sampling and recovery.
From Ghost Midway walk toward the eastern scythe at (150, 10, 172). One
transfer returned the player to (96, 4, 95.6) at 1/3 with the same clock.
On retry the player reached (143, 10, 180.67) beside the scythes still
at 1/3. Reaching the marked exit near (142.87, 9.96, 189.56) earned 2/3.
The finish registered 3/3, 71.102 s including diagnostic pauses, and 20
credits. The result persisted for over a minute. Play Again returned to
spawn with progress zero and the same best. No script errors were reported.
The test never needed the alternate landing on this course.

| Finding and owner | Evidence | Mitigation and closure check |
| --- | --- | --- |
| LIGHT-4 · planner | The spooky palette, emissive trails and lamps appeared under a bright blue daytime sky. Adding one Sky in a controlled replay produced a starry scene. The original night preset left the foreground very dark. | On fresh terrain select a fixed lighting mood or give changing light to the phase script. The second replay used night with ambient #bbcaff and brightness 1.2. Check the same spawn and fork after settling on desktop and phone. |
| UI-9 · server and HUD writers | The fork promised about 10 s saved. The terrain waypoints via the two branches measured about 285.4 and 287.3 m including the approach. The advertised shortcut gave 20 credits. The other route carried a 3 s bonus in source. The HUD asked for the stripe after it had been crossed, then named Restart above a Play Again button. | Publish `forkHint` from the server gates and confirm the HUD uses the resulting string and the correct reward. Trigger stripe guidance before the award. Check both paths and keep route and payout visible at finish. |
| FX-8 · contact ownership | The generated client recalculated blade tips on an independent clock and requested recovery on presumed hits. The server also ran `trapContacts`. A visible return alone cannot tell which path initiated it. The client also emitted a redundant dynamic import alongside its static movement import. | Give the linked client only feedback, manual recovery and transfer duties. Inspect both helpers and trigger a near miss followed by a hit. Confirm no movement request originates from a client hit test. |
| GEO-14 · art and difficulty | Walking beside the eastern gantry reached the stripe without entering the blade sweep. The player stayed on solid ground despite a promised broken coaster. The track sat on continuous terrain and the script tested for a fall below y = 6. | Measure the walkable width against the sweep. For real gaps use an air crossing or authored collision surface. Check a fall before describing it as working. |
| QA-1 and QA-14 · preview | The mobile layout check passed but the Assistant reported a loading frame. Stop and Play retained the earlier race result. | Verify loaded phone content separately. Use a new project for fresh-generation timing. A lighting replay can retain a best time. |
| QA-18 · local test harness | The temporary wallet started before the app frame existed on a subsequent cold launch. The pending prompt waited. | Wait for the editor host and shell, then attach the temporary fixture to that frame. The same waiting runner sent one prompt without a second generation. |

### Bamboo fortress

> Make a nighttime ninja time trial through a huge bamboo fortress with flame traps, checkpoints and a risky shortcut to beat my best time.

Fresh project on the local automatic lighting and fork build, before the
jet effect and terrain budget fixes. Muted headless desktop Play on Apple
Metal. The 128 × 224 m scene used 112 parcels and 11 model scripts. From
Send, Build requests at 125.0 and 129.2 s, mobile check at 132.1 s, Play
request at 135.9 s, final reply at 201.3 s and independent Play at 203.9 s.
Peak summed browser process RSS was 7,516 MB including shared memory.
The starry sky was visible at spawn. The generated code reported no
client or server errors during the run.

**Route check.** At (40, 5, 72) the HUD showed checkpoint 1 and the
server's 15 s shortcut credit. Entering the jet at (38, 12, 125) returned
the runner to (42.26, 5, 67.1) with the same clock. Walking between jets
on retry kept the count at 1 until the stripe at (42.38, 12.03, 138.58).
Finishing at (60, 13, 190) earned 3/3. Play Again restarted at zero.
Inspection pauses contribute to the run time below.

| Finding and owner | Evidence | Mitigation and closure check |
| --- | --- | --- |
| FX-9 · generated art and client runtime | Stand before the jet and observe a complete cycle, then enter during contact. The player took damage with no visible flame. The generated model contained only a 0.73 m nozzle. | Drive warning and burst particles from the same trap pose as server contact. Keep the support separate. Check warning, active height, direction and disappearance in Play before escalating to rendering. |
| GEO-15 · obstacle design | Between z = 125 and 131 the jet centers alternated between x = 38 and 42. Each had radius 1.1 m. The 1.8 m center gap let the avatar walk straight through at x = 40 without timing a jump. | Compare the traversable width to the union of contact zones. Cover the center during at least one active phase and leave a safe time window. Check both the straight path and a fair timed crossing. |
| UI-10 · generated scoring and HUD | Server raw time 112,331 ms, adjusted 97,331 ms. HUD showed 1:52.3 next to a best of 1:37.3 for the same run. Fork text persisted at finish and stripe instructions after passage. | The writers now share the adjusted finish field and directions for retiring stale prompts. Confirm on a fresh game that the personal best and result agree on the first credited run. Check a slower retry too. |
| PERF-3 · editor terrain | Generation logged a size rejection and a successful retry with 20 trees after 3.58 s. The failed request's tree count is unknown. In a separate reproduction, using the saved terrain with 40 trees produced 102,166 triangles against the editor's 100,000 per-model guard. | Include signs before allocating tree detail. Keep six signs and all 40 trees. Check the exported triangle count and route markers in Play. This guard belongs to the editor. |
| ART-13 · model and layout planning | The bamboo read as bare poles. Two gongs sat beside each other at the goal. | Assign one owner per landmark. Inspect the approach for duplicate silhouettes and check for leaf clusters at avatar height. |
| QA-14 · preview state | A stopped and reopened Play session carried time into the next attempt. | Use Play Again for game retries and a separate imported copy for controlled replays. Keep replay build times separate from fresh generation. |

#### FX-9 and PERF-3 · controlled replay

Desktop replay build `7e1a077a` includes terrain fix `7235e96a` and
jet fix `4ced85e3`. The two original trials used intermediate local builds.

Import a copy of the original project with the updated managed runtime.
Change only the terrain tree request to 40 and rebuild before Play. The
same request that failed at 102,166 triangles now exported 99,926 in
249 ms (148 ms geometry, 32 ms GLB). The editor still recommends checking
the scene on mobile. The geometry regression counts 40 trees and six
signs. This replay adds no generation timing sample.

From (40.11, 11.99, 121.65) watch the near left jet at (38, 12, 125).
The 2,200 ms cycle warns for 500 ms and burns for 1,100 ms. Desktop
frames showed low sparks, a rising orange burst and then clear ground.
The corresponding state samples were about 303, 1,001 and 1,717 ms
into the cycle. Walking into the jet produced a transfer back to
(42.26, 5, 67.1). No script errors. Screenshots follow the state sample
and can straddle phase boundaries. The default particle sprite looks
square up close. Check steam, phone rendering and the transition timing
separately. There is no evidence here of an SDK failure.

#### GEO-15 · crossing the center lane

The original row alternated left and right, so waiting for a safe phase
made no difference in the middle. To reproduce the geometry check run
`npx vitest run packages/ui/src/three/model-terrain.test.ts -t "covers the full marked lane"`.
The test builds the sloping turn toward the keep at 3, 4 and 7 m widths.
It samples points every 10 cm across the lane, sends the positions through
the shared trap API and checks a timed approach at 10 m/s.

For a new dry race use `rowAt` on an encounter with `trap: "jet"`.
The terrain places the row on the far side of a checkpoint before the
stripe. It shares exact floor positions with the writers. Each vent gets
the same warning, burst and clear window. The model includes stationary
rings. Particles use the existing SDK. The planner can still choose
separate custom models. Inspect which path it took. The geometry check
only covers the marked lane. Walking around the edges or gliding over
the jets depends on the surrounding level design.

### Summit bathhouse

> Make a huge mountaintop bathhouse race at sunset where I dodge jets of steam across the paths, take a risky shortcut and beat my best time.

Fresh web editor project on the local terrain vent build before sprite,
record and placement changes. One prompt, muted headless desktop on Apple
Metal, 240 parcels, five destinations and nine model scripts including
terrain. First Build at 90.7 s, first mobile check at 95.2 s and first
Play request at 112.0 s. Three builds, seven Play requests and two mobile
checks in total. Final reply at 205.7 s and independent Play at 208.7 s.
Peak summed browser RSS 7,175 MB including shared memory. No client or
server errors in the independent desktop run.

**GEO-15 follow-up.** The Assistant selected the new row without any API
instructions. The editor fitted five vents to Steam Ledge, all with one
3 s cycle. From the base, walk through the gate and take the cyan moon
trail at Switchback Landing. At (137.91, 26, 184.27) the warning, burst
and clear phases were visible. Walking through the center during a burst
returned the runner to (96, 16, 102.8) at checkpoint 1 with the same clock.
On the next try, leaving as the burst ended reached the stripe near
(133.95, 26.14, 193.77). The server granted checkpoint 2 and 3,000 ms
once. The summit reached checkpoint 3. The 103,735 ms raw run included
inspection pauses. The finish and top score agreed at 100,735 ms after
credit. Run again returned to spawn at progress zero. The safe branch,
gliding around the obstacle and phone gameplay remain unverified.

| Finding and owner | Evidence | Mitigation and closure check |
| --- | --- | --- |
| UI-11 · split script writers | The HUD showed a blank best at finish, nine seconds later and after restart. The server wrote private player data and shortened addresses on the board. The HUD looked for a display name or a field the server never wrote. | Use `trialRecords` and `trialBest` with a full address. The two-peer harness checks the same shortened address, a slower retry and reconnect. Verify in Play on a fresh generated course. |
| UI-10 · route directions | At checkpoint 2 the HUD still told the player to cross the stripe. At the vents it was still telling them which branch to take. | Distinguish approaching a gate from passing its exit. Confirm the instruction changes from choosing a branch to timing a crossing and then reaching the next landmark. |
| FX-10 · editor assets | At close range active steam had obvious square edges. The runtime omitted a sprite. | Reuse the ambient particle mist and glow textures. Copy missing files only with the client runtime and keep custom images. Inspect the exported scene after reopening on desktop and mobile. |
| PERF-4 · editor placement | The initial order failed before dispatch. Five settings started separately. Three other models succeeded on retry. The log did not identify the original invalid field. Two model writers also needed a patch. | Separate regression in `pi.test.ts` reproduces a bell facing its own center holding up an independent boat. Keep valid placements, skip orphan copies and report the failure. Never repeat an unconfirmed write. Verify a new order before attributing a time saving to this change. |
| ART-14 · scenery writers | The launch gate framed the climb but parts of the hill were bare. The distant bathhouse was visible at the ledge. The finish was a sign beside the building with little to do there. | Design an arrival payoff tied to completion. Check the final view and an interaction in the destination before calling it an explorable interior. |

#### ART-14 · earned motion and access

**Editor workaround, tested in isolation.** Give just the moving piece
its own named root. The client moves it from the authored pose using a
server timestamp. This avoids finding an internal GLB node by ECS name
and avoids replaying a missed event on a late join. The shared runtime
can show a reward, raise a panel 4 m or turn a rotor around local Y.
Keep static supports in the scenery. Separate roots need unique names,
and a second writer, clip or reused copy must not control the same root.
See [FX-6](#fx-6--linked-node-stays-still) for the linked-node case.

**RULE-16 · generated access checks.** A visual with collisions disabled
allows movement through a closed gate. The visual helper cannot enforce
entry, transport a player or revoke an interaction. For a physical gate
use a separate collision solution. For a reward or return ride verify the
prerequisites on the server even when the player glides past the gate.
Try the action before unlocking, after unlocking and after restarting.
Repeat with a second player outside the unlock. The renderer test checks
the transform, reset and a late model. It cannot verify a generated
permission check. This constraint comes from the chosen authoring pattern.

#### UI-10 · route directions

The generated HUD used the same checkpoint count on approach and during
the crossing. In the server helper, a gate now publishes its crossing
instruction when the player reaches the approach. A hit restores the
choice. Passing the exit advances to the next landmark. The HUD reads
`raceHint(game, myAddress)`. The three-runner regression in
`raceRound.test.ts` also covers expiry, withdrawal and clearing at finish.
This covers the helper. Check adoption on the next generated race with
exit stripes, including what a second player sees during a crossing.

#### UI-11 and FX-10 · controlled replay

Local build `6459a9d0` includes the score helper in `eec8304f`, sprite
delivery in `87822781` and placement isolation in `a2bf755b`. In an
imported copy I wired the generated server and HUD to the record helper.
The editor refreshed trap motion and supplied both sprites. The same
steam row showed soft vapor on desktop. After a timed crossing, the
server recorded 42,970 ms raw, 39,970 ms adjusted. The HUD showed 0:39.9
for both the finish and the best. Run again restored the base position
and kept the best. The exported ZIP contained both sprites and all three
runtime files byte for byte. This tests the helper in Play. Adoption by
the writers still needs a fresh prompt. No phone replay yet.

**QA-19 · editor import and local testing.** The first replay ZIP added
imports in two scripts but omitted the new helper. Opening the project
failed with unresolved `./runtime/pure/trialRecords` before editor
automation became ready. Including the helper in the imported ZIP let
the project open. For an import test, compare opening a complete export
with an external archive missing one shipped dependency. Check whether
the editor should supply missing managed modules before the initial
compile. Do not overwrite custom files. This was a modified test archive.

### Starfall Observatory

One fresh Assistant prompt on `b35b0c13` in muted headless desktop Play.

> Make a huge floating observatory adventure where I restore three star shrines, unlock a giant spinning orrery and ride a secret route back home.

192 parcels, six areas, 15 model sources including terrain and sky. The
design arrived at 52.2 s. First Build at 111.1 s and first Play request
at 140.9 s. Four builds, seven Play requests and two mobile checks.
Assistant finished at 300.7 s. Independent Play started at 303.3 s.
Peak summed browser RSS was 7,110 MB including shared memory. The two
retried art jobs were the star shard and the ferry. The last 162.4 s
after the first Play request includes repairs and checks. No additional
user prompt or changes to the trial project.

**ART-14 · verified on desktop.** Walk the bridges from Home Dock to
Hub Plaza. Click the shard from (94.12, 12, 70.64) and the western arch
from (43.26, 16, 116.87). Repeat at Tide and Dusk. Each accepted pair
consumed the carried shard, lit a beam and updated the count. Only the
third activated `reveal:Orrery Rings`. The entry used `revealMotion`
automatically. At (95.99, 30, 199.66), two pictures 2.65 s apart show
the tilted rings moving above a stationary base. No client or server
errors in those samples. Phone gameplay and late join remain untested.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| IN-5 · generated input | The Assistant reported the first pickup click failed. All three exported shard GLBs have visible mask zero. The repaired client sets the pointer layer during binding. | Set a pointer surface before registering the click. Verify all three original GLB instances by clicking in Play. The repaired export passed. The initial failure was reported, not independently reproduced. |
| ART-15 · model pivot and scenery | At (155.09, 18, 116.26) the Tide shard hangs near the feet. The reused model has its own 1 m offset. Pillars to the right show overlapping surfaces. | Keep a carryable unit centered on its grip. Put hover height on the placed entity. Compare wrist alignment from both sides in motion. Check for coincident faces in the scenery. Cause of the overlap remains open. |
| RULE-17 · generated co-op state | The generated restart handler can clear everyone's saved shrines and held items. Only the requester returns home. Fall recovery picks the last true flag in a fixed order, regardless of who restored it or when. | Track a personal recovery point by actual visit order. Separate returning home from a shared reset. Test two players restoring in reverse order, then restart just one. Source review only. |
| PERF-5 · generated assets and retries | The Assistant reported 106 textures and a save API repair. The final server reads saved shrines in `onReady` via `game.saved.get`. | Review texture sharing across destination sets. Measure a physical phone before attributing a slowdown to texture count. Supply the saved-data call shapes before script generation. Verify a cold reload. |

#### MOV-7 · riding a moving GLB

**Desktop Play, verified from the side.** The ferry uses a moving GLB
with visible mask 3 and a horizontal 4.8 m deck. The client sets position
each tick from the shared unlock time. The ferry waits 6 s, travels 40 s,
waits 6 s and returns in 40 s. The only explicit move in the client is
fall recovery. The game did not teleport the player through the ride.

1. Restore the third shrine, reach the summit and wait in line with the
   arriving deck at (96, 30, 197.77). The avatar was pushed to z=203.84
   and the camera filled with the avatar's face. A forward jump missed.
2. At the next arrival wait beside the deck at (92.21, 30, 200.31),
   facing +Z. Jump right onto the stationary platform. The avatar landed
   at (96.35, 31.01, 200.31). Release input.
3. During the return the feet passed (96.35, 20.51, 123.42), then
   (96.35, 9.01, 39.31) by Home Dock. Play Again returned the player to
   (96, 8, 20), cleared the three flags and removed the unlock timestamp.

Place a side dock outside the swept volume and test it in both directions.
The push occurred in a moving collider's path. It does not establish an
engine bug. For an engine report, isolate the camera against a moving
box and compare a static obstruction. Check carrying, frame rate and
disembarking on a phone. We only rode to the berth on desktop.

**PLAY-7 · generated destination.** The first ferry left 6 s after the
third shrine, before the runner reached the summit. There was no ETA
or boarding marker. Even at the home berth the HUD still said to ride
from the summit. The new motion guidance asks for a safe waiting spot,
boarding, departure and arrival feedback. In the next ride, check the
objective on approach, after missing a departure and at the far end.
The three shrines also use the same pickup and placement action. Vary
the decision at each destination before treating this as a varied quest.

**QA-20 · local test teardown.** Navigating the isolated browser to a
blank page after export and Play closed the temporary wallet fixture
with “Test frame unavailable”. The project and captures had finished.
Stop the fixture before navigation or handle a disappearing frame during
intentional teardown. No scene error was recorded during that test.

**QA-21 · local evidence capture.** I used the frame label `turn`
for the second orrery image. This replaced the original tool trace
in `turn.json` with a Play state snapshot. The first build and Play
request times above are rounded from the report read before the
overwrite. The original `summary.json` independently retains 300,692 ms
to final reply and 303,268 ms to Play. The screenshots, memory log and
project ZIP are intact. The local sampler now refuses reserved labels
and existing filenames. Keep trace and frame directories separate in
any shared runner.

**PERF-6 · service timing.** The separate service log retained 76 step
records. The browser summary counted 75 tools. These are different
observations, with no confirmed reason for the discrepancy. Four builds
took a combined 17.775 s, seven Play requests 66.769 s, the view request
24.806 s and two mobile checks 7.750 s. These are summed tool durations.
Do not add them to the wall time or assume concurrent requests were serial.
Two model attempts failed with categories `reference` and `script`.
Both models finished on their second attempt. The provider reported one
timeout after the view request. Processing resumed without a second prompt.
Compare repeated steps by operation and result when investigating retries.

### Wildlight Field Journal

Fresh blank project through the Assistant panel on `e1ff2759`. No follow-up
prompts or project edits. The request used a familiar creature-collecting
game as a reference and asked for original creatures, a magical wilderness,
tracking, catching and a field journal. Exploration uses avatar movement.
The timing summary above for 21 launches predates this trial.

The plan arrived at 68.7 s. Three script writers finished by 123.7 s and
13 art jobs finished by 138.8 s. All six species exported on their first
attempt, each with an Idle clip. The first Build started at 126.1 s while
the final surroundings were in progress. Four builds consumed 16.5 s.
Eight Play calls, three mobile checks and two view requests consumed
67.9 s in aggregate. One view alone took 27.0 s. One edit failed. Final
reply at 297.017 s and independent Play at 299.576 s. Peak summed browser
RSS was 7,073 MB including shared pages. Measurements overlap.

**Verified in muted headless desktop Play.** The harness used observed
positions and path points for walking, then clicked targets and pressed E.
It used no direct state writes. It visited five areas on 168 parcels.
Mossbun fled after an 81% timing score. A second throw succeeded. The
journal opened and closed. The Trailhead Wayshrine restored 8 orbs to 10.
Starhorn rejected a throw at 1/6 without spending an orb. Lumowl,
Cindertail and Puddlefin brought the count to four. The next Starhorn
throw worked. Glimmoth completed the journal with three orbs left.
Restart Journal returned to (96, 2, 20), 0/6 and ten orbs. No proof of
multiplayer contention, wallet persistence across sessions or touch capture.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| UI-12 · script and HUD writers | At Moonpetal Ruins try Starhorn before logging four species. The server replied that four were needed. The ring stayed active and the HUD still asked for a throw. WildsClient stores the reason for 3 s. WildsHud never reads `getToast()`. | The journal shows the lock. Display the reason in the encounter, disable premature throws and check the count stays unchanged. Check the missed-throw and refill messages too. |
| PLAY-8 · tracking and restart | After the Assistant's own catch and reset, the starter was still inactive. The HUD advised clicking 75 m away, beyond the 12 m pointer range. At 5/6 the tracker recommended an already logged Lumowl. | Shared respawn is scheduled for 25 s, checked every 3 s. Walk closer or consult the journal. Give directions to reachable missing species, prefer the selected target and reserve click instructions for targets in range. Test with two players sharing the starter. |
| IN-6 · targeting and test tools | Named target clicks missed small moving creatures. A click 0.086 viewport heights above the projected origin reached Glimmoth 2 at about 5 m. Its model body is 1 m above the root. One approach also put the camera behind a tree. The Assistant reported a separate initial pointer repair. All 11 exported creature masks include pointer input. | Aim at the visible body from a clear side. Use a fitted pointer surface or target the visible bounds. Compare moving and stationary targets across camera distances. A missed automation click alone does not establish an engine input bug. |
| RULE-18 · generated encounter | The same 1.4 s meter drives all six species. A 95% timing score missed Puddlefin. The server adds 0.45 times client-supplied quality to a species base probability, capped at 0.97. It checks range and inventory but cannot independently verify that timing score. | Show the difference between timing and odds. For competition derive timing from a shared encounter start. Give species distinct behaviors. Verify an early, late and well-timed throw and different reactions. |
| AN-6 · generated feedback | All four Wayshrines share a GLB with a stopped Refill clip. The generated refill handler changes inventory and writes a toast but never starts that clip. | Bind the clip to accepted refill and check the actual pose and inventory. Preserve rejection without an animation. |
| PERF-7 · export | The 39,158,341-byte archive contains 26 GLBs. The placed GltfContainer components reference 14. The other 12 account for 14,546,308 compressed bytes. | Keep the source export intact. Check history, generated references, prefabs and dynamic loads before excluding old revisions. Compare import, rebuild and Play. Archive size does not measure runtime memory. |
| QA-22 · mobile preview | The layout check passed. The mobile preview frame showed touch controls alongside a “Click” objective and a loading nameplate. | Use platform-appropriate verbs. Verify a touch catch on a device and recheck the nameplate after identity resolution. Do not attribute the temporary nameplate to gameplay. |

The straight-line walk into the Trailhead shrine stopped at its collider.
Going around it worked. A later off-trail shortcut and reversed route in
the harness reached a steep embankment. Jumping back to the marked path
worked. Those failed walks do not establish a broken trail.

### Skyhook Salvage

> Make a game where I run a floating salvage yard.

One fresh prompt in the signed browser Assistant during Phase 3. The investment
plan arrived at 36.3 s. The first build returned at about 100 s. The Assistant
finished in 235.3 s and independent desktop Play returned at 238.0 s.
Peak summed browser RSS was 6,976 MB. The ZIP is the original output before
the new earning and final-use guidance and identity and save diagnostics.

The Assistant left one credit. In a separate muted desktop replay I followed
the curved bridge from Yard Deck to Wreck Reef and delivered scrap to the
Crusher until the HUD showed ten credits. At the Yard Terminal the server
changed bridge to true and credits to zero. The HUD showed the next price
of 25. Browser phone preview showed the new target. I did not test that
purchase, another player or a new server.

Feeding the original exported SalvageYard.ts to the updated motionEvidence
check produced the save API warning at line 72 and the missing identity
warning at line 299. The original generic cast warning was at line 54.
The new diagnostics warn during Build. They do not rewrite a project.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| PLAY-9 · progression | Each early delivery pays one credit. All ten required the same approach. The last magnet upgrade multiplies income and leaves only a reset at the terminal. | Plan a choice while earning and a use for the final upgrade. Verify both in a new game. The planner can check arithmetic and required fields, while a player must assess the choices. |
| UI-13 · script writer | Grab iron. A second grab reports full hands. The player's carry display and objective stay empty. The script reads a nonexistent game.me through a cast. | Read PlayerIdentityData on the local avatar. Check both hands and HUD with two players. The web build now flags this access in the imported game API. |
| RULE-19 · generated persistence | The script assigns values to the game.saved API through a cast. Credits survived a Play restart on the same test stack, which cannot establish durable storage. | Call saved.get in onReady and saved.set on the server. Check a fresh server. The targeted build diagnostic has a regression test. |
| QA-23 · test camera | Straight-line movement stopped at the outer edge of the winding bridge. From behind the terminal, named clicks projected outside the camera. | Follow the deck bends. Approach the terminal from the spawn side facing it. This produced a successful purchase. |
| MOV-8 · arrival | The Assistant reported a brief fall through the deck on reload. An independent start returned at the correct height. | Keep recovery available while the ground loads. Reproduce a fall with position samples before assigning this to the engine. |

### Tidesong

> Make a game where I collect lost songs in a sunken city.

One fresh signed browser Assistant prompt during Phase 3. The collection plan
started work at 46.7 s. The first build returned around 103 s. The Assistant
finished at 240.8 s and independent desktop Play returned at 244.0 s.
Peak summed browser RSS was 8,250 MB. Both trials include shared pages
in each process's RSS. These peaks do not measure memory attributable to
the game alone. Times exclude the follow-up tests. Neither project was edited.

The generated city covered 110 parcels. The server, client and HUD writers
worked in parallel. SongsHud used the new nextAction helper. Approaching the
first song changed a 10 m destination into an action. Collecting it changed
the target to Coral Market, 68 m away. After both market songs, the tracker
showed Choir Hall at 90 m and the gate as open. A pickup there counted.
I finished at Bell Tower with five server-recorded songs and a desktop
result panel. The displayed 6m04s includes idle time and retries. It is
neither a generation time nor a measure of intended play length.

The browser ran headless and muted. I did not establish that the gate visibly
moved, the melodies played, a personal best survived reconnect, or the ending
worked on a physical phone. Neither trial establishes a typical generation time.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| PLAY-10 · collection design | Collect 1, 3, 4, 5 and 2. New access works, but the same click works for every song. | New collection script plans describe the result of repeating the opening tactic after access is earned. Check a fresh game for a meaningful change or a deliberate simple hunt. |
| GEO-16 · camera and interaction | The HUD indicated range near (80, 5, 152) and (26, 3, 82). A projected click at each left the count unchanged. The Bell Tower camera cut into masonry. | Approach off-centre near (82, 5, 153) and (29, 3, 80). Both counted. Leave clear camera space at later stops and verify state after input. The cause of each miss is unconfirmed. |
| UI-14 · HUD and script writer | At 5/5 a floating victory message crossed the result dialog. The HUD also repeated the song count. | Give each cue one owner. Use native pointer feedback for interactions. Build flagged the changing billboard in the original SunkenSongsClient.ts line 88. Check a new finish from the gameplay camera. |
| QA-24 · mobile validation | The Assistant described the phone layout as passed. The tool returned passed=false and M1 for modal 0. SongsHud.tsx returned null before victory, so preview could not measure the panel. | Pass visibility through the open option and render the full dialog with fallback data when asked. The new Build warning reproduced at line 103 of the original script. Require an actual passing mobile check on a new output. |

The detector replays used the original exported TypeScript files. Both games
precede the final collection and UI checks. The warnings are review aids.
They do not change the archived games or guarantee a future repair.

### Decisions in fresh projects

Each run used one sentence in the Assistant in a blank project. A second Play
request after the Assistant finished measured startup. The subsequent checks
used known targets and coordinates with a muted browser. They do not measure
unaided discovery. Times include retries. The measurements overlap. Peak
browser RSS sums sampled processes, counting shared pages more than once.

| Prompt | Assistant | Send to Play | First build returned | Builds | Peak RSS (MB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Run a midnight parcel depot during a power cut. | 170.7 s | 173.0 s | 89.5 s | 2 | 5334 |
| Build a tide pool where I can discover a hidden choir. | 201.1 s | 203.9 s | 94.7 s | 4 | 5930 |
| Make a mountain rescue game where two people can take different routes. | 282.9 s | 285.8 s | 71.9 s | 6 | 5914 |
| Build an airship smuggling game where I choose between a silent engine and a grappling hook. | 213.3 s | 215.6 s | 129.6 s | 2 | 5568 |
| Build a game where I run a lighthouse. | 261.8 s | 264.6 s | 131.7 s | 2 | 6204 |

The depot's longest script and art writers took 47.6 and 34.9 seconds.
In the pool they took 30.9 and 25.5 seconds. The pool needed a terrain repair
and a replacement model. The second half of each run included assembly,
review and corrections. Neither plan used a mutually exclusive choice.
Both precede the new investment check and per-turn token logging.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| PLAY-11 · planning | Walk around the stack to get a star parcel. A second grab and the wrong bay left it in hand. Deliver correctly, restore power and deliver again. The score rose from zero to one to three. The work stayed identical. | For a scripted investment, request a changed action, a fixed upgrade plan or two commitments. Test the next use with the score hidden. |
| PLAY-12 · discovery | Wake all five shells. The figures rose after five similar interactions. The HUD announced singing. The generated script used waves and a gem cue. | Ask for a playable sound tied to the action and a visible cue. Verify any claimed vocals by listening separately. Check whether returning to an earlier find reveals a new interaction. |
| UI-15 · layout | At 1440 × 648, the right label began at 953 and its visible box began at 1018. Only 295 of 360 canvas units remained. | Keep padding and text within HUD_COLUMN_WIDTH. Replay the measured rectangles in the mobile rules test. Check the corrected scene separately on a phone. |
| QA-25 · mobile preview | The independent phone capture did not reach the rendered pool. A layout preview alone cannot demonstrate camera framing or touch. | Check readiness and capture a loaded scene with an action on a phone. Leave this evidence open until then. |

#### Summit Rescue

The Assistant created 88 parcels, nine model jobs and three script jobs.
The service reported 51 model calls, 156,174 input and 40,970 output tokens,
with cache reads and writes counted separately. The longest art and script
writers took 43.9 and 22.2 seconds. One phone view took 25.2 seconds. Four
Play checks each took 13 to 16 seconds. The Assistant added click targets
after a failed radio interaction.

In the exported project the west trail led to a supply crate and the east
trail to an anchor. Starting Play on the same server resumed an active mission.
One avatar walked west, collected the blanket and delivered it at the summit.
The server recorded the delivery with zero rescues. Walking down the east
trail and connecting the rope enabled the final rescue. The next interaction
with the hiker advanced the count to one. Seven seconds later, the count
remained one and the mission returned to idle. This was a cooperative plan
with complementary jobs, so it did not need a mutually exclusive choice.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| UI-16 · objective selection | Deliver first, anchor second. The two objectives show complete but the game still requests delivery because the script uses the contributor as the active holder. | The new handoff helper gives completion precedence over credit. The nextAction test removes the finished task from guidance. Check the actual cue on a fresh cooperative generation. |
| PLAY-13 · shared restart | The personal Restart returned the avatar to camp while the active mission survived in the next Play session. A player could miss the radio entirely. | Use an accurate label for returning to camp. Preserve other players’ work. Test starting a new mission separately from rejoining one. |
| QA-26 · approach and cooperation | The anchor was behind the camera on descent. An aimed click failed. Walking around to the uphill approach worked. One player could do both jobs. | Approach from both sides. Test two real clients joining, splitting up and disconnecting. The in-process teamwork fixture exercises shared rules only. |

#### Skyrunners · Contraband

This extra equipment test used a prompt chosen by the developer. It was
not a blind creator trial. The plan simulated both options before commissioning
art. Estimated fast attempts took 9 and 6 seconds. The learning estimates were
18 and 12.334 seconds. Neither option had an expiry. The export contained a
direct decision import, ten model jobs, a single 69.5-second script writer and
36 model calls with 186,152 input and 44,449 output tokens.

Two desktop attempts crossed the customs bridge at (52, 8, 36). With the hook
fitted the crate disappeared and the buyer gave no credit. After refitting with
the silent engine the crate remained through five seconds at the same spot.
Selling it changed the delivery count from zero to one. The second approach
started with the prior hook still equipped. The generator added different
abilities, but the script still ends three deliveries with a replay.

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| IN-7 · route and aiming | Follow the north path to (24, 10, 61). The required anchor at (71, 10, 69) is almost due east. A named click projected outside the camera. Headless drag did not change the measured camera direction. | Face the target along the arrival route or signal the turn. Verify the far pointer hit and safe landing in Play. The failed probe leaves the grapple unverified. |
| PLAY-14 · rewards | The server fitted gear immediately and called claim at delivery. It did not use the accepted claim as a condition for issuing the equipment. The route worked as a free loadout, but the decision helper did not control that permission. | Separate free loadouts from paid abilities. Require a successful claim before granting anything paid. Verify rejection in play. |
| PLAY-15 · ending | Both the rescue and the airship design reset the same jobs after success. A creator also reported finishing three rescues in about ten seconds in a different game. | Implement a changed rule after the first victory. Test a quick clear, continuation, retry and a return visit. See [play after victory](PLAY-DECISIONS.md#after-the-first-win). |

#### Keeper of Gull Point · what happens after a win

This last prompt alone ran with the new continuation plan. It contained no
request for levels, a second night, resource management or multiplayer.
The five development runs span different revisions. All reached desktop Play
within five minutes. Median Send to Play was 215.6 seconds. These numbers
describe this sample only. Usability, preference and an improvement over
another revision are separate questions.

The lighthouse plan landed after 48.5 seconds. Seven model jobs and three
script writers produced a 36-parcel scene. A model needed a second attempt.
The longest model and script writers took 32.4 and 59.0 seconds. One phone
view took 27.2 seconds. The service counted 40 calls with 134,610 input
and 42,928 output tokens. Desktop Play started 2.7 seconds after the reply.

**Actual Play.** The driver used reported ship bearings to decide which
crank to click. It moved on foot and used ordinary interactions. It did
not set game state. The first shift lost three ships after rescuing three.
The next shift took about 72 seconds from the first active sample to the
win. Two trips to the shed and back refilled the lamp. The ship count was
three at the first refill and six at the second. Eight ships survived,
with no wrecks and 35 oil left.

| Action | Observed server state and player feedback |
| --- | --- |
| Win the first shift | The victory dialog offered Start Night 2 and described pairs and oil drain. The server recorded one stage cleared. |
| Press Start Night 2 | Night changed to two. Two ships arrived together at approximately +21° and −21°. The lamp burned three units per second instead of two. |
| Turn the beam | The player rescued both ships. Oil then ran out and the third wreck ended the shift. |
| Press Restart Shift | The score and wreck count cleared and oil returned to 100. The lever still offered Night 2. |
| Stop and start Play | Night 2 remained available on the same server. A cold server restart and another wallet were not tested. |

| Finding and owner | Reproduction and evidence | Workaround and closure test |
| --- | --- | --- |
| GEO-16 · camera | Standing inside the shed aimed the oil barrel below the frame. The tower also fills the center of the view from the console. | Approaching the barrel near (37, 4.66, 27.33) worked. Offset large structures, check both the instrument and its distant target from the controls and reserve a clear view on return. Test aiming without game state. |
| PLAY-16 · continuation | Reading the exported server shows that Restart Shift at victory also calls continue. The victory text for a second win still advertises Night 2. | The new script check flagged the original LighthouseServer.ts at line 204. Give retry and continue independent handlers and a separate last-stage outcome. Verify both paths on separate attempts. The tested retry followed a loss. |
| QA-27 · evaluation | A second night was playable. One guided run cannot tell us whether the player would seek it out or find it fair. | Give a new player just the original sentence. Record the first action, any help, voluntary continuation and why they stopped. Verify a second client and cold persistence separately. |

### Two more games after victory

Both trials started with a blank project and a single message sent through
the browser Assistant. The games used different revisions. Neither produced
a choice of paths after victory. The timings include the Assistant's own
repairs and the start of a fresh Play session. These were automated checks.

| Prompt | Assistant | To Play | Peak summed RSS | Result |
| --- | --- | --- | --- | --- |
| Make a game where I run a potion shop in a haunted swamp. | 251.59 s | 255.22 s | 5,047 MB | One ingredient collected. No verified sale. |
| Make a game about hunting treasure in a desert. | 363.92 s | 366.37 s | 6,394 MB | Assistant checked the practice dig and restart. Inspected the final victory code. |

The shop plans a crypt after 100 coins. Its new recipe still uses gathering,
brewing and serving. The desert has five areas across 100 parcels. The order
of the landmarks is free. The final script offers new hiding places, a better
time and a goal of zero mistakes. Neither is evidence of a different action
after the first win.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| IN-8 · interaction | From (19, 2, 61) the first mushroom projected outside the camera. From near (21, 2, 67) the second reached the bag. At the east lantern the click left the bag unchanged. | Keep this as an unresolved input observation. Inspect the visible surface, pointer hit and server response before diagnosing it. Check the ingredient count after every click. |
| PLAY-17 · planning | A decision before the first win could excuse a missing reason for a fixed follow-up. Both exported games used a single sequence. | Require a choice of paths or a reason for a sequence on new scripted winning games on starter land. Test whether switching changes both the action and the winning condition. |
| QA-28 · repairs | The hunt took four builds. One write took 52.7 seconds of model time and 12 milliseconds of file I/O. The final server had no campaign transition. We did not preserve the earlier script, so we cannot attribute the omission to that write. | Recheck planned changes after a repair. Static inspection detected direct campaign calls in the exported lighthouse and shop and none in the hunt. Inspect custom handlers before concluding anything is missing. Prefer small HUD edits. |

### Captain careers

Prompt · “Make a game where I choose what kind of pirate captain I become.”
This was a targeted test of choice. The prompt supplied no roles, layout,
rules or progression. The project started blank.

**First trial** · Assistant 257.37 s, Play 260.82 s, 144 parcels, 13 art jobs,
four builds and 5,427 MB peak summed browser RSS. Three paths were planned.
The driver used known entity names and terrain waypoints. One account played
on the same server across Stop and Play.

| Action | Observed result |
| --- | --- |
| Click the Explorer banner | The HUD named a spyglass and sent the player north. |
| Read stones 2, 1, 3 | The server credited each in any order and made the helm available. |
| Take command | The player's title list gained Explorer. The HUD suggested another oath. |
| Stop and start Play | The player returned to the dock with the same title. |
| Swear Buccaneer and open a chest in the east | The HUD named a cutlass. The counter rose to one. Explorer stayed earned. |

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-18 · variation | The same server handler added a clicked object to a list under every oath. All three win conditions counted three objects. Different destinations and equipment labels hid identical gameplay. | Require distinct methods and a missed attempt per path. Inspect named predicates for repeated structure. Try the same input sequence on two paths. Show how to recover when that sequence fails. |
| QA-29 · persistence | One successful return kept the title. The original server rejects all previously completed careers. After completing all three, no further replay is apparent. | Test all paths and a cold rejoin. Keep first-clear awards separate from eligibility to replay. Do not infer account persistence from restarting Play. |

**Repeat trial** · Same prompt and settings, fresh project after the rule
change. Assistant 261.06 s, Play 263.54 s, 36 parcels, 13 art jobs, four
builds and 6,756 MB peak summed browser RSS. The planner rejected a first
design and accepted a revision. Time to Play increased by 2.73 s on this
pair. Memory rose and the world shrank from 192 m to 96 m per side. This
pair cannot establish a typical cost or a consistent improvement.

The Assistant left Merchant active with an empty cargo list. The replay used
the exported game's original project, ordinary inputs and known positions.
The server recorded the following outcomes.

| Action | Result |
| --- | --- |
| Load three crates, then click the hanging bell | Merchant title, two other titles offered. A click near the ground below the bell had missed. |
| Return to the board and sign as Buccaneer | The objective changed to hitting a moving buoy. Merchant stayed earned. |
| Fire outside the window and then on three crossings | Zero, one and two hits, then the Buccaneer title. Click timing used the game clock. |
| Stop and enter Play again | Both titles remained on the same server. |
| Choose Explorer, collect three fragments and dig at the rock | All three titles, Legend status. |
| Return to the board and replay Merchant | New progress at zero, Legend and three titles retained. |

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-19 · variation | Three named checks ran. The cannon tested timing. Cargo and map fragments both still required three pickups and one interaction. | Describe a meaningful delivery decision and reject simple relabeling in design. Inspect the player's strategy even when the checks differ. A title and replay are the only new goals after Legend. |
| IN-9 · aiming | The board blocked a straight walk from the harbor. The bell center missed from (75.67, 3.5, 53.12). | Walking around the east side worked. Clicking the visible bell near (0.629, 0.516) worked. No evidence the earlier click with two crates reached the server. Check approach and aim separately. |
| GEO-17 · aiming | From (46.06, 6, 73.73) the fort wall obscured the buoy. No clear alignment cue at the gun. | A clock-assisted test proves scoring only. Guidance now asks for a clear view and matching alignment cue. Verify with unaided inputs. |
| UI-17 · stale directions | The prior signing message was still present after earning Legend. The first phone picture was dark. | Clear old prompts on objective changes. Recheck the phone image after the sky edit. Layout success alone leaves lighting unknown. |
| QA-30 · clock and revision | CaptainGameServer.ts line 125 calls the decision helper with a future claim time. The custom achievement logic already checked the goal. The selection handler used the current revision even though the HUD sent one. | The new check flagged the original call. Writers now get explicit clock and revision guidance. Test interrupted actions and stale choices on a fresh output. |
| PERF-8 · resource use | A smaller world had higher sampled RSS. A phone view call in the first trial occupied 28.83 seconds. | Retain summed RSS as a process sample. Separate shared pages and phone startup from scene cost before attributing the difference. |

### Wizard academy

Prompt · “Make a game where I run a wizard academy.” A new blank project
on `892e74e7` reached independent desktop Play in **259.33 s**. The Assistant
finished in 256.03 s. The run used six art jobs, three script jobs, three
builds and 16 parcels. Peak sampled summed browser RSS was 4,955 MB. The
plan took 41.76 s. The longest model and script jobs took 45.30 and 42.30 s
and ran concurrently. A mobile view alone took 40.21 s. The Assistant
tested the first mana gain and restart. Further actions below came from
a separate automated playthrough of that same project with known positions.

I clicked the well 55 times to afford one of each upgrade in one trip. This
was a chosen route. The first building was affordable after ten. I spent
10 on the lab, 15 on the tower and 30 on the ring. I ran out of gold after
four students, waited for the lab to generate more, enrolled a fifth and
graduated them for ten credits. The charter opened the next term. All three
buildings remained. The same click at the gate enrolled a new student for
ten gold. The phone preview showed one student in Term 2. I did not finish
Term 2 or test touch.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-20 · repetition | The server checks only `graduates >= goal` in both terms. The price doubles and the goal rises from 10 to 25. The ring already doubles credits at level one. | A sequence now gives a failed attempt with plenty of resources and a way to adapt. Check for a separate server predicate. Try the old strategy and then recover in a fresh game. |
| GEO-18 · planning | Six activities stood on a bare 64 × 64 m plane. Flat plans without paths skipped the scenery writer. | Commission one shared setting using the layout and clear approach when the batch has room. Honor a custom set or an explicit opt-out. Verify the approach, skyline and access in Play. |
| IN-10 · aiming | A center click missed the well, the lab and the open arch. The visible rim, side and pillar worked. Two buttons read “Next term”. | Click an exposed surface or a unique control. The modal worked by screen coordinates. Check visible reach from a normal approach before diagnosing input failure. |
| UI-17 · guidance | With 55 mana the HUD still advised saving for a 15-mana tower. The phone said “Click” and showed a loading nameplate alongside the avatar. | Refresh hints at the purchase threshold. Check platform-neutral text, nameplates and actual touch separately. A readable layout does not confirm touch input. |
| QA-31 · saved challenges | A correct win function can coexist with a missing finale argument in a restored campaign. This is a regression fixture, not an observed academy failure. | Flag direct restores missing the label for branching games that planned one. Recheck the option on return. Wrappers require inspection. |

### Three careers and a blocked voyage

Same captain prompt, new project on `36832694`. The Assistant finished in
265.49 s. Independent Play took **268.73 s** from Send. The run used 64
parcels, 12 art jobs, three script jobs, four builds and 4,951 MB peak
sampled summed browser RSS. The scales succeeded on their second attempt.
The Assistant tried swearing an oath and restarting. This left the first
raid timer running during the initial independent Play request.

| Test in the unedited game | Result |
| --- | --- |
| Recover from expiry | Restart put the player at the dock. Three different chests in the west awarded Buccaneer. |
| Switch roles at victory | Choosing Merchant at the cove closed the dialog. The oath remained empty. The scales at the dock worked. |
| Trade | Four coins bought two barrels. Three round trips ended with 10, 16 and 22 coins. The HUD announced the finale after two titles. |
| Break the sequence | Lighting 2 then 1 cleared the marks. Lighting 2, 3, 1 earned Navigator. |
| Stop and start Play | All three titles remained on this server. Clicking the visible hull left the active oath empty. |
| Second player | The embedded phone preview joined with no titles. Direct taps did not select an oath. Using the touch joystick, adjusting the camera until “Swear Oath” appeared and pressing the hand button started Merchant. Desktop retained all titles. Closing the phone removed its player from the shared state. |

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| IN-11 · generated model binding | `Galleon` had zero for both GLB collision masks. The client registered a native pointer handler through a target table. Clicking the hull did not start play. | Build review found the disabled masks in this export. Use pointer-only meshes on clickable art that should allow passage. Test with an unobstructed camera. Dynamic colliders still require manual inspection. |
| PLAY-21 · affordability | Source inspection found three mandatory deliveries, two coins apiece, four initial coins, no possible sale while delivering and no other funding. This was unreachable even without the deadline. | Check the cost of every use, including the first purchase before a refund. Confirm the final transaction in a new game. |
| RULE-18 · unlock | `PirateCaptainServer.ts` line 364 forces a route when the selection helper rejects it. The HUD offered the voyage before Navigator. | Review flagged this line in the original export. Use the authoritative options and leave state unchanged on refusal. |
| UI-18 · range | The victory menu offered a server request whose pedestal was out of range. | Offer travel guidance or allow selection at the place of victory. Show a refusal before dismissing the panel. |
| QA-32 · multiplayer | The desktop and phone retained separate records. The touch prompt appeared after aiming. | Record this as a late join, independent input and departure on two local clients. Cooperative recovery, physical devices and cold account persistence remain separate checks. |

### Two titles and a bell

The same captain request on `57a1a293` reached Play in **196.52 s** from
Send. The Assistant finished in 193.50 s. The fresh project used 100
parcels, 11 model jobs, three scripts, three builds and 5,058 MB peak
sampled summed browser RSS. Two art jobs recovered after size errors.

I chose Buccaneer, dug up three treasures, returned with Restart Oath and
kept the title. I chose Explorer and lit the beacons in order. At 2/3 a
single click on the Kraken Bell awarded Legend and suggested the third
title. The banners shared a silhouette and the HUD gave away the sequence.
I left Merchant untested. This run did not demonstrate combined mastery.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-22 · discovery | The accepted plan logged discovery with no campaign. The old logs cannot identify the exception. | Log the continuation type without the prompt. A short ending needs a quote from this turn. Ongoing free play must describe a return. In a fresh game verify that earned objectives lead to a real follow-up. |
| IN-12 · restart on raised terrain | Reimported the original mountain rescue project. After walking off the trail in phone preview, Restart twice showed “Back at Base Camp” under the terrain. The second image after the first toast faded still showed the underside. Desktop returned to (64, 2, 12) correctly. | `RescueHud.tsx` lines 72–76 issues movePlayerTo and immediately claims arrival. Check the local feet and surface before confirming. Reproduce with the same position on device. Phone coordinates and engine cause remain unknown. |
| QA-33 · team handoff | Started the mission at the radio and took the blanket on desktop. A late phone join saw the teammate cue and rope task. Personal Restart cleared the desktop holder, kept the mission active and restored the choice on both clients. | The mobile approach was obscured by foliage and a recovery attempt exposed IN-12. Pickup by a replacement and holder disconnect remain unverified. |

Replaying the exported project through build review now identifies
`RescueHud.tsx:72`. A separate regression puts the feet at y=0 directly
under a landing at y=2. The old transfer helper returned arrived. It now
requests another move and waits for the correct elevation. The original
HUD bypassed this helper. This test does not establish the phone’s position
or prove that the engine can recover from the observed condition.

### Flood Rescue · test the second commitment

“Make a game where I rescue animals from a flooded town.”

The first blank project on `6c0f310b` reached Play in **343.89 s**.
The Assistant took 340.96 s. The run used 100 parcels, 18 model jobs,
three script jobs, three builds and 7,384 MB sampled summed peak browser RSS.
Play actions took 73.66 s, views 28.63 s, phone checks 10.96 s and builds
11.95 s. The plan was recorded after 56.24 s. Art jobs overlapped.
Local code validation overlapped part of generation.

The intended follow-up required rescuing two low-lying animals before
the flood reached them. The release check picked up a cat, delivered it
and restarted. In independent Play I delivered the cat and then clicked
the rabbit without restarting. The server refused the pickup. The first
score of 1/5 did not establish a working loop. I could not earn the storm.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| RULE-19 · false credit | `FloodRescueServer.ts:185` starts one second of work and claims it immediately. The refusal falls through to scoring. Retry requires earned progress. The active choice remains and the next pickup returns “Check current choice”. | Build review now flags the unconditional retry in the original ZIP. Store the claim result and return on refusal. Use zero work for instant handoffs. Keep a timed task active until the server confirms it. Test the next commitment before reset. |
| IN-13 · occlusion | Straight on, the avatar covered the cat. A side approach worked. Clicking the boat by entity missed. Clicking its visible hull worked. Trees and props obstructed the view of the rabbit. | Check the approach from the gameplay camera. Confirm the actual server response. A native highlight proves neither visibility nor acceptance. |
| ART-15 · carried base | The held cat included its support and hung upside down. | Separate portable geometry from scenery and verify orientation at the attachment point. |
| QA-34 · mixed build | The next blank run encountered a worker integrity mismatch during a concurrent web build. Zero model or script jobs completed. The assistant correctly disclosed failure after 95.35 s. The empty starter opened after 97.91 s. | Count as a failed generation. Finish the export before loading a new editor. Keep integrity checks. A direct worker refusal before placement no longer triggers automatic validation of untouched land. A failed batch or earlier edits still require review. |

### Flood Rescue · carrying changes to leading

“Make a game where I rescue animals from a flooded town.”

A fresh blank project on `9e09ce3a` reached Play in **376.02 s** through
the assistant prompt field in the muted headless editor. Generation took
373.15 s. The run used 80 parcels, 13 model jobs, three script jobs, five
builds, 68 model calls and 234,744 input tokens. Sampled peak browser RSS
summed across processes was 6,588 MB and can double-count shared pages.
Planning reached the recorded brief at 57.97 s. Play actions took 72.73 s,
views 36.64 s, phone checks 5.98 s and builds 22.49 s. These intervals overlap.

I used known positions, clicks and walking in Play. The project and server
state were left under game control. The assistant had already brought the
dog home. Carrying the cat, chicken and rabbit into the pen opened the
bridge at 4/7. Across the bridge the sheep followed me. Running ahead
made it stop and the HUD told me to return and walk slowly. I went back,
paused along the path and brought it in for 5/7. The cow and horse followed
for 6/7 and 7/7. The server recorded two clears. The displayed 6m 44s
includes the assistant's first task and pauses during scripted play.
The 20 sampled states showed no server or script errors. The new game
used automatic delivery, so this run did not exercise the first game's
rejected claim code.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-23 · repetition | Leading required a change in speed, then the same route worked three times. Victory suggested a better time or playing with a friend. There was no third challenge with a separate win condition. | Linear plans now require a distinct mastery goal. Review checks for a called `winsByMastery` and compares rule bodies. The original game also used custom delivery logic, so missing named checks require inspection. Verify a third objective that rejects the earlier tactic. |
| RULE-20 · restart | Restart returned the HUD to 0/4, retained the record and accepted another dog delivery. The world was back at pets while the campaign stayed at stage 1. | Review flagged `RescueGameServer.ts:159` in the original export. Use the accepted `restart` transition, retain first clears and reject stale requests. Verify another complete run and check rewards. |
| QA-35 · shared progress | The next Play opened with the dog already home, 1/4. | Give the assistant a reversible check for a shared game. Disclose retained changes. Confirm the first user's starting state independently. |
| ART-16 · readable animals | The horse was difficult to distinguish from the dog. A carried animal dominated the camera. | Brief artists on separate portable parts and client writers on grip and orientation. Check the silhouette from the path and the player's sightline while carrying. |

The changes above landed after the export. The regression tests and the
archived source check cover the new rules. A fresh uncoached player still
needs to judge the cues and decide whether to continue.

### Rust & Revival · can a perfect second run also beat the third?

“Make a game where I restore an abandoned amusement park.”

The muted headless editor on `41d9fbdc` took **264.35 s** from sending the
prompt to Play. The assistant finished after 261.31 s. It used 36 parcels,
nine model jobs, three script jobs, 43 calls and four builds. The plan
arrived at 56.03 s and the first build returned at 125.97 s. Play checks
took 12.54 s, views 24.47 s, phone checks 10.03 s and builds 11.91 s.
Jobs overlapped. The sum of sampled browser RSS peaked at 6,740 MB and
can include shared pages more than once.

I walked to the three scrap piles and clicked each. At nine parts both
the carousel (10) and generator (15) refused repairs. Returning to the
second pile after it refilled let me restore the carousel. It paid passive
income. I restored the generator, Ferris wheel and coaster. The victory
screen offered Night Shift immediately. I used the actual button and
walked to each reported breakdown. The test used known positions and
server observations to choose where to walk. There were no state edits.

Aiming at the wheel's origin missed. I also initially waited for a
different ride name, so the probe missed a repeated alarm. Stars fell
from five to three. Clicking the visible gondola worked. The failed shift
left all four attractions restored. On retry I returned to the centre
between calls and kept all five stars. Six quick repairs were observed
before the victory screen asked for three in another shift.

| Finding and owner | Evidence | Change and closure test |
| --- | --- | --- |
| PLAY-24 · investment | Opening supply ran out at 9. Once rides paid income, the night shift began with 40 parts, its retry with 387 and the final challenge with 810. Repairs cost five. | Writers count stock before the first refill and consider decisions after money stops mattering. Check one shortfall, an affordable alternative and a meaningful tradeoff after automation. |
| UI-19 · hidden refusal | The server replied “Need 10 parts”. The HUD still said “Park reset”. The client discarded resolved replies at `ParkGameClient.ts:177` and `:210`. The last toast displaced directions at `ParkHud.tsx:109`. | Build review found all three sites in the original ZIP. Local reply types with a boolean ok field and a parameterless then handler are a warning. Check for feedback through another channel. Expire notices and confirm the objective updates after a purchase and a refusal. |
| IN-14 · interaction surface | The wheel pivot was empty. The click aimed at a visible cabin worked. A moving cabin changed subsequent aim. | Place a reachable fixed control on moving attractions. Check the click response against a fresh request. Use the event deadline or ID to distinguish repeated alarms. |
| RULE-21 · finish and reset | With 25 s between alarms, a 30 s repair window and a 180 s shift, the last alarm can outlive the shift. The code settles missed deadlines before awarding victory and can discard a pending alarm. Any current player can reset shared progress. | Decide how to cancel late work or reserve a full response window. Test the last possible spawn. Authorize team resets and check with another client. |
| ART-17 · opening | The gate cropped the sightline to the headline ride. The wheel was off to the right. Long empty paths, floating bulbs and dark night surfaces weakened the opening. | Judge the composition at eye level and from the second destination. Put functional cues on the approach and check mounts in daylight. |
| PLAY-25 · repetition | The same walk and click policy completed stages two and three. Each successful night included at least six observed quick repairs. The final challenge only needed three. | New linear plans must describe a previously successful strategy that fails even with perfect execution. Script writers and review receive that specific missed condition. Inspect it again after repairs. |

The server reached stage 2 with three clears. Full restart returned to
stage 0 with all three clears, no rides and no parts. A new click awarded
three parts. The 75 sampled states showed no server or script errors.
The game demonstrates working progression, recovery and reset. It also
demonstrates that two different win conditions can reward the same play.

After this run, regression tests and a scan of the unedited project covered
the new feedback warnings. Planning tests covered the additional missed
condition. A fresh live generation and first-time player evaluation are
still needed to measure their effect. The benchmark report now preserves
named win checks per build when full tool results are available.

### Blacksmith shop · can a solo player follow the recovery prompt?

“Make a game where I run a medieval blacksmith shop.”

On `1e47cabe`, the first plan arrived after 33.73 s. Seven model jobs
overlapped with one 92.49 s script job. The assistant finished in 213.08 s.
Independent Play responded at **215.87 s**. Peak summed browser RSS was
6,499 MB, including possible double counting. The assistant tested pickup.
The following observations used the exported game's original rules and
ordinary controls in a muted headless browser. The driver knew where to
walk and could read the server clock.

| Finding and owner | Observation | Change and closure test |
| --- | --- | --- |
| UI-20 · recovery | The forge showed “Take ore” while heating. After a burn it explicitly requested new ore. I fetched some. The occupied forge refused to clear with full hands. | Share the legal next action between the HUD and server. Give players a way to put items down. Try a second pickup and recover solo without restarting. |
| IN-15 · phone | Tapping the bin directly left one hold on the server. Aiming and pressing the native prompt produced two. | Keep native controls. Repeat on a physical phone. This was an embedded preview. |
| RULE-22 · departure | Both ore entries persisted in two desktop samples 19.45 seconds apart after closing the phone preview. Supply was unlimited. | Review temporary holds on disconnect. Verify that a depleted resource becomes available again while paid rewards stay intact. |
| PLAY-26 · progression | The three initial orders shared a deadline with less than one second left at first independent sampling. A later restart allowed a sale. Four strikes, a quench and delivery paid 20 of 150 gold. The next prompt was another trip to the ore bin. | Stagger competing deadlines and test the next decision. Check that purchasing an upgrade early still leaves a basic job available. |
| QA-36 · review | The original scan saw zero win checks. The game called all three through `this`. | Rechecking the unchanged export found three predicates and flagged the missing departure handler at line 123. Verify wins in Play separately. |

Restart cleared the blocked station. On my first attempt at the full
sequence I could not hit the counter from the quench point. Approaching
from the front on the next attempt worked. The interval from the sampled
restart to that sale was 22.77 s. The game did display the shortfall
after a refused purchase. Source inspection suggests a separate risk.
Buying steel replaces the only ore source while basic orders still
require iron. I did not test that purchase or complete the campaign.

### Clay & Kiln · two slots still filled both hands

“Make a game where I run a pottery studio.”

The editor with the first station changes (`c2cc78cd`) took **479.897 s**
to independent Play. The assistant finished in 477.558 s. Nine models
finished about 93 s after submission. The single script took 172.89 s.
The assistant made 14 edits, ran five builds and spent 74.67 s in Play
tools. Peak summed browser RSS reached 7,427 MB. This one run barely
met the target. It gives no reliable margin.

| Finding and owner | Observation | Change and closure test |
| --- | --- | --- |
| RULE-23 · recovery | I filled both kiln slots, held a third glazed bowl and waited until both pots cracked. The HUD still said to wait for green. The kiln, bin and shop counter all refused the bowl. | The old helper handled a single slot. This game implemented two independently. Use all accessible slots and a safe place to put down the extra item. Recheck retrieval after clearing both slots. |
| PLAY-27 · pacing | After restart I sold a blue bowl for five coins. The next objective was the clay bin. Gold glaze costs 30. The gallery opens at 100. | Give the first payout a tactical use. Check whether the next sale changes what the player does. The gold, gallery and paired firing challenges remain unplayed. |
| IN-16 · aiming | Named clicks at the blue glaze and kiln missed. Clicking a visible surface worked. | Keep the camera clear and check the visible surface before widening interaction range. |
| QA-37 · routing | The script handled departure even though the work advice omitted it. A single-file writer can use the shared API without asking to read its source. | Route guidance by role. Both exported projects publish held items and trigger the new solo recovery review. The reviewer asks for a trace. Only Play can confirm recovery. |

### Flood Rescue · returning to a challenge

“Make a game where I rescue animals from a flooded town.” The Assistant panel
on `1ed27594` finished in 345.72 s. Play answered at 348.76 s. In a muted
headless browser I followed the visible dog, clicked it, walked back and
clicked the pen. The HUD moved to 1/8. After Assistant Stop and Play that
score persisted. On `ef9955cd` the same inputs on the imported ZIP also scored
1/8, then Stop and Play started a new preview at 0/8. This is the QA-35 check
for an Assistant-owned run. It did not test a physical phone or saved records.

**PLAY-24 · repeated strategy.** In a separate controlled replay of the
exported server, take the dog, use the ladder for three cats, then the ring
for both goats, the other dog and the duck. Return each to the pen. The same
order won both rounds and awarded mastery at the second win. The replay used
straight lines at 10 m/s and 750 ms per stop. It bypassed terrain and input,
so it cannot establish that a player can finish in time.

**RULE-22 · inconsistent return.** Win day, reload persisted progress and
request the unlocked storm. The script reset stage to zero, then called retry
while loading the storm. A storm win left the clear count at one. Derive the
objective from the accepted stage on return. Use `selectStage` for earned
access after restart. For planned sequences, trace any two-stage declaration
through the final challenge. Verify a new attempt rejects the previous winning
strategy and returns to the correct stage on a fresh server.

### Review queue experiment

PERF-2 follow-up in 49ba45cc. Once a model exports, a waiting writer can
start before visual inspection. The model remains pending through review.
Replaying recorded job durations on a virtual clock with eight slots gave
these times to finish the **batch**, in seconds. The control kept the review
duration inside the writer slot. Both schedules used the same jobs and reviewed
every model. Tests cover completion and cancellation with queued reviews.

| Batch | Hold slot | Yield for waiting writers |
| --- | ---: | ---: |
| Camp | 59.7 | 59.7 |
| Garden | 57.0 | 50.7 |
| Garden repeat | 69.5 | 63.7 |
| Park | 43.9 | 39.5 |
| Park repeat | 43.8 | 38.3 |
| Connected park | 61.4 | 56.6 |
| Resort | 54.4 | 47.6 |
| Canyon | 54.8 | 49.3 |

Median estimated saving across the unrounded pairs was 5.4 s. Network latency,
corrections and post-build play can change the actual result. The live factory
batch had seven jobs and eight slots, so it could not measure a queue benefit.
For a live comparison, record review wait, last job completion and Send to
Play on new projects with more jobs than slots.

### Separate desktop lighting check

On a blank project the server alternated a string field every 10 s. The client
called `bindSky(game, 'skyPhase', {sun:'day', moon:'night'})` once. Two Play
runs observed moon → sun → moon. The first run had a host warning over the
scene for the `editor-mobile` and `editorAutomation` URL parameters (QA-4).
After dismissing it, one early moon sample still showed blue sky and new shadows.
At roughly 4.7 s into each phase the same camera showed a dark starry sky and
bright daylight respectively. Both observations reported zero client and server
errors. Allow for visual settling when checking LIGHT-1. This fixture does not
establish automatic adoption by a fresh game, phone behavior or late join.

### Local regression checks

After the observatory follow-up, `npm run validate` passed lint, types,
4,508 tests and both builds. The sequential web suite passed 31 checks.
The fresh scene above predates the NET-3 fix and the subsequent changes
to guidance on boarding, carried items, pointer masks and persistence.

After the pirate island changes, `npm run validate` passed lint, type
checks, 4,489 tests and both builds. After exporting the static scene,
the sequential web suite passed 31 checks. Those checks cover the editor.
The [GEO-12 replay](#geo-12--recovery-inside-the-next-swing) covers actual
movement after a hit.

**QA-11 · shared build directory**. A second validation started while the
web smoke suite was running. After check 24, the next editor load returned
404 for `/editor/editor.js`. The web build removes everything except `scene`
in `packages/web/dist` before writing the new bundle. Run `npm run validate`
and then `npm run validate -w @dcl-editor/web` sequentially within a worktree.
If parallel runs are needed, give each one a separate build directory.
The sequential rerun passed all 31 browser checks after the 4,440-test gate.

Run from the editor repository root. Placement tests cover the missing original,
an explicit list and nested prefabs. Play tests simulate both worker errors.
The terrain tests raycast the deck, the air gap, the underside and marker sites.

```sh
npm test -- packages/ui/src/ai/scene.test.ts -t "binds exported clips"
npm test -- packages/ui/src/three/sky-scenery.test.ts packages/service/src/ai/prefab-plan.test.ts
npm test -- packages/kit/src/raceRound.test.ts packages/kit/src/sweep.test.ts packages/kit/src/trap.test.ts
npm test -- packages/kit/src/revealMotion.test.ts packages/service/src/ai/gameplay.test.ts packages/service/src/ai/module-writer.test.ts
npm test -- packages/service/src/ai/gameplay.test.ts packages/web/src/ai/tools.test.ts -t "timed trap|trap hint"
npm test -- packages/kit/src/roundTransfer.test.ts packages/web/src/ai/tools.test.ts packages/service/src/ai/module-writer.test.ts
npm test -- packages/service/src/ai/pi.test.ts -t "keeps scenery"
npm test -- packages/web/src/ai/tools.test.ts -t "spots a sweep"
npm test -- packages/service/src/ai/prefab-plan.test.ts packages/service/src/ai/module-writer.test.ts packages/ui/src/three/model-terrain.test.ts packages/ui/src/ai/playtest.test.ts
npm test -- packages/kit/src/sceneNames.test.ts packages/kit/src/roundTransfer.test.ts packages/service/src/ai/model-builds.test.ts packages/web/src/ai/action-checks.test.ts
```
