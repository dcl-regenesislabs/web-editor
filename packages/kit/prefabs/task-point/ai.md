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

Set `after` to another point's exact Name to require its completion even if its
reward was spent. Combine it with a cost to gate a later action. The prompt
shows the prerequisite or current resource progress. Completed single-use
actions disappear from the nearby prompts.

Use the same nonempty `choice` group on mutually exclusive points. The first
successful selection closes the other options for this round. A failed attempt
does not commit. A repeatable winner can still be used. Give every alternative
a path to the goal. To rejoin branches, have each choice give the same resource
and require that resource at the shared destination. Keep the same `shared`
setting along the entire path.

Mark a winning point with `finish`. Alternate endings may each have their own
finish. Use `taskFinished(player)` for a personal victory or `taskFinished()`
for team victory. This persists until round reset. Show a win and provide a
replay action in the game's rules. The flag does not stop the round.

Read the module header in src/scripts/runtime/tasks.ts for the hooks.

## Do / Don't

Use the matching shared or personal balance to drive the HUD and lasting world
changes. Animate success where it happened. Never give the same reward again
in a second script. Make sure every required resource has a reachable source.

## Example

Name two different viewpoints and let each give one Bearing. The chart table
requires two Bearings and gives a Route. The player's choice of destination
and what a Route reveals belong to the game's own script.
