# Materials and surface detail


Use `addons.material(name)` for the shared scanned surfaces. White tint preserves
the photograph; a dark tint multiplies it and can hide detail. Their normal map
adds relief; it does not change the silhouette. Put geometry into the visible
outline, openings, rims and joints, and surface detail into textures.

For stylized masonry, use the same `mat('#976f58', 'stone', '#d8ba96')` on
neighbouring `box` blocks. Each block samples a different patch at one tile per
metre. Choose a nearby accent for subtle mineral veins.

A colored enamel band and a painted motif can use one material when their surface finish matches.
Create `const paint = addons.palette(['#b34834', '#28695f'], { roughness: 0.55, metalness: 0 })`.
Build each part with `new THREE.Mesh(paint.swatch(geometry, index), paint.material)`.
The helper clones the geometry and assigns UVs for that color in one small embedded texture.
Keep exposed metal, glaze and any surface with its own maps on their own materials.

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
For procedural wood, `craft.box` runs the grain along the long edge at one tile per metre.
Use the same wood material for separate boards. Their positions vary the grain.
For other straight boards, `grainUVs(geometry,'x',1)` follows their local x direction;
rotate the finished mesh into position. End faces keep a noncollapsed projection;
use a separate end-grain map when the close-up needs growth rings on a cut end.

### Surface families

| Surface | Inspect and preserve |
| --- | --- |
| Wood | Grain follows each member; cut ends and joints remain believable. Tint multiplies a scan and cannot lighten it. |
| Metal | Distinguish exposed metal from paint or oxidation; preserve finish variation and edge highlights. A shader-only brushed effect needs a portable alternative. |
| Stone and masonry | Match aggregate, joints and tile size to metres; break large repeated fields through actual construction when needed. |
| Fabric | Align weave with the panel, keep metalness at zero, and model folds that change the silhouette. A texture does not supply cloth motion. |

These are choices within one material workflow. Add a deeper reference when the
available tools support a distinct technique; do not create a skill for every preset.

Use a small palette of compatible materials and believable relative thicknesses.
Specify a surface's finish as well as its color: cream enamel, glazed ceramic,
unfinished timber and cream plastic are different materials. Keep paint and enamel
nonmetallic; exposed metal is a separate finish. A smooth manufactured surface does
not require visible noise or a coarse scan. Inspect highlight width and edge detail
before adding texture. Parallel writers may choose construction-driven finish
variants within the shared palette unless the brief specifies exact material values.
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

Use the export's measured triangles, material slots and texture counts when the scene cost needs attention.
For a material warning, reuse an existing GLB for identical stations or share one material instance
across parts with the same finish inside an asset. Removing a handle while leaving all its material
slots in use would lose a gameplay cue without improving the reported count. For triangle cost,
start with hidden faces and subdivisions the gameplay camera cannot resolve. Check the affected
metric in the revised export and include repeated objects when estimating scene cost.

Triangle counts are advisory. Keep the authored mesh unless the creator requests a reduction.
The default browser build accepts 16 materials, 16 custom textures,
1024 px per side and a 20 MiB GLB. Explicit high detail accepts
32 materials, 24 custom textures and a 50,000,000-byte GLB.

Use power-of-two textures up to 1024 px per side in both modes. Reserve larger high-detail
canvases (up to 4096 px per side and 32 megapixels in total) for deliberate downsampling.
The worker scales them proportionally to fit 1024 px per side before preview and placement.
The editor keeps the originals of resized images in `models/src/` with the script.

Give signs and decals enough UV space for legible strokes in the exported GLB. Tile a
seamless texture across large surfaces at a consistent physical scale. Map repeated edges
to a trim sheet. Pack distinct markings into an atlas with padding around each island,
extending its edge colors into the padding to avoid bleed at smaller mip levels.
Check the exported model at gameplay distance before adding smaller details.
