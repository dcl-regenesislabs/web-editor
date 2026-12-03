# Texel Atlas and the editor's game-generation pipeline

Reviewed 2026-12-02 against the supplied
[Three.js playbook](https://texelatlas.vercel.app/guides/threejs.md) and its
[visual audit](https://texelatlas.vercel.app/guides/scene-audit.md).

Useful as a visual-development reference. Adapting it into the editor's existing
art-direction and review guidance is more appropriate than installing its whole
renderer recipe. It does not supply game design, character rigs, action animation,
input handling or a working game loop.

## Where it fits

| Recommendation | Fit in this editor |
| --- | --- |
| Inspect the assembled scene, diagnose visible defects, fix a few and compare again | Adopt in the game workflow. Use the gameplay camera and HUD as well as close and oblique inspection views. |
| Differentiate materials, align surface maps, improve silhouettes and reduce obvious repetition | Apply in the browser model tools. Current helpers already provide scanned color, normal and packed roughness/metalness maps, custom canvases, bevels and authored UVs. |
| IBL, tone mapping, shadow filters, GTAO, reflections, bloom and TSL effects | These configure a Three.js renderer. Our worker exports GLB assets; the game is rendered by the DCL clients. Use supported scene APIs or separately verify runtime capabilities. |
| Clearcoat, sheen, transmission, anisotropy and other physical-material features | An exporter supporting an extension does not prove either target client renders it. Keep a capability fixture for each feature before enabling it in generation guidance. |
| Specific GPU timings and universal roughness/bloom thresholds | Treat as reference-scene choices. Measure the generated game on its target devices and choose materials for the requested style. |

The editor currently uses Three.js **0.180.0**, and its model-script contract uses
MeshStandardMaterial. Its studio preview already has a prefiltered environment
and ACES tone mapping. Changing that preview to look richer would not improve
the shipped game's renderer. The exporter transports asset data, including
supported material extensions, rather than the post-processing chain.
[Three.js GLTFExporter documentation](https://threejs.org/docs/pages/GLTFExporter.html).

## Technical claims checked

The guide labels itself verified against r187, but two statements contradict that
release's source:

- It says EffectComposer defaults to an unsigned-byte target. The r187 constructor
  creates a HalfFloatType target when none is supplied.
  [EffectComposer source](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/postprocessing/EffectComposer.js).
- It says PCFSoftShadowMap was removed. The r187 constants still export it, marked
  deprecated since r186. This does not establish unchanged rendering behavior.
  [Constants source](https://github.com/mrdoob/three.js/blob/r187/src/constants.js).

The overall inspection method remains useful. Recipes still need version checks
and actual renders; the word “verified” is not sufficient evidence.

## A real runtime boundary

Code inspection of the stock desktop runtime used in the current trials, commit
`bed5ad04527bcbbcc85a03e5b7439a9acf5f7fc2`, found its scene GLB material conversion
sets `anisotropy_strength = 0` and `occlusion_texture = None`. The relevant code
is `crates/scene_runner/src/update_world/gltf_container.rs`; the runtime's
`docs/guidelines/decisions.md` documents the occlusion choice as compatibility
with existing content. This concerns imported glTF occlusion maps, not a claim
that every form of ambient occlusion or shadowing is absent.

Those two effects from the guide therefore cannot be promised by writing better
model scripts in this build. This is source evidence of a capability boundary,
not a measured attribution of every defect in the cooking screenshot. Mobile
material behavior needs separate verification. No renderer patch is part of
this change.

## Applied changes and remaining work

The editor's model-building art-direction reference now includes an assembled-game
visual review, tied to observed defects and the actual target runtime. Game-feel
links that review into the art pass. README describes it as guidance, without
claiming the coordinator guarantees a polished result. Reading this material and
using the existing authoring tools requires no new paid service or API subscription.

Fresh trials have not established a polished result. The latest cooking run completed
normally with functional progress, but its gameplay images still fail on composition,
action readability and surface repetition. Track visual quality separately from
gameplay reliability; see [the generation review](GAME-GENERATION-QUALITY.md).

Inspection also found a missing feedback path: parallel model builds produced studio
images, but their completion summaries discarded those images. The coordinator now
receives labelled previews through its next tool response or continuation, without
requiring another writer call for every asset. Regression tests check actual model
context, including image limits. This makes the guide's inspection method usable on
parallel outputs; it does not guarantee that the assistant makes a good visual judgment.
New material capabilities still need a small cross-runtime fixture before adoption.

## Same-asset runtime check

A free CC0 Poly Haven apple, with unchanged geometry and image bytes packed into
one GLB, now renders in Three.js r180 and both stock DCL runtimes. It has 7,012
triangles, one material and three 1K images. Close-up captures retain the detailed
shape and texture in DCL; those clients do not inherently require primitive-looking
models. At the gameplay-distance camera the same asset becomes a tiny dot in all
three views. This separates asset capability from camera readability; it is not
evidence that any generated game is polished.

The comparison uses the same requested camera target, pitch and distance. Viewport
aspect, environment light, exposure and native UI differ, so it is not an isolated
renderer benchmark. Lighting has a verified effect: on the same mobile fixture,
adding `SkyboxTime` at noon to the scene root changed a dark view to daylight,
without changing the model or camera. A noon request in scene metadata alone did
not produce that result. The editor guidance now routes this check through the
existing lighting skill before recoloring or rebuilding assets.

The follow-up source trace narrows this to the pinned mobile runtime. The editor's
`buildPreviewEntity` retains `scene.json` as entity metadata, and its mobile relay
rewrites realm URLs without changing numeric time values. Mobile `SceneEntityMetadata`
stores unknown keys in `extra`, but no consumer for fixed-time metadata was found.
Its root-component handler reads `SkyboxTime`; its sky clock uses that override or
the client's test/configured/global time. Deleting the component therefore cannot
be assumed to restore the scene's metadata time on mobile. This deletion finding
comes from source inspection, not a new runtime experiment.

The [generation lighting review](../packages/service/skills/game-feel/lighting-review.md)
now makes that distinction available before the first build, including ownership
for changing-time games. The [reusable comparison fixture](../packages/web/validate/fixtures/lighting-portability/README.md)
contains the previously tested script and repeatable comparison steps. The compiler
and relay deliberately remain unchanged: an implicit override would change scene
semantics and could compete with authored gameplay. Source hashes are preserved in
`harness/.state/game-generation/lighting-portability/source-trace.json` in the parent
workspace. Generator uptake of this guidance is not yet measured.

The native footer's “Very Low” label is also unreliable in local preview: that
mode skips dynamic-graphics-manager initialization, while the footer reads its
default profile. It does not establish the applied resolution, particle or light
settings. This was checked in the exact pinned source, without patching the engine.
Captures, asset hashes, source references and an interactive comparison are under
`harness/.state/game-generation/asset-sourcing-research/` in the parent workspace.

Downloaded guide snapshots and source metadata are preserved under
`harness/.state/game-generation/texelatlas-review/` in the parent workspace.
