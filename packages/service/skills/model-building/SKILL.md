---
name: model-building
description: Build and refine custom 3D models with the editor's buildModel tool, reusable geometry helpers, scanned materials and automatic preview images.
---

# Build models in the editor

For an explicit AAA or high-detail request, use `build_models` even for one model and set
`detail: "high"` on each requested focal model. Keep background props at standard detail.
Use power-of-two textures up to 1024 px per side in both modes. Check lettering and thin
edges in the exported studio views and at the closest intended gameplay distance.

For a direct build use `scene_request` with `type: "buildModel"`. Keep `detail: "high"`
on direct rebuilds of high-detail assets. The code receives `THREE`, `addons`,
`root` and `clips`; it runs in the browser without imports, network or Blender.
Create meshes and add them to `root`. A returned geometry is not a visible mesh.

Match the brief, reference and gameplay camera. Check proportions, silhouette,
construction and finish on custom and catalog assets. Honor explicit style requests.

Shape the outline first. In `loft(parent, material, sections, sides, profile)`,
use profile 2 for oval or 3–5 for broad faces with rolled edges. Vary the centerline,
width and thickness together. For repeats, `smallParts().loft` halves the default
sides and steps. For freeform skins use `patch(parent, material, (u,v) => [x,y,z], columns, rows)`.
The default 32 by 16 grid shows both faces. Pass `'front'` last for one face.
Both meshes provide `body.surface(u,v,offset)` on the rendered triangles.
Use 0–1 on each axis (around and along a loft). Offset in metres. Parent trim to
the body. Match height, color and edge detail at joins. Allow for backing bevels
under labels. Check head-on and in motion at the closest gameplay distance.

## Set the art direction

Read [art-direction/SKILL.md](../art-direction/SKILL.md) before a new game or a substantial art pass.
Use the creator's style, intended camera and platform to choose proportions, palette,
surface finish and which details need geometry. Realism and stylization both need
finished silhouettes, coherent construction and lighting. Do not force a toy style,
a photorealistic scan, or a uniform polygon allocation onto every game.

For parallel `build_models`, give each worker the dimensions, player viewing angle and distance,
distinctive outline, visible construction and shared finishes. A worker receives the brief, shared game design
and geometry helpers. Select a design image from the current message with `referenceImage` when the creator
wants its features. For a same-turn correction of a saved script, `usePreview:true` shows its latest export.
Describe where the piece sits and what it touches in the assembled scene. Omit `triangles` unless
the creator requests a delivery target. Scene and model triangle counts are advisory. Use the writer brief to describe
the visible construction, viewing distance and movement. Preserve the delivery target on refinements.

For an accepted model over its delivery target, `build_models` runs the browser mesh optimizer and keeps the
original GLB and script. To reduce an existing generated placement, call `scene_request` with
`{type:"optimizeModel", into:"entity id", source:"models/<original-build>.glb", triangles:3000}`.
Use its actual triangle count to update the scene budget. Fine outlines, seams and collider meshes can keep
the result above target. Inspect the studio views and compare the closest gameplay view before reusing the
derived GLB elsewhere. To restore the master, patch that entity's `GltfContainer.src` to `sourceModel`.
The mesh pass preserves rigid node animation. Skinning and morph targets require a different workflow.

When a kit needs a common look, examine a focal asset's automatic studio preview at the angle closest to
the gameplay camera. If its proportions and finishes fit, use its name or entity ID as the batch's
`styleFrom` for related props. Each writer sees that export, including when the creator supplied only text.
For example, dock hardware might share the crane's painted steel and thick brackets while the winch,
bollards and beacon each keep a distinct silhouette. In an overhead kitchen, give each station a different top profile: a recessed basin
and arched tap, a handled pot on a hob, or a cutting board with a knife.
Choose the scene lighting before changing a model's colors to compensate for it.
Read lighting-environment/SKILL.md when setting the atmosphere. For a fixed time on mobile,
also set `SkyboxTime` on `engine.RootEntity`; scene metadata alone did not apply it in the tested runtime.

For a functional prop, include its action contract in the model brief: moving parts,
pivot locations, resting pose, required clips and the states that start and stop them.
State the model-local approach direction and rotation axis for clues, dials and doors. From that side,
check the resting symbol and its contrast against the surrounding surface in the exported preview.
If a hint refers to a colored marker, give it a distinctive shape too and check that both are visible.
When using build_models, include requiredClips with those exact names so a static
export triggers a repair instead of being accepted as the animated asset.
For a moving tool, read where the gameplay code places its target. Give the writer the target's
position and extent in model-local metres. At the working keyframe, apply the pivot, rotation and scale
to the tool edge and check it intersects the target. A cleaver can rest on the rim of a board and
chop over an ingredient at its center. Keep food variants consistent in scale and origin.
The worker creates the asset; the coordinator connects it to the game's existing
state. A successful GLB export does not complete that wiring.

Use named pivot groups and `THREE.AnimationClip` entries in `clips` for baked prop
motion; `addons.swing`, `addons.bob` and `addons.spin` provide looping tracks. The
first clip autoplays without an Animator override. Set `autoplay: false` for
actions. New models start with stopped Animator states. Update the matching
clip or use `Animator.createOrReplace`. Start, interrupt and stop work from the
station state, including reset and loss of the worker. Wire the clip names the build
returned, not the ones the brief asked for. Read animations-tweens for scene-side control;
for player poses use [avatar motion](../game-feel/avatar-motion.md) with avatar:true.

## Keep gameplay stable while changing art

For runtime spawns reuse a GLB or prefab, or use SDK primitives for variable shapes.
Keep pivot, grip and scale consistent. Read `addons.sceneDesign` here and `sceneDesign`
in scripts. For a fixed contact use `fixedHands[clipName].left` or `.right` when present.
Its `at` is the handle center (`grip`) or joint (`wrist`) in SDK metres (+X right).
Only raw poses use +X left. Never mount a prop at a free hand's `toward` point.

For an interactive prop, keep scripts, triggers and physical collision on a stable root and appropriate
collision children. Use a separate empty visual child as the `into` target. Prefer unit-scale roots and
put dimensions on the primitive visual/collider children. The model uses local metres, base y=0 and a
centred x/z origin; make the target's origin and orientation match the brief. If an existing parent is
scaled, the visual child's compensating scale is authored data and must remain in place.

Set `collisions:"none"` in buildModel/placeModel or each build_models entry when the existing gameplay
colliders already own contact. This disables both visible and invisible model meshes as colliders.
`collisions:"model"` deliberately uses the model's meshes. Omitting it preserves an existing GLB's masks;
a new model collides by default. Decorative details must not introduce new obstacles into the player's route.
Remove only the temporary visual after the model is placed; retain the proxy collider and gameplay root.
Animate a dedicated visual group for recoil or feedback, rather than scaling every child including hitboxes.

An empty target or placed GLB keeps its Transform. Replacing a primitive leaf still removes its renderer,
material and collider and normalizes its scale; use that shortcut for isolated decoration, not an
interactive object. Implicitly rescaling a primitive with children is refused. An art swap keeps the
contact, the attachment positions and the moving parts its gameplay root owns: compare the new model's
returned bounds with the stand-in's.

## One model, many looks

Pieces that differ only in colour (team flags, plinths and keeps, coats of a creature, enemy ranks,
car paint) are ONE model built once. Name the parts that change (`banner.name = 'Banner'`): a named part
is never merged away, and the name is its path. In game code, recolour each placed copy:

```ts
GltfNodeModifiers.createOrReplace(entity, {
  modifiers: [{ path: 'Banner', material: { material: { $case: 'pbr', pbr: { albedoColor: Color4.fromHexString('#d33b2c') } } } }]
})
```

The path is a node name or `Parent/Child`; it changes that node and everything under it, and `''`
changes the whole model. The material replaces the part's own, texture included, so give recoloured
parts a plain colour in the model. Write it on clients (not the server), once per copy or when the
team changes; leave entities that carry it in place rather than removing them. Two near-identical
builds (`red-flag`, `blue-flag`) are a build too many.

## Build with reusable geometry

The helpers are ordinary Three.js geometry and groups; combine and transform them.
All dimensions are metres. Choose subdivisions for the object's visible profile at the player's
closest view. The export reports the combined cost of the geometry.

| Helper | Returns | Use |
|---|---|---|
| `addons.tree({height:5,width:3.4,seed:1,kind})` | Group | `kind`: `broadleaf` (default), `palm`, `conifer`, `bare` or `cactus`. The broadleaf has roots, tapered curved branches and leaves attached along twigs. Defaults to 9 branches and 1,200 leaves. Height and maximum crown width are fitted to the requested dimensions; base is y=0. Optional `branches` (3–16), `leaves`, `trunkMaterial` and `leafMaterial`. The default leaf count adapts to the branch count. Specify up to 1,500 leaves for denser foliage. |
| `addons.rock({size:[1.4,0.9,1.1],seed:1,detail:3,roughness:0.18})` | BufferGeometry | Irregular rock grounded at y=0, with exact bounding `size`. Roughness 0–0.45. Detail 0–5, starting at 20 triangles for small scatter. |
| `addons.tube({points:[[0,0,0],[0.1,1,0],[0.4,2,0]],radii:[0.15,0.1,0.02],segments:16,sides:10,capped:true,metresPerTile:1})` | BufferGeometry | Curved branch, handle or pipe. Give one positive radius for a uniform cross-section or one per point for a taper. Use 2–128 points with distinct neighbors. Positive integer requests are clamped to 2–128 segments and 3–32 sides. Grain follows the length. |
| `addons.lathe([[0,0],[0.3,0],[0.34,0.04],[0.28,0.1],[0.2,0.5],[0.18,0.55]],32)` | BufferGeometry | Revolve a radius/height profile with 6–96 sides for pottery, lamps and turned furniture. Include interior profile points for an open vessel. |
| `addons.foliage({size:[1.2,0.8,1.2],leaves:90,leafLength:0.22,seed:1})` | BufferGeometry | Curved leaf cluster centered on its origin. Use with `addons.leafMaterial()`. Size describes the distribution; leaf tips extend beyond it. Optional `path:[[x,y,z],...]` attaches leaves along a twig; use the same points for a tube. |
| `addons.leafMaterial('#607b38')` | MeshStandardMaterial | Leaf color gradient and veins, roughness, two-sided leaves; one cached texture per color and pattern. Pass `'sprig'` as the second argument with `addons.foliage` for small leaf clusters. Scattered broadleaf trees use sprigs by default. |
| `addons.random(7)` | Function | Seeded random values in [0,1). Use a fixed seed so an edit changes only what you intended. |
| `addons.grainUVs(geometry,'y',1)` | BufferGeometry | Returns a NEW geometry; assign the result. Box-project a straight member with grain along local x/y/z and a tile size in metres. V follows the member; preserve this mapping through export. Apply before mesh rotation. Custom textures need RepeatWrapping. |

For a tree or rock, start with its defaults and change only size and seed unless the
request needs a different shape. Explicit leaf counts must be at least 6 × branches;
the maximum depends on branch count (1,281 at 9 branches, 840 at 16).
For a species the kinds do not cover, assemble tubes and foliage with its characteristic branching pattern. For props, use lathed profiles,
curved supports, RoundedBoxGeometry and boolean openings instead of inventing those
algorithms. Name only animated or externally referenced parts so static parts merge.

For distant runs of rails, planks and trim use a plain box (12 triangles).
For visible rounded edges use `new addons.RoundedBoxGeometry(width,height,depth,1,radius)` (108 triangles).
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

Keep the outline in geometry. For shallow patterns, clone a material once and share it.
Call craft helpers directly. For example, set
`finish.normalMap = relief((u, v) => 0.6 * Math.cos(48 * Math.PI * v))` for 24 ribs.

Use `addons.material(name)` for the shared scanned surfaces. Read [materials.md](materials.md)
when choosing or changing a finish: it lists the surfaces, map channels, color spaces,
directional mapping, tile scale, texture limits and material reuse rules. Material names
are library data, not separate skills. Judge the result under the game's light, not the
studio's, before compensating with tint or extra geometry.

## Inspect and finish

The build returns two opposing low views and a 55° elevated view of the exported GLB, plus
triangles, materials, textures, file KB and `modelBuildMs` (geometry/export time,
excluding saving, preview and AI thinking). Read those images before another edit. Check silhouette, relative
thickness, texture direction, visible seams, disconnected parts and excessive gaps.
Fix a visible defect by rebuilding `into` the existing entity. Keep the seed fixed.
Skip another build if no correction is needed; do not regenerate just to inspect it.
To delegate the correction, call `build_models` with the existing `into`, returned
`script` path, shared style and any existing explicit triangle allocation. In `brief`, name the observed
defect and what must stay unchanged. The worker receives the saved script; its
update uses a revision check and rebuilds the same target. If the file changed
while it was thinking, inspect the current source before trying again. A failed
export can leave the revised source saved while the last successful GLB remains.
For a saved model, read and edit its `models/src/<name>.js` with the file tools,
then call `buildModel` with `script:"models/src/<name>.js"` and `into` instead of
resending the whole script as `code`. Use exactly one of `script` and `code`.
The saved script runs through the same sandbox, budget checks and previews.

Use `view` in edit mode to check scale and lighting. A failed preview still saves
the model. Report the missing view and reuse the saved model.

Inspect each distinct asset once and reuse it. Skip details invisible from the game camera.
