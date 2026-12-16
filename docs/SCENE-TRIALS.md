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
