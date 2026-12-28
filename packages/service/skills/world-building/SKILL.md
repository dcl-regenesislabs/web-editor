---
name: world-building
description: "Design an outdoor game's map, paths, atmosphere and surroundings inside plan_game."
---

# Building a world around play

## 1. Record the map in the game design

Choose `footprint` and `areas` for gameplay. Measure x east, z north from the base
parcel's south-west corner. Each area is flat at its named height. Give the opening
its own area even for a game that stays in one clearing. Use up to 40 areas, radii
1–200 m, heights 0–60 m and a footprint of 8–512 m per side. Fit everything
including the approaches and scenery. Preserve land the creator fixed.

## 2. Design the ground and air in world

On fresh outdoor land the same plan builds the world before placing models.
For a cozy game you might echo the glazed fruit on the cart in round tree crowns,
give the paths the warmth of biscuit dough and tint the air like peach tea.
For a haunted orchard, twist the same rows into dark arches, let mist swallow
the gaps and echo an unnatural horizon in the shadows. Invent choices for this
specific prompt. The mood should survive when the HUD is hidden.

- Set `ground`, `path`, optional `rock` for steep faces and `water` in #rrggbb.
  These surfaces use the chosen colors. Omit rock to carry the ground up slopes.
- Set `sky` with `zenith`, `horizon`, `mist` (0–1), `hour` (0–24),
  `ambient` and `brightness` (0.2–2). Optional `mistColor` and `stars` (0–1)
  control the air. Mist near 0.15 reads clear, 0.4 hazy, 0.7 dense.
  Choose the hour for the light direction. Match `sun` color and intensity,
  the horizon band (`sky.rim`) and the lower sky (`sky.nadir`) to the setting.
  Control clouds with `clouds:{color,opacity,speed}` in the sky. Opacity 0
  clears them. Speed 0 holds them still. Choose `weather` from clear, rain,
  snow, leaves, petals, motes, embers, blowing dust or rising bubbles.
  Use `weatherIntensity` near 0.1 for a trace, 0.5 for steady movement or 1
  for a storm. Match the mist to the air. Tint particles with `weatherColor`
  in #rrggbb. Petals tumble down, motes drift near the ground and embers rise.
  Let quiet or barren places stay still. Set `wear` from 0 to 1 for painted
  ground and path edges (0 for clean graphic lines, default 0.8).
- Place `spawn:[x,z]` in the first area and `face:[x,z]` toward the first action.
  The editor sets the starting height and camera. Reserve standing room.
- Omit `paths` for gentle bends through successive areas, or set `winding:false`
  for straight approaches. For loops and branches supply `paths` with
  `{from,to,width?,bend?}` between area names. Width defaults to 4 m. Positive
  bend moves the midpoint right, up to 20% of the gap or 12 m, whichever is less.
  An empty list leaves the land unmarked. Keep climbs under 0.4 m per metre
  between area edges. Use separate playable geometry for steeper transitions.
- Choose `land` from flat, hills, dunes, ridges or terraces, `relief` (0–4 m)
  and `rim` (0–14 m). Shape the skyline with up to 12 `features` given as
  `{kind,x,z,radius,height}`. Choose mesa, spire, crater or volcano.
  Areas flatten the land beneath them. Use `edge` rim for an enclosing slope,
  open for walkable exits, drop for plateaus or sea for islands. On sea edges keep
  play above 3.3 m and the spawn inland.
- Use `world.skyline` for distant silhouettes beyond the play boundary.
  Choose `coast` for headlands, `ridges` for hills, `city` for rooftops or
  `none` for a clear view. Sea defaults to coast. Drop and open stay clear.
- In the same plan, give each family of tall forms a model with `site:"trees"`.
  Choose `world.canopy` up to 30 spots, shared across those models. Use
  `site:"cover"` for groups along paths and around places. Tie variants to
  the first areas in order, like fallen blossoms by an orchard and empty
  seed pods by an abandoned mill. Keep essential clues at explicit positions.
  Keep both clear of gameplay
  by omitting at, area, face and also. Use `surroundings:true` and `at` for
  specific scenic pieces. Plan a skyline that belongs to the same world.

Use `world:"existing"` to preserve authored land or `world:"interior"` for
fully enclosed play. For small edits read the saved scripts in `models/src`.
Keep the creator's paths, shapes and placements. Never add a second ground,
sky or weather system. When a layer fails use the reported repair request
for that layer alone.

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
- Keep the opening action accessible from the planned spawn.
- Enemies and moving hazards keep their y on the ground: inside one area use the area's height; between
  areas move along the path with `pathHeight`. Do not send movers across open land or cliffs.
- Trigger areas for "reached the area" are the area's circle at its height, tall enough to catch a jump.
- After building, look from eye height in each area (view with from/lookAt at the area's height + 1.7 m)
  and once from above the whole world. Floating or buried objects are bugs.

## 4. Make each area a place

- Use local light sources where they support the planned atmosphere, such as a lantern above a gate.
- **Sound**: an ambience loop per area on an entity at its centre (wind on the summit, water in the gully,
  crows in the ruins), so walking between areas changes what the player hears.
- **Motion**: something moves in every area: a banner, a turning wheel, drifting particles, an idle
  creature. A still area reads as unfinished.
- **Set dressing**: cluster props around the area's purpose and its edge, keep the middle for play, and
  frame the path out towards the next landmark.
- **A reveal**: when a gate opens or a level is cleared, make the change visible from where the player
  stands: the barrier falls, the next landmark lights up, the sky shifts.
