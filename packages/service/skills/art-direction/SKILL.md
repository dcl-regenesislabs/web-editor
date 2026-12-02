---
name: art-direction
description: "Choose and review the visual direction of a game or scene: style, camera composition, asset cohesion, readable silhouettes, materials and actual runtime captures. Use for a new scene, a substantial visual pass, or diagnosing why a technically working scene looks poor. Geometry and material helper APIs live in model-building."
---

# Art direction for browser-built games

Start with what players will see and do. A tabletop puzzle, an overhead kitchen,
a first-person workshop and a stylized platformer need different detail and scale.
Use a supplied reference as the target. Otherwise choose a coherent direction
from the request and state it briefly; do not stall construction for a mood board.

## Define the shot and the object

- Establish the gameplay camera and closest approach. Describe dimensions in metres
  and how a player uses the object. A mug seen in a hand needs a rim, interior,
  handle attachments and a rounded foot; an overhead icon needs a clear silhouette.
- Choose a small coordinated palette, including which surfaces are wood, painted
  metal, bare metal, stone, fabric or ceramic. Saturated stylization can use clean
  colors; realistic props need coherent material scale and finish variation.
- Separate a silhouette, construction details and microdetail. Geometry supplies
  outlines, openings, bevels, joints and deep folds. Maps supply grain, pores,
  fine scratches and roughness. Extra subdivisions do not fix poor proportions.
- Give manufactured edges a small bevel. Inspect the highlight; a bevel that is
  a large fraction of the part's thickness makes machinery look inflated.

## Construct rather than decorate

Build the load-bearing form first, then the visible joints and functional parts.
Chair legs meet the seat frame; a handle meets its socket; a rail has supports.
Model visible undersides and interiors when the player can reach them. Hide
overlapping branch starts inside the parent rather than leaving detached tubes.
For manufactured objects, check shell thickness, rolled lips, openings, panel seams
and connected mounts. A kettle spout has a bore; a mug has an interior; a handle
attaches through a plausible joint. Use these cues before decorative rivets or noise.
Hard parts need small edge highlights, while cushions and molded curves can have
broader radii. A single rounded-box radius across every part produces a toy finish.
Use seeded variation with a physical reason, such as worn exposed edges or tapered
branches. Uniform noise and bolts scattered on every face do not add realism.

For wood, run grain along the member. The shared library's box projection is useful
for masonry but can turn grain across a curved part. Use `tube`/`lathe` mapping or
authored UVs with `keepUVs`. A small object needs a proportionate repeat scale;
one full plank photograph stretched over a chair leg will read incorrectly.

For metal, preserve roughness variation and use bevels that catch reflections.
Bare metal and its rust or paint have different metalness. Wood and ceramic are
dielectrics. Inspect material color under neutral and scene light before changing
the albedo to compensate for a dark reflection or an overbright environment.

Textures up to 1024 px, correct UV density and three coherent PBR maps can carry
substantial surface detail. Raising resolution without fixing scale, seams or
material response adds cost without correcting the defect.

Establish the intended scene lighting before judging these surfaces. A model's studio
environment is not the game's environment. For fixed time, changing time or a dark
model, read [the lighting review](../game-feel/lighting-review.md): it covers the
verified mobile metadata gap, scene-root ownership and the comparison to make before
recoloring a model. Read lighting-environment/SKILL.md for the SDK payloads.

## Inspect the exported result

Compare the actual GLB at the intended camera and a useful close-up. Keep camera,
light and exposure fixed across revisions. Inspect the three-angle build preview
for silhouette, thickness, joints, seams and the backside; inspect `view` in the
scene for lighting, scale, contact and readability. Review the assembled game
after parallel builds because individually attractive models can still clash.

Name a visible defect and change its cause. Retain the prior screenshot and saved
script so the comparison is reversible. Check protected views after the edit.
Separate observations from guesses: a screenshot cannot establish exact camera
coordinates or prove a hidden opening is missing. Check the source or another view
before turning an uncertain critique into a geometry edit. Keep framing and lighting
corrections with the scene coordinator; give model writers only the asset defects.
Stop iterating when the requested target is met, or report the specific gap that
remains. A passing export or a numerical score does not establish visual quality.

The build's geometry/export milliseconds exclude model thinking, saving and scene
startup. Report those separately when evaluating speed. Compare frame time at the
same resolution on desktop and mobile; asset bytes alone do not measure GPU cost.

## Review the assembled game

After the first playable loop and after the final art pass, inspect the actual
gameplay view with the HUD, a close view of the main interactive prop, and an
oblique view that reveals surface scale and object contact. Keep those views and
lighting comparable when checking a revision. The studio contact sheet reviews
an asset; it does not establish how the whole game reads.

| Look for | Correct the observed cause |
| --- | --- |
| An unclear next action or a distracting background | Adjust framing, contrast and the placement of goals; preserve gameplay visibility when adding scenery. |
| Floating props, detached joints or feet intersecting a floor | Check transforms, pivots and physical contact before trying to hide the defect with shading. |
| Wood, paint, stone and bare metal looking alike | Choose appropriate color, normal and finish maps; inspect their response under the game's light. |
| A large floor reading as a repeated photograph | Correct tile scale, then add intentional seams, construction changes or restrained surface variation. |
| Flat silhouettes or noisy close-up detail | Shape the outline and visible joints; use maps for fine detail that does not change the outline. |
| Clipped highlights, unreadable dark surfaces or unstable cutouts | Inspect both runtimes and distinguish an asset defect from a renderer setting before rebuilding. |

Choose the two or three defects that most affect the player's view, fix them and
compare the same views again, before you say the work is finished. The review the
service sends at the end of a game turn only reports: name what is left in your
reply, each with its place on screen, and change nothing then. Do not force every
scene to contain glossy and matte extremes, bloom or weathering. Match the requested style and material construction.
Check active motion separately at multiple points; a still cannot establish it.
Recheck the usable route and interactions after changes to geometry or placement.

The [Texel Atlas visual audit](https://texelatlas.vercel.app/guides/scene-audit.md)
is a useful reference for this inspection method. Its linked rendering recipes
need adaptation: this editor authors assets with Three.js r180 and the game runs
in Decentraland clients. Reference-GPU timings are not this game's device budget.

## Portability

The browser worker authors glTF geometry, materials and animations. It cannot
install Three.js render passes into the game. `onBeforeCompile`, custom ShaderMaterial,
SSR, screen-space water, volumetric fog and a studio HDR environment do not become
portable GLB features. Use supported SDK effects for the game and bake suitable
surface detail into maps. Do not promise hair, cloth, complex character rigs or
photographic likeness from primitive assembly; inspect an appropriate existing
asset or state the missing capability when that is what the brief needs.

Use aligned base-color, normal and metallic/roughness maps through the current
model tools. Do not assume a GLB extension is rendered merely because it exports.
In the desktop runtime reviewed for this work, imported glTF occlusion textures
are discarded and material anisotropy is disabled; verify the current runtime
before recommending either as a fix. Clearcoat, transmission and other physical
extensions need their own cross-runtime checks. Never bake broad lighting into
base color just to make one preview match a different renderer.

Useful references for the art method are Meng To's
[high-poly modeling](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-poly-models),
[texture workflow](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-resolution-textures)
and [Kasumidera walkthrough](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-kasumidera-ultra-realism).
These describe other stacks; use the available editor tools above. The references
do not authorize paid services or external tools.
