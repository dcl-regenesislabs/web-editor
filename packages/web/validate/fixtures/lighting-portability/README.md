# Fixed-time lighting comparison

Use a disposable project containing a textured model and floor, with no other
lighting script. Keep the camera, model and materials unchanged during the comparison.

1. Set top-level `skyboxConfig: { "fixedTime": 43200 }` in `scene.json`. Build and
   play. Capture the desktop and actual mobile views after loading settles.
2. Stop. Copy `ComparisonLighting.ts` to `src/scripts/`, attach it to one entity,
   leave `fixedTime` at 43200 and rebuild. Play and capture both views again after
   the sky transition settles. The script's component targets the root, even
   though its attachment entity does not.
3. Compare the paired captures. Record runtime versions and observed sky and
   material changes. If the initial client clock is already noon, repeat with
   midnight (0) in both metadata and the script parameter; a matching fallback
   clock can hide the metadata gap.

This is the script used in the saved same-apple comparison: mobile runtime
`e891546` stayed dark with noon metadata alone and changed to daylight with the
root component. Desktop runtime `bed5ad0` looked similar in both noon captures.
The editor's build preserved the metadata; no engine or compiler was patched.
Evidence and unchanged asset hashes are in the parent workspace's
`harness/.state/game-generation/asset-sourcing-research/`.

This fixture checks fixed-time control. It does not establish identical renderer
output, physical-phone performance, dynamic-light support or deletion behavior.
Use stop/edit/build between variants; removing a script during play is not an
authored scene change and does not reliably remove a component it created.
