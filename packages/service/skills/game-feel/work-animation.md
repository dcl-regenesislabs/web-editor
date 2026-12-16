# Work animation

For a player or worker operating a tool on a target: chopping, hammering, cooking, repairing.

For sustained manual work, coordinate the worker's body, tool and contact with the target: hands operate
the knife at the board, or the hammer meets the workpiece. An idle worker beside a moving tool is an
unfinished action. Automatic processes instead animate their mechanism or material, such as a cooker
simmering without a nearby worker. Read animations-tweens for prop motion and the avatar-animation guide
for a player pose. A progress bar or successful state change does not establish either kind of motion.
Choose a compatible pose with the game's first build. If the available clips cannot perform the action,
report the missing motion as a limitation; do not silently replace it with a floating tool.
For avatar work, first search `asset_request` with `action: "search_animations"` and the action or pose.
A result with `source: "built-in"` is an explorer emote:
play it with the returned call, nothing to import. Any other result needs `import_animation` with its exact ref,
which supplies a local `_emote.glb` for `triggerSceneEmote`; declare the returned permission and build. These
are existing clips, not generated rigs. A name does not say what a clip does: an emote called "hammer" can be a dance,
and a working pose may put the hands above or below this game's countertop. Choose by the search result's
description and match facing, distance, hand height and tool motion to the action. Report an unseen
pose as unverified.
For Work Station props, `stationActivity(name)` from './runtime/carry' reports whether work is active,
its input/output kinds, worker and progress. It distinguishes paused hold work from timed work. Map this
state to named model clips or supported effects. Inspect the returned build clips before wiring Animator.
For custom loops, remember the last `motionId`. Restart on a changed ID, stop and clear it
when absent. A new item can arrive without an idle frame. Award progress from server rules only.
Start and stop effects from the existing gameplay state; do not add a second authority or work timer.
Cancellation, moving away, losing authority and restarting must stop the animation and looping audio.
Avatar playback belongs to the local worker: compare the active station's worker with the local player,
and change playback only when that state changes. Do not animate every player's avatar because one station
is busy. Serialize asynchronous starts/stops so a delayed stop cannot cancel newly resumed work. Release,
walking interruption and rapid resume are the cases to write for; upper-body masking matters while moving,
not just in a stationary pose. Keep gameplay progress independent of emote completion.
