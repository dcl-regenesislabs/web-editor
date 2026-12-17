# Gameplay skills in the browser editor

The creator describes the experience. The assistant plans what the player can do, assigns work to the existing script and model writers, and checks the assembled scene. A build can tell us that a script exists. Only Play can show whether the action reaches the player.

## How the player changes strategy

The [collection trial](GAMEPLAY-FINDINGS.md#wildlight-field-journal) had six species
and a working finish. A single timing technique caught all six. The tracker directed
the player to duplicates, and server explanations disappeared before reaching the HUD.
The [garden trial](GAMEPLAY-FINDINGS.md#floating-garden--5cf9ed81) already paid coins,
but restarting the player left a crop behind. A purchase or a counter alone tells us
little about the next decision.

The earlier GDD already covered the opening, loop, setting, progression, feedback
and replay. Scene Kit now asks for a short `play` entry in the same `plan_game` call.
It names the first tactic, what changes, a later move, the cue the player can notice
and, when relevant, a choice on return. Select the primary activity by what the
player does. The [decision guide](../packages/service/skills/game-feel/decisions.md)
covers eleven activities. Combining them doesn't require multiple plans. Simple
visits can use atmosphere and end in a view. Older plans still load.

For example, the player can light a kiln to sell pottery. When the first order
opens a second flue, a split flame shows they can fire two glazes together.
The next decision is whether to risk both batches in the same firing. Art needs
the visible flame, the rules need both firing options, and the HUD needs to show
the consequence of mixing them. The helper for [competing objectives](../packages/kit/runtime-modules/pure/nextAction.ts)
can guide a player to the next visible opportunity. It takes availability and
distance from the game. Writers must exclude hidden, missing or exhausted targets.
It cannot discover paths or authorize an interaction.

Before launching work the service checks identical first and later descriptions
outside atmosphere. It also checks the first required purchase when the planner
provides fixed earnings in `progression.purchase`. Starting with 5, earning 6 net
and paying 30 requires five successes. Four chances are insufficient. With no
limit the calculation still reports the earliest purchase. If multiple successes
are needed, `meanwhile` must describe a choice available while earning or the
creator's intended repetition. `finalUse` names a goal that still benefits from
the last upgrade. The service checks presence, while the reviewer must judge
whether that goal is actually playable. Variable earnings,
other income and later purchases need game-specific review. Rejected Scene Kit
plans use the existing partial retry. These checks cannot judge fun or detect
paraphrases.

For collection plans that launch script jobs, `play.repeat` describes what happens
when the player tries the opening tactic on a later find after gaining access.
Give a recovery cue or record the creator's reason for a simple repeated action.
The service checks that the writer has this instruction. The [Tidesong trial](GAMEPLAY-FINDINGS.md#tidesong)
shows why an unlocked area alone can leave play repetitive. The [salvage trial](GAMEPLAY-FINDINGS.md#skyhook-salvage)
shows the same problem with an upgrade.

During the existing Play check compare the expected change with what the player
sees and can do. An optional `play.check` uses a specific `waitFor` path and value.
The observer needs the value to change from baseline. This reports a state
transition only. A screenshot, a timer, or success in a different branch cannot
demonstrate the player's experience. Record untested behavior separately.

### Design references

The bundled SDK references cover the opening loop, challenge, social design
and level design. The local guide turns them into decisions for the editor.
[Roblox onboarding](https://create.roblox.com/docs/production/game-design/onboarding)
informed the early playable payoff. [Lenticular Design](https://magic.wizards.com/en/news/making-magic/lenticular-design-2014-03-31)
informed the idea of teaching a readable move that later admits deeper choices.
[Spawn's FAQ](https://www.spawn.co/about/faq) and the [existing review](COOKING-GAME-REVIEW.md)
informed the focused Play check. [Decentraland's scene design guide](https://docs.decentraland.org/creator/scenes-sdk7/designing-the-experience/design-games)
informed the treatment of leaving and returning to a scene. Keep individual
progress, shared changes and transient runs distinct.

## Follow one request

Consider a ferry crossing where a storm changes the safe route.

1. The coordinator reads relevant skills and uses the existing `plan_game` call. It marks the storm and crossing as requested. A timed flood is its own proposal. Each moment has a trigger and a perceptible result. An owner names the script. A target names the model.
2. The route estimate compares ground distance through the planned areas with the straight line between the endpoints. At 10 m/s a 120 m route is only 12 seconds of uninterrupted running. A 20 m descent could allow about 120 m of forward glide with the assumed defaults. These estimates ignore terrain, gates, changes to movement and time spent making decisions.
3. The script writer for the crossing receives the shared design and a short passage about meaningful distance. A model writer for the ramp gets the moment of contact and guidance about the pivot. The HUD writer sees guidance about signals. The assignments run alongside each other. They share the tide clock through the existing interface.
4. For continuous rain or snow, set `particles` on a weather moment. Add `storm: true` for denser precipitation and crosswind. After fitting new terrain, the editor places one Ambient Particles prefab at the scene root. Each client follows its avatar. Traveling snow spans eye level so a runner can see it immediately. Already emitted particles keep falling in world space. Leave intermittent or local effects to the script or an explicit prefab.
5. The existing build inspects configured effects, script assignments and Run Progress markers. A missing assigned script contradicts the assignment. Moving the behavior to another file may be valid. An enabled emitter with a texture establishes configuration. Visibility, coverage and timing remain unknown until seen. Keep any confirmed correction inside the existing repair batch.
6. Use the existing desktop and phone views and, when applicable, the restart check. Wait for an earned value in game.state. A clock changing on its own cannot show that the passenger boarded. Report which requested outcomes the evidence leaves open.

The build compares the chosen particle type with the distinct configurations in the scene.
Snow cannot satisfy a rain check. Disabled or untextured emitters contradict the planned setup.
If a custom script draws the storm, leave `particles` out. Its visual result remains unknown until observed.

### Give players a visible choice

For a race, list the arrival first and finish last. Connect the two branches
to separate checkpoint areas. Put their gameplay effects in the design so
the server, client and HUD agree. The terrain builder follows any common
approach to the first fork and ignores dead ends. When two exits lead to
different checkpoints and both have room, it marks the first path in plan
order with a gold sun and the second with a cyan moon. Shortest-path sorting
does not change those assignments. No extra art job is required.

Read the confirmed mapping before labeling the choice. At the fork, describe
the advantage on each side. Grant the effect from the server's `gateId`
on crossing. Show the next objective immediately. For sky bridges, use the
reported point on the outgoing deck, including floor height. Check the
landing after gravity settles. A player who teleports into a gap can end up
back on the island with the benefit already spent.

For a timed obstacle, distinguish arrival from clearing it. On dry trails
the terrain can draw a bright stripe after the obstacle and report
`Gate.exit` to the server writer. The gate marks the approach. Wait for
`passed` from `race.sample(now, traps)` before changing the checkpoint,
reward or return point. The HUD should direct players over the stripe
and announce what they earned. A direct jump to that stripe must earn
nothing. Walk into a trap, confirm recovery to the earlier checkpoint,
then dodge it and cross. Keep the route, credit, time and best visible
after the finish until the player starts the next attempt.

For a traveling hazard the server, client and HUD share one Sweep.
The HUD reads the same timeline as the visible wall. A warning reports the
distance to the nearer edge along the direction of travel. A player above
the wall or beside it sees Clear. After a shield rescue the wall can be ahead.
For a pursuit the editor estimates arrival from the longer measured route at
6.5 m/s with turns. This is a starting estimate based on the island trial.
Adjust for different movement rules, blocked paths and required actions.

See the [floating island trial](GAMEPLAY-FINDINGS.md#floating-islands)
for what worked, the failed transfer and the separate SDK reproduction.

### What changes the cost

For a substantial shared game, set `split: true` on the main `Name.ts` job in `plan_game.modules.files` or `write_modules`. Describe both roles once and share state fields, request names, payloads and results in `contract`. The existing worker pool writes `NameServer.ts` and `NameClient.ts` at the same time. Both inherit the planned moments of `Name.ts`. Each exports a start function that returns an update function. The editor supplies the side dispatch in `Name.ts`. Attach that script once. Independent HUD jobs still use the ordinary interface.

This uses one extra writer call in exchange for overlapping work. Keep a single writer for a small mechanic or custom constructor inputs. The editor checks the three new file paths before starting, creates files without overwriting existing work, and omits the entry if a helper fails. A successful sibling stays editable for a focused repair.

When writers ask for game, carry or HUD layout references, the service reads each requested file once per batch. It removes known private implementation sections from the copy supplied to writers. Public declarations and usage notes come from the project's runtime. Unrecognized layouts, new exports inside those sections, and other files keep their original source. The editor's file reader and project files are unchanged.

Replaying full runtime reads from the 17-model bakery reduced reference text from 116,757 to 54,131 characters. The report's `runtimeReferences` counts text once per cached file per batch. These counts exclude other prompt text and do not measure tokens or elapsed time.

There is one planning call. Scene Kit requires one to eight concise moments in new plans. Saved older plans still load. Planning adds tokens. Writer guidance comes from one cached, local Markdown document with a maximum of 1,050 characters per script and 640 per asset. If the coordinator plans without a script batch, the same selector returns applicable techniques in the plan response. The trace records that delivery separately from a delegated writer and a voluntary skill read. No generation or network request is needed for delivery. The coordinator can still read an SDK guide when it needs API details.

Each relevant technique gets its first sentence before the writer receives longer examples.
Keep that sentence useful on its own. The delivery trace lists shortened sections in `compact`.

A short request can stay compact. A small mechanic that needs no new art or changes to the land may skip planning. Planning a journey requires thinking about where players can go. A journey, a three-stage economy and a timer are independent design choices. Repeated model instances share art while retaining distinct gameplay placements.

Timing is observational. Aim for eight minutes or less to Play and let the writer finish.
Keep slow runs and failures. The editor uses its existing service timeout behavior.

The game report records the first and last clean build and the first clean build that started with
an explicitly empty model queue. Older traces without queue information leave the third time unknown.
The queue can receive more work later. Neither a clear queue nor a clean build proves that the final
scene launched. Use the separate post-turn Play result for that comparison.

## Capability review

The generator pins [SDK Skills at 030dabd8](https://github.com/decentraland/sdk-skills/tree/030dabd8004f00d55fdff069d96f118192bda8e4) and checks the archive digest. The [selection rules](../packages/service/scripts/browser-skills.mjs) identify source sections and references. Only the generated files are readable at runtime. A new upstream directory stays excluded until selected. The editor adds its own guides to that same catalog.

| Source | Browser decision | Reason and replacement |
| --- | --- | --- |
| Models, rendering, lighting, animation, particles, fonts and camera | Keep SDK examples and selected references | The browser has model construction, a scene camera and SDK components. Model catalog rows are searchable data. Resolve them with findModels. |
| Interactivity, advanced input, player avatar and physics | Use supported input, movement and emote paths | Use native pointer feedback, scene clips and touch controls. Device behavior can differ. |
| Audio analysis and media | Keep playback and ambience guidance | Resolve clips through findSounds and addSound. External audio production steps are excluded. |
| Script components, runtime, multiplayer, authoritative server and optimization | Adapt examples | Use src/scripts/ and installed runtime modules. The assistant cannot install dependencies or open a second client. |
| NPCs | Include behavior selection and AvatarShape | Advanced navigation and HTN planning require additional dependencies. Ground routing cannot validate flight. |
| build-ui and sdk-scenes | Reference material only | The editor owns its scene UI guide, project layout and preview. |
| dcl-gdd and dcl-prototype | Selected references only | Use opening actions, challenge, cooperation and level design without an interview or a second prototype. |
| Scene feedback, retrospectives, deployment, publishing, reporting and migration | Exclude standalone workflows | These require access, consent or tooling beyond ordinary scene generation. Review examples separately. |
| Desktop bridges, composites, scene creation, wallets, wearables and avatar production | Exclude standalone workflows | Use the editor's project, prefab, model and animation tools when they preserve the outcome. Surface unsupported work. |

Run the [update procedure](../packages/service/skills/README.md) to regenerate the bundle and compare every catalog entry and section against a saved baseline. Inspect replacements when upstream sections change. The digest check deliberately stops unreviewed source changes.

## How to contribute a technique

Capture the player action, expected result, actual outcome and reason it failed. Check whether the coordinator read the guidance and whether the responsible writer received it. Use role, revision, sections and character counts in the local assistant log. Zero characters indicates no excerpt. Keep prompts, private game code and player identities out of the library.

| Technique and source | Transfer check | Intentional exception |
| --- | --- | --- |
| Distance and recovery, level-design-playbook and Tower of Madness | Block an unearned finish in a race. A rescue can use a shortcut after boarding the passenger. | Preserve wandering and optional discoveries in a garden. |
| Encounters, NPC behavior selection and Magma Dash | A gate signals before closing. An animal can react on either approach and calm down on retreat. | Decorative actors can stay passive. |
| Visible work, ambience-design and Marsh Colony | At a bakery station or repair bench, release stops motion and completion fires once. | A listening experience may deliberately use sound alone. |

For upstream review, propose separating tool-specific setup from reusable SDK examples, documenting movement assumptions with the client and version, and pairing each example with a counterexample and an observable check. Browser-only path mappings and writer selection stay here. This change publishes no upstream edits.

## Review locally

Run `npm run validate`. For a focused check run
`npx vitest run packages/service/src/ai/gameplay.test.ts packages/web/src/ai/action-checks.test.ts packages/kit/src/prefabs/ambient-particles.test.ts`.

In the editor automation harness set `kind` to `game` and `verifyPlay` to true
in the local config for `node packages/web/validate/model-agent-turn.ts CONFIG_PATH`. Supply the
dedicated preview connection, prompt, output directory, variant and OAuth session path. This optional
post-turn measurement starts Play once, records summary.json and stops the trial. Omit timeoutMs to measure the full turn without a generation deadline. Keep session files
and local configuration private.

Use fresh blank projects, the same editor flags, model and effort and one muted headless client. Save each turn, exported project and player views separately. Run `node packages/web/validate/game-report.mjs RUN_DIR ...`. Optional sibling files are `summary.json` with assistantMs matching the turn, sendToPlayMs and the post-turn play result, `memory.tsv` with timestamp, browser RSS in MB and CPU percent, and `metrics.log` with the assistant's timing counters. Parallel writer totals overlap. Do not add them to elapsed time.

In the report, `campaign.plannedRoutes` lists the alternate path counts recorded by the planner. Zero indicates a follow-up without a path list. An empty list means no follow-up was recorded in the supplied trace. `campaign.checksByBuild` lists direct campaign calls and field reads in build order. `campaign.goalsByBuild` shows which win checks were declared and called, and which have similar bodies. A missing `winsByMastery` after a repair warrants tracing the final challenge. Empty lists mean the scan found no matches. Null means no usable inspection. Compare these signals across repairs, then inspect the victory action in Play. Verify whether a different tactic is useful, what survives retry and whether the player chooses to continue.

The default report counts attempts, clean launches and launches within eight minutes. It retains the earlier under-seven-minute count for older reports.
Review the player actions in each run separately. For an optional paired analysis, pass
`--compare` before the folders and save a `trial.json` alongside every turn. For example,
`{"pair":"crossing-01","revision":"<commit>","runtime":"<client version and editor flags>"}`.
Use a fresh pair ID per repetition and the same ID for both variants. Supply the exact tested revisions
and runtime yourself. The report checks the recorded metadata, requires one revision per variant
and compares identical text prompts. It lists each pair's launch seconds in the order of the two arms.
Failed and unverified launches have null times and count toward attempts. Medians include successful
launches only. An unmatched retry or incompatible settings leave the individual rows available with an issue.

Reviewers should hide version labels and vary order. Ask what the player tried first, what changed the next decision, what felt unfair and which experience they would continue. Keep ties, failures and inconclusive results. Runtime checks do not establish enjoyment.

The report lists each script writer's queue time, writing time and output tokens. The batch measurement includes the overlap between concurrent jobs. Use that elapsed time when comparing the cost of script generation. A failed save can have a completed writer measurement and a failed job.

## What to check in a generated game

Measure from prompt submission through the first usable Play launch. The current product
target is eight minutes or less. Keep every attempt and allow generation to finish.
Start with the view at player height. What would someone want to approach? What is moving?
Look for unfinished edges, gaps in floors, landmarks lost against the background and routes
that stop in the open. Estimate a straight run and check where jumping or gliding can bypass
progression. Check whether something worth pursuing appears after the first success.

Keep a negative player review even when all scripted interactions passed. In the railway
and hotel trials below the tester knew which targets to approach. Both launched quickly.
Both failed the first player review on environment, clarity, controls and challenge.

Two fresh one-sentence prompts at `c1b5bb99` illustrate the distinction. The muted headless
harness used the assistant service and editor tools on blank projects. It bypassed the
signed-in chat panel. Each result covers a single attempt.

- “Build a quiet garden where I can discover hidden songs.” reached Play in 2m 54s.
  A 26 × 26 m setting placed a pond, garden beds and paths around four discoveries.
  An interaction registered the first song. A bench crossed the opening path. The phone
  hint spilled outside its panel. Replaying the saved project with the updated HUD
  showed both lines inside the panel. Audio quality remains unverified.
- “Make a busy bakery game.” reached Play in 3m 58s. A 20 × 14 m stall held the work
  area and ovens. Two walks stopped early. A bread delivery raised the score from
  −15 to −5 and Restart returned it to zero. The first two orders expired together.
  The phone capture still showed a loading overlay. The layout check passed, but
  the capture cannot establish readability.

At `b32ca655` the same harness sent “Run a midnight parcel depot during a power cut.”
The first clean build arrived at 74 seconds. A pickup worked, the first attempt to click
Restart missed and a repair succeeded. The assistant finished at 178 seconds and the
desktop project reopened in Play at 180.44 seconds. The planned approach was usable.
The plan expected a fixed flag but the code assigned a random color in a per-player map.

In a separate replay the player picked up red, raised power from 52% to 63% and delivered
to the red bay. The counter reached 1/15 and the hand emptied. The driver knew the bay
coordinates. At play distance the dark bay doors were hard to distinguish. The phone
capture failed during generation and succeeded separately after building and serving
the local mobile runtime. Touch delivery and the rest of the shift remain unverified.

At `ebd3caf0` the prompt “Make a game where I guide lost spirits to their matching shrines
before sunrise.” reached desktop Play in 3m 42s, including a repair to the HUD and interaction
range. The first pickup missed. After the repair a player collected a spirit and delivered it
to the matching shrine. The counter showed 1/9. The test did not reach sunrise or a full win.
The assistant chose color cues on similarly shaped objects. It used icons only in the HUD.

In a separate copy of the depot, the same three shapes appeared on parcels and destinations
using `surfaceMark`. A pickup and delivery worked. This checks the tool in Play. We still need
to see the planner choose it independently and a new player find the right destination unaided.

The original spirit model needed a retry because its flexible tail belonged to a moving body.
Replaying the rejected script with nested rig support produced an eight-track Float clip.
Run `npx vitest run packages/ui/src/three/craft-figure.test.ts` to check a nested rig after GLB export.

At `d05371f0` the prompt “Make a fantasy railway game where I get travelers onto the
right trains and unlock new routes.” took 235.5 seconds for the assistant and 237.9
seconds through desktop Play. The first clean build arrived at 135.2 seconds. The
assistant added audio and repaired the phone layout. Its plan called for paired
icons. It used colored lights on props, and some phone HUD symbols appeared as boxes.
The plan schema now asks for an explicit icon list. Scripts can use an empty array for
custom clues. The build warns about decorative font symbols in shared HUD scripts.

The assistant verified an escort, then checked a fare count that was already zero.
In a separate replay a player escorted a traveler, boarded the docked Moon train and
earned one fare. Restart cleared the boarding count and fare. Route purchases, all 25
boardings and cooperation remain unverified.

Replaying the original steps with the updated checker kept the fare observation
unchanged. The same samples showed `travelers.0.escort` returning to its value before
step 3 and still there after two seconds. The checker reports that field separately as
`otherReturn`. It uses the existing state observations and cannot infer why a value changed.

At `27912996`, “Make a game where I match magic keys to the right doors in a haunted hotel.”
took 193.8 seconds for the assistant and 196.2 seconds through desktop Play. The HUD and
door plaques used the same four icons. In an imported copy, choosing the wrong door cost
ten seconds and returned the key. Picking it up again and matching the right door opened
one of four doors. The tester knew the answer. Terrain crossed the far end of the hall.

The original run included a rewrite after the hall used 18 textures. In a separate
browser test the unchanged first script exported in 189 ms with 11 materials and
12 texture images. Different paints shared matching normal and packed surface images.
That test measures one model build without AI writing time.

### Make room for the journey

“Make a game where I explore a kingdom of giant trees and wake up its sleeping dragons.”
first took 233 seconds to Play on the 64 × 64 m starter site. At `0b9db364` a fresh
run took 248 seconds to Play on 128 × 128 m of new terrain. The four clearing centers
span 148 m in route order. A player collected a seed, woke one dragon and reset.
The entrance was missing and the terrace reused the last clearing's art.

Eight previously rejected foliage scripts from those runs exported unchanged after
reducing leaf geometry. Browser worker times ranged from 152 to 284 ms per export,
excluding writing and placement. In an imported copy, restoring the arch and terrace
put a trunk on the opening walk. A successful export cannot establish a clear view
or a navigable path.

At `fef18458` a third fresh run took 194.6 seconds through Play, including 50 seconds
to the first model request. All nine model jobs finished, including scenery for five
locations. The player walked to a shrine, collected an ember and woke the Moss dragon.
Its state persisted into the capture. The intended fork was missing. Terrain connected
the areas in order, 255 m via sampled trail points but only 90 m directly from the first
center to the last. A trunk interrupted the opening view. The other dragons, shortcut
resistance and multiplayer were not tested.

For a hub, fork or loop the plan can now specify two-way `world.paths`. Terrain, the
scenery briefs and walking estimates share those connections. Arrival scenery faces
the planned spawn when offset from the center. Terrain keeps scattered trunks clear
of direct views along curved trails. Separate models can still obscure them.
For a destination use `face: { area: "North Pass" }` to aim the entrance at the
area a player comes from. Check the last few metres of the approach with
collision enabled, especially if the spawn and the start of play differ.

In a separate browser fixture on a new 144 × 176 m site, the planner connected Gate
to Bay and Falls, then each branch to Peak, around a central spire. The editor returned
all four trail samples and exported the ground in 253 ms. This measures terrain only.

### A fresh prompt after adding forks

At `198cc482` the prompt “Make a game where I explore a lost jungle city and hunt for
treasure.” reached desktop Play in 259.6 seconds. The assistant took 257.1 seconds.
The first clean build at 104.3 seconds still had outstanding art. The last clean build
at 224.9 seconds included the repaired camp. Peak sampled browser RSS was 7,747 MB
summed across processes, which can double-count shared pages. This used the live
assistant service from a blank guest browser project, skipping signed-in chat.

The saved 128 × 128 m site has five areas. The path from camp splits in the plaza,
leads to the waterfall shrine or lookout and rejoins at the temple. The pyramid is
visible from spawn. The jungle is sparse and the HUD gives uncollected relics low
contrast. The scene references 15 distinct GLBs including terrain. An 18.1-second
retry recovered the camp scenery after a texture rejection and kept mesh collisions
off. This overlapped other work.

Four Play sequences failed before a successful pickup and restart. The revised build
moved the first relic into reach. The player's inventory gained the Jaguar relic and
cleared on restart. The other relics, vault, alternate routes, jump and glide shortcuts,
multiplayer and overall player appeal remain unverified.

### Isolate the cost of a denser forest

In a copy of the lost city we regenerated the same terrain plan with layered foliage
and manually connected the shared goals HUD. All five trail samples, the other 14 GLBs,
placements and game logic stayed the same. The player followed the trail, collected
the Jaguar relic and restarted. The HUD showed progress and reset. Without an icon,
the first goal displayed a number.

The original terrain worker took 183 ms for 97,282 triangles. The replay took 206 ms
for 98,834 triangles. These single samples exclude assistant generation. After loading,
three stationary phone preview readings six seconds apart showed 36, 30 and 31 FPS
on the original and 37, 30 and 30 on the replay. Movement and physical phones remain
untested.

### A blank world with a returning player

At `3498b7aa`, “Make an adventure where I recover three lost constellations in an
enchanted forest.” took 342.1 seconds through desktop Play. The first clean build was
at 108.9 seconds. The assistant repaired the HUD and audio and demonstrated one shard
pickup and restart. It got stuck on the way to the grove. A passing phone layout check
still left a loading overlay on the saved phone image.

The opening shows a well on bare ground. The planner had specified four destinations
and four connecting paths on a 112 × 112 m site. The browser rejected automatic terrain
setup. The assistant rebuilt the ground independently and retried with `preserve`,
losing all four automatic scenery jobs. No separate model framed the entrance.

To reproduce, open a blank meadow after rejoining as a player. In the captured browser
snapshot the only extra entity was 65571, a new version of reserved player slot 35.
The assistant's outline and the terrain check must both recognize a starter site.
Adding even an unnamed authored entity must disable automatic fitting.
The same rejected terrain request succeeded in another blank browser project after
the fix. It returned samples for all four trails. This replay rebuilt only the ground.

### The same prompt in a fresh project

At `c901cc96` the forest prompt built a different 128 × 128 m world. The first build
passed at 79.5 seconds with models still pending. All 11 model jobs, including four
surroundings, finished before the clean build at 132.5 seconds. The assistant took
197.5 seconds and desktop Play started at 199.9 seconds. Peak sampled browser RSS was
8,460 MB. These are two different generations. Their timing difference includes
different plans, repairs and service delays.

The player collected a Stag shard and restarted. In a separate replay using trail
coordinates, the player reached the approaches to Owl Grove, Stag Ford and Serpent
Hollow. For the last walk the direct line hit the altar. Walking four metres west
of it cleared the obstacle. The three paths measure about 49, 49 and 67 m between
area centers. An experienced player can cover that distance quickly. In the saved
server code the last shard needs both earlier restorations. Completion, resistance
to shortcuts and the experience of finding each path unaided remain unverified.

Both runs used a custom TSX HUD. The second left pending names dim. HUD writers now
get the collection API in the assignment even when the file uses JSX. Adoption still
needs a fresh run.

To isolate visibility, we rebuilt the second project’s terrain with only
`nightTrails: true` added. The first material was too bright. A subtler emissive
texture kept all three trail samples and game scripts unchanged. The player followed
the path to the ford, picked up the shard and restarted. Original and revised terrain
workers took 186 and 191 ms respectively, with 53,396 and 53,592 triangles. These
single measurements exclude writing and Play. The replay used desktop Play only.

### A longer route still needs a clear view

“Make a mountain rescue game where I have to find lost hikers and get them home
through a blizzard.” A blank project reached desktop Play in 272.8 seconds.
The live service ran directly against the browser. This bypassed signed-in chat.
The first complete build took 150.8 seconds including 71 seconds for planning
and terrain. Later checks and corrections ran inside the same turn.

Five sites occupied 192 × 256 m. The shortest marked trail from lodge to summit
was 231 m, compared with 190 m in a straight line. A separate walk using coordinates
confirmed a pickup and return. The server marked the first hiker home. The remaining
rescues, winning, shortcuts and phone layout need verification.

The lodge hid the fork. The planner supplied a world point for a local facing,
the script writer drew sparse spheres for snow and branches blocked the return
camera. The lodge scenery extended to z=16.1 m on a set intended to end at z=8 m.
The editor now supports named facing targets, places continuous weather on new
terrain and shares static model extents with the existing art review. An overhang
can be intentional. Bounds alone cannot prove a blocked view.

A second blank project with the same sentence used `face:"spawn"` and one
traveling snow prefab with storm settings. It reached desktop Play in 253.7
seconds. The first build at 108.6 seconds still had artwork outstanding. A
build at 202 seconds included all model jobs. The route through Frozen Ridge
to Summit Hut measured 210 m with 22 m of net ascent on 192 × 240 m of land.
The lit entrance faced the camera. It still dominated the route and the
snow looked light against a sunset sky. The phone layout check passed before
the final lighting edit. This run preceded the scenery bounds feedback.
The two independent generations do not isolate a speed improvement.

### Shallow water between destinations

On fresh journey terrain `world.flooded:true` sets a shallow bed and places the existing
Sea prefab half a metre below the lowest clearing. Use heights of at least 1.5 m,
an open edge or rim, and leave the bank visible from the spawn point. Paths retain
their planned height and the water stays shallow enough for wading. The planner
uses a gentle bed in place of the theme's elevation noise and excludes submerged
marker sites. A supplied Sea keeps ownership of the water. The placement receipt
flags an unconfirmed surface for inspection without regenerating the terrain.
Use custom geometry and rules for changing flood levels, swimming or deep lakes.

For a floating archipelago use a journey with `world.edge: 'sky'`. This generates
separate flat landings, tapered rock undersides and solid bridges in the terrain GLB.
Set height and radius to at least 5 m and leave 3 m between rims. Keep each island
inside the site. Paths can bend and climb. Put plants and landmarks in the area art.
The terrain writer reports bridge centers and marker positions on the deck.
For custom terrain use `skyIslands:true` with circular areas. A height query in a
gap returns zero. Verify the view below a bridge, both landings and fall recovery
in Play. Returning a player to an earned checkpoint is a game rule.

### Make a trail recognizable in either direction

On a new journey set `world.trailMarker` to the exact `into` of a narrow decorative
model in the order. Put the original by the first choice. The terrain worker
provides positions beside the bends, using the same triangle heights as the
ground mesh. The planner distributes the available copies across exits before
filling longer stretches. It keeps explicit copies, skips prefab behaviors and
solid models, and gives each new instance an editable transform. The original
GLB supplies the art and any idle animation. This adds no model writer or
second terrain build. Omit the property for hidden trails.

In a controlled replay of the second rescue project we enabled night trails,
set the sky to 21.5 hours with cool ambient light and tried the new storm effect.
The terrain worker took 253 ms and supplied 23 locations for the existing signpost.
The export shared one GLB across those copies. The samples on all five trails and
the four gameplay scripts matched the original. Two desktop frames on the trail
showed the weather changing. An assisted walk reached and roped the first hiker.
The signpost arrows were decorative and did not track the bends. Choose an
all-sided beacon for new routes. This replay does not measure generation time.

### Show what a player can use next

Use Task Point on a discrete action. An optional `readyClip` loops on the child model
while the player meets the action's requirements. It can signal a new route from across
the room. The server still checks range on use. Only a missing resource adds the optional
`needHint` to the existing prompt. Keep the clue short and omit it for deliberate mysteries.

To reproduce the desktop check, make three shared, single-use Task Points in a blank
project. Put one GLB child on each, with autoplay off. Use a two-second spinning
`Wind` loop for `readyClip` and a one-shot tilt called `Bow` for `successClip`.
Set range to 2.75 m. Coordinates below are relative to the player's starting point.

| Point | X, Z | Settings |
| --- | --- | --- |
| Harbor | 1.1, 2.2 | Requires 1 Wind, spend, finish, replayVerb “Again”, needHint “Try teal” |
| Grove | −3, 1.7 | Gives 1 Wind |
| Ridge | 4.4, 2.9 | Gives 1 Wind, afterWin “Harbor” |

1. From spawn press E. Harbor showed “Wind 0/1 · Try teal” and the balance stayed empty.
2. Approach Grove and press E. Wind reached 1. Return to spawn. Two Play frames showed
   Harbor rotating while its neighbors stayed still.
3. Use Harbor and press E again for replay. Wind fell to zero. Replay cleared the balances
   and kept the Harbor win. Approach Ridge and press E. Ridge now granted 1 Wind.

This is an isolated editor fixture. The tester wrote its model and supplied the settings.
The run verified one desktop player using team state. It leaves phone controls, a second
player's view and independent selection by the planner open.

### Apply the findings to another game

Record every failed feature, workaround and missing capability in the
[gameplay handoff log](GAMEPLAY-FINDINGS.md#where-to-send-a-finding).
Reuse the existing ID when it recurs. Include a minimal reproduction and mark
which client you observed, even if a later attempt works.

The [descent replay](GAMEPLAY-FINDINGS.md#descent-replay) shows why to walk
from the actual round start and watch the result through the next intermission.
For round games use separate entry and return IDs with `roundTransfer`.
Use `roundResult` to distinguish a finished player from a spectator after
the roster resets. Verify a displayed win against the server's actual reward.

- For an initially empty holder use `{ request: 'guide', path: 'holder', assigned: true }`.
  Check the field changes from null to a nonempty identifier. This leaves player identity open.
  Check build warnings for unsupported HUD positions before entering Play.
- For a fixed result put `{ request, path, equals }` in `opening.check`. For one random assignment
  use `{ request: 'draw', path: 'cards', addedOneOf: ['sun', 'moon'] }` and wait for changes to
  that map after clicking. Play checks the full map before shortening it. Concurrent changes
  leave the result uncertain. A single new entry cannot prove ownership. The updated check
  recognized the red assignment on replay with a corrected plan supplied by the tester.
- Give a matching pair a shape players can identify in the worst lighting. Try choosing a
  target without coordinates. Check the change on the object and in the player's hand.
- For a queue sharing one machine, call `taskDeadline` with pending deadlines on the server.
  A separate fixture used 12 m at 4 m/s, 6 s of work and 4 s of decision time. The deadlines
  landed 13 and 26 seconds after acceptance. `stationActivity(name)?.motionId` appeared during
  work and cleared on completion. Inspect the actual stroke and its contact separately.
  Run `npx vitest run packages/kit/src/taskDeadline.test.ts packages/kit/src/prefabs/carry-prompt.test.ts`
  to reproduce deadline, interruption and back-to-back item cases.

For a reproducible input check, target a prop whose only pointer box is an unnamed child.
In the expedition replay the first click lit a brazier and started the run. The same
input previously missed. When two children offer actions, choose a specific part.
For a correction before dispatch, change only the rejected plan fields. A replay of
the bakery plan accepted the corrected module assignments and kept all 15 models.

## Development pilot

Six prompts were each sent to the browser assistant on main at `79db15a4` and on the development branch. Each attempt used a blank project, one muted headless browser, the same model and effort, Scene Kit, Model Studio, fast writers and the fast coordinator. The harness used the live service factory and editor tools outside the signed-in chat panel with code review off. Candidate guidance evolved during the pilot. These are observations from individual runs.

| Prompt | Main launch | Branch launch | What the evidence shows |
| --- | ---: | ---: | --- |
| Make a long mountain expedition through a storm. | 359 s | 276 s | The branch demonstrated checkpoint progress and reset. Full ascent and storm coverage remain open. |
| Build a quiet garden where I can discover hidden songs. | 148 s | 143 s | Both launched. Listening and voluntary discovery need player review. |
| Make a puzzle about tuning a clock. | 275 s | 223 s | Both registered state checks. A concurrent validation build affected the conditions on main. |
| Build a cooperative ferry service. | 214 s | 479 s | The branch made five unsuccessful cargo checks. No second player participated. |
| Make a busy bakery game. | 165 s | 255 s | The branch failed to confirm a shift start five times. |
| Make a tiny game where I collect five shells. | 162 s | 137 s | The branch flagged phone controls behind a modal. The checker changed after this trial. |

Each arm launched six times in seven attempts. Main lost a provider response on shells after 613 seconds. The branch lost the open project on the first ferry attempt after 330 seconds. Both retries started from scratch. Main had six launches under six minutes, the branch five. The median successful launch rose from 190 to 239 seconds. The slow cases outweigh the four faster results. This pilot does not establish a speed or quality improvement.

Including failures, the service recorded 220 calls on main and 265 on the branch, and 554,380 and 688,403 input tokens respectively, excluding separate cache counters. Maximum sampled browser RSS was 7.3 and 5.9 GiB. The sampler began late on the first main expedition. Shared memory can be counted more than once.

The clock stops when the engine reports Play without client or server errors. Host screenshots revealed a link warning covering the branch bakery and ferry. The scene camera could not see it. In those runs, the assistant spent 50 and 80 seconds respectively in Play tools. Model export in the branch bakery took about 2.4 seconds across nine jobs. Failed input deserves investigation before further asset optimization. The assistant now distinguishes an unacknowledged click from a rejected action when the next state check fails.

Capture the whole browser as well as the scene. Check for overlays before timing input. Keep any diagnostic replay separate from the original measurements. Player preference, full runs, physical phones and multiplayer still need independent evaluation.

### Replay findings

In fresh sessions with the saved games and no overlay, the original bakery click started a shift and created an order. The original ferry click missed again. The camera had moved after walking. Aiming at the visible stack produced a pickup request and a change to carried cargo. These checks establish two interactions. They leave delivery, shared play and the precise cause of the original bakery miss open.

A failed state check directly after a click with no immediate state change or observed request now includes a camera image unless the caller disabled images. This uses the existing tool response. It neither sends a second click nor changes the game. Successful checks add no image. The original trial times predate this correction.

### Where time went in the original pilot

Each cell is the median across that side’s six successful launches. Each side also had a failed attempt, retained in the pilot. Separate medians do not sum to the total.

| Seconds | Main | Candidate |
| --- | ---: | ---: |
| Send to first clean build | 105.0 | 86.1 |
| First clean build to assistant completion | 102.3 | 152.1 |
| Launch overhead | 3.1 | 3.0 |
| Send to desktop Play | 189.9 | 239.0 |

The script can build while art jobs continue. The second interval includes remaining work, test inputs, scene inspection, fixes and the final answer. Bakery and ferry had the largest increases. The report’s `launchOverhead` is the difference between the external measurement and the assistant’s recorded time. It includes harness overhead and the post-turn launch. `phoneViews` is the subset of `views` spent requesting actual phone pictures, including failed requests. `phone` measures the separate HUD layout tool. The report counts Play observations that contained pointer warnings, so repeated observations can describe the same box.

### Held-out prompt

“Build a desert sanctuary where I can coax shy creatures to follow me.” The branch reached Play in 210 seconds. Approaching a fox changed its state and the release control reset the round. The test did not establish that a fox followed the player home. This single run is excluded from the comparison.

### Fresh runs after the input change

The assistant now uses the camera after walking when a world-space target needs a click. A HUD or keyboard check stays in a single script. The report counts clicks with no immediate state change or observed request followed by a failed check, counts any accompanying camera images and totals time spent on those waits. These waits are included in playtest time.

The original branch bakery spent 28.0 seconds on five such waits. A fresh project spent 3.1 seconds on one. After seeing the miss, the assistant repositioned the bell, started a shift and confirmed an order. It reached Play in 220 seconds versus 255 earlier and 165 on main. Its phone layout measurement passed, but the captured phone image was still loading. Baking, serving and reset remain open.

One fresh ferry reached Play in 224 seconds and demonstrated loading and reset. Its phone runtime was unavailable. It is excluded from comparisons with full validation. Separate runs can generate different mechanics and scenery, so one faster result cannot isolate a change in tool performance.

With the original phone runtime restored, another fresh ferry took 300 seconds versus 479 on the first branch launch and 214 on main. Play confirmed shift start, cargo increasing from zero to one and restart. The phone showed a gear icon where desktop showed the start label. A full crossing and a second player remain unverified. One missed click coincided with unrelated waiting counts changing. The feedback now checks for a failed assertion after a click with no immediate state change or observed request, even when the HUD changes in the meantime.

### Placement and script costs

Scene Kit can repeat named entities with `copies` and expand simple boxes into ordinary editable components. For example, this batch creates separate supports on the same platform.

```json
{
  "type": "createEntity",
  "parent": "Platform",
  "box": [0.4, 1, 0.4],
  "rgb": [0.4, 0.3, 0.2],
  "collider": true,
  "copies": [
    { "name": "Left support", "at": [-1, 0.5, 0] },
    { "name": "Right support", "at": [1, 0.5, 0] }
  ]
}
```

Omit `rgb` for invisible collision. Use `collider: "pointer"` for clicks, `"physics"` for solidity, `true` for both or omit the collider on decoration. Rewriting the saved placement batches from the 300-second run reduced JSON from 8,125 to 2,483 bytes. Expansion reproduced all 26 original entities exactly. This measures the encoding alone.

The next fresh ferry took 353 seconds of assistant time and 356 seconds through desktop Play. Its plan arrived at 46 seconds. The longest script took 117 seconds while six models were built. The first clean build arrived at 202 seconds. Three Play sequences failed. After repairs, the test picked up a crate, loaded the deck and reset it. Neither delivery nor two-player play was established. The scene and work differed between attempts. Shorter requests have yet to demonstrate a consistent end-to-end win.

That run exposed two avoidable repairs. A server-only request handler ran on the client, and a moving parent scaled its children's geometry and offsets with its deck collider. Script writers now receive the server registration rule. A placement batch that attaches children to a newly created collider with uneven scale gets an advisory. Keep the parent at unit scale and size a separate collider child. The warning uses the submitted batch, so it cannot establish the saved hierarchy.

Three runs also omitted the animation helper from a model script. For a new model, the service can now bind a missing toolkit function when the editor reports the unbound name at a direct call. It retries through the usual exporter and clip checks. A separate browser fixture reproduced the failure and exported a two-second clip with 41 keyframes after repair. These corrections postdate the recorded times.

### Parallel writing trials

Two fresh projects used the original prompts without extra instructions. Times are seconds since Send, except for the script column, which measures the elapsed batch. A first clean build can precede the last model export or gameplay repair.

| Prompt and version | Script batch | First clean build | Desktop Play | AI calls | Peak browser RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ferry, main | Unrecorded | 111 | 214 | 31 | 4.3 GiB |
| Ferry, prior attempt | 117 | 202 | 356 | 48 | 6.8 GiB |
| Ferry, parallel helpers | 45 | 114 | 296 | 39 | 6.5 GiB |
| Bakery, main | Unrecorded | 99 | 165 | 49 | 7.3 GiB |
| Bakery, earlier click repair | 68 | 111 | 220 | 42 | 6.5 GiB |
| Bakery, ordinary writers | 35 | 108 | 249 | 60 | 6.5 GiB |

The ferry planner selected a split entry. Server and client helpers each took 45 seconds, overlapping the HUD's 26 seconds. The model exporter recovered from a missing animation helper without a writer patch. The first interaction missed. Later Play checks showed pickup, loading, motion and restart. Hand and winch placement changed after that check. Delivery and two-player operation remain unverified.

The bakery used existing station behaviors, separate ordinary writers for gameplay and HUD, and 17 model jobs. Those jobs spent 3.9 seconds on export in total. The assistant enlarged a bell after missing it and verified starting and resetting the shift. Kneading, baking and serving remain open.

Both first builds were close to main. Both final launches were slower. Different scenes, repairs and model counts prevent attributing the timing differences to parallelism alone. The ferry needed corrections for a reserved state field, an independent HUD renderer and touch controls. Writers received more specific runtime guidance after these trials. Its effect on new games is unmeasured.

In one ferry replay the assistant clicked at 64% of the width and 37% of the height. That pointed above the target. A second click at the same horizontal position and 69% of the height registered a pickup. The playtest response had discarded the image dimensions. Camera images returned after walking or clicking now include a short guide to both axes. The original clicks remain in the measurements.

### Same-revision retests

Both prompts ran again on `3b8255d0` from fresh projects. The first clean build took almost the same time in both. What happened after it accounted for most of the difference.

| Prompt | Script batch | First clean build | Remaining time | Desktop Play | Main Play |
| --- | ---: | ---: | ---: | ---: | ---: |
| Busy bakery | 27 s | 108 s | 86 s | 194 s | 165 s |
| Cooperative ferry | 48 s | 109 s | 238 s | 347 s | 214 s |

The bakery writers received 57,039 of 119,665 runtime reference characters. The assistant made 16 models, including a crate that needed a second attempt. The first bell click started a shift. Play confirmed flour pickup and restart. Baking and serving remain unverified. The phone image was dark. A different design and fewer retries prevent isolating the effect of shorter references on time.

The ferry recorded no runtime reference reads by script writers. Four failed loading attempts spent 41 seconds waiting for cargo to change, within 89 seconds of Play tools. Two overlapping boxes covered the same deck. After binding input to the existing deck collider and repairing restart, Play confirmed pickup, loading and reset. A crossing and two-player play remain unverified.

Two guidance changes followed these measurements. Split helpers now receive advice on late arrivals and abandoned roles even when the plan omits a social moment. The server skips the HUD excerpt. For a solid clickable surface, the assistant now prefers one collider for physics and pointer input. The missed-click response suggests checking overlapping targets. Tests cover delivery of these instructions. Their effect on generation time and player experience remains open.

### Aiming after walking

A desktop Play check can now walk, click a named target and check the result in one request.

```json
{
  "action": "steps",
  "steps": [
    { "action": "walk", "entity": "Crate Pile", "within": 2 },
    { "action": "click", "entity": "Crate Pile" },
    { "action": "waitFor", "path": "phase", "equals": "live" }
  ]
}
```

Use a unique name from the outline and a state path from the running game. The browser resolves the name, reads the live hierarchy and camera, then projects the target into the viewport. For a box it tries inset points when the player could obscure the center. It sends one pointer press through the normal canvas. Occlusion, input bindings, player range and server rules still apply. The returned `aimedAt` shows the intended location. The report counts these presses as `projectedClicks` independently of successful state assertions. Use x/y from a current image for a screen button, unnamed object or offset visual.

In a saved ferry replay the center point fell on the avatar. Cargo stayed at zero. An inset point reached the deck and the full pickup, load and reset check ran in 7.95 seconds. A saved bakery replay started the shift, picked up flour and restarted in 9.05 seconds. These are interaction checks on existing projects. Neither measures fresh generation or a complete playthrough.

A fresh “Build a cooperative ferry service.” on `1f9be6cc` used named clicks three times without coaching. The first targeted a second collider. After a repair, Play confirmed pickup, loading and reset. The assistant made 41 calls and spent 28 seconds in Play tools. The first clean build took 103 seconds. Desktop Play took 233 seconds from Send, compared with 347 in the previous trial and 214 on main. The phone capture still showed loading. The cable ran in the wrong direction. No second player joined. These results leave overall speed and quality open.

A closer approach in a subsequent replay hid a small target. If every sampled point falls inside the estimated silhouette, the browser now favors the point with the greatest clearance. Another replay succeeded, with the avatar stopping about 23 cm from the earlier position. This is an aiming aid. It cannot establish which object received the input.

### Reuse one object in the world and in a hand

A supply pile in the latest ferry had modeled planks and ropes, but the script drew a solid box when the player took one. For a custom game, order one detailed unit and place the rest with `also`. Keep the shelf or pallet separate. The client can pass one placed unit’s Entity directly to the existing display helper.

```ts
import { createItemDisplay } from './runtime/carry'

const display = createItemDisplay(unit, handAnchor, { x: -0.1, y: 0.09, z: 0 }, 0.52)
// On release or reset
display?.remove()
```

This copies the source GLB at the requested local position and scale. The source stays in place. Its world transform, child entities, inputs and collision masks stay behind. A missing model returns null. Registered item kinds still work, and ordinary pickups manage their own visuals.

In an isolated browser fixture, a single extracted unit from the generated model supplied two ground placements and the right-hand copy. One press displayed it and another removed it. A 0.8 scale copy at the wrist intersected the leg. The position above fit that particular model better. These values depend on the model and anchor. The test used a manually written script and establishes no change in prompt-to-Play time.

### When an invisible box takes the click

The plan now asks for the precise name of each custom interaction target. Play checks its existing snapshot for named, invisible child boxes with pointer collision and no events whose world bounds cover a parent’s origin. If that parent has pointer events, `pointerWarnings` identifies the pair. This is a hint. Rotated boxes can leave empty space in their bounds, and custom scripts can route input differently. No entities are changed.

To reproduce, place a clickable model with its origin at the base. Give it an invisible child box at [0, 0.6, 0] sized [1.4, 1.2, 1.2] with `collider:true`. Start Play and check for the warning. Aim at the box and verify the intended state change. Repeat with only the box’s `MeshCollider.collisionMask` set to 2. In a copy of the ferry, the first check failed with no carriers after 13.50 seconds. The second registered a carrier and the native highlight in 2.02 seconds. The projected coordinates differed by less than one pixel. These times include walking, clicking and waiting for state, and exclude game generation.

### Avoiding animation repairs

The bakery lid and three ferry mechanisms used scalar Euler rotation tracks that the GLB exporter dropped. The browser now samples the authored axes together in the object's rotation order and converts them to quaternion keys. Subdivision preserves turns that would otherwise collapse to the shortest arc. Fixed poses remain fixed.

All four previously rejected scripts exported without a writer revision in a blank browser fixture. The individual model rebuilds took 640–732 ms, including 13–24 ms of GLB export. The exported Open, Sway, Wind and Spin clips had changing keys. Rest stayed still. The GLB round-trip test samples orientation during two complete turns. These results cover the assets. A game still needs to trigger its animations.

The shared desktop layout now reserves space under the bottom notices. Before and after captures of the saved ferry at one loaded crate show the instruction clearing the editor's Play controls. The smaller desktop slot also reports its reduced height to scripts. Phone spacing is unchanged.

### When the coordinator writes the scripts

A fresh run of “Build a cooperative ferry service.” at `bf7ba844` took 251 seconds of assistant time and 254 through Play. Main took 214 through Play. The previous candidate took 233. This run used 42 AI calls, six model jobs, two builds and 6,072 MB peak summed browser RSS. The assistant wrote the scripts directly. It referenced complete piles of goods and mail for held items instead of a single unit. A phone layout check caught a short button and missing element IDs. The next layout check passed. The phone image shows the earlier HUD.

The first attempt reached the goods but a walk to the dock stopped early. The second started a shift, picked up goods, loaded them, scheduled a crossing and reset the cargo. No arrival, delivery or second player was demonstrated. The game used four projected clicks and Play returned no pointer warnings.

The coordinator now sees which planned owners have no script job at plan time. It receives HUD guidance when it handles named scripts directly and guidance about item copies for work mechanics, within the existing excerpt budget. A test checks the plan response with and without delegated writing. This change followed the run and needs a fresh comparison.

### A single action in the compact HUD

A client script can expose a Start or Retry button through `mountCompactHud` in `./runtime/hudKit`.
The button uses the scene theme and sits below the score. Its shared layout supplies measurement IDs for both the button and its label.
Return `null` for the action while a round runs, or set `disabled: true` while waiting for confirmation.
The [scene UI example](../packages/service/skills/scene-ui/SKILL.md) shows the callback.
A script edit that adds or removes the mount prompts a fresh layout check even in plain TypeScript.

### Repeat an interaction with its model

In a new model order, set `placePrefab` on the main model. A copy such as
`{ "into": "East art", "at": [6, 0, 2], "rootName": "East press" }` creates an independently named
prefab with the same settings. A copy without `rootName` only receives the visual.
Use distinct root names so scripts can address each instance. The model writer receives
the relevant cues for all copies and produces one GLB. Work Station copies use the existing
surface on each root. Build from the floor without a custom surface offset for those copies.
Place separate stations for different recipes or offsets.

### What a state check proves

A successful `waitFor` can mean the expected value was already there. Follow a press or walk immediately with a check of the affected path.
The editor reports `changedFromBaseline` against the value before that action, or the last observation for other checks.
A missing earlier observation gives `null`. Checking a zero score twice provides no evidence of earning or losing points.
Try a path that changes and returns to its initial value, such as a carried item on pickup and restart.

Within a single steps call, a later action that restores the same path reports `returnedToBeforeStep`
with the first action's number. The immediately following observed wait returns `stillAtBaseline`
from its final sample. These checks reuse the full probe values, even when the printed value is shortened.
A missing field in an oversized, omitted state entry cannot establish a return.
The report counts observed returns, rechecks and lost returns. A value can change between samples.

The game report separates changed, unchanged and unknown results in the passed state checks.
For older recordings only a successful `changes: true` proves a difference without replay.
An observed difference can also come from a timer or another player. Assess what caused the change separately.

### Click a HUD button that appears during play

Use `{ "action": "click", "button": "Restart" }` with a unique button label or element ID
in a desktop Playtest sequence. The editor reads the current HUD layout at that step,
follows the label to its button and presses the center through the same canvas input as a coordinate click.
If a measured target is missing, ambiguous, clipped or covered at its center, inspect `ui_layout` before retrying.
Follow the click with a check of the expected change. Phone runtime taps use the separate touch action.

### Rerun with measured buttons

A fresh “Make a busy bakery game.” at `405c4316` used the shared HUD action without prompting. The assistant clicked Open Shop by label, took flour to the mixing table, held F to knead, baked, served and clicked Restart. A single 30.6-second Play sequence observed the shop opening, ten coins earned and a return to zero. The first phone layout check passed. This leaves multiplayer and the physical look of kneading unverified.

The assistant took 273 seconds, 276 through Play. The main run took 165 through Play. The first plan arrived after 70 seconds. It used a single name for each pickup and its model. The placement tool rejected the batch twice, then the assistant created the objects through separate calls. A clean build at 149 seconds preceded the final models. Phone capture took 25 seconds. Desktop and phone saw the shop at different times. Peak summed browser RSS was 8,123 MB.

With the naming correction, a replay of that first plan placed all 16 model targets in 2.70 seconds on a blank browser project. Six pickup models resolved to their own behavior roots. An earlier rejected bakery plan placed all 15 targets in 2.63 seconds, with seven such pickups. These timings cover placement only. They exclude writing the models and cannot establish end-to-end savings.

### What a clean expedition build missed

“Make a long mountain expedition through a storm.” took 251 seconds to Play at `d4d13077`, compared
with 359 on main and 276 on the first candidate. The plan took 37 seconds. Three parallel script
writers finished in 27 seconds. The first clean build at 76 seconds had an empty player roster and
no active HUD. Four Play sequences and the other Play tools used 60 seconds. The assistant repaired
registration, HUD startup and reset behavior. The last clean build finished at 222 seconds.
The run used 34 AI calls and peaked at 8,465 MB summed browser RSS.

The final HUD showed camp 2 after walking and camp 1 after Restart. The player returned to spawn.
The phone capture preceded repairs. A separate walk toward camp 3 stopped at a tent. A detour
missed the winding path. These observations leave the summit and recovery from freezing unverified.

Three changes followed this run and still need an end-to-end comparison.

- A separate HUD file can specify `mountHud: "mountShiftHud"` alongside a split entry. The writer
  exports `function mountShiftHud()`. The generated entry calls it after client startup. For a HUD
  requiring callbacks, omit the field and have the client writer supply them. The batch reports
  potential missing calls and server position loops without an observed join handler. Review
  indirect calls and intentionally opt-in games before changing them.
- Planned terrain returns the actual ramp points in [x,y,z] order and checks the height of planned
  props against the mesh. A height difference can be intentional. Neither the points nor the
  height checks account for objects blocking a trail.
- A state check immediately following a walk compares against the value before walking. Check
  the particular player's earned milestone. A changing timer or another player's action can also
  change the entire roster.
