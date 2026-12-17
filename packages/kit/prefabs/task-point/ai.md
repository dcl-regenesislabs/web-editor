---
prefab: task-point
---

# Task Point — AI guide

A named, nearby action with optional resource requirements and rewards.
The project copy is normally custom/task_point/ — check what is on disk.

## When to use

Use for discrete decisions, unlocks, trades, branching objectives and upgrades.
Choose another behavior for carrying an object or sustained work.

## API

Set the Name uniquely. Add a model on a child and give the player a clear approach.
E or the main phone button performs `verb` within `range` metres.
Set `requires` to a resource, `cost` to a positive integer and `spend` to true to
consume that amount. With spend off it checks the balance and keeps it.
Set `gives` and positive integer `amount` for a reward. An empty resource skips
that side of the exchange. Set `success` for a short confirmation.
Default `once` is true. For repeatable actions turn it off and choose
`cooldown` in seconds. Default `shared` is false for personal progress.
Set it true on every linked point for a shared team balance. Balances and
uses reset with each new round and on server restart.
Its balances are its own, not the Wallet's: a point can neither take nor give
Wallet coins. To sell an upgrade for coins the player keeps between rounds,
call `spendMoney` from './runtime/wallet' in your own script instead.

Set `after` to another point's exact Name to require its completion even if its
reward was spent. Combine it with a cost to gate a later action. The prompt
shows the prerequisite or current resource progress. Completed single-use
actions disappear from the nearby prompts.

For a missing resource, `needHint` adds a short clue to the count, e.g. “Try the reeds”.
Leave it empty when finding the source is the puzzle. Use the verb to signal a trade-off
before a player commits to a choice. Keep the prompt short enough for a phone.

Use `readyClip` to make a newly available action visible from the decision point.
For example, let a wind vane spin when the player can sail. It loops on one direct
GLB child only while the action is eligible, even outside interaction range. A choice
closes the other options and stops their loops. A replay can reveal a new route via
`afterWin`. Keep deliberate secrets still. If using both clips, give them distinct
names, the same moving parts and a common starting pose. For repeatable actions
allow enough cooldown to see the success clip before the ready loop returns.

Use the same nonempty `choice` group on mutually exclusive points. The first
successful selection closes the other options for this round. A failed attempt
does not commit. A repeatable winner can still be used. Give every alternative
a path to the goal. To rejoin branches, have each choice give the same resource
and require that resource at the shared destination. Keep the same `shared`
setting along the entire path.

Mark a winning point with `finish`. Alternate endings may each have their own
finish. Use `taskFinished(player)` for a personal victory or `taskFinished()`
for team victory. This persists until round reset. Show a win and provide a
replay action in the game's rules or set `replayVerb` on the finish.

With `replayVerb`, winning pauses Task Points for that player or team and
offers that verb at the winning point. Replay clears their balances, choices
and completed actions together. The win history lasts until Game Flow starts
a new round or the server restarts. Leave it blank for custom resets.
Do not combine this with a separate restart handler.

Set `afterWin` to the exact name of a finish with a replay verb to open a new
route on a later run. Keep the same `shared` setting. Give the player at least
one reachable finish on their first run. `taskWon(name, player?)` remembers
that ending and `taskWins(player?)` counts replayable wins, including repeats.
Omit the player for team state. Use `onTaskReplay(fn)` for immediate visual
resets. Read current state for late joiners. Other scripts, props and player
positions do not reset automatically.

For an animated reward, set `successClip` to the exact GLB clip name. Put one GLB
directly under this point. The point owns its Animator. The clip plays once on
accepted use and returns to rest on replay or round reset. Personal points
animate for the acting player. Shared points animate for everyone. A late
joiner sees the motion once if the point is already complete. For a different
idle clip, have only that clip playing in the authored Animator.

Read the module header in src/scripts/runtime/tasks.ts for the hooks.

## Do / Don't

Use the matching shared or personal balance to drive the HUD and lasting world
changes. Animate success where it happened. Never give the same reward again
in a second script. Make sure every required resource has a reachable source.

## Example

Name two different viewpoints and let each give one Bearing. The chart table
requires two Bearings and gives a Route. The player's choice of destination
and what a Route reveals belong to the game's own script.
