# Browser scene generation

Use a matching web bundle and local assistant service following [the web editor guide](WEB-EDITOR.md).
Generation uses the existing assistant session and the browser's Three.js workers. No separate
rendering service, Blender installation or model-generation account is required.

## Preview performance

The browser transfers private copies of the GLB and each distinct texture to the preview
worker. On incremental builds it reuses content digests for unchanged project buffers
within that open project. Edits invalidate the changed buffers and compiler outputs
are hashed on every publish. This does not reuse a previous prompt, script or scene.

## Character parts

Use `segment(parent, material, start, end, radius, tipRadius, fullness)` on each pivot
of a `limb` for a rounded muscle profile. Use local coordinates. A
`hand(parent, material, wrist, thumbSide, length, curl)` extends down the local Y axis.
Choose -1 or 1 for the thumb side and 0 to 1 for an open to closed grip.
The export audit flags repeated cylindrical links across moving joints for inspection.
The visual reviewer decides whether mechanical links are intentional.

## Capturing a runtime actor

Queue models before calling `createPrefab`. The assistant waits for outstanding model builds,
including review, before capturing a subtree directly or in a batch. Do independent layout
work first. The scene source and the saved spawn copy can diverge. A retry cannot silently
reuse a prefab with no mesh or GLB when its spawn-only source has one. Inspect the source
and use `createPrefab` with `refresh:true` to replace the saved copy. Scene checks catch this
mismatch on reopened projects too. Collider-only triggers remain valid. This check detects
absent visuals, not every change to an existing model.

## How a scene is generated

These are always on, in the service and in every web bundle. Run the editor scene export once after building the
scene, and reload the editor after changing the bundle.

- Model writers get construction guidance, and eligible generated previews get a review. A review
  can edit the generated source. The editor checks the source hash, model path and animation
  tracks before applying the revision. A failed review leaves the first export available.
- A correction can use a short patch against a saved script or a rejected draft. An ambiguous patch falls back to a full draft.
  When a patch reduces the measured excess without worsening another limit, the final
  attempt can use another patch. After script or model limit errors, the report can
  offer a retry on a confirmed entity ID. Request
  that ID again in the same turn without a new placement or saved script to patch the
  failed source. Repeat the brief, clip names and any copies. The service retains up to
  16 rejected drafts in memory for this turn only. It schedules no extra attempts on its own.
- Scene composition covers layout planning, reusable props, district generation and background code writing.
  Behavior prefabs and visual props use the same editor catalog. Importing a visual recipe
  creates a normal project prefab. Copies reuse that project asset. The catalog and worker are
  covered by the editor bundle's integrity hashes.

## What gets saved

`build_models` orders distinct assets together. A five-color palette can be set on the first
batch. The service passes the palette to other writers in that conversation. A later batch can
override it. A shared `direction` can specify materials, forms, lighting, surfaces, motifs and
motion. Each field accepts up to 180 characters. Writers and visual reviewers receive the same
reference. A new direction replaces the previous one. A district also provides its route,
architecture and palette. Use `also` for repeats of the same mesh. For matching a finished focal model, use
`styleFrom` on a subsequent batch in the same turn. Independent pieces can run concurrently.
New placements share relative offsets for up to six neighboring model targets with
the same parent. This excludes failed placements and hidden item templates. The offsets
refer to origins. Preserve clearance around moving parts.

For a standalone display piece, `nearSpawn: true` places the new target beside the starting
sightline. The first export checks the size of a new display on level ground. A large
piece can move farther along the same approach if its footprint fits on the land and
the original transform is unchanged. Check the new position for obstacles. Pass its returned ID to `view` immediately. The call waits for the export and
includes the completed model report. A rejected draft can include a source line and column
when the browser supplies a script location.

For a small decorative prop without a requested scale, `showcase: true` on that
model can enlarge the new display instance uniformly. The editor uses the exported
bounds, aiming for a longest side of 1.65 m with up to 8× magnification. The GLB
retains its authored size. Set the instance scale back to 1 to use it at that size.
Omit this field for real-scale requests, copies, characters, game items or animations.

Edit the generated script in `models/src/` to revise a mesh. The deployed GLB uses a hash in
its filename so a different export gets a new path. Materials from the shared library refer to
project textures. Custom paint and surface detail can be embedded in a model.

A district replaces untouched starter terrain. It saves the resolved seed, terrain and paths or sky
as separate scripts. The planner reserves a plaza so a writer can add an
original landmark. If weather attachment fails, inspect the returned entity and files before
retrying attachment. Apply the spawn settings only after attachment succeeds. Existing projects
retain their authored weather and layout.

For open ground choose `setting: "landscape"`. Use `approach: "near"` for a shorter route and a spawn
beside a small focal subject,
`canopy` for a requested tree count from 0 to 96 and `border` for flowers, ferns, fans or crystals.
Density controls the number of clusters. The border follows both sides of the path and the
clearing. Flower and fern borders add grass outside cities and snow. The planner keeps gaps
around paths, lots and ponds. Change the seed to explore another arrangement.

On standalone landscape presets, dense stands reduce branch and foliage geometry
according to the triangles left after the ground and rocks. Variants share bark mapping and
broadleaf cards carry clusters of small leaves. For custom art use
`grass(parent, material, base, radius, height, blades = 24, seed = 1)` on the craft kit or
`addons.leafMaterial(color, 'sprig')` for a cutout spray of leaves.

A model response can include `delivery` timings. `saveMs` covers file writes, `mapMs` measures
the wait for the preview to serve the files and `placementMs` measures placement. If a build
that includes a required path fails, the editor stops waiting for that build to publish.
When `mapped` is false, fix the compile error and check the preview after the next build
before retrying the model. A timeout or unrelated file issue can also leave the map incomplete.

For a focal prop in a city the planner can frame the plaza with a second row of lots. Landscapes place some
of the canopy along the approach. `framing.secondary` suggests a second prop position when
there is room. Check the size of the new prop against the space available.

### Worlds with their own look

For an outdoor game, include `world` in the game design alongside `areas`,
`footprint`, `models` and `modules`. For example, a game with a Mill and an Orchard
can connect them across a warm hillside with these fields.

```json
{
  "world": {
    "ground": "#93bd65", "path": "#ecc58b", "land": "hills", "relief": 0.65,
    "sky": {
      "zenith": "#77c6ec", "horizon": "#fff1c8", "mist": 0.21,
      "hour": 14, "ambient": "#fff1db", "brightness": 1
    },
    "spawn": [32, 12], "face": [32, 16],
    "paths": [{ "from": "Mill", "to": "Orchard", "width": 3 }]
  }
}
```

The plan builds the custom district on untouched starter terrain using the
game's map. Include a model with `site: "trees"` for tall scenery and one
with `site: "cover"` for groups of props along the route. Give the variants
local details in area order. For example, a trail from a workshop to a wreck
might start with coils of rope and end in splintered boards. Areas favor the
corresponding variant when available. Place essential clues explicitly.
The editor keeps the areas and paths clear. `world.canopy` sets the number of
tall pieces, up to 30. These jobs share the first art order with the playable
pieces. Set `palette` (base, trim, accent, metal, light) and `direction`
(forms, materials, lighting, surfaces, motifs, motion) on the plan. Later model
orders inherit them. Use `referenceImage` on each relevant model to select
an attachment from this turn, starting at 1. Use `world: "existing"` to keep authored land or `world: "interior"`
for an enclosed setting. When fitting an interior on blank land the editor hides
the surrounding landscape and builds a flat, solid floor at y=0. The meadow
model and its source must both match the blank template. The art jobs supply
the visible floor, walls and any scenery framed by the windows.

On a painted game map, `world.wear` controls ground variation and trail
edges from 0 (clean lines) to 1 (strongest wear). The default is 0.8. The
ground and paths share one color map. Scanned or custom surface materials
keep their own textures. Rebuilding saved terrain and cover scripts applies
the new paint and placement rules. Already exported models stay unchanged.

For motion, set `world.weather` to `petals`, `motes`, `embers`, `rain`, `leaves`,
`snow`, `dust` or `bubbles`. Use `world.weatherColor` to tint the particles in #rrggbb.
`world.weatherIntensity` ranges from 0.05 to 1, with 0.5 for ordinary motion. High
settings bring faster wind and denser particles. A single client emitter follows
the player in Play with up to 800 particles. Omit weather or use `clear` for still air.

The terrain carries an invisible perimeter just inside the four edges, even when
the scene has extra parcels. Fog has no effect on movement. Set `rim: 0`
for a flat edge or `edge: "open"` to allow travel onto adjoining land.
Closed maps also set `landscapeTerrain: false` in `scene.json` so a single-scene
Bevy realm hides its surrounding terrain. Multi-scene realms keep their landscape.
For an older game with a saved district map, rebuild `models/src/terrain.js`
to add the perimeter. Existing exported models stay as saved.

For a standalone scenery request the assistant can use a generated district
layout with one landmark.

The built-in themes are landscapes: a forest, a beach, a desert. The assistant designs every village, city or
invented world for its request, and a district request for a village or city without `custom` is refused. Scenes
that already have the ready-made streets keep rebuilding from their saved scripts. The editor only decides where
things go:

1. `district.custom` gives the land its shape and colors: `ground`, `path` and `sky` are required, `rock`, `water`,
   `land`, `relief`, `rim` and library `textures` are optional. A texture is tinted to the color asked
   but never gets brighter than its scan, so pale or vivid ground is better painted. It builds the ground, paths, sky, weather and spawn.
2. One `build_models` call commissions the pieces in parallel. `site` says where each one stands:

| `site` | Placed on | Told to the writer |
|---|---|---|
| `lots` | every building lot, facing the path | footprint and copy count |
| `trees` | open ground, clear of the paths and the view to the landmark | copy count |
| `lamps` | alternating sides of the path | copy count |
| `cover` | all open ground, as one merged model through `addons.strew` | clump size and variety |

Pieces that share a site split its spots. The editor divides a 24,000-triangle target
across placements of each repeated model, up to 8,000 per copy. It uses simpler
curve defaults and trims rigid geometry in the export worker. Above 72,000
triangles across the copies, the writer gets a correction request before placement.
For individual models, plan a `role` (focal, interactive, support, background)
and a `view` (close, play, distant) based on the closest view of any copy.
The plan requests a view for each model. Later jobs inherit that choice unless
they supply their own. Missing views resolve to `play` without a planning retry.
Writers share the focal subjects, palette and art direction.
For a new model, aim for 8,000 triangles across all parts and internal repeats.
Close views, focal subjects, action targets and standalone pieces without a role
get a 24,000-triangle aim. These are writing guidelines. Distant scenery and
background models outside close view also use simpler curves unless focal or
interactive. High detail and explicit targets override these defaults.
Specify `triangles` only for a creator-requested delivery target. Each site takes one
set of pieces. Refine them through their saved scripts or place more with `at`.

For cover, the writer defines a top-level `variants` array of small groups.
The editor appends the scatter call with the saved map and seed. Standard automatic
scatter fits up to 600 clumps within 24,000 triangles unless given an explicit target.
Reuse materials between variants so compatible pieces can share one mesh.
Each copy counts its actual triangles, including back faces on double-sided materials.

The editor applies `world.sky` on the scene root. In Bevy, `SkyboxTime` sets the
hour, `Skybox` colors the sky and the light reflected onto surfaces, and
`GlobalLight` tints and scales that ambient light. The optional `sun` object
controls `Sun`. Its `color` tints the direct light, `intensity` scales it
relative to the hour, and `visible: false` hides the disc and flare while
keeping the light. Stars appear at night. Set `sky.rim` to color the thin
horizon band and `sky.nadir` for the lower sky. The separate `world.rim` sets
the terrain height at the edges. For clouds use
`clouds: { color: "#ffd7af", opacity: 0.5, speed: 0.01 }`. Speed is in radians
per second. Zero holds clouds still, negative values reverse drift, and zero
opacity clears the sky. Specify colors in sRGB hex. The editor converts light
and fog colors to linear RGB for Bevy.

`EnvironmentFog` fades objects with distance from the camera. Set `mist` from
0 (clear) to 1 (dense fog). The fog takes its color from `mistColor` or the
horizon. Players can disable fog in graphics settings. Mobile rendering is
unverified. To adjust an existing scene, send `{type:"sceneLight", hour:18}`
to change only its hour, or include the `sky` object to replace its sky and fog.

Older scenes can still have a saved `Atmosphere` model that covers the native sky.
Its model script can call
`addons.atmosphere(root, { size, rectangular, zenith, horizon, mist, mistColor, stars, paint })`.
Use `rectangular: true` to cover the corners of a game map and `paint(ctx, width, height)`
to draw a moon, clouds or light shafts over the gradient. Models that use this
helper have collisions disabled by default.

To redraw the ground itself, pass materials as the last argument in `models/src/terrain.js`:
`addons.district(root, clips, district, 'ground', { ground, path, rock, shore })`.

The district approach describes the landmark. The planned gameplay camera
still determines which side of a prop a player sees. Set `face` on each
independent item that needs it, including small objects placed on counters.
An item that shares a location with another model has its own rotation.

Place Ambient Particles from the prefab catalog for local effects. Raise snow emitters above
the receiving surface. Use district weather for weather that follows the player.
Snow terrain covers pitched roofs. The planner keeps a line of sight to the landmark
when placing trees and boulders.

For decorative travel, place Motion Path from the same catalog. Put the model on a child
at local zero and choose the parent's speed to match the clip. Test a full cycle, including
the turns. Leave the route clear. Use authoritative game logic for interactions.

## Build from reusable parts

Small bevels on `box` use indexed chamfers with constant texture density and interpolated normals.
Radii above 24% of the thinnest side keep the rounded profile.

The writer can compose `addons.craft(root, clips)` operations in any model script. Try
`portal` for an open wall, `casement` for a window,
`shelf(parent, frame, trim, palette, base, width, height, depth, rows, style, seed)`
for a filled display facing negative Z. Give one to sixteen colors or materials in
the palette, one to eight rows and a style of `books`, `vessels` or `cases`. Use
`wallBay(parent, wall, trim, pane, base, width, height, bays)` for a row of glazed or solid sections (null pane), `gable` and `masonry` for the envelope,
and `stairs` and `balcony` for circulation. `gear` returns a pivot. `chain`, `bough` and `bloom`
build details with adjustable proportions. Keep functional collision and walkable ramps
separate from decorative parts.

For a street seen through an opening, call
`addons.architecture({setting:'city',roof:'mansard',facade:'brick'}).frontage(root,[0,0,10],[2,3,1],42)`.
This places three buildings of two, three and one floors using district materials.
The sidewalk starts at the local curb center. Reserve 9 m per building along X
and 11 m into +Z, with flat ground. Rotate the group to face another direction.
Supply one to seven floor counts of one to six each. The optional seed varies
setbacks, proportions and fixtures. Use separate walkable geometry for playable areas.

For lighting over an entrance use
`pendants(parent, frame, glow, ceilingCenter, width, pairs, drop, style, aisle)`.
One to eight pairs hang from the ceiling along local X. Rotate the returned group
to run along Z. Pass a glowing material for the bulbs. Choose `globe`, `lantern`
or `shade`. The defaults are two globe pairs, 0.8 m drop and a 2 m gap down
the middle. Allow at least 0.4 m of width per pair beyond the gap.

Before merging meshes, the export check looks for a low glowing fixture
flanked by two more across the middle of a broad floor edge. This supplies
a hint to the existing reviewer. It assumes an axis-aligned floor with
a central entrance and can miss a multi-piece floor or an off-center approach.
Confirm the sightline in Play before moving a deliberate centerpiece.

Generated tiling finishes on `rod`, `ring` and `turn` use whole repeats around the
circumference. The axial mapping follows the dimensions of the part. Authored materials
keep the original UVs. For a placement at true scale, omit `showcase`.

### Connect an elevated entrance

New vista plans share a level approach with the model writer. Place the landmark at
`landmark` with its front toward −Z. The path crosses `entry` in world space, or
`entryLocal` at `[0, 0, -radius]` relative to the landmark, and continues along +Z.
Keep that line clear to the foot of the ramp. Earlier saved plans retain their routes.

For an inclined bridge use `ramp(parent, deck, trim, foot, width, rise, run, rails)`.
It rises along +Z. Allow at least twice the rise for the run. For a circular tower,
set `collisions: "model"` on the request and try this model script in a clearing
with at least a 6 m radius.

```js
const { mat, spiralRamp } = addons.craft(root, clips)
const deck = mat('#976037', 'wood')
const trim = mat('#d9ac49', 'brass')
spiralRamp(root, deck, trim, [0, 0, 0], 4.6, 6, 2.4, 1, true)
```

The ramp starts at `[0, 0, -4.6]` and reaches `[0, 6, -4.6]` after one turn.
A negative turn count reverses the winding. Allow at least 3 m of rise per turn.
The last argument adds the central platform with an opening in its rail. Omit it
for a custom floor. Leave space to step inward from the top landing.

The export audit samples visible static geometry at the ends of the first four ramps
in a model. It tests an 80 cm lane with a budget of 24,000 candidate triangles per
ramp. It cannot assess separate entities, animated obstacles or the full route.
Inspection also flags models whose bounds contain the spawn. Hollow buildings can
trigger this warning. Check the opening view and access in Play.

### Face an approach

For a new target use `at:[8,0,5], face:[3,5]` to turn its local −Z front
toward the point at x=3, z=5. Both positions use the same world, area or
parent coordinates. This works in planned model orders, `build_models` and
layout batches of `createEntity` or `placePrefab` requests. Copies can share
a focal point or aim individually. The root turns once, leaving the art
and its offsets local. The writer sees neighbors in that rotated frame.

### Show a crafted object

Give the result its own model in the same batch as the equipment. Place
a Pickup Item with supply **look only** and put its GLB on the root.
Pass the same kind to the custom game script. From a client script under
`src/scripts`, import `createItemDisplay` from `./runtime/carry`. After
registration, `createItemDisplay(kind, parent, position, scale)` returns a
local visual copy. Position is relative to the parent and scale multiplies
the authored size. Animate its `root` or add a local accent for color
changes. Call `remove()` when replacing the result or resetting the round.

For an existing GLB without a registered item kind, pass the model entity as
the first argument. This copies just the GLB with collisions disabled. Its scale
is relative to the original GLB, independent of the placed entity's transform.

Run `npm test -- carry-prompt` to check both inputs. In an imported rescue game,
passing a dog entity used to throw in `zoneKey` as soon as the avatar picked it
up. The same export now displays the dog and registers delivery at the pen.

This display adds no input or inventory. It returns null for a missing GLB,
an endless dispenser with no separate look, invalid scale or server calls.
Standard carried items already show their model. Use this for custom displays.

### Animate travel

Use `gait` in place of `paws` to skin the legs of a `trunk`. It returns a pose function for
`loop`. Its second argument blends from rest at 0 to full stride at 1. A lead of 0 pairs
opposite diagonal legs. A lead of 0.25 staggers all four. Match travel in the scene script to
the local stride distance times shoulder height, divided by stance fraction and clip duration.
For other limbs use `leg.step(phase, distance, lift, stance)` on a two-link rig facing −Z.

## Review the result

Sharp craft boxes with tiled finishes use the longest edge to scale UVs on
all six faces. This keeps narrow strips proportional. Custom artwork on a
box retains the original full-face mapping.

For a custom textured mesh without UVs, the worker supplies a per-face box projection
and asks the writer to check the seams. It keeps valid authored UVs. Explicitly preserved
mapping must be complete. Use `shaft(parent, from, to, sections)` for turned parts made
of several materials. Each section gives a material, relative length, radius and optional
end radius. The shared axis joins tapered sections with beveled edges.

The `oval` helper bakes radii into geometry. A scale of one restores the authored size,
including during animation. If an older experimental script set scale to absolute radii,
change its keys to multipliers before rebuilding. Existing GLBs are unchanged.
The review image includes up to two changing clips at 15%, 50% and 98% of their duration.
A single camera covers all poses. When there are more than two, actions take priority
over resting clips and clips with more tracks come first within each group.

The worker samples up to 8,192 triangles on single-material textured meshes. It looks for
missing coordinates, collapsed UVs and severe stretch in texel space. A one-color swatch
with explicitly preserved UVs is exempt. It also reports clips with constant transforms.
A generated clip with no usable tracks fails before saving the GLB.
The browser also compares actual transform keys from the exported file. Automatic visual edits
and model simplification must preserve clips previously measured to change. Fixed poses are
allowed and reported. Morph targets, splines, unsupported compression and tracks beyond the
100,000-key inspection budget can leave motion unknown. A changing key does not prove an
animation is visible or playing in the client. Single-axis position
and scale tracks expand to full vectors before export. New animated models and their copies
receive an Animator looping the first clip if none exists. Use `autoplay: false` for actions
started only by script. An existing Animator is preserved. Test the first Play with both
animated and static models present. The viewport now restores authored clips before
removing temporary pause markers from the remaining models. Repeat after Stop.

Server startup monitoring overlaps the client reload. A later restart resets the observation
window so that errors in the last server start still reach the build report.

On Play, the automated test waits for the game probe when the project has a game
module or the file list is unavailable. A project with a standard entry point and no
game module gets a short initial probe. Once a game answers it gets the full wait.

A successful build returns `art` observations.
The check reads up to 256 placements of 48 distinct custom models. It flags missing files,
unknown clips, absent saved Animators, deep overlap of static bounds and vertical offsets
on known district pads. Small models on the player's sightline can also trigger warnings. Inspect these in Play. A script can supply motion and a hanging
object can have a deliberate gap below it. Custom terrain heights are unknown.

In the desktop player, a `view` compares two frames taken at
least 320 ms apart. Each third of a 240 × 144 sample reports the percentage of pixels with
an average absolute RGB change of at least 24. A smaller second image is included if it fits.
Check movement of the intended feature. A shifting camera or idle avatar can change the numbers.
The paused editor and mobile view keep their usual single capture. A paused Studio view
of a recently generated small model uses the exported bounds and the entity's current
world transform. The temporary close-up leaves the normal focus shortcut unchanged.

## Compare a change

See [recorded trials](SCENE-TRIALS.md) for timing, memory and observed failures.

Use fresh projects, the same provider, matched parcel dimensions and the same prompts on main
and the candidate. Keep the generated ZIPs. If the editor chooses different land sizes, flag
the difference and repeat on equal land before crediting a speedup. For example

- Make a Bernese Mountain Dog with a fluffy coat and a gently wagging tail. I'd like to see it up close.
- Build a rainy Victorian steampunk city with a working astronomical observatory.
- Make a pirate treasure hunt on a tropical island. Hide three clues, give me a treasure chest to unlock and let me play again.

Start the timer at Send. Record assistant completion, build, and Play separately. Note ZIP
export overhead if it occurs before Play. Record interrupted runs, errors and missing assets.
The service logs writer, review, browser export, preview and elapsed model times. Patch time
is part of writer time. The worker breaks out procedural surface work and GLB serialization.
Geometry time includes remaining script and preparation work. The worker timings are
diagnostic values, rounded to milliseconds. Worker startup and message transfer add overhead
to browser export. Multiple model jobs can overlap. Summing them overstates elapsed time.

Each coordinator duration runs from turn start to the end of its assistant
message. It includes request preparation and waiting for the provider. The `wait_ms` field
measures the portion before the first assistant message event, which can include a buffered
reply. Older logs without that field start at the message event and can undercount the
coordinator. The service records character counts for the design, models and
modules. Contract characters are a subset of the modules count. Failed model
scripts have fixed categories such as syntax, reference, call or material.
These timing fields omit the script and error text.

Use the following prompts on each build in addition to the isolated model and game tests.

- Make a garden with a Bernese Mountain Dog playing in it.
- Make a rainy city street with a vintage convertible parked under the lamps.
- Create an enchanted forest with a giant treehouse and a winding path up to its door.
- Create a traditional Japanese mountain village in falling snow.
- Build a steampunk observatory with working machinery.
- Build an underwater civilization with swimming creatures and glowing coral gardens.
- Make a weathered brass spyglass with a leather grip.

Record peak sampled browser RSS and note that separate processes may share pages. Review the
images without build labels. Score subject accuracy, composition, material detail, motion and
usability separately. The targets from Send to Play are under 30 seconds for a prop, 90 for a
detailed animated model, 180 for an environment and 360 for a playable game. Record each miss
and repeat unfamiliar prompts before claiming consistency.

Compare the starting view before moving the camera. Walk toward the subject and compare the
same angle and distance. For weather, capture two views before any input and repeat after
Stop and Play. Check motion away from the avatar and confirm it follows the player. Reimport
the ZIP to check that saved sources, materials and scripts survive.

For a custom object interaction, use `pointerEventsSystem.onPointerDown` on the entity with a
`CL_POINTER` collider. Set a short `hoverText`, the appropriate button and range, and enable
feedback and highlighting. Point at it in Play, then press or tap and check the state change.
`avatarMotion.aimedActions` lists scripts that appear to require aiming the primary action.
For actions that work without aiming use the shared `interactPrompt` runtime. It shows a
bottom HUD hint and a separate confirmation. Validate range on the server in both cases.

The editor passes the authored camera target through to Play, including scenes on a nonzero
base parcel. Aim toward the first usable action and keep a recognizable landmark in view.

On planned outdoor terrain, omitting paths joins successive areas with seeded gentle bends.
Use `winding: false` for straight approaches, or supply explicit paths. See the
[terrain guide](../packages/service/skills/world-building/SKILL.md) for offsets and heights.

The game design places the spawn in the first area. Use `world.spawn` and
`world.face` in world [x, z] coordinates to compose the opening view.
The editor raises an assistant-supplied point below the generated
mesh to just above the exported triangle. Build inspection also reports a buried default
spawn when the terrain arrives later. Custom scripts, transformed terrain, manual edits
and raised platforms still need a Play check.

For games played within one camera frame, set `singleView:true` and keep
progression. Give outdoor play a single area. Size the play space for the camera and reuse the current land when it fits.
Journey plans keep the usual area and travel requirements.

If the tool reports a plan schema error, send `retry: true` and the corrected top-level
fields in the same turn. Replace arrays and objects in full unless fixing individual
model rows. For an error at `models.2.at`, use `modelRows: [2]` and a `models` array
containing just the corrected third model. Indices are zero-based and distinct.
Other rows retain their order. The rejection log lists schema field names and
the number of models, excluding brief text and values. The assistant checks the
entire plan before starting work. A new turn, a full replacement or passing schema
validation discards the failed draft. An execution error may mean jobs have started.

For a new game, include `modules` in `plan_game` only when the new files and their interfaces
are already decided. For independent artwork on confirmed land, include `models` in the same
plan. This starts the usual `build_models` jobs with the planned look and camera and sends the
target names, positions, clips and planned prefab root names and parameters
to the script writers. Use the root name for behavior. Keep only missing facts
and shared interfaces in the module contract. Both fields cause real writes.
Omit both for planning only. A placement failure leaves the other jobs running. Inspect the
returned IDs and retry only missing targets. Defer art that needs a resize, a parent, a
reference image to the regular `build_models` call. Planned models also accept
`placePrefab` with the same arguments as `build_models`. Use a unique name for each root.
The module timing log gives the job index, wait for references and a slot, writer time,
output characters and tokens. Concurrent job times overlap.

### Place repeated art in the same order

In `plan_game.models` or `build_models`, put matching visuals in `also` on one model.
One writer builds the GLB and its clips. Each placement has an editable transform.
Script writers receive the full list of planned positions. For example, this order
puts three bells around a courtyard facing the same point.

```json
{
  "into": "North bell", "at": [32, 0, 36], "face": [32, 32],
  "brief": "A suspended brass bell with a swinging clapper.",
  "requiredClips": ["Ring"],
  "also": [
    { "into": "East bell", "at": [36, 0, 32], "face": [32, 32] },
    { "into": "West bell", "at": [28, 0, 32], "face": [32, 32] }
  ]
}
```

Each new copy accepts its own `area` and `collisions`. A behavior on the first
target stays there. Use separate prefab roots for independent interactions.
For later edits use `build_models` with the saved script and the returned IDs
in `also`, omitting coordinates. Inspect any failed placements before retrying.

### Work Station visuals

A newly ordered Work Station visual gets the runtime item position in its brief.
The target is the station's itemHeight (default 1.05 m) minus the visual child offset.
Keep it free for whatever item the player places there. A successful separate
placement in the same turn also passes the height, work animation and clip to
the model writer. Refer to the station by the returned surface or root ID.
Changing the parameters invalidates that placement hint.

For a centered counter or held work surface on an unscaled root, the browser
samples five points at and near the item. When three agree on a height it
warns about gaps over 8 cm or penetration over 3.5 cm at the item origin.
This samples the rest pose on models up to 60,000 triangles. For held work
with a named clip, 17 samples of its moving geometry flag strokes that stay
more than 22 cm to one side of the item. This uses bounding boxes and skips
complex rigs, including skinned meshes, and large models. Timed vessels,
custom offsets, item shape and hand contact still need inspection in Play.

When a generated model replaces a grounded box child, its authored floor
origin can include a projecting foot or trim. The editor tolerates 10% of
the height below zero, bounded to 1–8 cm, so small protrusions do not leave
the replacement hovering at the old box center. Explicit placement wins.

For a moving Work Station, set `placePrefab.slug` to `builtin:work-station` and
`params.workClip` to a looping clip name. The model order requires motion in that clip
and disables autoplay. The client plays it during held or timed work, including a
teammate's work. Release, interruption and completion return the prop to rest.
For held work, `workAnimation` controls the local avatar separately and requires
`ALLOW_TO_TRIGGER_AVATAR_EMOTE`. Set `faceWork` on a Work Station to turn the local worker
toward the station at the start of a held emote. This uses the current feet position
and requires `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`. It defaults off. It does not adjust
reach or move the player closer. The build checks the named prop clip on one direct
GLB child. Check reach, alignment and visible contact in Play.

For example, a plan for a market can include the following field when the stall already fits.

```json
{
  "models": [
    { "into": "Bell", "at": [12, 1, 10], "brief": "A worn brass bell on a 40 cm red oak stand with a hinged clapper.", "requiredClips": ["Ring"], "autoplay": false }
  ]
}
```

For scripts, use the following scheduling rules. When the
API of a selected part is still unknown, look up the guide and use `write_modules` later.
A game with only one new entry script can launch that file while art is being built.
Supply one to four jobs. Split files only when their responsibilities can be written independently.
Existing paths are protected. For a change to an existing script use the normal edit tool.

For new art with a behavior, pass `placePrefab` on the model in `build_models`. For example,
an item in `models` can be

```json
{
  "into": "Bronze bell",
  "brief": "A weathered cast bell with an iron clapper hanging from a short beam.",
  "at": [8, 0, 10],
  "placePrefab": {
    "slug": "builtin:task-point",
    "name": "Ring bell",
    "params": { "verb": "Ring", "gives": "Signal" },
    "offset": [0, 1, 0]
  }
}
```

The ordinary catalog placement owns the action at ground level. The model sits one metre
above it. Use the root name for progression. For another visual on that root use its
returned ID as `parent` with a local `at`. Inspect reported placement problems before retrying.
Refine the artwork with its target and script only. This preserves the existing action.

For a game, try a locked interaction, earn its requirement, then use it. Check feedback,
interrupted actions, upgrades, later objectives and reset. Task Point checks distinguish team
and individual balances. Give every point a unique Name. Use `after` to require a completed
point even after spending its reward. Give mutually exclusive options the same `choice` group.
The first successful action selects a branch. Set `finish` on each winning action. Read
`taskFinished(player)` for individual progress or `taskFinished()` for the team. A win persists
until round reset unless the finish offers a replay.

Set `replayVerb` on a finish to pause the winning player's Task Points and offer a restart
at that point. A shared finish does this for the whole team. On replay, balances, cooldowns,
choices and completed tasks clear for that scope. `taskWins(player?)` counts victories and
`taskWon(name, player?)` remembers specific replayable endings until a new game round or
server restart. Omit the player for shared points. Use `afterWin` on a point to unlock it
after a particular ending. A first route must work without any wins. Other systems own
their own resets. An `onTaskReplay` listener can restore a prop or offer a new challenge.
Task Points keep the interaction hint in the HUD so a visual child cannot cover it. A
confirmation can appear alongside the next available action.

For an animated action set `placePrefab.slug` to `builtin:task-point` and
`placePrefab.params.successClip` to a clip name such as `Unfold`. Describe the rest
and final poses in the model brief. The writer includes that clip in its required set
and disables autoplay. At runtime the point controls its one direct GLB child's
Animator. A successful action plays the clip once for the player or team. A late
joiner sees the completed action once. Replay or round reset restores the initial
state, including any separate idle animation authored on that child. Use another
script for more complex transitions and leave `successClip` empty in that case.

To reproduce a two-run unlock, place two Task Points five metres apart on flat ground.
Name the first Dawn and the second Dusk. On both set `finish` and give `replayVerb` the
value “Begin another run”. Set Dusk’s `afterWin` to Dawn. Stand by Dusk to see the
prerequisite. Walk to Dawn and use E. The next E restarts the run. Return to Dusk and
use E again. The player now has two wins and both endings.

### Check decisions before Play

For each scope, the editor explores up to 16 points and 2,048 states. It checks
prerequisites, purchases, exclusive choices and replay unlocks. The build returns
`avatarMotion.actions.progress.endings` with up to six example paths by entity ID.
A direct win may be intentional. Check that it fits the requested progression.
Paths show the last ten steps and condense repeatable free sources. One step can
include a replay. These paths describe the logic, without walking or cooldowns.

If all actions are reachable and each individual choice has a possible win, the
editor also checks combinations. It starts at the states where the player can win
and follows transitions backwards. A state outside that set can strand the player.

Try giving a player one ticket. Let them trade it for a souvenir or use it to
board a train and win. With `spend` on the souvenir, both actions are individually
reachable. The issue identifies the ticket pickup followed by the souvenir trade.
A repeatable ticket source restores a route to the train. A different solution
could let the player exchange the souvenir for passage.

Scopes in `progress.limited` exceeded a search bound. The fallback checks resource
sources, supply and invalid names. A partial list of paths may still be available.
Custom scripts can add other ways to recover and the static check cannot establish
physical access to an action.
