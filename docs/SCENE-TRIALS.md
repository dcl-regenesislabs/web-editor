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

These fresh projects span multiple later development builds. The spyglass, rescue and
earlier hunt predate the planner launching script writers directly and the primary hold fix.
The game trials have no paired main results. Their different prompts make them unsuitable for calculating a speedup.

| Trial | Assistant | Send to Play | Peak browser RSS | Observation |
|---|---:|---:|---:|---|
| Same spyglass prompt | 22.2 s | 30.7 s | 3581 MiB | Direct draft. Review took 8.0 s, model exports 205 ms. Small in the opening view. |
| Same green lantern prompt | 16.9 s | 24.2 s | 3847 MiB | Direct draft. One 52 ms model export, 5.3 s review. Tiny at spawn. |
| Lighthouse rescue | 186.9 s | 195.4 s | 3682 MiB | Two route boards and progress visible. The starting camera faced away from the lighthouse. |
| Fresh treasure hunt | 91.7 s | 95.9 s | 4507 MiB | 16 parcels and seven placements. The bright red terrain beyond the shoreline remained visible. |
| Earlier treasure hunt | 435.4 s | 445.4 s | 3747 MiB | Missed the six-minute target. About 291 s of coordinator work ran without overlapping tools or model generation. |

The lantern's separate project export, build and Play startup took 0.39 s, 3.21 s and 2.34 s.
The other 1.34 s after assistant completion includes harness work. Only one of these two
prop runs met the 30 s target. Neither used the later terrain changes.

A later offline check of the 11 candidate ZIPs in the comparison found 76 generated GLBs,
including earlier versions. The main scene files referenced 48. Twelve of those files had
14 animation clips with changing transform keys. Ten clips had a saved Animator state set
to play. The two chest clips and two bird clips had no saved autoplay state. They need
gameplay triggers. These counts do not measure scripted playback, particles or visibility.

The lighthouse prompt was “Build a replayable lighthouse rescue game on a rocky island where
I can either repair a signal beacon or train a messenger gull to save a stranded crew. Make
my choice matter, show my progress and let me try the other route on the next run.”

Both treasure hunts used “Make a pirate treasure hunt on a tropical island. Hide three clues,
give me a treasure chest to unlock and let me play again.”

The fresh hunt used a single script and a smaller site than the earlier one (36 parcels and
23 placements). One clue writer exhausted both attempts before a later edit supplied the model.
All nine GLBs in the ZIP passed Khronos validation. After import, the player read three scrolls,
unlocked the chest and reset progress to 0/3. Two walks stopped short before the next move
reached the second clue. The first prompt appeared in the bottom HUD, clear of the avatar.
This run preceded winding trails. It cannot establish a speedup from parallel script writing.

The rescue project used a custom script, which took 58 s to write. It referenced ten models
with four animation clips in total. The timings end at Play.

After reimporting the unchanged ZIP, a separate desktop playthrough selected the gull route,
collected the fish, held E for three training actions and released the gull. The game reported
a 41 s rescue and a gold star. The next round offered the beacon route and retained 1/2
progress. The counter label wrapped and the avatar obscured part of the training prompt.
The second route and player enjoyment remain unverified. This trial does not test Task Point.
