# Scene generation trials

The editor produced the following results with fresh projects on main `6dff269c` and the
third development build `33307b1d`. Run the prompts in [the generation guide](SCENE-GENERATION.md)
with the same default assistant provider on each build. The candidate used all four experimental
flags. Both used the same local player and muted headless browser, one project at a time.

| Prompt | Main (s) | Candidate (s) | Land in parcels | Peak browser RSS in MiB | What was visible |
|---|---:|---:|---|---|---|
| Garden with a dog | 639.3 | 39.8 | 16 / 16 | 4003 / 4586 | Clear markings and head movement. Main also added fetch. |
| Convertible in rain | Timeout | 50.8 | 16 / 16 | 4584 / 4361 | Rain moved on restart. Main had richer reflections. |
| Giant treehouse | 723.5 | 94.1 | 16 / 16 | 5196 / 4173 | More visible trees. The trail stopped short of the stairs. |
| Snowy village | Timeout | 57.5 | 25 / 16 | 4892 / 3971 | Snow fell after startup. The distant gate was partially hidden. |
| Observatory | 667.2 | 59.7 | 30 / 16 | 4488 / 4029 | Failed composition. The player started inside the building. |
| Underwater city | Timeout | 131.0 | 36 / 16 | 5009 / 4503 | Jellyfish moved. The sky was visible beyond the dome. |
| Brass spyglass | 84.8 | 35.2 | 16 / 16 | 4406 / 4367 | Leather and brass were legible on the stand. Over 30 s. |
| Animated dog | 156.5 | 33.8 | 16 / 16 | Missing / 3314 | Clear coat and socks. Tail movement was subtle. |
| Green enamel lantern | 73.7 | 30.8 | 16 / 16 | 4215 / 4176 | Visible beside the avatar. Too small to judge at spawn. Over 30 s. |

For the last row use “Make a green enamel camping lantern with a curved brass handle.”

The timer starts at Send and ends when Play reports success. It includes up to two seconds
between checks for assistant completion, screenshot capture, saving, a project ZIP export,
build and player startup. The assistant alone had a 720 s cutoff. Main finished the forest
response before that cutoff. A timeout preserves a partial project without a completion time.
RSS sums browser processes and can double-count shared pages. Pairs list main first.

This is a diagnostic sample. Content differed even on equal land. Three land sizes changed,
and main generated more gameplay in some scenes. A single reviewer compared player images
with randomized labels after seeing some earlier examples. These times do not establish
equal content, a consistent speedup or player enjoyment. All 49 exported candidate GLBs,
including prior revisions in those nine projects, passed Khronos validation. That check
does not measure visibility, identity, reachability or motion in Play.

For the spyglass, the specialist writer took 12.5 s and review took 4.9 s. Browser model
export took 263 ms across both exports. The 35.2 s total also includes coordinator work,
preview, placement and startup. Subsequent changes to direct drafting, sightlines and
automatic placement need their own measurements. Do not attribute these results to them.

## Follow-up on prop drafting and gameplay

These were fresh projects on a later development build, before the planner could start
script writers directly and before the primary hold fix. The game trials have no paired
main results. Their different prompts make them unsuitable for calculating a speedup.

| Trial | Assistant | Send to Play | Peak browser RSS | Observation |
|---|---:|---:|---:|---|
| Same spyglass prompt | 22.2 s | 30.7 s | 3581 MiB | Direct draft. Review took 8.0 s, model exports 205 ms. Small in the opening view. |
| Lighthouse rescue | 186.9 s | 195.4 s | 3682 MiB | Two route boards and progress visible. The starting camera faced away from the lighthouse. |
| Earlier treasure hunt | 435.4 s | 445.4 s | 3747 MiB | Missed the six-minute target. About 291 s of coordinator work ran without overlapping tools or model generation. |

The lighthouse prompt was “Build a replayable lighthouse rescue game on a rocky island where
I can either repair a signal beacon or train a messenger gull to save a stranded crew. Make
my choice matter, show my progress and let me try the other route on the next run.”

The earlier prompt was “Make a pirate treasure hunt on a tropical island. Hide three clues,
give me a treasure chest to unlock and let me play again.”

The rescue project used a custom script, which took 58 s to write. It referenced ten models
with four animation clips in total. The timings end at Play.

After reimporting the unchanged ZIP, a separate desktop playthrough selected the gull route,
collected the fish, held E for three training actions and released the gull. The game reported
a 41 s rescue and a gold star. The next round offered the beacon route and retained 1/2
progress. The counter label wrapped and the avatar obscured part of the training prompt.
The second route and player enjoyment remain unverified. This trial does not test Task Point.
