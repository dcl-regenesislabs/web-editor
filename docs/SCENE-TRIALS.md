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

| Garden on main | Garden on the candidate |
|---|---|
| ![Player outside the garden gate on main](scene-trials/garden-before.jpg) | ![Player facing the dog and a ball on the candidate](scene-trials/garden-after.jpg) |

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

An offline check of 12 candidate ZIPs, including the greenhouse, found 91 generated GLBs
including earlier versions. The main scenes reference 58 of these. Eighteen of those files
have 21 animation clips with changing transform keys. Sixteen clips have a saved Animator
state set to play. The two chest clips, two bird clips and flower bloom require gameplay
triggers. These counts do not measure scripted playback, particles or visibility.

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

## Isolated replay check

Two separate projects used the same two Task Points with generated dial children. The
editor returned separate root IDs and model IDs. In both runs the player used Dawn,
replayed there, walked to Dusk and used it. Server state showed one win and no active
victory after replay, then two wins with both ending names recorded. The original replay
text clipped through the first dial. In the revised build it appeared in the HUD below
the confirmation. The [reproduction steps](SCENE-GENERATION.md) use ordinary prefab
settings. These were scripted checks of the editor and runtime, excluded from generation
timings.

| Prompt obscured by the dial | Prompt in the HUD |
|---|---|
| ![Dial hiding the replay prompt](scene-trials/task-before.jpg) | ![Replay prompt below the completion message](scene-trials/task-after.jpg) |

## Moonlit greenhouse

“Build a moonlit greenhouse game where I can wake a giant sleeping flower with sunlight or
rain. Let me choose which one to collect, show my progress, and unlock a third way to make
it bloom after I win and play again.”

The branch took 204.2 s from Send to Play on 16 December 2026 at 01:09 UTC. The assistant
used 198.3 s, with 98.3 s in the coordinator alone, 29.1 s in background models alone,
11.3 s in other tools alone, 44.9 s overlapping and 14.6 s outside those spans. During
74.1 s of model work, 34.6 s overlapped the coordinator. Export took 0.74 s, build 0.46 s
and Play startup 2.19 s. Peak browser RSS reached 4,720 MiB. There were 26 placements on
16 parcels and 15 generated GLBs including revisions, with no validator errors or warnings.

Two attempts at a planter took 20.7 s before failing. A later job for it took 39.1 s and
succeeded. Their durations overlap other work. The trace did not preserve the failure
reason. The game used Sky, Ambient Particles and a custom GreenhouseBloom script. This run
predates single-script background scheduling, rejected draft recovery and the animation
review changes. There is no paired main run for this prompt.

In the unmodified ZIP, the rain route took six drops. The win survived replay and Moonlight
became available. The foreground was dark and sparse. At the reward the glowing center hid
the petals. Neither the other routes nor independent player enjoyment were assessed.

Rebuilding the original flower script unchanged on a blank site reproduced the clip with
a 0.22 m center radius at full bloom. The original export measured 1 m at the same scale
key. In Play the purple petals remained visible. The studio sheet sampled Sleep and Bloom
in 129 ms. This isolated check used a different camera and daylight. It is excluded from
AI generation timings and did not change the saved game.

## Animated reward on replay

A separate editor project connected a Task Point to the Rise clip on its direct model
child. E lifted the orb from the dial. A second E started a replay and preserved the win.
Stopping the clip with a reset flag left the orb above the dial in the player. Holding the
first frame at zero speed put the orb back in the dial. Both projects had identical
geometry, keyframes and player input. This is a runtime check outside the timing sample.

## Standalone display follow-up

Two fresh 16-parcel projects on 16 December 2026 used the editor's normal prompt entry
and the four experimental flags. Both entered Play without runtime errors and had no
missing files or Khronos errors or warnings. These are additional branch observations.

| Prompt | Assistant | Visual review within assistant | Send to Play | Peak browser RSS |
|---|---:|---:|---:|---:|
| Make a weathered brass spyglass with a leather grip. | 21.97 s | 9.14 s | 28.67 s | 3,494 MiB |
| Make a red enamel twin-bell alarm clock with a brass handle and a cream dial. | 18.93 s | 4.43 s | 26.38 s | 3,322 MiB |

The spyglass display used a 3.39× instance scale. The leather grip and stepped barrel
were visible from spawn. One end crowded the avatar. Compared with the earlier 30.75 s
trial, the assistant saved just 0.24 s. Most of the difference was outside the assistant.
Review used medium effort and edited the export.

The clock used a later build with additional space for wide displays, updated mapping on
curved surfaces and low review effort for static drafts with no visual warnings. It used
an 8× instance scale. The hands and brass handle were legible. The red finish was hard to
see from the front. Review made no edits. ZIP export took 0.39 s, build took 3.22 s and
Play startup took 2.31 s. Prompt differences preclude a speedup claim. The clock is the
first run whose coordinator spans include waiting for the first response event. Previous
traces can attribute that wait to other time. Send to Play always includes the wait.

## Trail and landing

A fresh run of the giant treehouse prompt with aligned entrances took 81.29 s from
Send to Play on 16 parcels. The assistant took 72.37 s, ZIP export 0.91 s, build
3.30 s and startup 2.30 s. Peak browser RSS was 3,664 MiB. The five GLBs passed
Khronos validation. The camera cropped the crown. Layout and geometry differed
from the 94.1 s trial.

The player followed the trail to the level approach at 2 m. After importing the
unchanged ZIP, a walk through 26 waypoints from spawn finished on the porch at
7.98 m. The door was decorative and a continuous rail crossed it. Reimport and
walking are outside the generation time.

A separate editor check used the example in the [generation guide](SCENE-GENERATION.md)
with a 2 m wide ramp and the optional platform. For the obstructed version, omit the
platform and use a custom circular deck with a complete rail of radius 3.5 m at 7 m
height. Only the complete ring triggered a landing obstruction warning. Both models
reported a texture count advisory. This check exercised the audit and platform added
after the trial. The forest project remains unchanged.

## Planted trails and dense canopy

Two direct requests in fresh editor projects used the same meadow, seed 761340,
64 × 64 m, switchback, 2 m rise, 9 m clearing, pond, 34 trees, fern border,
density 0.9 and clear weather. The first bend had bare ground on both sides.
With the planting and UV changes, grass and ferns framed the path from the
first turn and the leaf clusters had finer edges. The hillsides still looked open.

| Measure | Earlier | Planted |
|---|---:|---:|
| Ground and detail builds | 389 ms | 337 ms |
| Full district request | 1,897 ms | 1,992 ms |
| Triangles in both layers | 155,284 | 157,104 |
| Both layers in KiB | 7,612 | 7,986 |

All three GLBs in each project passed validation. The total request took 95 ms
longer in this pair. Direct requests omit the assistant and Play startup.

## Failed preview publication

In a disposable blank project, append an incomplete declaration to the entry
script, confirm compilation fails, then build a small box model. Restore the
script and rebuild. Run this once per version. The browser receipt for the same
model path took 10,506 ms before and 711 ms after the change. Both runs warned
that the preview was pending. Both compiled after repair. The respective model
builds took 32 and 30 ms. The new run spent 337 ms waiting for the content map.

In the repaired project, repeat the trail settings above with autumn, falling
leaves and 96 requested trees. The request took 2,799 ms. Ground and details
took 152 and 86 ms to build. Both appeared in the content map and Play showed
the winding path framed by trees. The four GLBs passed validation. This run
preceded extraction of the file saving helper into its own module.

## Courier race

“Build a replayable courier race through an autumn forest at sunset, with a safe
trail and a risky shortcut to a clock tower, medals and a personal best to beat.”

The first run took 269.74 s from Send to Play on 36 parcels. The assistant took
263.46 s, ZIP export 1.17 s, build 0.46 s and Play startup 2.10 s. Peak browser
RSS was 4,246 MiB. Nine model jobs occupied 73.19 s of wall time including
overlap with the coordinator and one retry. All 18 GLBs passed validation.

Walk to the red mailbox, press E and pass it on the left. Follow the lanterns
past the mill and ridge to the tower. Two checks on the unchanged ZIP recorded
a three-second fall penalty with respawn and a 30.134 s gold finish with a new
best. Neither check counted toward generation. Finishing the shortcut, keeping
the best time across sessions and player enjoyment remain unverified.

The route was legible but the forest was sparse and a floating action label
clipped through the mailbox. The race predates the dense forest changes, the
native pointer guidance and the early return on a failed publication. The older
trace cannot isolate publication time or show how much this game would save.

## One-line kitchen test

On `e1c5923d`, the prompt “make an overcooked game” produced an original game,
Harbor Rush Kitchen. One empty project, one Send, low coordinator effort, Model Studio
and Scene Kit enabled. No scene edits or follow-up prompts. Timed in headless Chrome
on an Apple M4 Pro using the editor and local project service.

| Measurement | First trial |
| --- | ---: |
| Send to assistant completion | 417.6 s |
| Send through project export, build and Play start | 422.0 s |
| Peak summed browser RSS | 3,625 MiB |
| Two plan calls | 82.3 s |
| Two script writers in parallel | 255.2 s |
| Ten model jobs nested inside the script window | 44.2 s |
| Script time after the last model | 173.0 s |

**Failed the six-minute and playability targets.** The default spawn was 0.50 m high on
a path at 1.075 m. Two walks towards the opening bell stopped near spawn. The kitchen
stayed idle. The model set contained a moving bell, static equipment, two kinds of
produce crates and a distant garden. The scripts defined a preparation timer and steam.
No scene emote was imported or triggered. No successful cooking action was observed.

| Finding | Pipeline change | Proof to require |
| --- | --- | --- |
| The kitchen occupied 24 parcels and started far from the bell | Allow camera-sized games with progression and no forced journey | A readable, reachable first action |
| The assistant wrote 1,038 lines in the main script | Start independent scripts and models together, share behaviors, measure every writer | Lower elapsed time and correctly connected modules |
| Held and timed equipment stayed static | Bind an active-work clip on a Work Station and validate actual keys | Observe work, release and completion in Play |
| The avatar spawned below the path | Sample exported terrain when writing assistant spawns and report low existing points at build | Walk from spawn in a fresh project |

The exported project reproduced the height warning in memory. The proposed height was
1.18 m. The original scene was left unchanged.

### Repeating the exact prompt in empty projects

These are successive development builds on the same machine. Each started from one
Send. None received a correction prompt. The timings overlap across writers.

| Build | Assistant | Through Play | Peak RSS | Script wall | Model wall | Both active |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7ba26d70 | 142.1 s | 148.1 s | 3,897 MiB | 29.6 s | 46.6 s | 28.4 s |
| 27e3c9c0 | 198.6 s | 204.9 s | 3,876 MiB | 32.5 s | 71.6 s | 31.3 s |

The second game used Pickup Item and Work Station. Player input changed Tomato
to Chopped Tomato. The model set contained no equipment clips. Eight visual
children retained their original box's 0.45 m offset above the floor. The next
build preserves floor contact for foot-origin models on grounded child boxes.
Combined orders now use existing visual slots on these two built-ins.

The third game had 18 placed GLBs with 305,102 triangles. The six station models
started at local y = 0. The two boards had Chop clips and the stove had Simmer.
A native pointer click on the bell started a shift. E picked up a tomato and put it
on Board A. Holding F produced Chopped Tomato. E took it to the stove, where it
turned into Tomato Soup. The serving pass awarded 22 points and a 1.5× streak.
Reopening the untouched ZIP for a separate check showed the avatar leaning during
two holds, with progress preserved across the release. The hands fell short of
the food. Active tool contact, a second player and an entire round remain unverified.

| Finding | Next change | What to inspect |
| --- | --- | --- |
| Both writers imported from the wrong runtime directory | Resolve known kit imports on new scripts, preserving existing modules | No correction edits for the same imports |
| The first hint kept asking for produce during processing | Feed the writer station activity and held state guidance | The current task and objective should agree |
| A bare wall left default scenery exposed | Add reusable paneled and glazed wall sections to the model toolkit | Check enclosure, lighting and sightlines from the player camera |
| Only one frame during each key hold fit the tool result | Size hold frames separately and sample different phases | Check a pair during work and one after release |

The second and third trials both reached Play within six minutes. The third was
56.8 seconds slower than the second. These generations differ in design and
complexity. The samples cannot establish a consistent completion time.

### What the extra frames caught

In the fourth project (`6373d6b9`) the assistant took 147.0 s and the editor
reached Play in 152.7 s. Peak browser RSS was 3,991 MiB. The start control was
a small green cube beside the pass. The player picked up an item, processed
it and scored 20 points. Two views captured within a single hold showed a
change of arm pose **and an entire crate on the board**. The generator had made
the item source look like a produce stand. The carry system copied the stand
itself. All 111 GLBs in the first four ZIPs, including intermediate revisions
and emotes, passed Khronos validation with zero errors and warnings.

The next revision gives an explicit same-kind look priority over an endless
source on the hand, work surface and floor. The held model check now considers
the source if it has no separate look. In the editor, try an endless supply
with a one-metre model, then add a second Pickup Item with the same kind,
supply set to “look only” and a different palm-sized model. Check that the
warning clears and the fixture remains behind when the player carries an item.

The last three projects used the same two ingredients and transformations
illustrated in the guides. We removed the worked menu from the instructions
and kept the rules for work, timing, conflict and reward. Each project was
generated from scratch. Repeated designs can still arise from shared examples.

### A different menu

Run five (`2abdbc02`) went from Send to Play in 211.5 s, including 206.4 s in
the assistant. Peak browser RSS was 3,818 MiB. The player picked up a potato,
placed it on the board, held F, took the sliced potato to a fryer and served
chips for ten coins. The streak advanced to one. The game supplied eight
separate item looks. The hand-size check found no oversize source. The board
tool moved between two frames sampled during the hold. The frames did not
establish hand contact. The back wall looked bare. All 37 GLBs in this ZIP
passed Khronos validation, including intermediate versions and emotes.

| Finding | Pipeline change | Evidence still needed |
|---|---|---|
| First plan failed schema validation after 39.5 s. Next call took 34.5 s. | Keep the rejected draft for field corrections in the current turn and revalidate everything. | Measure the next natural rejection and retry. |
| The board model included permanent fish alongside the live item. | Give the model writer the runtime item position, including visual offsets, and reserve it for gameplay. | Inspect a fresh model at rest and at work. |
| Long shelves had little on them. | Add seeded shelving with a shared set of finishes to the browser model toolkit. | Check use and readability in a new interior. |

Script jobs occupied 21.6 s, model jobs 65.2 s and they overlapped for 18.1 s.
The coordinator ran alone for 120.2 s. These figures overlap and should not be
added to estimate wall time. A successful first order does not establish the
difficulty or variety of the later rounds.

### Noodle Rush

On `418d87e6` the same prompt produced an original noodle shop in 176.2 s.
Send through Play took 181.0 s. Peak browser RSS was 3,942 MiB. Script jobs
occupied 37.9 s, including 35.7 s concurrent with model jobs. Model jobs took
66.3 s. The coordinator ran alone for 96.5 s. Build took 0.49 s and Play
startup took 2.10 s. There were 20 placements of 18 distinct GLBs. The ZIP
contained 34 GLBs including revisions and emotes, all with zero Khronos
errors and warnings.

A schema error followed a 56.3 s plan call. The next call passed after 12.5 s.
Both calls together took 68.8 s, compared with 74.0 s in the previous trial.
The plans differed. We did not log raw tool arguments. These times cannot
isolate how much the repair path saved.

The player started a shift, placed a bowl, boiled noodles for seven seconds,
combined them with the bowl and delivered the order for 20 points. Holding F
turned a scallion into a sliced scallion. Both the arm pose and tool changed.
The board was clear of ingredients before placement. Two filled shelves used
the new helper. A large foreground lamp obscured part of the entry view. After
approaching from the side the avatar worked facing across the counter.

The first of six trials missed six minutes. The five later trials took 148.1,
204.9, 152.7, 211.5 and 181.0 seconds to reach Play. Four had observed scoring
deliveries. The trials span different commits, menus and project sizes. These
figures describe the sample. They do not establish a stable production rate.

### Save and reopen a single scripted placement

In a blank project add the movement and avatar emote permissions. Place a
Pickup Item named Material at (32, 0, 27) with kind Clay and endless supply.
Send a separate `placePrefab` request for a Work Station named Bench at
(35, 0, 27) with `mode` set to “hold to work”, `turns` set to “Clay > Tile”,
`seconds` set to 3, `workAnimation` set to “chop” and `faceWork` enabled.
Export immediately after the request and reimport the ZIP. Approach the
supply and press E. Walk sideways to the bench, press E, hold F for more
than three seconds and press E again.

Before the save fix the live bench had the right settings, but entity 514
in the exported composite was a counter with an empty recipe. The imported
bench offered only Take. The scripted placement had saved before applying
the settings. The fixed export kept the recipe and motion settings. The
original bench test and the subsequent checks are outside assistant timings.
A separate comparison of script paths and parameter values on all 82
script-bearing entities in the six cooking ZIPs found no differences from
their respective saved projects.

After reimport the player turned to face the bench on F, completed the
recipe and took the tile. The recorded feet remained at (35.07146, 0,
26.191952) before, during and after work. This verifies facing in the
local player. Hand contact at arbitrary distances remains unverified.

The facing option, save correction and relative neighbor positions for
writers arrived after the sixth timed trial. Its timing does not measure
their costs or benefits.

## Revisiting the observatory

On `a4a2db05`, “Build a steampunk observatory with working machinery.” took
72.4 seconds in the assistant and 81.4 seconds through Play on 16 parcels.
Peak browser RSS was 4,247 MiB. The observatory job occupied 46.8 seconds,
including 28.8 seconds of writing, 15.7 seconds of review and 0.52 seconds of
export. There was one correction. The player opened on a lit street facing
the dome. Play reported the Run clip looping and the export had 20 tracks.
All eight GLBs in the archive passed validation with no errors or warnings.

The original candidate opened inside the structure. This run took 21.7 seconds
longer and included three blocks of surrounding buildings. It uses the same
words and land size but different geometry. The surrounding round towers were
visibly repetitive.

### Varying the skyline

We kept the round towers and added rectangular storefronts with two sizes of
setback dome. To isolate this change we built the same district twice in
the browser without a landmark or an assistant call. Both runs used a
64 × 64 m city, seed 1427932722, crescent layout, autumn theme, clear sky,
brick facades, domes and density 0.6. The 19 buildings and starting camera
followed the same plan. The street view now mixes both silhouettes. The
upper windows and brick treatment still repeat.

| Measure | Before | After |
|---|---:|---:|
| Three building blocks | 287 ms | 286 ms |
| Building triangles | 81,740 | 82,192 |
| District request including delivery | 4,404 ms | 4,488 ms |
| Peak browser RSS | 3,992 MiB | 3,934 MiB |

Each archive had six GLBs with zero validator errors or warnings. The
request took 84 ms longer in this pair. One sample per version cannot
establish a speed difference. These times exclude Play startup.

## Clearing the entrance

The foreground light in Noodle Rush belonged to the room GLB. Scene bounds
could only identify the entire room. The browser now checks the individual
fixtures before merging and sends an observation to the existing reviewer.
The writer also has a paired lighting helper.

In two new editor projects we positioned the stall at (32, 0, 34), with
the avatar at (32, 0, 32) looking toward (32, 1, 36). We kept the original
shop shell script in one. In the other we replaced just the lighting loops
with four pairs of lanterns at the entrance and three rows of two shade
pairs across the room. Both tests omitted gameplay. Neither project used
an AI call or modified the original game.

| Measure | Original row | Paired lights |
|---|---:|---:|
| Fixtures | 16 | 20 |
| Room triangles | 38,384 | 25,984 |
| Materials | 9 | 8 |
| Model build | 141 ms | 124 ms |
| Full model request | 984 ms | 1,235 ms |
| Peak browser RSS | 4,157 MiB | 4,096 MiB |

The first room triggered the warning. In Play a bright bulb covered the
upper center of the view. The second cleared the warning and the sightline.
Both retained a budget advisory. The two GLBs in each ZIP passed validation
without warnings or errors. The request includes browser delivery and
excludes Play startup. This pair cannot establish a speedup or whether an
unaided writer will always choose appropriate lighting.

## Correcting model rows

Run `npm test -- packages/service/src/ai/prefab-plan.test.ts packages/service/src/ai/pi.test.ts`.
The 12-panel case supplies invalid coordinates in rows 2 and 9. A full
`retry` with all twelve corrected models takes 1,133 characters of compact
JSON. Sending both corrections with `modelRows` takes 227. The test also
repairs them separately to confirm the second error survives the first
edit. An integration test verifies that three distinct models from a
repaired order each start once.

This is a payload measurement. The earlier cooking trials recorded a schema
rejection without its field names. We cannot attribute those retries to a
particular field. The service now logs the rejected schema fields and
model count for future runs.

## Seventh one-line cooking trial

On `9cf15838`, the same prompt on a new project produced a sushi kitchen.
The assistant finished in 201.82 seconds. The editor reached Play in 206.75 s,
including 1.17 s for export, 0.43 s for build and 2.11 s for startup. Peak
browser RSS was 4,335 MiB. The plan passed on the first call in 39.49 s.
The coordinator spent 93.79 s alone. Script jobs took 23.03 s and model jobs
68.06 s with no overlap between the two groups. The first order for an
ingredient failed twice. A later order in the same turn recovered it.
All 39 archived GLBs passed validation with zero warnings and errors.
There were 23 placements of 20 distinct GLBs and four emote files.

The room used filled shelves, custom moving lanterns and fabric flaps.
The middle of the entrance was clear. The writer did not call the paired
lighting helper. The checkerboard, counter trims and shelves shared the
same finishes. Through the open frame the surrounding hills looked bare.

After importing the ZIP in a fresh project we clicked the brass bell, took
a fish, put it on the board and held F. The worker faced the board and the
item became sliced fish. We cooked rice for seven seconds, combined it with
the fish and served nigiri. The score reached 20 and the combo reached one.
The script includes a second recipe, a faster phase after 90 seconds and
a best score. We did not test the entire shift or long-term enjoyment.

Six of the seven trials entered Play in under six minutes. Median time
across those seven builds was 204.9 seconds. Five had observed scoring
deliveries. The seventh took 25.8 seconds longer than the sixth.

| Finding | Pipeline change after the trial | Verification |
|---|---|---|
| A model order followed station placement in a separate batch. | Carry successful station IDs, item height and work clip into the later writer and reviewer in the same turn. | Tests cover the root, surface, name, invalid parameters, deletion and next turn. |
| The fish hovered over a 0.90 m board with an item origin at 1.05 m. The tool was off to one side. | Sample the surface in the browser and flag vertical mismatches before review. Include the contact point in the tool brief. | The check covers a narrow tool above a broad surface. Lateral contact and the player's reach still require a player view. |
| A bin inherited the old box center 0.45 m above the floor. | Recognize small projections below a floor origin relative to the replacement height. | A separate bench reproduction kept both model hashes unchanged and removed the visible gap in Play. |
| Scripts and models ran at different times. | Existing plan scheduling allows both together when positions and behavior contracts are available. | No concurrency improvement was demonstrated in this run. |

The initial bin extended 0.05 m below zero. The reviewed model only
extended 0.002 m below zero. By then the primitive had been removed and
its offset retained. In the separate editor reproduction, the bench had
the same two base offsets. Both ZIPs passed validation on five GLBs each,
but both still pointed to the placeholder in the saved composite. Checking
the model files alone missed this export race.
The first and reviewed model builds totaled 127 ms before the change
and 129 ms afterward. These times exclude AI, placement and Play.

### Copy while a model edit is still pending

In an empty project, place a Work Station with a 1.05 m item height.
Use two consecutive buildModel requests on its visual child. Export as
soon as the second one resolves, before Play. Check the child in
`assets/scene/main.composite` for the second model's path and no
MeshRenderer, then import into a fresh browser profile and press Play.

Before this change all three immediate bench exports contained the model
files and kept the box. Both repeat exports now referenced the final
model on entity 514 at local y = 0. Importing the first repeat into an
empty project showed the same path on entity 514 in the running player.
The export itself took 486 and 481 ms, up from 441 and 440 ms. Combined
export, build and Play startup took 6.19 and 6.20 s, previously 6.57 and
6.65 s. These are two scripted comparisons, outside the prompt trials.

We compared GLB paths by entity ID in 64 earlier ZIPs against the projects
saved by the local service. The two lighting fixtures and isolated flower
test lost one placement each. All six environment pairs and seven cooking
trials matched. This check covers bindings in the main composite, not the
placement of dynamic objects by scripts.

Repeating all three affected exports preserved the bindings in the
lighting rooms and the flower's playing Bloom state. One flower attempt
timed out during editor startup while rebuilding the bundle. It was
retried separately.

### Tool alignment and texture stretch

The sushi station's script and a copy with only the pivot moved to the
center were built together on a blank site. Both used the same 1.05 m
item height, a 0.90 m work surface and a held action with the Chop clip.
The new clip check found at least 46 cm of lateral separation on the
first model. Moving the pivot cleared this warning. It also covered the
center of the board, hiding the gap from the initial surface test. The
revised test excludes the moving geometry and flags both low surfaces.

Nine sharp narrow strips on each model triggered UV warnings. Scaling
the tiled finish by face dimensions cleared them. Each model still used
2,356 triangles, seven materials and 12 textures. The first pair built in
100 and 105 ms, the repeat in 106 and 93 ms. Both ZIPs retained both
bindings in Play. All five GLBs in each passed validation. This isolated
experiment reuses one script to test the editor. It measures neither
assistant speed nor whether an artist will accept a suggested correction.
The stock 0.9 m placeholder and the 1.05 m default item origin are now
distinguished in the writer instructions.

## A game outside the kitchen

On `c050cebd`, send “Make a glassblowing game where I shape molten glass
into lamps for visitors and unlock new colors.” Use an empty scene. The
assistant finished in 198.05 s. Send through Play took 204.29 s at 5,049 MiB
peak browser RSS. The first plan took 70.26 s and contained 8,564 characters.
The two script jobs took 28.89 and 77.44 s. All six model jobs fit inside
that window, spanning 25.05 s. The final export, build and Play start took
0.91, 0.43 and 2.20 s. The ZIP had 11 GLBs including earlier versions, with
zero validator errors and warnings. The main scene referenced seven unique
models in nine placements. The furnace and visitors had animation clips.

In the reimported ZIP, click the furnace within six metres. Click the shaping
bench and click it again after about three seconds. Deliver to a visitor
asking for clear glass. The first good lamp earned five coins and the next
perfect one earned eight and a streak of one. Clicking the second pigment
from the left spent ten coins, left three and unlocked amber. Several
attempts to click through the thin bench frame had no effect. The first
two sales prove a timing reward and unlock. They do not establish lasting
enjoyment or balance at later tiers.

| Finding | Change or next check |
|---|---|
| Long plan and entry script | Record size per plan section. Supply named prefab roots and settings to script writers so the shared interface can omit repeated facts. Measure on future orders. |
| The script drew a glowing ball and a cylinder as the finished lamp. | Include crafted results in the initial model order. Reuse the authored Pickup Item through createItemDisplay for custom actions and gallery copies. |
| Gaps in the model missed clicks. | Specify a fitted pointer collider for open frames and retain native hover feedback. Verify the new target in another game. |
| The pavilion exposed bare hills. Three visitors stood in profile and looked identical. | Review sightlines, actor orientation and variation from the approach. |

In a separate scripted fixture, one hidden **look only** Pickup Item provided
a ceramic model to two exhibits. The same GLB path appeared on entities
513, 523 and 524 in Play. The two visible copies were three and four and a
half times the original size. The browser built the vessel in 67 ms without
an assistant request. Peak RSS was 4,525 MiB. All five GLBs passed validation.
This fixture exercises the helper and leaves the glassblowing game unchanged.

In a second fixture, the editor placed the source with a 90° turn around Y.
The exported composite retained that rotation. The source and both exhibit
copies had the same rotation in the live player snapshot. All five GLBs
passed validation. Service tests separately cover aiming two copies toward
one point and expressing nearby objects in a turned writer's local axes.

### What the player sees outside

In three fresh test projects we built the original pavilion script at
(32, 0, 32) with the player at the same position looking at (32, 1, 37).
The second and third runs appended one call to the district architecture
tool. Both used brick walls, mansard roofs, curb center (0, 0, 10),
floor counts [3, 2, 1, 3, 2] and seed 42. These were scripted comparisons
without an assistant call or gameplay.

| View | Triangles | Model build | Request | Peak browser RSS |
|---|---:|---:|---:|---:|
| Pavilion overlooking bare hills | 44,732 | 150 ms | 1,202 ms | 4,257 MiB |
| Five buildings with repeated entrances | 58,568 | 174 ms | 1,004 ms | 4,273 MiB |
| Same script after varying entrances | 57,788 | 187 ms | 1,065 ms | 4,399 MiB |

The central view now shows a striped canopy, a home with paired lanterns
and a shop with two window shades. Hills remain visible between buildings.
All three archives preserved the live model reference. Both GLBs in each
passed validation. The editor reported one possible UV issue and a model
budget advisory in all three. The final model added 37 ms to the build
and 142 MiB to peak browser RSS in this sample. Request time includes
delivery and excludes Play startup. These single observations do not
establish a change in end-to-end generation speed.

| Bare hills | Five buildings |
|---|---|
| ![Hills behind an empty pavilion](scene-trials/street-before.jpg) | ![Shops and homes visible from the pavilion](scene-trials/street-after.jpg) |

## A clock shop in a district

On `13c88165` send “Make a clock repair game where I fix clocks for
customers in a busy old town and earn better tools.” Start from an empty
project. The assistant took 213.76 s. Send through Play took 219.72 s at
5,070 MiB peak browser RSS. The editor exported the project in 1.18 s,
built in 0.42 s and started Play in 2.15 s. All 19 GLBs in the ZIP passed
validation without warnings. There were 18 placements of 14 distinct
models. Seven referenced models had animation clips.

A first plan was rejected in the models field. The next coordinator call
took 9.55 s. The accepted plan had 2,377 characters of design, 1,736 of
model orders and 2,247 of script instructions. The main script and HUD
writers took 101.37 s and 16.08 s in parallel. The nine model jobs ran
in a 41.30 s window inside the script work. About 60 s of script time
remained after the last model. Faster geometry alone would not remove
that wait.

On reimport, the player faced a counter against a street with autumn
leaves and lit windows. A click at an inactive slot did nothing. Clicking
the counter took the oldest order. Walk to the gear bench at (27, 0, 49),
click it, wait eight seconds, click again and return to the counter.
The recorded order moved through held, working, ready and fixed. Returning
it awarded ten coins and a 1.25× streak. Later orders, tool purchases and
balance were not tested.

The workbenches and customers had distinct rotations, but the three
customers wore the same outfit. The clocks showed their backs to the
player. The HUD tracked rewards and tools without explaining the next
bench. There were no avatar emote files. The assistant chose a full
district for the town.

The service was replacing the planned gameplay camera with the district
approach in every model brief. A later fix keeps both, limits the default
approach to the landmark and prioritizes the planned view for individual
pieces. Run `npm test -- packages/service/src/ai/pi.test.ts` to check that
two writers receive the same camera and palette. The original project
remains unchanged.

### Fresh run after the camera fix

On `b879fe85` the same prompt in an empty project took 219.81 s for the
assistant and 224.82 s from Send through Play. Peak browser RSS was
3,477 MiB. All 12 exported GLBs passed Khronos validation without
warnings. Play reported no runtime errors during the opening check.

| Before the fix, 13c88165 | After the fix, b879fe85 |
|---|---|
| ![Clock backs at the counter](scene-trials/clock-before.jpg) | ![Clock face above the stall at spawn](scene-trials/clock-after.jpg) |

The new stall faces the player. The HUD directs the player to a customer.
The new layout differs and took 5.10 s longer. These two runs cannot
isolate the effect of the camera change on speed or composition. The
upgrade loop was not tested. All four image pairs in this report were
captured in Play on an Apple M4 Pro using headless Chromium with Metal.
