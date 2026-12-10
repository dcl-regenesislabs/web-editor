---
name: art-direction
description: "Choose and review the visual direction of a game or scene: style, camera composition, asset cohesion, readable silhouettes, materials and actual runtime captures. Use for a new scene, a substantial visual pass, or diagnosing why a technically working scene looks poor. Geometry and material helper APIs live in model-building."
---

# Art direction for browser-built games

Start with what players will see and do. A tabletop puzzle, an overhead kitchen,
a first-person workshop and a stylized platformer need different detail and scale.
Use a supplied reference as the target. Otherwise choose a coherent direction
from the request and state it briefly; do not stall construction for a mood board.

## Compose the place

Choose a player viewpoint and what draws the eye from there. Put things used
together within reach or sight of each other. On a racing line the relationships
are the braking marker, the bend and the exit. On a quiet walk they might be the
lanterns at a stairway, the half-hidden entrance below and a roofline visible
from both paths. Give players room to move at the speed the game allows.

Give the place a recognizable shape from spawn. Work from the large silhouette
to the playable surfaces and then to small detail. Repeat construction details
where they reveal how the place fits together. Give a destination or important
choice a distinct silhouette, movement or contrast at the distance it is seen.

For a natural landscape, compose the playable ground, nearby cover and distant skyline from the same view.
Give a path a surface and edges that belong to the setting. Break repeated tree silhouettes with clustered
growth, gaps and changes of height. At the moment of action, check how much of the target the tool,
flash or foreground furniture covers. A large effect near the camera can fill the screen for a single frame.

For an interior, look from the entrance toward the first interaction. A roof cut away for an overhead
camera can reveal an unrelated skyline at eye level. Frame what players see through windows and above
the walls with surroundings that belong to the room. Keep important controls clear of foreground trim.

Let a player's actions leave traces the next visitor can read when shared state
is part of play. A raised bridge exposes the channel, its warning lamp switches
on and boats can pass. Brief the bridge, banks and boats from that same view
and implement the crossing state while the kit builds. Use existing meshes for
repeats so art time goes to the change players will notice.

## Define the shot and the object

- Establish the gameplay camera and closest approach. Describe dimensions in metres
  and how a player uses the object. A mug seen in a hand needs a rim, interior,
  handle attachments and a rounded foot; an overhead icon needs a clear silhouette.
- Choose a palette and shared accents for the setting. Give each prop the construction and finish its
  job calls for. In an overhead kitchen, a maple chopping board has a broad, pale working face, an enamel
  pot shows a deep opening between two handles, and a serving hatch frames stacked porcelain plates.
  Repeated edge treatments tie the profiles together while each remains recognizable by shape alone.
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

For an organic character, compare the volume of its rib cage and pelvis, the taper and bend of limbs,
and how clothing spans moving joints. Inspect the labelled poses under the studio angles when available.
On a walk or run, look for a planted foot, weight shifting over it, and motion through the shoulders.
Ask for a specific silhouette or pose correction if the actor still reads like a mannequin at encounter distance.

For wood, run grain along the member. The shared library's box projection is useful
for masonry but can turn grain across a curved part. Use `tube`/`lathe` mapping or
authored UVs with `keepUVs`. A small object needs a proportionate repeat scale;
one full plank photograph stretched over a chair leg will read incorrectly.

For metal, preserve roughness variation and use bevels that catch reflections.
Bare metal and its rust or paint have different metalness. Wood and ceramic are
dielectrics. Judge material color under neutral light (the build preview) and scene
light before changing the albedo to compensate for a dark reflection or an overbright
environment.

Textures up to 1024 px, correct UV density and three coherent PBR maps can carry
substantial surface detail. Raising resolution without fixing scale, seams or
material response adds cost without correcting the defect.

Establish the intended scene lighting before judging these surfaces. A model's studio
environment is not the game's environment. For fixed time, changing time or a dark
model, read [the lighting review](../game-feel/lighting-review.md): it covers the
verified mobile metadata gap, scene-root ownership and the comparison to make before
recoloring a model. Read lighting-environment/SKILL.md for the SDK payloads.

## Inspect the exported result

Read the three-angle build preview that comes back with each model for silhouette,
thickness, joints, seams and the backside. Lighting, scale, contact and readability
in the scene are not in it: for a game they show in the turn's two pictures, where
individually attractive models can still clash; for a place or a static scene, in
one `view` after the models have landed.

Name a visible defect and change its cause. Keep the saved script so the change is
reversible. Separate observations from guesses: a screenshot cannot establish exact
camera coordinates or prove a hidden opening is missing. Read the source before
turning an uncertain critique into a geometry edit. Keep framing and lighting
corrections with the scene coordinator; give model writers only the asset defects.
Correct in one batch, then report the specific gap that remains. A passing export
or a numerical score does not establish visual quality.

The build's geometry/export milliseconds exclude model thinking, saving and scene
startup. Report those separately when evaluating speed. Compare frame time at the
same resolution on desktop and mobile; asset bytes alone do not measure GPU cost.

## Review the assembled game

A game turn takes two pictures of the running game, once, when everything is
built (the system prompt's VALIDATE, DON'T PLAY): the gameplay view with its HUD
on desktop and on the phone. They are the review of the assembled game. The
studio contact sheet reviews an asset; it does not establish how the whole game
reads.

| Look for | Correct the observed cause |
| --- | --- |
| Good individual props read as evenly spaced samples | Find the starting action and destination in the gameplay picture. Move the related roots into a usable group, expose their working faces and preserve the approach lanes. |
| An unclear next action or a distracting background | Adjust framing, contrast and the placement of goals; preserve gameplay visibility when adding scenery. |
| Floating props, detached joints or feet intersecting a floor | Check transforms, pivots and physical contact before trying to hide the defect with shading. |
| Wood, paint, stone and bare metal looking alike | Choose appropriate color, normal and finish maps for the game's light, not the studio's. |
| A large floor reading as a repeated photograph | Correct tile scale, then add intentional seams, construction changes or restrained surface variation. |
| The floor pattern stands out more than the work surfaces | Bring the floor colors closer together or confine the pattern to its border. Enlarge the opening, board or other working part visible from above within the station's collider footprint. |
| Flat silhouettes or noisy close-up detail | Shape the outline and visible joints; use maps for fine detail that does not change the outline. |
| Clipped highlights, unreadable dark surfaces or unstable cutouts | Compare the two pictures and distinguish an asset defect from a renderer setting before rebuilding. |

Choose the two or three defects that most affect the player's view and fix them
in the turn's one batch of fixes. The pictures are not taken again: name what is
left in your reply, each with its place on screen. Do not force every
scene to contain glossy and matte extremes, bloom or weathering. Match the requested style and material construction.
A still cannot establish motion: say that it was not seen.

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
