# Browser model quality

See the [first-pass model comparison](model-quality/first-pass.md) for the curved surface and material changes.

Assessment begun 2026-12-01, against the model-generation branch at `931a4cd`.

The browser already has enough geometry tools for substantially better furniture,
architecture, vegetation and game props. The missing pieces are consistent art
direction, material fidelity and review at the actual gameplay camera. Installing
a broad skill pack alone would not fix the exporter or the instructions sent to
parallel model writers. Realistic and stylized games both need those improvements.

## What was holding quality back

| Finding in this editor | Consequence | This iteration |
|---|---|---|
| Model writers were told to omit anything smaller than a hand and budget furniture at 600–1,500 triangles | Small bevels, joints, rims and controls were discouraged even in close-ups | Allocate geometry from the closest camera and visible construction |
| The main assistant could read model-building, but parallel writers had no skill tool | A skill could recommend helpers the worker had no instructions for | Put the geometry API in the shared writer context; keep art direction in briefs |
| Every model was rejected above 8,000 triangles, six materials or four custom textures | A distant prop and a hero object had the same ceiling | Measure actual scene use and bound resource consumption during export |
| Custom textures were capped at 512 px while library color maps could be 1024 | Custom finishes could lose detail sooner than catalog surfaces | Allow power-of-two custom maps through 1024 px |
| The shared library averaged roughness and metalness | Surface finish lost its spatial variation | Retain a packed roughness/metalness map from each of the 21 existing scans |
| A generated model could be refused by scene texture count, while catalog placement warned | The same scene cost had different behavior depending on its source | Generated assets warn as well; retain shared-map accounting |
| Both studio previews lacked an environment map | Conductive surfaces were hard to judge with direct lights alone | Add a neutral reflection environment, retaining an independent in-scene check |
| Custom pale wood was repeatedly painted as simplified lines | Grain remained artificial after fixing direction | Add a shared CC0 white-oak PBR set and a physical-scale grain UV helper |
| Tests established valid exports, not a finished game's appearance | Passing tests could be mistaken for visual acceptance | Compare actual exports and same-camera Bevy screenshots across art styles |

The existing helpers remain valuable. Tubes, revolved profiles, bevels, booleans,
shaped foliage, seeded rocks, animation tracks and saved model scripts cover a
useful procedural toolkit. Their presence does not guarantee correct proportions,
joinery, UVs or composition. More generated code is not automatically better art.

## Which limits to change

Decentraland's current documentation treats triangle, entity, mesh, material and
texture counts as performance recommendations. Deployment still enforces file
size and count. [Decentraland’s asset bundle converter](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations)
scales textures larger than 1024 px down to fit. The editor applies that resolution limit
before the assistant reviews the generated GLB, so the review can catch lost detail.

| Boundary | Decision |
|---|---|
| Model detail | Author for the closest view and report the actual cost after export. No automatic triangle target. |
| Scene texture recommendation | Warn and measure the assembled scene |
| Per-model delivery target | Optional when the creator requests one. The browser reduces a copy after export and reports the actual count |
| Custom texture resolution | Deliver up to 1024 px per side in both modes. High detail accepts source canvases up to 4096 px per side. Keep originals of resized images in `models/src/`. |
| Browser safeguards | Both modes allow 32 megapixels across embedded images and 50,000,000 bytes per GLB. [High detail](WEB-ASSISTANT.md#tools-and-lifecycle) skips vertex packing unless needed to meet the delivery limit. |
| Runaway scripts and resource access | Keep the worker timeout, vertex guard, sandbox and checked external-resource list |
| Deployment size, scene boundaries and client format support | Keep; handle publishing and runtime compatibility separately |

Unbounded geometry is not a quality setting. A 1024² RGBA texture with mipmaps uses
roughly 5.3 MiB before driver overhead regardless of its small compressed download.
Repeated models, shadow passes, transparent overdraw and pixel resolution matter
alongside unique asset triangles. Test the scene on the target devices.

## The linked skill set

Reviewed the collection index, license and the high-poly, high-resolution-texture,
Kasumidera, wood, metal, wood-lighting-scorecard, workspace-lighting and harbour-water
guides at upstream commit `a207db3baf42c07aa13323ee6830da1081da4a24`. This was a source
and compatibility review, not a rerun of every upstream demo or its performance claims.
[Collection](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d).

| Guidance | Fit here |
|---|---|
| High-poly modeling | Adopt the distinction between silhouette, construction and microdetail, and compare from the nearest camera. Higher density alone is insufficient |
| High-resolution textures | Adopt coherent PBR maps, color-space handling, UV direction and measured texel density. Adapt its resolution and loading advice to the actual clients |
| Kasumidera | Adopt entrance/approach/close-up views, recognizable construction and stable comparison cameras. Its external image-generation workflow is optional and is not added here |
| Wood and metal materials | Adopt material-specific finish variation and bevel highlights. Bake suitable detail into portable maps; its shader patches do not export as GLB materials |
| Lighting scorecard and workspace lighting | Adopt controlled comparisons and inspect the picture after a metric changes. Do not reuse demo scores as evidence of game quality |
| Water, rays, sky and screen-space effects | These concern the renderer and game scene. A model-building skill cannot install those render passes into Bevy or Godot |
| Tours, seasons, object inspection and motion | Useful separate game-direction references when relevant to a brief, not mandatory context for every prop |

The collection is MIT-licensed. It is a useful reference, not an asset-generation
service. This change adds an editor-specific art-direction reference instead of
installing the collection or adding dependencies on external applications or paid
generation services. Substantial future source reuse must retain the upstream
[license](https://github.com/MengTo/Skills/blob/a207db3baf42c07aa13323ee6830da1081da4a24/LICENSE).

## Material and renderer compatibility

The authoring worker runs Three.js and exports a GLB. The game renders that GLB in
Bevy, with a separate Godot mobile preview. The game does not run the author's
Three.js scene. Geometry, transforms, supported animations and glTF PBR data can
cross that boundary; shader callbacks, postprocessing and studio light rigs cannot.

Packed finish maps use the glTF convention, green for roughness and blue for
metalness. They share the color/normal UV layout and remain linear numerical data.
The library preserves the existing albedo and normal files. `finish:false` keeps
scalar fallbacks for distant or constrained scenes; `relief:false` removes normals.
White Oak Veneer adds a furniture surface without the previous coarse, hand-drawn grain.
The shared library now has 22 materials. These controls expose a measurable tradeoff without forcing one finish onto every
style. [glTF materials](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#materials),
[Decentraland materials](https://docs.decentraland.org/creator/3d-modeling-and-animations/materials).

A reflection environment helps evaluate PBR material response in the asset preview.
It does not change world lighting or establish parity between clients.
[Three.js material documentation](https://threejs.org/docs/pages/MeshStandardMaterial.html).

## Scope and acceptance

Browser-only authoring can produce convincing props and environments with this
pipeline. It does not yet establish arbitrary photorealistic characters, face
likeness, hair, cloth simulation, production rigs or every game genre. Those need
appropriate assets, additional authoring capabilities and their own validations.
We should expose a capability gap directly instead of presenting primitive assembly
as the requested finished result.

For this iteration, retain runnable before/after fixtures, exported GLBs and saved
scripts, exact prompts, tool failures and timings, and actual engine screenshots.
Use both a realistic and a deliberately stylized brief. Inspect close-up joins,
material direction and scene contact. Test material loading on mobile, and keep
technical validation separate from the creator's visual judgment.

Then use the same approach on a complete playable scene: compose the entrance and
route, keep the palette consistent across workers, validate the HUD and animation,
and inspect assets from the gameplay camera. Good assets alone do not establish a
good game. A stronger general claim needs repeated, varied game briefs and playtests.

Model generation has no inherent ten-minute minimum. Worker geometry/export time
is distinct from model inference, tool round trips, repair attempts, scene startup
and gameplay verification. Preserve timings for each phase; shortening the review
loop by reusing and patching saved scripts is preferable to discarding needed review.

## Diagnose the arrangement before rebuilding a kit

Keep a copy of the project, move the gameplay roots in the copy, and compare the
first route at the same scale and camera. Move pickups with their supply props.
Keep the GLBs, HUD, light and rules fixed. Check whether a player can identify the
first action, see the destination and approach both sides of a handoff.

In one cooking scene, grouping supplies with prep and lining up the stove and pass
reduced the sum of the three center-to-center distances for a soup order from
22.40 m to 7.46 m. All 29 GLBs matched byte for byte. All 14 interactive targets
still had a reachable nearest-target position in a floor-plan check with a 35 cm
avatar radius. This measures spacing and approximate clearance. Player travel time,
choice under pressure and co-op congestion still need a human playthrough.

## Preserve colors chosen from a texture atlas

The generated longcase clock uses one texture for its cream dial and blued-steel hands. Its source
calls `keepUVs` to sample a single blue point from every vertex of the hands and chains. Converting
the model to scene coordinates used to move that point from U=0.02 to U=0.98, on the cream part of
the same texture. The hands nearly disappeared against the dial.

Re-exporting the unchanged source preserved the blue sample on all 168 affected vertices. Both GLBs
have 3,522 triangles, four materials and identical images. The following Bevy captures use the same
camera and lighting. The regression test exports and reloads a model with the same kind of swatch.

## Browser tools tested on this pipeline

- **Shared concept art.** A coordinator can select one attached design image for
  several model writers so they see the same proportions and finishes. A saved-script
  revision can also include the latest studio export from the current turn. By
  comparison, the linked generator delegates image-to-3D to Tripo. Adopting that
  generator would add a remote asset service. [Three.js generator skill](https://github.com/majidmanzarpour/threejs-game-skills/blob/main/skills/threejs-3d-generator/SKILL.md)
- **Browser Blender.** In one cold load on a Mac, the community port transferred
  59.6 MB and reached its Python console in 8.4 s. A CPU bevel and OBJ round trip
  worked. Its bundled glTF exporter failed while importing Python's `_ctypes`.
  Three.js converted the OBJ mesh and an explicitly assigned PBR material into a
  loadable GLB. Full material and animation transfer remain unverified. [Blender WASM port](https://github.com/HeyPuter/blender-wasm)
- **Mesh reduction.** On one existing static stove, the browser simplified 6,512
  triangles to 3,304 in a median 14.4 ms after warm-up. The exported file shrank
  from 143,776 to 78,632 bytes and retained all nine materials. The pot rim and
  enamel highlights changed in matched renders. Keep the original for inspection
  and select a lower-detail copy where runtime cost warrants it. [Meshoptimizer](https://github.com/zeux/meshoptimizer/tree/master/js)

## Reducing a finished model in the browser

The assistant keeps the generated GLB and script. When a placement needs fewer triangles, a worker
reduces a copy using position, vertex normals, UVs and other vertex attributes. The result can stay over
target where borders, surface detail or protected geometry constrain it. Rigid node animations survive.
Nonindexed geometry and collider meshes keep their original triangles. The current path declines skinned
and morph-target assets. Both GLBs count toward project storage.

The following measurements used four actual workshop exports, a 50% triangle target and headless
Chromium on an M4 Pro. Each cached time is the median of five calls with new workers and cached worker
source. Input GLBs were already in memory. These timings include worker startup, reduction and transfers.
Saving the result, rendering a preview and generating the original script have separate costs.

| Generated model | Placed triangles before → after | Cached time | Animation |
| --- | ---: | ---: | --- |
| Gear wall | 41,442 → 27,438 | 29.5 ms | Static |
| Crank wheel, used three times | 6,268 → 3,134 each | 8.6 ms | Static |
| Animated wall gear | 11,060 → 10,148 | 12.3 ms | Spin, 24 s, 9 keys |
| Pendulum clock | 9,662 → 4,968 | 11.7 ms | Swing, 2 s, 33 keys |

The first wall call took 34.6 ms including the local worker fetch. Comparing every key and eight sampled
transforms per clip found the same animated poses. Windowless Bevy renders compared each asset at rest
and during its motion. The earlier AI redraw of the gear omitted its Spin clip. That game also rotates
gears through gameplay code.

Replacing the wall and three cranks lowered the 20-placement scene from 89,530 to 66,124 triangles. At
the spawn camera the half-target crank retained 98.4% silhouette overlap with the master. A 24% target
retained 92.6%. Highlights changed on the wall even with the same material definitions. Choose reduction
from the nearest gameplay view. This comparison measured neither frame rate nor total game generation time.

To repeat the browser check with a generated animated pendulum, run
`node packages/web/validate/model-building.mjs --optimize --out /tmp/model-optimization` with Playwright
Chromium installed, or add `--cdp` with a disposable headless Chromium endpoint. Read `optimizer.json`
for the first and cached timings, delivered size, material references and clip metadata. The regular
assistant reports per-model writer time, browser export time, studio capture time, mesh reduction time
when used, and total elapsed time. Model writers can overlap, so adding their elapsed times would
overstate the time a creator waited.

## Observed results

These are hardware-GPU captures from the running editor, using an Apple M4 Pro
through ANGLE Metal. The chair and chest comparisons use the same pinned Bevy
runtime, prompt and camera, but independently generated models. They are single
trials, not a controlled measure of average speed or reliability.

| Trial | Baseline | Candidate | Observation |
|---|---:|---:|---|
| Dining chair | 68.8 s | 82.8 s | Scanned grain follows the legs and rails; the final run uses the UV helper correctly |
| Cartoon chest | 39.6 s | 74.4 s | Added handles, feet and band detail; visible band faceting remains |
| Café props, three writers | — | 226.3 s | Counter, espresso machine and two cups; repairs and visual checks included |

The chair defect led to explicit assignment guidance for the UV helper in both
the shared writer prompt and skill; a fresh build then retained the mapping and
rendered grain along the rail. Timing records and exact prompts are in
[runs.json](model-quality/runs.json). These trials do not include a playable game,
so they cannot establish a complete-game build time or quality.

| | Before | Candidate |
|---|---|---|
| Chair | ![Original chair](model-quality/chair-before.png) | ![Scanned-oak chair](model-quality/chair-after.png) |
| Cartoon chest | ![Original chest](model-quality/chest-before.png) | ![Detailed chest](model-quality/chest-after.png) |

For the café material comparison, geometry and camera are unchanged. Only the
counter's hand-drawn color texture was replaced by the bundled white-oak PBR set
and its tile scale corrected. The counter remains 5,364 triangles; the assembled
props total 15,132. This isolates a visible material improvement from added detail.
These hosted desktop captures use explorer commit `bed5ad0452`; compare within
each pair, not its lighting against the separate chair/chest runtime.

| | Before | After |
|---|---|---|
| Hosted desktop | ![Original café material](model-quality/cafe-before.jpg) | ![Scanned café material](model-quality/cafe-after.jpg) |
| Mobile preview | ![Original mobile café](model-quality/cafe-mobile-before.jpg) | ![Scanned mobile café](model-quality/cafe-mobile-after.jpg) |

The browser-hosted Godot preview rendered the counter, machine and cups using
the exported models and shared images. This checks visible asset loading, not
channel-by-channel material parity. Its lighting differs from desktop.
This is a laptop rendering the mobile client at its displayed Very Low setting,
not a physical-phone performance test or a claim of identical rendering.

Validation passed: `npm run validate` (3,258 tests), the web production build,
and all seven sandbox/export/preview fixtures from `model-building.mjs`. Regressions
exercise the former 8,000-triangle/512-pixel refusal, scene-texture warning behavior,
packed-map export and grain orientation on all three axes. Electron e2e was not run
because workspace instructions prohibit launching Electron; actual browser tests
and screenshots supplement the required validation. Reproduction commands are in
[TESTING.md](TESTING.md#custom-model-generation).

Rebuilding an older saved script now opts into finish maps unless it specifies
`finish:false`; explicit roughness/metalness settings multiply those maps. Existing
exported files are unchanged. More maps and higher authoring bounds increase the
possible scene cost, so an attractive still image is insufficient performance proof.

The next visual acceptance step is a complete playable scene with consistent
lighting, animation, camera and HUD, followed by physical-phone profiling and
additional game briefs. Keep the PR unmerged pending that quality review; this
iteration does not establish arbitrary photorealistic characters or every genre.

## Whole-game follow-up

The [cooking-game review](COOKING-GAME-REVIEW.md) separates the source game's missing
animation, incomplete station, tutorial and serving defects from renderer and
model-generation constraints. The old models remain basic in a working Three.js
port, and the attempted kitchen art pass did not replace them. The revised prompt
requires one observed playable loop before content expansion; its effect still
needs a controlled generation test. PR #118 remains a candidate, not a completed
game-quality result.
