# Why the cooking game feels bad

Research and local tests, 1 December 2026. PR #118 remains unmerged.

**This is a failed game-quality result, not proof that DCL cannot make a good cooking game.** The strongest evidence points to missing action feedback, broken onboarding, incomplete assets, weak composition and acceptance checks that rewarded state changes. Three.js makes presentation easier to control, but loading the same models into it does not make them realistic. Spawn offers useful architectural lessons; the linked game itself could not be played through automated guest access.

## What was actually compared

- **DCL:** the user's screenshot, a fresh runtime capture and status, the exported project, and source-level reproductions. The fresh desktop view frames the whole kitchen; the severe crop in the supplied screenshot was not reproduced in that capture. Its cause still needs the exact viewport/runtime combination. No claim that every DCL camera is broken.
- **Three.js:** a working local port with the same GLB bytes, station coordinates and original SDK-free pickup/chop/cook/combine evaluator. Camera, UI, character, transport, movement, order scheduling and feedback are separately implemented. A restored board reuses the other board's model. The diagnostic switches change camera, effects, lighting, board repair and ticket layout independently. This is not an engine-only or equal-prompt comparison.
- **Spawn:** the supplied URL redirected to the creator's den and explicitly refused automated guest access. The access screenshot is preserved. The public FAQ, engine description and published skills were read. Their claims are identified as vendor documentation, not independently measured gameplay or performance.

The current DCL export contains **24 GLB files, all byte-for-byte identical to the original four-recipe archive, with zero animation clips**. It has 21 unique referenced model paths. All stored GLBs together contain 11,234 triangles; that is an asset inventory, not a scene render budget. The interrupted #118 art-generation run repeatedly failed its edit-mode checks and did not replace those assets. The screenshot therefore cannot establish whether the new model-generation guidance improved a generated game. The added blue wall/dock stand-ins are unfinished scene edits, not completed art.

## Concrete failures and ownership

| Finding | Evidence | Why it feels bad | Owner / fix |
| --- | --- | --- | --- |
| The first chopping station has no model | Composite entity 525 has the work-station script but no GLB. Also absent in the original archive. | The guide sends a new player toward an invisible workstation. | Scene assembly: require every tutorial target to be visibly modeled and reachable. |
| Chopping has no continuous motion | `Kitchen.startClient` reacts to `done` with a slicing sound; there is no authored knife/cook animation. The work-station script has no Animator, Tween or particle hookup. | Holding a button looks like waiting. A bar does not communicate cutting. | State-driven knife/cook motion, repeated cut cues, visible raw-to-chopped change. Stop on release, walk-away and reset. |
| “Pop” means floating punctuation | `popStation` calls `floatText('*', ...)`. | The physical object never responds; completion feels detached. | Animate the item or tool, with an appropriate landing/transfer response. |
| Tutorial ignores placed work | `updateArrow` chooses a new tomato when hands are empty unless soup is ready. | Placing a tomato can send the player back to the supply instead of teaching chopping. | Derive guidance from the actual item, station and work state. |
| Wrong delivery can consume the food | Serving callback calls `takeFromStation` before `serve` validates an order. Confirmed by source order; not replayed in the engine this turn. | A rejected action destroys work without a clear, fair rule. | Validate the live order before consumption; preserve rejected dishes. |
| An expired ticket can still score | Executing the original `serve` method with an already-expired order awards 20 points. Expiry is otherwise swept every 500 ms. | The displayed deadline and accepted action can disagree. | Check `until > now` in the authoritative serving transaction. |
| Time starts independently of welcome | Game Flow starts from player count; closing welcome only changes local UI. | A new player can lose orders while reading instructions. | Deliberate tutorial/ready flow, with a clear late-join policy for shared rounds. |
| Composition and UI lack a joint review | Generic 340-unit ticket column, paragraph hints, bilingual flow labels, tiny world text; one camera fit for a 16 × 4 × 12 m area. | The player scans a dashboard while ingredients and actions are small. | Frame actual play bounds, reserve HUD space, use compact readable recipe cues and one active locale. |
| Art lacks a coherent environment | Low-detail food, repeated isolated counters, noisy floor, blank surround; no visual hierarchy around the current task. | It reads as a test scene with props, not a working kitchen. | Rework layout, proportions, construction and lighting from the gameplay view before microdetail. |

The red surrounding ground is the preview world's empty-parcel environment, not evidence of a color-channel defect in the models. The earlier material analysis remains relevant, but adding grain cannot fix the rows above.

## What Three.js changes—and what it does not

Three.js gives the application direct control over projection, render passes, tone mapping, lighting, animation updates and HTML/CSS. Orthographic projection keeps object size constant with depth, which suits a compact cooking board; it still needs a well-designed fit. Shadows and environment lighting must be configured, and have costs. [Orthographic camera](https://threejs.org/docs/pages/OrthographicCamera.html), [shadows](https://threejs.org/manual/pages/shadows.html), [color management](https://threejs.org/manual/pages/color-management.html), [post-processing](https://threejs.org/manual/pages/post-processing.html).

DCL already supports prop animation, tweens and scene-triggered avatar emotes. The local exporter passes AnimationClips to GLTFExporter and preserves animated nodes. The missing chopping effect is not caused by lack of export support. Custom avatar poses have separate rig and runtime requirements; the stock avatar is not equivalent to an unrestricted custom character skeleton. [Model animation](https://github.com/decentraland/docs/blob/main/creator/sdk7/3d-essentials/3d-model-animations.md), [avatar animation](https://github.com/decentraland/docs/blob/main/creator/sdk7/interactivity/avatars/avatar-animations.md).

There is a real camera API distinction in this checkout: the pinned VirtualCamera protobuf contains transition and look-at fields, with no FOV or orthographic field. The camera rig computes a 60° fit and its own comment says an older encoder drops its attempted FOV setting. A prompt cannot add a missing projection API. A fitted perspective camera remains possible; exact projection control needs a supported runtime capability, not a custom engine fork hidden in a scene. [Camera guidance](https://github.com/decentraland/docs/blob/main/creator/sdk7/3d-essentials/camera.md).

| Dimension | DCL scene | Direct Three.js prototype |
| --- | --- | --- |
| Character/control | Platform avatar, locomotion and SDK actions | Custom chef, movement and input code |
| Camera | SDK/runtime contract and scene bounds | Application owns projection and viewport |
| HUD | React-ECS and runtime layout behavior | HTML/CSS and browser hit testing |
| Rendering | GLB/PBR inside the host's renderer | Application chooses lights, environment and effects |
| Multiplayer | Existing scene authority, identity and platform services | New local WebSocket server; no platform identity or durable saves |
| Asset quality | Depends on authored mesh, material and animation | The same dependency; simple geometry remains simple |

The prototype is visually clearer but is **not the requested final realistic game**. It preserves the simple source models to expose that limit. Its small chef is procedural study geometry. It has no production prediction layer or physical-phone certification. An engine migration would add work on networking, persistence, identity, controller behavior and device support; it does not remove design work.

## What we can learn from Spawn

Spawn's FAQ describes a loop of starting with a small playable idea, trying it, and making specific revisions with visual references. That supports a brief and an iteration loop, not a promise that one long prompt guarantees quality. [Spawn FAQ](https://www.spawn.co/about/faq).

Its published camera skill gives concrete runtime controls for orthographic views, aspect ratios, screen reservations, smoothing and collision-aware framing. Its UI skill connects visual styling to the game's world, uses device-aware action labels, and handles modal ownership and mobile layout. Its geometry skill covers physical scale, attachment origins, colliders, LOD and moving parts. These are useful examples of instructions tied to reusable engine capabilities. Their exact APIs and style prescriptions should not be copied into DCL. [Camera skill](https://www.spawn.co/.well-known/agent-skills/cameras/skill.md), [UI skill](https://www.spawn.co/.well-known/agent-skills/game-ui/skill.md), [geometry skill](https://www.spawn.co/.well-known/agent-skills/geometry/skill.md).

Spawn's model skill treats rigging, clip names, bone attachments, sizing and missing-animation behavior as part of integrating an asset. That is the right level of attention for “holding and chopping,” rather than treating a model as a static shape. [Uploaded-model skill](https://www.spawn.co/.well-known/agent-skills/uploaded-models/skill.md).

Spawn 7's public description reports a custom WebGPU engine with global illumination, procedural animation/IK, hand poses, physics and GPU-driven detail selection. Those capabilities, if available in the chosen game version, can materially change the result. Its published benchmark numbers were not reproduced here and should not be compared against this DCL kitchen. Its older device-adaptation notes also offer a sound lesson: reduce expensive rendering features on struggling devices instead of forcing every authored model to be crude. [Spawn 7](https://www.spawn.co/about/spawn-7), [device adaptation](https://www.spawn.co/about/release-5-0-7).

The transferable lesson is **assistant guidance + practical runtime defaults + visual and behavioral tests**. It is not evidence that Spawn uses Three.js as its current renderer, nor that its internal system prompt is known. The published skill set spans versioned APIs; inspect the actual world's version before adopting any technique. The exact requested Spawn game remains unscored. [Access behavior and public agent surface](https://www.spawn.co/llms.txt).

## Which modeling skills help

The linked MengTo collection is useful selectively. Its high-poly guidance prioritizes silhouette and construction, then surface detail at the intended camera distance; dense geometry alone does not repair proportions. Its camera work distinguishes lens changes from camera movement. Its wood scorecard uses controlled layer removal and visual inspection, and acknowledges when a numerical score contradicts the image. [High-poly models](https://github.com/MengTo/Skills/blob/main/agent-skills/3d/3d-high-poly-models/SKILL.md), [camera lenses](https://github.com/MengTo/Skills/blob/main/agent-skills/3d/control-camera-lenses/SKILL.md), [wood scorecard](https://github.com/MengTo/Skills/blob/main/agent-skills/3d/3d-wood-lighting-scorecard/SKILL.md).

Importing the whole collection would not fix this cooking loop. Several skills concern direct-renderer shaders or photographic presentation that cannot simply travel inside a GLB. Keep our browser model helpers and material library, improve the action-specific asset brief, and give workers the same dimensions, palette, pivots and required clips. Inspect the assembled game from its actual camera. Removing every limit is not the answer: retain memory, texture and device safeguards while allocating detail to visible needs.

Browser-only authoring is a reasonable product goal, but it is not the same as generating every asset from primitives. Furniture, architecture and mechanisms suit parametric modeling; believable characters also need anatomy, skinning, articulation and animation. A practical browser workflow can combine generated hard-surface props with compatible, licensed catalog rigs and an in-browser animation/attachment editor. The creator need not run an external DCC application, but the product still needs those asset and integration capabilities. The current kitchen and this prototype do not establish that arbitrary realistic characters or every game genre are solved.

## Prompt changes made

The shared product prompt and existing game-feel skill now require:

1. A short inferred brief: core loop, style, camera, controls, feedback and first success. Basic game design is the assistant's responsibility.
2. An action contract: accepted input, immediate response, visible active work, completed state and interruption/rejection.
3. One complete reviewed loop before adding recipes, levels or decoration, including when reusing an old game.
4. Active-action observation, failed input and retry, tutorial-target checks, and camera/HUD review on the target runtimes.
5. An honest prototype label when the evidence is incomplete.

The model-building guide now connects moving parts and clips to gameplay state, including the autoplay/resting-pose hazard. A cooking-specific worked request provides concrete acceptance criteria. README documentation is updated. These began as **prompt requirements**. Subsequent runner and asset-handoff checks are described in the generation review; they track minimum review coverage, not art quality or fun. Their effect on generated output remains subject to fresh controlled generation trials.

A better first request is included in `game-feel/cooking-review.md`: one readable soup loop with visible cutting, simmering and serving, then expand the menu. It intentionally does not ask the user to specify every button, material or animation themselves.

## Verification and limits

- `check.mjs`: soup handoff and partial chopping; all four recipe paths; duplicate, wrong and expired serving; burning; reset; station routes. All passed. All 196 station-pair routes also completed in simulation.
- `play.py`: actual desktop pickup and placement; second client at 844 × 390 with trusted native touch; sustained chop, cook, pickup, serve; both clients received 30 points; repeated empty delivery did not add points; shared reset cleared work. Chopping and cooking captures are saved.
- The phone-size run is a Mac browser view, **not a physical phone and not Godot**. Portrait composition, high network latency and long sessions remain unverified. Phone legibility still needs work.
- Hardware renderer: ANGLE Metal, Apple M4 Pro. In the two-client sample, median frame intervals were about 16.7 ms and p95 about 17–18 ms. These are local display/frame observations, not GPU time or a comparative engine benchmark; multiple runtimes were running.
- Repository validation: all six required checks passed, including 337 test files and 3,258 tests. The first sandboxed run failed 17 loopback-server tests with EPERM; rerunning with loopback permission passed. No Electron e2e was run. The separate Python skill validator lacked PyYAML; repository validation covered packaged skill loading.
- No fresh AI-generated DCL game has passed the revised brief. No blind user study has established that this prototype is fun. Spawn's specific game remains inaccessible to automated guests.

## What should happen before #118 is considered ready

Improve the editor's generation process and reusable kit for these failure classes. The kitchen is a
regression benchmark, not a game to repair by hand and present as proof of generation quality. Evaluate
fresh games across genres; [GAME-GENERATION-QUALITY.md](GAME-GENERATION-QUALITY.md) defines the product
changes and acceptance process. Do not expand this sample as a substitute for those trials.

Run the same bounded request against the old and revised prompts with the same starting project, model, tool budget and runtime versions; repeat to expose sampling variance. Compare time to the first accepted loop, missing assets, action feedback, fresh-player completion, visual quality and actual device performance. Keep the candidate's failures visible. A hand-built comparison is not evidence that the generation prompt now works.

There is no evidence here for a mandatory ten-minute scene-build floor. A narrow successful loop is a more useful speed target than generating more assets quickly. Keep #118 unmerged until the generated game meets the intended quality, rather than merging on compilation or material screenshots alone.
