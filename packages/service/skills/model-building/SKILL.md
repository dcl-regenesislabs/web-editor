---
name: model-building
description: Build and refine custom 3D models with the editor's buildModel tool, reusable geometry helpers, scanned materials and automatic preview images.
---

# Build models in the editor

Use `scene_request` with `type: "buildModel"`. The code receives `THREE`, `addons`,
`root` and `clips`; it runs in the browser without imports, network or Blender.
Create meshes and add them to `root`. A returned geometry is not a visible mesh.

Choose the finish from the brief and gameplay camera. Aim for polished game art: human-scale proportions, shaped silhouettes,
construction details and restrained surface variation. Match an attached reference
and the scene's style; an explicit cartoon or low-poly request takes precedence.
Catalog assets are also judged on silhouette and style, not just their triangle count.
Do not replace a recognizable shape with a textured box or a tree with stacked cones.

## Set the art direction

Read [art-direction.md](art-direction.md) before a new game or a substantial art pass.
Use the creator's style, intended camera and platform to choose proportions, palette,
surface finish and which details need geometry. Realism and stylization both need
finished silhouettes, coherent construction and lighting. Do not force a toy style,
a photorealistic scan, or a uniform polygon allocation onto every game.

For parallel `build_models`, include the closest viewing distance, real dimensions,
visible joints and openings, and the exact material palette in each brief. Workers
receive the helper API but cannot read this guide or see the surrounding game.
The coordinator must review the assembled scene and correct mismatched pieces.

## Build with reusable geometry

The helpers are ordinary Three.js geometry and groups; combine and transform them.
All dimensions are metres. Their defaults fit the usual 8,000-triangle model budget,
but combining many helpers still costs their total triangles.

| Helper | Returns | Use |
|---|---|---|
| `addons.tree({height:5,width:3.4,seed:1})` | Group | Broadleaf tree with roots, tapered curved branches and leaves attached along twigs. Defaults to 9 branches and 1,200 leaves. Height and maximum crown width are fitted to the requested dimensions; base is y=0. Optional `branches` (3–16), `leaves`, `trunkMaterial` and `leafMaterial`. Leave `leaves` unset to fit foliage automatically within the triangle budget for the chosen branch count. |
| `addons.rock({size:[1.4,0.9,1.1],seed:1,detail:3,roughness:0.18})` | BufferGeometry | Irregular coherent rock, grounded at y=0. `size` is its exact bounding size. Geometry roughness 0–0.45; detail 1–5. |
| `addons.tube({points:[[0,0,0],[0.1,1,0],[0.4,2,0]],radii:[0.15,0.1,0.02],segments:16,sides:10,capped:true,metresPerTile:1})` | BufferGeometry | Curved, tapering branch, handle, pipe, horn or support. One positive radius per point, distinct neighboring points. Grain follows its length. |
| `addons.lathe([[0,0],[0.3,0],[0.34,0.04],[0.28,0.1],[0.2,0.5],[0.18,0.55]],32)` | BufferGeometry | Revolve a radius/height profile: pottery, lamps, pedestals, bottles and turned furniture. Include interior profile points for an open vessel. |
| `addons.foliage({size:[1.2,0.8,1.2],leaves:90,leafLength:0.22,seed:1})` | BufferGeometry | Curved leaf cluster centered on its origin. Use with `addons.leafMaterial()`. Size describes the distribution; leaf tips extend beyond it. Optional `path:[[x,y,z],...]` attaches leaves along a twig; use the same points for a tube. |
| `addons.leafMaterial('#607b38')` | MeshStandardMaterial | Leaf color gradient and veins, roughness, two-sided leaves; one cached texture per color. |
| `addons.random(7)` | Function | Seeded random values in [0,1). Use a fixed seed so an edit changes only what you intended. |
| `addons.grainUVs(geometry,'y',1)` | BufferGeometry | Returns a NEW geometry; assign the result. Box-project a straight member with grain along local x/y/z and a tile size in metres. V follows the member; preserve this mapping through export. Apply before mesh rotation. Custom textures need RepeatWrapping. |

For a tree or rock, start with its defaults and change only size and seed unless the
request needs a different shape. Explicit leaf counts must be at least 6 × branches;
the maximum depends on branch count (1,281 at 9 branches, 840 at 16).
For a different species, assemble tubes and foliage with its characteristic branching pattern;
the broadleaf helper is not a pine, palm or cactus. For props, use lathed profiles,
curved supports, RoundedBoxGeometry and boolean openings instead of inventing those
algorithms. Name only animated or externally referenced parts so static parts merge.

For repeated rails, planks and trim, start with
`new addons.RoundedBoxGeometry(width,height,depth,1,radius)` (108 triangles).
Two corner segments cost 300 triangles per box and three cost 588; reserve those
for a visible rounded silhouette such as a cushion. Leave room for later details
and spend more on close-up silhouettes when the scene can afford it.

### Tree and rock

```js
root.add(addons.tree({ height: 5, width: 3.4, seed: 7 }));
```

```js
root.add(new THREE.Mesh(
  addons.rock({ size: [1.8, 1.1, 1.4], seed: 12 }),
  addons.material('rock')
));
```

### A turned ceramic planter with a rim and interior

```js
const profile = [
  [0,0], [0.23,0], [0.25,0.025], [0.27,0.08],
  [0.36,0.49], [0.38,0.51], [0.38,0.55], [0.36,0.57],
  [0.32,0.57], [0.30,0.53], [0.22,0.09], [0,0.09]
];
const clay = new THREE.MeshStandardMaterial({ color:'#ad694b', roughness:0.72, metalness:0 });
root.add(new THREE.Mesh(addons.lathe(profile), clay));
```

## Materials and detail

Use `addons.material(name)` for the shared scanned surfaces. White tint preserves
the photograph; a dark tint multiplies it and can hide detail. Their normal map
adds relief; it does not change the silhouette. Put geometry into the visible
outline, openings, rims and joints, and surface detail into textures.

Use `white-oak` for pale furniture wood; it includes matched scanned color, normal
and finish maps. Its tile is 0.5 metres wide; use `grainUVs(geometry,axis,0.5)`
for this scan. Prefer this over painting approximate grain. Tint cannot lighten
a dark photograph or turn reddish wood into pale oak. If the
library lacks the requested finish, make a small dedicated canvas texture with
subtle grain in that finish, or choose an appropriate existing asset. Do not spend
a rebuild trying a paler tint on the same unsuitable scan.

Surface names: `stone-blocks`, `red-brick`, `old-brick`, `cobblestone`, `rock`,
`mossy-rock`, `planks`, `wood`, `white-oak`, `bark`, `roof-tiles`, `concrete`, `marble`,
`floor-tiles`, `metal`, `rusty-metal`, `metal-plate`, `grass`, `sand`, `gravel`,
`snow`, `ice`. Optional settings are `{color,roughness,metalness,relief,finish}`.
By default, color, normal and a packed roughness/metalness map preserve the scanned
surface. Roughness and metalness settings multiply their maps; omit them to keep
the original finish. `finish:false` uses the old scalar averages and one less image.
`relief:false` removes the normal map. Use both only where distance hides the difference.
For new custom surfaces, color maps use SRGBColorSpace; normal, roughness and
metalness maps use NoColorSpace. A shared packed map puts roughness in green and
metalness in blue, assigned to both slots. Keep their UVs and tiling in register.

Library materials use box-projected UVs unless the geometry opts out. `tube` and
`lathe` already preserve their directional UVs. For your own unwrapped geometry,
call `addons.keepUVs(geometry)` before adding it; preserve only meaningful UVs.
This keeps wood grain following the part instead of switching direction across faces.
`tube` and `lathe` map V (texture y) along their length and U around the circumference.
Draw custom grain vertically. Horizontal lines wrap around a leg like rings.
For straight boards, `grainUVs(geometry,'x',1)` follows their local x direction;
rotate the finished mesh into position. End faces keep a noncollapsed projection;
use a separate end-grain map when the close-up needs growth rings on a cut end.

Use a small palette of compatible materials and believable relative thicknesses.
Variation should follow the object: thicker roots, thinner branch tips, wear at
exposed edges. Random bumps and uniform scratches are not a substitute for its shape.
The leaf helper supplies actual shaped leaves; do not cover them with the grass material.
Use the same GLB for repeated identical objects; changing seeds is for deliberate variants.

Scene recommendations are `10,000 × parcels` triangles, `10 × log2(parcels + 1)`
textures and `20 × log2(parcels + 1)` materials. These are warnings, not authoring
blocks. A shared scanned surface uses three images once across the scene (two with
`finish:false`, one with both finish and relief false). Reuse surfaces and GLBs.
Each material variant still costs a material; matching names alone does not make
separately authored textures shared.

The usual per-model allocation is 8,000 triangles, six materials and four custom
textures. Allocate more to a close-up hero when needed, and less to distant props.
Keep the whole scene responsive on its target devices, including repeated objects,
shadow passes and transparency. Do not remove visible joinery to hit an arbitrary
per-prop number. Warn and measure before expanding the scene further.

Browser authoring safeguards still reject models above 100,000 triangles, 16 materials,
16 custom textures or 20 MB GLB. Texture sides must be powers of two up to 1024 px;
scaling beyond this is not portable through Decentraland's asset conversion.
A larger source does not justify tiny invisible details. Deployment file-size and
file-count limits remain separate from these authoring safeguards.

## Inspect and finish

The build returns a three-angle studio contact sheet of the exported GLB, plus
triangles, materials, textures, file KB and `modelBuildMs` (geometry/export time,
excluding saving, preview and AI thinking). Read those images before another edit. Check silhouette, relative
thickness, texture direction, visible seams, disconnected parts and excessive gaps.
Fix a visible defect by rebuilding `into` the existing entity. Keep the seed fixed.
Skip another build if no correction is needed; do not regenerate just to inspect it.
For a saved model, read and edit its `models/src/<name>.js` with the file tools,
then call `buildModel` with `script:"models/src/<name>.js"` and `into` instead of
resending the whole script as `code`. Use exactly one of `script` and `code`.
The saved script runs through the same sandbox, budget checks and previews.

Use `view` on the placed model for actual scene scale and lighting. The studio has its own reflection environment; it is not evidence of how Bevy lights it. If the preview fails, the model was
still saved: use `view` instead of creating another copy. State any unverified view.

For a whole scene, inspect each distinct asset, then reuse it. Do not spend a full
modeling pass on every repeated chair, tree or rock. A feature too small to see
from the intended camera is a poor use of both triangles and generation time.
