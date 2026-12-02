# Prefab parenting regression

Use a new blank project and send the `tool` and `args` in [request.json](request.json)
through the browser editor's automation tool. The scene contains a blue platform,
a chair and a trigger. The platform has a 90° rotation and a scale of `(2, 1, 2)`.

1. Inspect `Attached Chair` and `Attached Trigger`. Both Transforms must name the
   platform's entity ID as parent. The chair's local position is `(0.5, 0.5, 0)`;
   its world position should be approximately `(4, 1, 3)`.
2. Capture `view` from `(9, 5, -3)`, looking at `(2, 0.5, 2)`. The chair belongs on
   the blue platform. Before the fix it was near the scene origin, parent 0.
3. Move the platform +2 m on X with `scene_request` `move`. Both attachments must
   move +2 m in world space while retaining their local transforms. Undo and redo
   that move; inspect again. Save/reload and verify the hierarchy persists.
   Also undo a newly placed prefab, wait for autosave, redo it, then save/reload.
   Both its root and internal children must survive. This catches a separate history
   bug that restored an entity visually but excluded it from subsequent saves.
4. Place a trigger with `parent:"Missing platform"`. It must report the missing
   parent and add no entity. Place another under `Platform` with position omitted;
   it must use the parent's origin rather than the camera drop point or ground lift.

`parent` accepts an entity name or ID string. Position and scale are local when
the parent is nonzero. Omit `parent`, or use `"0"`, for normal root/world placement.
Unknown, reserved and screen-UI parents are rejected before placement. The same
placement path handles project and library prefabs, including their internal children.

This fixture proves editor placement and persistence; it does not prove game quality
or physical-phone controls.
