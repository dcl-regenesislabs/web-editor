---
name: world-building
description: "Lay out the world a game moves through: distinct areas at their own heights, walkable paths between them, terrain built with addons.terrain, landmarks, gates and reveals, and gameplay placed on the ground it stands on. Use for any outdoor game, including one with a single play area."
---

# World building: a place worth crossing

A game is remembered by its places. A flat square with props on it reads as a test level, however good its
models are. Design the world as a sequence of areas the player crosses, each one recognisable at a glance,
then build the ground for exactly that layout.

## 1. Design the route before the ground

For a new outdoor setting, even a compact one, design the ground where the action happens.
One named area is enough for a clearing. Match surface, edge and vegetation to the setting.
Group nearby scenery around the approach, leaving the camera and action clear. A distant rim
around isolated pickups leaves the middle empty. Preserve the creator's existing landscape.

Sight down the opening camera from spawn through the first junction. Place a moving
attraction to one side and a distant landmark in the gap. Use `face:"spawn"` for its
entrance when the plan includes opening.spawn, or `face:"center"` for a building
on the edge of a named area. With area, numeric at and face are both offsets.
Use the same spawn for scene settings and restart.

Choose a layout from the desired pace. A compact workshop needs legible stations and short handoffs.
A hub suits return trips. Branching paths invite exploration. A course needs distinguishable crossings
and safe recoveries. Size each space for the avatar, camera and actual interactions. Use elevation,
enclosure, lighting, landmarks and sound where they help orientation.

For a journey compare time via the planned route with a direct crossing. Start with 10 m/s running
and consider double jump, glide and boosts. An area list describes locations, not enforced progress.
Keep intended shortcuts. Tie mandatory steps to earned state and explain a premature finish.
For a long journey budget time separately for travel, decisions and encounters. Change what each
section asks of the player. Avoid padding time with empty ground or locks. For specific doubts consult
`dcl-prototype/references/level-design-playbook.md`.

On a blank adventure site a 50 m path only buys five seconds of running. Consider 240 × 320 m
for exploration or 192 × 480 m for a long climb. Use both elevation and distance. A player
should see something worth investigating along each approach. Keep a useful action close to spawn.
For short deliveries or a social hub, reduce travel between repeated actions.

When finding the route matters, set `world.trailMarker` to the exact `into` of one
slender decorative prop in `models`. Put the original by the first choice. The
editor repeats its GLB beside the actual winding trails. Give it a recognizable
all-sided silhouette or glow, like a caged lamp or a luminous flower. Leave it
out for hidden routes. Keep interaction and collision on separate objects.

On an expandable starter meadow, if plan_game offers world, choose ground "journey" for a route
or "flat" for a continuous level floor. Include the jobs in that plan. The editor fits the site
and builds the ground. When the receipt confirms Terrain, keep it and skip a second ground build.
Use "preserve" for existing sites or a custom build. Only fit land manually when needed.

For outdoor rounds, put a real choice of destinations within reach of the first warning.
Leave time to react before running. Place later objectives across a different route.
Use a journey with a sea edge for a permanent coast, even if a separate hazard changes water levels.
On flat ground, explicit `world.paths` create straight lanes at y=0 between named
areas and let the scenery writers frame their exits. Omit paths for a continuous floor.

For a journey, stage a view the player would want to walk into. Put the first attraction in
motion in the middle distance, with a close framing element on each side and a contrasting
silhouette beyond. For a fork, hub or loop, give world.paths every two-way connection once
as `{from, to}` with exact area names. Omitting paths on a journey builds one linear route. Put arrival
first and connect every area. Aim the camera from spawn through the entrance toward the
first route choice. Each area can receive scenery
from its landmark and mood. Keep gameplay objects separate. Use world.edge, style, relief
and features to shape the skyline when available. Keep sea clearings at y ≥ 3.3 m. Place a
formation where a bend reveals it and keep the approach clear. A narrow pass can open onto
a new district later. Preserve room to build beyond it.

For floating islands use a journey with `world.edge:'sky'`. Each circular clearing
becomes a separate rock mass with a flat top and a tapered underside. Keep every
radius and height at least 5 m, fit each disk inside the map and leave at least
3 m of air between rims. Connect neighbors with paths for solid bridges. Leave a
view under a crossing from spawn. New journeys include noncolliding clouds,
bridge lamps and scattered rim clusters unless `world.skyScenery:false`.
Use area models for distinctive landmarks. Show the destination at player
height on arrival, including when the main attraction is high overhead.
Check each support against the circular edge using its radial distance from
the center plus the base radius. A square bounding box can include open air.
Return a player who falls to an unlocked landing and preserve earned progress.
Use the reserved return spot on the trail. A gate can register progress at
a solid landmark, so never use its center for a rescue without checking clearance.
After a fall or shield hit, walk out of the landing toward the next objective.
For a continuous high plateau use `drop`. In custom terrain use `skyIslands:true`.

For flooded forests, marshes and shallow wetlands on a new journey use `world.flooded:true`.
Set the lowest clearing at 1.5 m or above and use a rim or open edge. The editor
adds one animated Sea half a metre below that clearing. Keep the spawn on land
near a bank, looking along a trail with visible water on both sides. Use a custom
water level for tides or rising flood hazards. A dry plan with a water sound still looks dry.

On a long leg use a named stop in the same `world.paths` entry.

```json
{"from":"Bay","to":"High Lock","via":{"name":"Sluice","landmark":"Turning waterwheel and a brass bypass lever","action":"Divert the current for a safer crossing or ride it to the upper canal."}}
```

The editor splits the trail and computes the stop's flat center halfway between the two
clearing edges. Omit that stop from `areas`. Place any separate interactive model with
`area: "Sluice"` and a local offset. Assign the action and its consequence to the script
job. Use the resolved coordinates in the design. Let a bypass keep earned progress and
give a reason to choose it. Leave short paths open. For a stop at a specific location,
use an explicit area instead.

For wooded journeys, tropical, meadow and autumn themes include low plants under trees.
The tropical canopy mixes broadleaf trees and palms. Use `world.understory: false` for
open parks or beaches. In a custom terrain script opt in with `understory: true`.

For dusk or night, use `world.nightTrails: true` to light the path texture and show
where the exits start. This defaults on for spooky journeys. Turn it off for hidden
routes. Keep the route around a central attraction open. Walk around its collider
before aiming at the first trail point. Place distinct landmarks at the forks.

## 2. Build the ground with addons.terrain

One buildModel script makes the ground for the whole scene: noise relief, an edge (hills, sea, a drop or open land) that
frames the skyline, shaped landmarks, each area flattened at its height, graded ramps between them, rock on steep faces, gravel on paths,
trees and boulders outside the play space. Coordinates are scene metres, so **place the model at
{x:0,y:0,z:0}**.

```js
const t = addons.terrain({
  size: [128, 128],            // the fitted land, in metres
  seed: 4, relief: 1.5,        // gentle noise outside areas and paths
  rim: { height: 14, width: 16 }, // hills along the border that hide the world's edge
  areas: [
    { name: 'Gate', x: 64, z: 12, radius: 8, height: 0 },
    { name: 'Village', x: 40, z: 44, radius: 14, height: 1.5 },
    { name: 'Ridge', x: 96, z: 52, radius: 9, height: 7 },
    { name: 'Ruins', x: 52, z: 92, radius: 12, height: 4 },
    { name: 'Summit', x: 98, z: 104, radius: 8, height: 12 }
  ],
  paths: [
    { from: 'Gate', to: 'Village' },
    { from: 'Village', to: 'Ridge', width: 3 },
    { from: 'Village', to: 'Ruins' },
    { from: 'Ruins', to: 'Summit', width: 3 }
  ],
  ground: 'grass', rock: 'rock', path: 'gravel', // scanned library names: sand, snow, gravel, mossy-rock…
  trees: 20, boulders: 30      // 0–96 trees, 0–80 boulders. Dense groves adapt branch and leaf detail to the available space.
})
root.add(t.group)
addons.note(t.heightAt(56, 29), t.heightAt(61, 25), t.sea) // comes back in the build result's notes
```

`addons.note(...)` is how to read the ground's heights for chests, spawns and props on slopes: copy the
numbers it returns into `src/scripts/world.ts`. Note them from the terrain's own script, every spot you need
in one call; a second model that rebuilds the terrain only to read heights costs a whole build. Never throw an
error to see a value. The terrain refuses a
path that climbs more than 0.4 m per metre of gap between two areas' edges, an island area less than 0.3 m
above the sea, and a lake lower than 1.2 m: plan the heights so the first build passes.

For a winding trail, set `winding: true` or set a signed `bend` in metres on an individual
path. Positive values bend right from the starting area toward the destination. The midpoint
offset can be up to 20% of the clear gap, capped at 12 m. Use `bend: 0` for a straight path.
Auto bends follow the seed and try the other side if blocked. Check intersections separately.
`heightAt` interpolates the exported triangles, including the last partial cells along the edge.

Use `ground.trails` for the actual bends. Planned terrain reports each Trail with the two area
names, width and ordered [x,y,z] points from the first clearing's edge to the second.
Keep the exits, landings and the space between points clear of solid props. Put guideposts beside
the trail. Walk via the points on a bend before heading to the destination inside the clearing.
These points describe the ground. A tent, tree or other collider can still block a player.
Planned terrain also checks ground height under the original model positions, including copies.
Compare each reported Y difference with the intended support or deliberate offset. Use the
current transform if a prop has moved since the plan.

### Start from a theme

`theme` sets the place's look in one word: its scanned surfaces and tints, the kind of tree `trees` scatters,
and a default `style` and `edge`. Anything else you set wins over it, so start from the theme nearest the
plan and change what makes this game's place its own (a frozen desert is `theme: 'desert'` with `ground: 'snow'`).

| `theme` | Surfaces | Trees | Shape |
|---|---|---|---|
| `'meadow'` | grass, mossy rock, gravel paths | leafy | hills, rim |
| `'tropical'` | bright grass, pale sand shore and paths | palms | hills, sea |
| `'autumn'` | golden grass | orange leafy | hills, rim |
| `'desert'` | pale sand, orange rock | cactus | dunes, open |
| `'canyon'` | red sand, red rock | cactus | terraces, rim |
| `'snow'` | snow, grey rock, ice shore | conifers | ridges, rim |
| `'volcanic'` | dark gravel and rock | bare | ridges, sea |
| `'spooky'` | dull grass, mossy rock, dark water | bare | terraces, rim |
| `'alien'` | violet ground, teal crystal rock, pink leaves | leafy | hills, drop |

`tree` picks the tree kind on its own (`'broadleaf'`, `'palm'`, `'conifer'`, `'bare'`, `'cactus'`), and
`addons.tree({ kind })` builds one tree of a kind for a landmark.

Match the sky to the theme: place the built-in **Sky** prefab once and set its `mood`. It fixes the time of
day and tints the light in the shadows for the whole scene; `hour`, `ambient`, `brightness` and `sunFrom`
fine-tune one mood.

| Theme | Sky mood |
|---|---|
| meadow, tropical | `golden` or `day` |
| autumn | `golden` |
| desert, canyon | `desert` |
| snow | `snow` |
| volcanic | `dusk` |
| spooky | `spooky` |
| alien | `alien` |

Phones take the time of day but not the tint, so a mood must still read from the hour alone. Night and
spooky are dark: light the landmarks, the path and every goal with point lights.

Keep an existing landscape prefab unless the creator requests its replacement. Avoid overlapping terrain.

### Give the land its own shape

Two games in the same setting should not share a skyline. Choose the land from the design, and vary the seed:

| Option | Values | Reads as |
|---|---|---|
| `edge` | `'rim'` (default) | hills close the skyline: a valley, a forest, a basin |
| | `'sea'` | an island: the coast runs down through sand into open water. `sea: { level, width, water }`; the sea stands at 3 m by default so its water has depth, and every area stands above it. `width` (a third of the scene by default) is how far in from the border the water reaches: an island reads as one when open water fills its surroundings, so keep it wide and plan the areas inland of it |
| | `'drop'` | a plateau that falls away at the border: a floating island, a mesa top, a cliff-edge fortress. The land sits 3 m up |
| | `'open'` | land that runs out flat: plains, tundra, a desert horizon |
| `style` | `'hills'` (default), `'dunes'`, `'ridges'`, `'terraces'` | rolling ground; wind-shaped sand crests; sharp mountain spines; stepped ledges for rice fields, ruins or a quarry |
| `features` | `{ kind, x, z, radius, height }`, kind `'volcano'` (crater with lava), `'mesa'`, `'spire'`, `'crater'` | the landmark shaped into the land itself: climbable, seen from every area, with no seam to a prop |
| `horizon` | `{ height }`, off by default | a ring of haze at the border that hides the land outside the scene. Only for scenes 192 m or wider: closer, it reads as a pale wall |
| `colors` | `{ ground, rock, path, shore, water, lava, horizon }` hex tints | the plan's palette over the scanned surfaces: red desert rock, frosted grass, toxic water |

```js
// a volcano island: beach start, a ridge, a lagoon, the volcano as the final climb
addons.terrain({ size: [96, 96], seed: 4, theme: 'tropical', sea: { width: 32 },
  areas: [{ name: 'Beach', x: 36, z: 34, radius: 7, height: 3.8 }, { name: 'Ridge', x: 34, z: 62, radius: 6, height: 8 },
    { name: 'Lagoon', x: 62, z: 36, radius: 7, height: 4.6, lake: true }],
  paths: [{ from: 'Beach', to: 'Ridge', width: 6 }],
  features: [{ kind: 'volcano', x: 62, z: 60, radius: 24, height: 22 }],
  trees: 18, boulders: 10, colors: { water: '#1aa3b8' } })
// a desert: dunes, an oasis, mesas and a spire on the horizon
addons.terrain({ size: [96, 96], seed: 7, relief: 2.2, theme: 'desert', trees: 8,
  areas: [{ name: 'Camp', x: 24, z: 20, radius: 7, height: 2 }, { name: 'Oasis', x: 50, z: 50, radius: 8, height: 2.4, lake: true }],
  paths: [{ from: 'Camp', to: 'Oasis' }],
  features: [{ kind: 'mesa', x: 76, z: 74, radius: 14, height: 14 }, { kind: 'spire', x: 78, z: 26, radius: 6, height: 16 }] })
```

Water that reads as water is the built-in "sea" prefab: stacked see-through layers that darken with depth
and drifting ripples. Give the terrain `sea: { water: false }`, then place one Sea over the open sea, sized to
cover it. A scene from the Terrain card already has a "Terrain Sea": set its params or delete it instead of
placing a second one:
`{type:"placePrefab",slug:"sea",name:"Sea",position:{x:W/2,y:3,z:D/2},params:{width:W,length:D,depth:2.9,color:"#1f8a8f"}}`
with `y` and `depth` copied from the noted `t.sea`. A `lake: true` area keeps the terrain's own water: it
always draws a disc over the lake bed, so a Sea there would sit on top of it. Never set `depth` deeper than the water: the darkest layer then
sits under the seabed and the water reads as a pale film over sand. Keep the default 4 `layers`; fewer are
lighter on phones and paler; `flow` sets the ripple speed.

Shores come alive with two more built-ins: "cattails" (reeds that sway on their own) and "seagull" (flaps in
flight). Every world with a lake, a lagoon or a calm beach gets both: they are what make the water's edge feel
alive, and a shore without them reads as bare. Place 3–6 cattails along a lake or calm shore at the water line, each with its own yaw and a scale of
0.8–1.3. Fly 2–3 seagulls over a sea in wide circles 12–20 m up: set their position and yaw each frame from
`game.now() − startMs` in `update()`, never the raw epoch; seagulls are decor, so no game state is involved.

Players swim in a Sea that is 1.6 m deep or more: they float at the surface, swim with a full-body stroke,
dive where the camera looks and float back up, so the water is somewhere to go, not a wall. Give it `depth`
≥ 1.6 and no deeper than the seabed under it (`t.sea.depth`), so divers reach the bottom; put things worth finding down there
(`swim: false` turns swimming off, for water that should stay a hazard). The Sea drives the player while they
swim, so do not move the player from game code in the water. Keep the spawn point on land. Shallower water
stays wading.

Area heights are absolute: on a `'sea'` or `'drop'` edge the open land already stands above 0, so set
each area at or above it. A feature adds to the land under it and an area flattens it back: put an area on a
mesa's top at the mesa's height to make it a stage, and keep areas off a volcano's or spire's slopes. Every
option is a value in the script, so a later request ("a taller volcano", "make it an island") is an edit to
these numbers and a rebuild, not a new model.

- A path that climbs more than about 0.4 m per metre fails the build with the numbers: move the areas apart
  or bring their heights closer. Players walk every path the build accepts.
- Keep the rim's height at or below its width (16 m high over 16 m wide) so it reads as rolling hills, not a
  wall around a box. Vary the skyline inside the world too: a ridge between two areas, a tall landmark.
- An area's edge drops to the land around it; a raised area is a plateau with cliffs and its paths are the
  way up. Use that: a plateau is a natural arena, a lookout or a goal.
- Nothing goes below y = 0. A river, a canyon or a pit is the land raised around it (areas at 3–4 m and a
  low area between them), never dug.
- Match the surfaces to the setting: snow and rock for a mountain, sand and gravel for a desert, grass and
  mossy rock for a forest. The theme picks the tree kind; set `tree` to change it, and
  add other plants (reeds, shrubs) as separate models.
- The ground is one large model (about 15–20k triangles plus trees), above the per-model recommendation, so its build warns. That is
  expected for terrain; keep the rest of the scene's models within their own budgets.
- Interiors (a crypt, a lab, a tower) are separate buildModel models placed on an area: walls, a floor at
  the area's height, a doorway that faces the path, a ceiling where the player should feel enclosed.

## 3. Put gameplay on the ground

The terrain is exact on areas and paths: an area is flat at its `height`, a path ramps between its two
areas. Keep the same table in the game code (`src/scripts/world.ts`) so scripts know where the ground is:

```ts
type Area = { x: number; z: number; radius: number; height: number }
export const AREAS = { Gate: { x: 64, z: 12, radius: 8, height: 0 }, Ridge: { x: 96, z: 52, radius: 9, height: 7 } }
// the ground height along a path from a to b, the same ramp the terrain built
export function pathHeight(a: Area, b: Area, x: number, z: number): number {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (len * len)))
  const s = Math.max(0, Math.min(1, (t - a.radius / len) / (1 - b.radius / len - a.radius / len)))
  return a.height + (b.height - a.height) * s * s * (3 - 2 * s)
}
```

- Every placed entity sits at its area's height: props, trigger areas, spawners, pickups, the goal.
- The player's spawn point is in the arrival area at its height plus 0.1 m (sceneSettings spawnPoints).
- Enemies and moving hazards keep their y on the ground: inside one area use the area's height; between
  areas move along the path with `pathHeight`. Do not send movers across open land or cliffs.
- Trigger areas for "reached the area" are the area's circle at its height, tall enough to catch a jump.
- After building, look from eye height in each area (view with from/lookAt at the area's height + 1.7 m)
  and once from above the whole world. Floating or buried objects are bugs.

## 4. Make each area a place

- **Light**: the Sky prefab's mood sets the time of day (see the theme table above). Put a
  point light on each landmark and at gates; a night or dusk world with lit landmarks reads best.
- **Sound**: an ambience loop per area on an entity at its centre (wind on the summit, water in the gully,
  crows in the ruins), so walking between areas changes what the player hears.
- **Motion**: something moves in every area: a banner, a turning wheel, drifting particles, an idle
  creature. A still area reads as unfinished.
- **Set dressing**: cluster props around the area's purpose and its edge, keep the middle for play, and
  frame the path out towards the next landmark.
- **A reveal**: when a gate opens or a level is cleared, make the change visible from where the player
  stands: the barrier falls, the next landmark lights up, the sky shifts.
