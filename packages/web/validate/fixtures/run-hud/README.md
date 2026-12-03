# Run Progress HUD regression

This fixture uses the same shared HUD as the Run Progress prefab. It needs no
server or generated models.

1. Create a blank scene. Copy `RunHudFixture.ts` to `src/scripts/` and attach it
   to an empty entity through the Script component. Build the scene.
2. Run the assistant's `mobile_check` tool. Both the HUD and completion modal
   must pass, with no unmeasured text or press targets. Before the fix they
   reported eight and eighteen unmeasured nodes respectively.
3. In Play, press E to show results. Click **Run again** and check that the HUD
   returns with **Restarted**. Press F to switch between Full and Big timer;
   check both layouts on desktop and through **Preview → As a phone**.
4. On the phone preview, use the primary action to show results, then tap
   **Run again**. Text must be readable and the button must remain inside the
   panel. The secondary action switches the timer layout.

The render-tree regression is runnable without a browser:

```sh
npx vitest run packages/desktop/src/prefabs/run-hud.test.ts
```

That test checks measurable labels and targets, minimum phone sizes and replay
callbacks. It does not replace the runtime layout check or phone screenshots.

## Actual mobile touch tool

With this fixture open, inspect `view` with `target:"mobile"` and
`openIfClosed:true`. Wait until the loading screen is gone. These `playtest`
arguments exercise the default 1600×720 layout (inspect again if it changes):

```json
{"action":"touch","touches":[{"x":0.885,"y":0.833}],"durationMs":150,"view":true}
```

The primary button must show results. Tap **Run again** at `{x:0.602,y:0.708}`;
the running HUD must return with **Restarted**. Then test a held joystick:

```json
{"action":"touch","touches":[{"x":0.163,"y":0.734,"moveTo":{"x":0.163,"y":0.61}}],"durationMs":1500,"view":true}
```

Inspect the timed frames for displacement and running motion, then release. Add
a second contact at `{x:0.782,y:0.882}` to switch the timer while moving. Drag from
`{x:0.7,y:0.5}` to `{x:0.84,y:0.5}` to check the camera. Repeat in a detached preview,
including a scene UI tap after Escape. Minimize/restore or close during a five-second
hold: the pending gesture must fail and must not resume. For scene reload, change
the fixture notice and rebuild while input is held; an unchanged build does not
reload. Restore the fixture afterward. Dispatch success alone is not a passing check.

## Desktop walking with an embedded phone preview

Keep the fixture unchanged and open the mobile preview embedded over the desktop.
Start a desktop playtest, then run:

```json
{"action":"steps","steps":[{"action":"walk","to":{"x":8,"y":0,"z":13}},{"action":"walk","to":{"x":12,"y":0,"z":13}},{"action":"walk","to":{"x":8,"y":0,"z":13}}]}
```

All three walks must finish within the controller's arrival tolerance. Before the
activity correction, the covered desktop ran at about 5 FPS and all three stopped
short on this open floor. Normal viewport activity made them pass. During a desktop
playtest, the engine now uses its normal frame policy; after the tool returns or
is canceled it resumes the current preview policy. Native mobile touch must leave
the covered desktop cap in place. No engine settings or fixture source edits are needed.
