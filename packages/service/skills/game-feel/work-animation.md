# Work animation

For a player or worker operating a tool on a target: chopping, hammering, cooking, repairing.

For sustained manual work, coordinate the worker's body, tool and contact with the target: hands operate
the knife at the board, or the hammer meets the workpiece. An idle worker beside a moving tool is an
unfinished action. Automatic processes instead animate their mechanism or material, such as a cooker
simmering without a nearby worker. Read animations-tweens for prop motion.
Use the [game design action choices](../game-design/SKILL.md#player-body).
Work Station and Resource Node already play their selected animations.
For a custom controller choose an importable clip by description, checking
facing, distance, hand height and tool motion. If the pose differs,
[create avatar motion](avatar-motion.md). Use the returned path with
`playAction` and `stopAction` from `./runtime/avatarAction`. Report an unseen
pose as unverified.

For Work Station props, `stationActivity(name)` from './runtime/carry' reports whether work is active,
its input/output kinds, worker and progress. It distinguishes paused hold work from timed work. Map this
state to named model clips or supported effects; inspect the returned build clips before wiring Animator.
Start and stop effects from the existing gameplay state; do not add a second authority or work timer.
Cancellation, moving away, losing authority and restarting must stop the animation and looping audio.
Avatar playback belongs to the local worker: compare the active station's worker with the local player,
and change playback only when that state changes. Do not animate every player's avatar because one station
is busy. Keep gameplay progress independent of emote completion.
