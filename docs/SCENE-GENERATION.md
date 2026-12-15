# Browser scene generation

Use a matching web bundle and local assistant service following [the web editor guide](WEB-EDITOR.md).
Generation uses the existing assistant session and the browser's Three.js workers. No separate
rendering service, Blender installation or model-generation account is required.

## Enable the experiment

Run the editor scene export once after building the scene. Build the web bundle with
`DCL_SCENE_KIT=1` to include the visual prefab catalog. Start the service with
`DCL_SCENE_KIT=1 DCL_MODEL_STUDIO=1 DCL_FAST_MODELS=1`. In a shell that launches the whole stack,
set those variables before launching it. Reload the editor after changing the bundle.
Leave `DCL_FAST_COORDINATOR` unset for the normal coordinator.

- Model Studio adds construction guidance and a review of eligible generated previews. A review
  can edit the generated source. The editor checks the source hash, model path and animation
  tracks before applying the revision. A failed review leaves the first export available.
- Fast Models uses lower effort for a first text-only draft. A correction can use a short patch
  against a saved script or a rejected draft. An ambiguous patch falls back to a full draft.
- Scene Kit adds layout planning, reusable props, district generation and background code writing.
  Behavior prefabs and visual props use the same editor catalog. Importing a visual recipe
  creates a normal project prefab. Copies reuse that project asset. The catalog and worker are
  covered by the editor bundle's integrity hashes.

## What gets saved

`build_models` orders distinct assets together. A five-color palette can be set on the first
batch. The service passes the palette to other writers in that conversation. A later batch can
override it. Use `also` for repeats of the same mesh. For matching a finished focal model, use
`styleFrom` on a subsequent batch in the same turn. Independent pieces can run concurrently.

Edit the generated script in `models/src/` to revise a mesh. The deployed GLB uses a hash in
its filename so a different export gets a new path. Materials from the shared library refer to
project textures. Custom paint and surface detail can be embedded in a model.

A district replaces untouched starter terrain. It saves the resolved seed, terrain, streets
and building groups as separate scripts. The planner reserves a plaza so a writer can add an
original landmark. If weather attachment fails, inspect the returned entity and files before
retrying attachment. Apply the spawn settings only after attachment succeeds. Existing projects
retain their authored weather and layout.

## Compare a change

Use fresh projects, the same provider, matched parcel dimensions and the same prompts on main
and the candidate. Keep the generated ZIPs. If the editor chooses different land sizes, flag
the difference and repeat on equal land before crediting a speedup. For example

- Make a Bernese Mountain Dog with a fluffy coat and a gently wagging tail. I'd like to see it up close.
- Build a rainy Victorian steampunk city with a working astronomical observatory.
- Create a traditional Japanese mountain village in falling snow.
- Make a pirate treasure hunt on a tropical island. Hide three clues, give me a treasure chest to unlock and let me play again.

Start the timer at Send. Record assistant completion, build, and Play separately. Note ZIP
export overhead if it occurs before Play. Record interrupted runs, errors and missing assets.
The service logs writer, review, browser export, preview and elapsed model times. Multiple model
jobs can overlap. Summing their times overstates the time spent waiting.

Compare the starting view before moving the camera. Walk toward the subject and compare the
same angle and distance. For weather, capture two views before any input and repeat after
Stop and Play. Check motion away from the avatar and confirm it follows the player. Reimport
the ZIP to check that saved sources, materials and scripts survive.

For an interaction, walk into range and press the advertised E or touch control. Confirm a change
in game state or HUD. The build can flag source files in `avatarMotion.aimedActions` that appear
to bind the primary action to a pointer hit alone. A player standing nearby can miss an aimed
collider. For proximity controls use the shared `interactPrompt` runtime and check range on the
server. Keep intentional aiming mechanics and test them with the reticle on the target.

For a game, try a locked interaction, earn its requirement, then use it. Check feedback,
interrupted actions, upgrades, later objectives and reset. Task Point checks distinguish team
and individual balances. For up to 16 points the editor explores spending choices up to 2,048
states before falling back to a conservative check. Custom scripts can add rewards outside that
analysis. A clean build cannot establish that an action is reachable in the world.
