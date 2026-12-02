# Model quality: skills, assets and PR scope

The editor needs skills for distinct workflows and references for specialized
techniques. A texture, material preset or model belongs in a searchable library.
Creating a skill for every asset makes discovery noisier without adding a new
capability. The assistant receives the skill catalog, then reads only the relevant
guidance through `read_skill`.

| Workflow | Shipped guidance | What it decides |
| --- | --- | --- |
| Art direction | `art-direction/SKILL.md` | Style, camera composition, visual hierarchy, asset cohesion and screenshot review. |
| Modeling | `model-building/SKILL.md` | Shape, construction, visible detail, moving parts and safe model replacement. |
| Materials | `model-building/materials.md` | Available surfaces, map channels, UV direction, scale and budgets. |
| Lighting | Existing `lighting-environment`, plus `game-feel/lighting-review.md` | Atmosphere and verified runtime differences. |
| Motion and interaction | Existing `animations-tweens` and `game-feel` | Motion connected to the player's actions. |
| HUD | Existing `scene-ui` | Readable controls and layout. |

## Sources supplied by the creator

Meng To's [3D collection](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d)
was reviewed at the linked revision. The useful methods are adapted into the
editor's own guidance, with source links retained; the collection is not installed
wholesale or treated as a set of tools available to the browser assistant.

| Source | Adopted method | Adaptation |
| --- | --- | --- |
| [High-poly models](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-poly-models) | Allocate detail by the camera; shape silhouettes, bevels and joints. | Use the existing browser geometry helpers and scene budgets. |
| [High-resolution textures](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-resolution-textures) | Coherent PBR maps, directional UVs and visible texel density. | Keep the current 1024-pixel export safeguard and verify DCL sampling. |
| [Wood](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-wood-material) and [metal](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-metal-material) | Grain direction, appropriate finish, roughness variation and believable edges. | Use portable texture maps and geometry. Their custom shader recipes do not export to DCL. |
| [Texel Atlas Three.js guide](https://texelatlas.vercel.app/guides/threejs.md) and [scene audit](https://texelatlas.vercel.app/guides/scene-audit.md) | Inspect the assembled view, identify visible defects, change their cause and compare again. | Inspect DCL gameplay and mobile captures. Three.js post-processing does not become a scene feature through GLB export. |

Shader hooks, studio environments, post-processing and unsupported material
extensions cannot be enabled by adding instructions. The reviewed desktop runtime
`bed5ad0` discards imported glTF occlusion textures and disables material anisotropy;
those techniques need separate runtime support evidence. The mobile runtime
`e891546` needed a root `SkyboxTime` component for the tested fixed-time effect.
The lighting reference distinguishes observed rendering from source-only findings.

## Changes included in #118

- Deliver parallel model previews as images to the coordinator, alongside saved
  source paths and actual exported animation names.
- Retry models missing requested clips and report incomplete exports honestly.
- Preserve authored transforms, separate colliders and existing collision masks
  when refining a model. Refuse implicit rescaling of primitives with attachments.
- Treat the six-material budget as advice instead of automatically simplifying an
  accepted export; recommend reuse of model files for repeated props.
- Refine a saved model script with revision-checked writes, preserving construction
  outside the requested change; see [the comparison](MODEL-REFINEMENT.md).
- Make art direction discoverable and separate detailed material guidance from
  the main modeling workflow.

The PR also includes game-plan/completion tracking, avatar-animation discovery,
desktop action captures, actual mobile touch automation, HUD measurements and
preview lifecycle fixes. The [game-generation report](GAME-GENERATION-QUALITY.md)
records the diagnostic trials and remaining limits. Passing model or coverage
tests does not establish polished whole games.

## Reproduce the fixes

Run from the repository root:

```sh
npx vitest run packages/ui/src/ai/scene.test.ts packages/ui/src/scene-budget.test.ts packages/ui/src/features/editor/scene-check-budget.test.ts
npx vitest run packages/service/src/ai/model-builds.test.ts packages/service/src/ai/model-build-previews.test.ts packages/service/src/ai/pi.test.ts packages/service/src/adapters/skills.test.ts
npm run validate
```

The placement/budget regression tests fail seven cases against commit `3955196`
and pass with these fixes. The coordinator tests use a local mock provider and a
checked-in JPEG to inspect actual image delivery through both tool results and
continuations; they make no external model call. Existing
[model comparisons](MODEL-QUALITY.md) remain prop-level evidence. Generator
adoption of the reorganized skills and whole-game visual improvement still need
an end-to-end trial. Keep #118 unmerged for the creator's review.
