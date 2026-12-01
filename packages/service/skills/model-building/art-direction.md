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

## Inspect the exported result

Compare the actual GLB at the intended camera and a useful close-up. Keep camera,
light and exposure fixed across revisions. Inspect the three-angle build preview
for silhouette, thickness, joints, seams and the backside; inspect `view` in the
scene for lighting, scale, contact and readability. Review the assembled game
after parallel builds because individually attractive models can still clash.

Name a visible defect and change its cause. Retain the prior screenshot and saved
script so the comparison is reversible. Check protected views after the edit.
Stop iterating when the requested target is met, or report the specific gap that
remains. A passing export or a numerical score does not establish visual quality.

The build's geometry/export milliseconds exclude model thinking, saving and scene
startup. Report those separately when evaluating speed. Compare frame time at the
same resolution on desktop and mobile; asset bytes alone do not measure GPU cost.

## Portability

The browser worker authors glTF geometry, materials and animations. It cannot
install Three.js render passes into the game. `onBeforeCompile`, custom ShaderMaterial,
SSR, screen-space water, volumetric fog and a studio HDR environment do not become
portable GLB features. Use supported SDK effects for the game and bake suitable
surface detail into maps. Do not promise hair, cloth, complex character rigs or
photographic likeness from primitive assembly; inspect an appropriate existing
asset or state the missing capability when that is what the brief needs.

Useful references for the art method are Meng To's
[high-poly modeling](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-poly-models),
[texture workflow](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-high-resolution-textures)
and [Kasumidera walkthrough](https://github.com/MengTo/Skills/tree/a207db3baf42c07aa13323ee6830da1081da4a24/agent-skills/3d/3d-kasumidera-ultra-realism).
These describe other stacks; use the available editor tools above. The references
do not authorize paid services or external tools.
