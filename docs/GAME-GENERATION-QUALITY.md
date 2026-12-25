# Improving the games the editor generates

The objective is a better game-building product. The kitchen is a failure sample and regression case,
not the deliverable. A manually repaired kitchen cannot establish that the editor now builds good games.
Keep PR #118 unmerged until fresh generated results have been reviewed.

For current checks, reproducible regressions and the phone HUD comparison, see
[PR #118 validation](PR118-VALIDATION.md). The chronological trials below preserve
failed attempts as well as improvements.

The [integrated cooking trial](PR118-COOKING-TRIAL.md) records the final combined
20+40-minute run, actual desktop completion, automatic visual corrections and
the remaining mobile/motion gaps. It did not meet the requested whole-game
quality bar.

## What failed

The [kitchen investigation](COOKING-GAME-REVIEW.md) found missing visible work, an invisible first station,
misleading tutorial guidance, invalid delivery handling, a clock running behind the welcome screen and
poor joint camera/HUD composition. The model-generation run did not actually replace the original art.
These are several failure classes, not one renderer or texture-quality problem.

The editor already shipped game-feel and modeling guidance. More instructions alone do not establish
an improvement: inspect the handoff from design to asset briefs, exported assets to behaviors, and
playtest output to the assistant's completion claim.

| Stage | Product responsibility | Evidence needed |
| --- | --- | --- |
| Design | Infer a coherent core loop, first success, pace, failure/retry and look from an ordinary request. | A short design brief reflected in the generated game; no developer tutorial from chat. |
| Composition | Choose controls, camera, playable bounds and HUD together before detailing props. | Play from the actual camera at edge stations and with full HUD, in both runtimes. |
| Asset production | Match physical scale, construction, material palette, state variants, pivots and animation needs. | Exported models visible in the game; required clips present; no invisible targets or stand-ins presented as final art. |
| Integration | Map input and shared state to movement, sound, effects and visible outcomes. | Active work, interruption, completion, rejected action and retry—not just a changed score. |
| Acceptance | Review the first complete loop before expanding content. | Fresh build, observed outcomes, actual views, layout results and explicit limitations. |
| Generalization | Improve the product instead of patching one showcase. | Repeat fixed prompts in several genres without manual scene repair. |

A better initial user prompt can specify taste, reference games and desired complexity. It should not
need to explain that a knife moves while chopping, a door opens when unlocked, or that an introduction
must not secretly spend a solo player's deadline. Those decisions belong to the assistant and kit.

## Product changes under test

- The shared prompt and game-feel guide require a short inferred brief and one complete action loop,
  including sustained feedback and interruption. Genre examples are not mandatory design templates.
- Parallel model briefs can specify `requiredClips`. Missing clips cause one repair attempt. If repair
  fails, the coordinator receives an incomplete-asset report. Reports include clip names and saved source,
  rather than only polygon counts. Clip existence does not establish that the animation looks right.
- `stationActivity` exposes active versus paused work, kinds, progress and worker from existing carry
  state. Generated scripts can drive effects without a competing progress timer. This is useful for
  cooking, repair, crafting and other station-based interactions; it does not animate every prop by itself.
- After the game-feel guide was used, the web runner tracked minimum review coverage for edits: a fresh
  successful build, an exercised input with observed state or an asserted outcome, a desktop gameplay
  image, an actual mobile-runtime image, and a passing layout check. Later edits invalidated the evidence.
  Missing coverage prompted up to two follow-ups; unresolved coverage yielded an explicit prototype label.
  Replaced on 2026-12-02: see "2026-12-02: validate, don't play" below.
- Refining an existing GLB preserves its placed scale, collision masks and separate collider, so
  attached gameplay entities retain their transforms. First placement into an empty visual target now also
  preserves its authored transform. Collision can be explicitly disabled through both direct placement and
  parallel model workers. Implicitly rescaling a primitive with children is refused before building; use a
  separate visual target or an intentional explicit transform. A primitive leaf still uses the legacy size
  normalization and collider replacement, so gameplay props need the separate-root structure. These changes
  followed the rooftop candidate 1 snapshot; the empty-target fix also follows candidate 2.
- A failed `mobile_check` no longer clears the existing UI-review reminder simply because it was called.

The follow-ups and actual mobile preview consume time and resources; measure their effect on the
same generation budget. This is coverage tracking, not a quality score or a guarantee that the whole game works. It does not
recognize good art, judge fun, prove every recipe, prove multiplayer consistency, or identify animation
from a still. The agent must inspect the action contract and the reviewer must play the generated result.
A refusal or unavailable runtime remains a limitation, not a pass. Sessions that neither read game-feel
nor declare a game plan are outside this coverage tracker; the shared prompt requires both for new games.

## Evaluation that cannot be passed by hand repair

Use the fixed prompts and rubric in [ASSISTANT-BENCHMARK.md](ASSISTANT-BENCHMARK.md). For each version:

1. Start from the same blank template, pinned runtime, model and effort. Keep the user prompt identical.
2. Record the assistant turn, tool failures, exported project, screenshots and time to first working loop.
3. Play the result without adding instructions or repairing its files. Record exactly where it fails.
4. Change the editor's general guidance, tooling or runtime kit to address the failure class.
5. Generate again in a new blank project. Preserve failed runs. A previously repaired scene is not a retry.
6. Repeat across cooking, a puzzle and a movement-focused game. Use 3–5 runs per prompt before claiming
   a reliable release improvement; one run is diagnostic.

Use `packages/web/validate/model-agent-turn.ts` with `kind: "game"` to record a full generation turn.
Despite its historical filename, the runner no longer requires a model placement for game trials. It
supports an already connected Google DevTools CLI (`devtools: {cli, pageId, canvasUid}`) or a dedicated
browser's CDP endpoint (`cdp`, `frame`/`url`), without Playwright. Authentication uses the existing OAuth
session through the normal assistant factory. A bench configuration can supply `referenceJpeg` as a path relative to that configuration, sending one creator attachment through the same prompt. Do not copy credentials into a report or benchmark fixture.
The test driver uses the same browser-tool queue and service factory, but does not prove the chat UI or
WebSocket transport. Verify those separately for changes to that path.

Do not aggregate hard failures into a flattering average. A blocked first interaction, invisible required
asset, destructive unexplained rejection, missing promised action feedback or unusable camera/control
blocks acceptance. Subjective style and enjoyment remain separately reviewed. Record generation time,
repair attempts and performance; no evidence establishes a mandatory ten-minute minimum.

## Tooling gaps exposed by the review

The old `playtest input` allowlist contained only E/F, while `walk` used a ground route and explicitly
handed jumping routes back to the creator. Input now accepts up to four keys from W/A/S/D, Space, Shift,
E/F and 1–4 for bounded holds, releasing them on cancellation. This allows movement and jump checks;
dispatched keys still need observed controller and game-state outcomes. Actual Godot touch controls and
player-camera aiming remain separate gaps. A temporary inspection camera does not prove player access.

The model-batching instruction also conflicted with the first-loop guidance: it requested one batch for
all custom models, and playtest waits for the whole batch. It now scopes batches to the next playable
checkpoint and keeps the style across later batches. This is a workflow correction to evaluate, not a
measured latency or quality improvement yet.

A subsequent full-prompt audit found the same conflict still in the shared system prompt: create every
piece, finish its models, then play. It also still said the assistant could not jump or steer with keys.
The shared prompt now orders construction around a tested representative loop and describes the actual
movement tools. It distinguishes a checkpoint from the complete requested game, and continues a requested
full build without asking for permission at each stage. Rooftop candidate 1 predates this correction;
candidate 2 uses it. This is a necessary instruction repair, not proof that the coordinator now enforces
the ordering.

## First diagnostic run: clockwork escape

An ordinary short request from the fixed prompt set ran for a fixed 20-minute budget, without reviewer
edits to the generated scene. Outcome: incomplete. This run used an evolving candidate working tree,
not a frozen baseline/candidate comparison; several guidance and tool fixes followed it.

| Observation | Evidence | Product implication |
| --- | --- | --- |
| First custom placement | 5:27 after turn start | Track time to usable gameplay, not completed asset count. |
| First playtest | 12:24; first checked clue at 12:41 | Most of the budget elapsed before the first input was checked. |
| Two clue interactions worked | `escape.clueAt.0` and `.1` changed after clicks with successful replies | The loop was partially functional; compilation alone would hide its remaining failures. |
| Third clue not exercised | Agent could not aim the player camera at the gear wall and substituted an inspection view | Camera inspection and player control are different capabilities. |
| Dial faces repaired late | Agent identified face/orientation mismatches, rebuilt the drum and changed its angle offset | Functional model briefs need explicit axes, resting face and state-to-pose mapping. |
| Lever failed three checked attempts | `escape.pullAt` stayed 0; no matching request or outcome | Hitbox, reach and screen-coordinate errors need early interaction testing. The exact cause was not isolated. |
| No full escape, restart or mobile acceptance | Turn expired during repair; no mobile check or mobile-runtime capture | Do not mark this result as a finished or validated game. |

The images show a coherent wood-and-brass room, but small puzzle faces, repetitive floor texture and
unfinished ceiling treatment still need visual review. No still establishes successful prop animation.
The artifact directory is `harness/.state/game-generation/clockwork-candidate-1/` in the parent workspace;
`turn.json` contains browser arguments, results, timestamps and the saved image references. A separate
model-build failure lost its original exception in the CLI adapter; it remains unclassified. The adapter
now preserves that diagnostic. Future runs also save the service session to retain model briefs and
skill calls. An in-flight browser operation may finish after a turn timeout; the recorded failed turn
must not be upgraded based on later scene mutations.

## Second diagnostic run: rooftop platform game

The fixed rooftop prompt ran in a fresh blank project for the same 20-minute budget, with no reviewer
edits. The runner captured the candidate sources before starting. It included movement-input support
and checkpoint-scoped model guidance, but preceded the placed-model refinement fix. Tests and builds ran
alongside part of this trial, so its timings are diagnostic rather than a controlled latency comparison.

| Observation | Evidence | Product implication |
| --- | --- | --- |
| First custom placement | 5:28; 18 placements over the turn, including replacements | A model count is not a usable-game milestone. |
| First playtest | 8:38 after start | Checkpoint guidance still allowed substantial construction before interaction review. |
| Recovery and collision problems | Assistant changed respawn points after repeated hazard deaths and replaced detailed facade collision with simple boxes | Spawn safety and gameplay collision need explicit contracts independent of visible mesh detail. |
| Desktop finish observed | A tool call starting at 16:15 returned at 16:27 with `phase: finished`, all three tokens, a recorded time and the finish HUD | This establishes a completed desktop route in this run, not polished movement or general reliability. |
| Jumping and restart not established | Route used walking and a bounded W hold; no Space input, no verified Run again outcome or rejection of an early finish | Completion coverage must name the intended mechanics, not just a terminal state. |
| Mobile acceptance failed | Repeated stale-inspection-target errors; actual mobile image displayed “Can't reach the preview server” | A captured image can be an error screen. Runtime availability must be checked separately from game quality. |
| Overall outcome | Deadline expired at about 20 minutes with unresolved checks | Prototype; not a release-quality pass. |

Several `waitFor changes` failures occurred after the expected state had already changed in a preceding
action. Those are poorly ordered assertions, not independent proof of broken gameplay. Conversely, a
finish-state check does not prove the course is satisfying or that its promised jump controls were tested.

After the run, opening a separate fixture also failed: scene requests returned HTML instead of JSON, and
the application reported no service-worker controller or registration. Reloading the host page restored
the service worker and scene opening. This narrows the preview failure to infrastructure; why the worker
disappeared is not established. Do not attribute it solely to mobile mode or erase the failed trial after recovery.
After recovery, the isolated model fixture completed `mobile_check` without the inspection error and reported
its expected missing-HUD issues. That check exercises the desktop engine's mobile mode; it does not validate
the generated rooftop game or the actual mobile runtime.

Artifacts are under `harness/.state/game-generation/rooftop-candidate-1/`: `turn.json`, `session.json`,
`candidate.json`, the captured candidate sources and runtime images. `view-34.jpg` is the actual mobile
error screen. These two different-genre runs are not a baseline/candidate A/B comparison.

## Third diagnostic run: rooftop after prompt correction

The same rooftop request, model, effort and 20-minute budget ran in another blank project. Candidate
sources were captured before starting; no reviewer edited the generated scene. The shared prompt now
ordered a playable checkpoint first, and placed-model refinements preserved authored transforms/collision.
Unlike the preceding trial, no heavy build or test job ran alongside generation. These differences and the
single sample prevent attributing the timing change to one fix.

| Observation | Evidence | Product implication |
| --- | --- | --- |
| First playtest | 5:02, versus 8:38 in candidate 1 | The assistant exercised input earlier in this run. This is not proof of a reliable first-loop improvement. |
| Movement inputs exercised | W, D, Space and Shift were dispatched; returned positions included airborne and landed states | More relevant control coverage, but per-input trajectories and camera directions were missing. |
| Art followed movement tests | First custom placement at 11:56; 16 placements including a replacement | The ordering improved, but the first complete loop still was not established before expanding. |
| Repeated route failures | 17 step runs failed, including blocked paths and assertions after the observed state had already changed | Distinguish input response, collision/route failure and an incorrectly ordered assertion before rebuilding. |
| Last completed result | Running, two of three tokens, checkpoint one of two; no runtime errors in that result | Partial progress, not a complete route, restart or acceptance pass. |
| Overall outcome | Timed out at 20 minutes; no mobile-runtime view or mobile layout check | Prototype. Earlier testing alone did not produce a finished game. |

The gameplay images show a compact HUD and visible obstacles, but simple coloured building forms and
exposed preview surroundings still read as a prototype. No complete motion or visual-quality review was
established. The read-only preview watcher observed no changes to the service-worker controller or
registration during this run; this does not certify every request. Artifacts and the exported project are
under `harness/.state/game-generation/rooftop-candidate-2/`. The last in-flight action timed out and is not
counted as a completed check.

Following this run, playtest now reports camera rotation and horizontal movement directions, and samples
player position during movement-key holds and shortly after release. It exposes displacement and sampled
height range without inferring a successful jump or its cause; missing observations are explicit. Successful
walk steps include their ending position. A timed-out changes assertion explains when the preceding observed
step already changed that path, instead of silently encouraging the same scored action again. These tool
changes are not part of candidate 2 and need a subsequent fresh-generation trial.

## Asset placement failure isolated from candidate 2

The rooftop trace includes empty model targets under scaled collider entities. For example, an 8 × 6 × 8 m
collider had a visual child scaled by (1/8, 1/6, 1/8), so model metres mapped to world metres. The first
buildModel call treated every target without a GLB as a primitive and reset that compensating scale to one.
The visual consequently inherited the parent's full stretch. A later batch restored those scales manually.
This is a confirmed editor defect, not an inference that the whole course failed for that single reason.

Placement now distinguishes an actual MeshRenderer primitive from an empty target. Empty targets keep their
Transform, attachments and separate colliders; GLB refinement keeps the previous behavior. Both buildModel
and placeModel accept collisions:"none" or "model", and build_models carries the choice through worker
retries. Setting none disables visible and invisible model mesh collision so visual detail does not add
obstacles beside the already tested proxy collider. The generation guidance now teaches this structure.
A scaled primitive with children requires an intentional explicit scale or a separate visual entity;
the guard runs before model generation/download and again before placement. Hierarchy failures return to
the coordinator without asking the mesh writer to regenerate a script that cannot repair the target.

The earlier refinement unit test's attachment assertion initially compared two null world transforms because
its fixture omitted the world-origin entity. That fixture now has an origin and asserts a real attachment
position. The new first-placement regression reproduces the 8/6/8 stretch before the fix and preserves both
target and attached marker after it. These tests establish placement semantics, not finished game quality.
The same initial-placement regression ran in the browser against both bundles, with an identical GLB and
inspection camera. Before the fix, the visual scale became one and the attached marker moved with the
inherited stretch. After restoring the empty target and rebuilding, its (0.5, 1/3, 0.25) scale survived,
both model collision masks were zero, and the gameplay collider was unchanged. The actual renders show
corrected size and attachment placement. Artifacts are `harness/.state/game-generation/handoff-*` and the
isolated `Model Slot Handoff Regression` project.
With the model's collision masks disabled, a controller walk toward the box stopped at z≈10.3
instead of reaching its centre at z=8. That expected obstruction confirms the separate gameplay
collider still owned contact. The contact result is `handoff-contact.json`.

## Fourth diagnostic run: rooftop with motion and handoff fixes

Candidate 3 used the same ordinary prompt, model, effort and 20-minute cap in a fresh blank project.
Sources and runtime were frozen; no heavy tests or builds ran alongside generation and no reviewer
repaired the project. This run started at 2026-12-02 02:50:18 UTC.

| Observation | Evidence | Product implication |
| --- | --- | --- |
| First playtest | 3:35 after start | Input was tried earlier again; a single run does not establish a reliable timing gain. |
| First custom placement | 8:15; 15 placements including a replacement | The assistant still expanded art before demonstrating the full success/retry/restart checkpoint. |
| Desktop finish and restart | Finish returned at 12:46 with three tokens, two checkpoints and a 42.299-second best time; Run again returned at 12:53 with a new attempt, cleared tokens/checkpoints and full health | This version had a completed route and an exercised game restart, with jump trajectories and landings in the trace. |
| Built-in HUD review friction | Layout checks reported unmeasured text/controls; the assistant replaced the course HUD and eventually passed at about 16:35 | Reusable kit UI must be compatible with the checker. The underlying measurement failure still needs isolation. |
| Actual mobile capture | `view-34.jpg` shows a loading overlay | An image receipt is not evidence of usable mobile gameplay. The assistant recognized loading but did not obtain a later ready image. |
| Final version | Further HUD and hazard edits followed the successful desktop loop. The final route checks failed; rejection of an early finish remained untested | Earlier success does not validate the changed game. Final acceptance was not completed. |
| Overall | 160 browser calls, 14 failed step runs, no thrown browser-tool errors; timed out at 20 minutes | A stronger diagnostic result, still a prototype. |

The late-assertion diagnostic appeared when a token was already collected; the later finish/restart
checks used an explicit final value or an unobserved press followed by a changes assertion correctly.
The model batch explicitly chose model-mesh collision for the course structures and hazards; only the
token visual used collisions:none. The safer visual/proxy structure was therefore not generally adopted
in this run, even though its placement semantics are covered by the isolated regression fixture.
The assistant's initial completion reply preceded additional review-driven edits, and is not a claim
we accept for the final version. The last desktop attempts ran with the embedded phone preview open;
the assistant reported slow frames, but this run did not isolate their contribution to route failures.

The preview watcher recorded no service-worker controller/registration changes. Artifacts are under
`harness/.state/game-generation/rooftop-candidate-3/`: the turn, service session, 37 captures, frozen
candidate sources, and a final 141-file project export with hashes and ZIP. The observer screenshot is
separate from assistant evidence. The mobile loading image and desktop finish image were inspected.

These diagnostic trials use a 20-minute external cutoff, while the normal product prompt describes a
60-minute turn. The shorter cutoff was not separately explained to the model. They establish what was
observed within 20 minutes, not that a normal full-length turn would fail identically. No ten-minute
engine minimum follows from these results. Browser tool time also excludes model reasoning and script
authoring: for candidate 2, the union of recorded browser-call intervals was about 4:40 of 20 minutes;
the GLB build tool calls occupied about 28 seconds, excluding writing their scripts.

The review tracker also had two independent evidence bugs, reproduced after this trial: read-only
scene checks and inspection batches cleared valid coverage, while an unparseable edit result preserved
stale coverage. It now classifies read-only batches and invalidates evidence for attempted mutations
even when their response is lost or the tool throws. Regression tests cover both directions. This
does not make the tracker a judge of whether the intended game is fun or fully tested.

## Texel Atlas visual-development reference

The supplied Three.js playbook is useful for visible-defect review and material discipline, with
runtime-specific adaptation. Its rendering stack cannot be installed through a GLB model script,
and two of its r187 API claims contradicted the release's source. The review also identified concrete
material limitations in the tested desktop runtime. See [Texel Atlas evaluation](TEXELATLAS-REVIEW.md)
for the capability mapping, source checks and the guidance added after candidate 3.

## What the editor needs next

1. **Evaluate the declared playable checkpoint.** Superseded on 2026-12-02: `plan_game` now records a design under
   nine headings, declares no checks and gates no model (see "2026-12-02: validate, don't play" and "2026-12-02: the
   assistant writes a design to B's bars" below). The web coordinator offered `plan_game`: a brief with
   the loop, controls, camera, style, active feedback, functional model targets and success/rejection/restart
   checks, plus full-game completion. Each check declares a starting state and a distinct outcome. Recorded playtest steps must assert
   that starting state, perform input/click/walk and assert the planned outcome. Custom model generation outside
   those targets waits for all three checks, a successful build and a desktop gameplay view. The prompt
   requires this plan for new games and substantial redesigns. Evaluate adoption and resulting gameplay in
   fresh trials; the tool cannot judge whether the assistant chose a good plan or appropriate functional targets.
   The first three checks unlock art expansion; final review separately requires the declared completion
   check. A first-token test can validate the foundation but cannot prove a requested three-token course
   and finish. This distinction was added after candidate 4, with failing-before regression proof;
   its adoption and the adequacy of the declared completion still need evaluation in fresh games.
2. **Reliable observation and recovery.** Check preview readiness before generating, preserve the original
   error, and distinguish an unavailable runtime from a failed game action. Add player-camera aiming and
   actual touch-input coverage. Repeated failed checks should lead to a bounded recovery or a clear blocked
   check, not repeated rebuilds with no diagnosis. The built-in Run Progress HUD failures were isolated
   and corrected (below). Desktop input with the embedded mobile preview open still needs an isolated
   comparison before blaming course geometry for every stall.
3. **Asset-to-game contracts.** Carry scale, orientation, collider policy, attachment points, clip names and
   state variants through the whole build. Refinement must preserve authored integration. The remaining
   primitive conversion shortcut still changes a leaf's scale and collider. Use the separate gameplay-root
   and visual-target contract, and evaluate its adoption in fresh generation before claiming the whole handoff
   is reliable.
4. **A visual and motion review.** Judge the actual gameplay camera, hierarchy of attention, HUD, material
   scale and active motion together. Portable geometry skills help here, but cannot supply a missing rig,
   hand contact, animation blending or runtime feature. Maintain a tested capability list rather than promise
   arbitrary realism or remove device safeguards.
5. **Repeatable release evidence.** Freeze the product candidate and rerun the fixed prompts across genres,
   including failure/retry and a new player's first minute. Keep all failed attempts and human judgments.
   Require repeated improvement before calling the generation pipeline ready.

This is a product workflow and tooling change, not a request for creators to write longer prompts. The
editor should infer sensible defaults and ask only for consequential taste or scope choices. Nothing in
these runs establishes a mandatory ten-minute build minimum; measure time to first working loop separately
from final art, runtime validation and infrastructure recovery.

## Capabilities and limits

The browser already authors portable geometry, PBR materials and prop animation through Three.js/GLB.
That is distinct from using Three.js as the game's renderer. Coherent art direction, readable composition
and state-driven feedback remain necessary in either engine. Spawn's published guidance supports the
same integration lesson; the specific supplied Spawn game has not been played because access was refused.
See the source links and qualifications in the kitchen investigation.

Retain browser resource, sandbox and device safeguards. Allocate detail by camera distance and visible
construction rather than forcing every object under the same small polygon ceiling. More geometry does
not supply character anatomy, rigs, locomotion blending, hand contact or a missing runtime camera feature.
Those need explicit, compatible capabilities and their own trials. Do not promise arbitrary realistic
games based on one attractive asset or one successful genre.

The current changes have regression tests; fresh generated-game quality remains under evaluation. No
hand-authored cooking-loop draft is included as evidence that the editor improved.

## Verification so far

`npm run validate` passed all six checks: 342 test files and 3,300 tests. The focused cases cover
placed-model refinement preserving scale/collision/attachments, missing clip repair and handoff,
clip names taken from the exported model instead of worker claims,
failed mobile checks, missing game-review evidence, invalidation after later edits, and workstation
pause/walk-away/reset. The new animation-handoff and movement-input assertions failed before the fixes and passed after.
The web production build and generation-runner TypeScript check also passed.

The placed-model regression also ran in the browser against both bundles, using the same model and camera.
Before the fix, rebuilding reset scale `(2, 3, 4)` to `(1, 1, 1)`, changed the visible collision mask from 0
to 3 and removed a separate box collider. With the fix, all three authored settings survived; the attached
marker remained at its intended position. The isolated `Model Refinement Regression` project and
`harness/.state/game-generation/refinement-*` tool results and images preserve this proof. This fixture
validates an editor action; it is not one of the generated-game quality trials.

The isolated browser input fixture reproduced the former E/F-only rejection. After rebuilding, a 300 ms
W+Space hold moved the real controller from (8, 0, 8) to z≈9.26, with sampled height peaking at ≈1.88 m.
These are synthetic keyboard events through the running controller, not a physical-device touch test.
An initial attempt was blocked by the host's unknown-URL-parameter dialog; dismissing that dialog restored
input. Preserve that blocked observation rather than counting an accepted tool call as movement.

The motion diagnostic also ran against the old and rebuilt web bundles in the same isolated blank fixture.
The old W+Space result had only the final position. After rebuilding, a 400 ms hold reported about 2.06 m
forward displacement and sampled height up to 1.96 m; the later final observation showed the player back
on the ground. A separate wall check moved to the barrier, then a second W hold returned zero displacement
while the input step itself remained `ok: true`. This verifies the distinction between dispatch and movement,
not arbitrary course reachability. Camera directions matched the observed +Z forward / +X right basis.
Results are under `harness/.state/game-generation/motion-*.json`; the `Playtest Motion Regression` fixture
was left in edit mode. Camera, jump-arc, blocked-input, unavailable-observation and late-assertion tests
accompany the change. The camera/motion and late-assertion regressions failed before the implementation.

The subsequent review-evidence regressions failed before their correction: read-only checks/batches
wrongly cleared coverage, and a lost edit response retained stale coverage. They now pass, including
an assistant-factory test where an edit throws after possible changes. The full validation rerun needed
loopback-server access because the sandbox initially refused integration-test listeners with EPERM.

The stock Run Progress HUD was reproduced independently in the
[Run HUD fixture](../packages/web/validate/fixtures/run-hud/README.md). Before the fix, `mobile_check`
reported eight unmeasured text/press nodes in the HUD and eighteen with results open. The shared
components now name these nodes and their child labels, use the phone text minimum, and reserve space
for the larger replay button. Full, Big timer and modal checks pass. A separate rounding regression caught
an 80-unit target rendered as 75 pixels on a 1512×680 canvas; the check now allows that snapped size,
while still rejecting 74 pixels on that canvas and 79 units on the full-sized canvas. The six HUD
render tests and the rounding regression failed before their respective corrections.

The actual Godot preview showed results after a synthetic touch on its action button, then returned
to the running HUD with “Restarted” after a replay tap; native action controls hid and returned with
the modal. Desktop keyboard input and a click on the rendered replay button also passed HUD-state
assertions. This is fixture/UI evidence, not generated-game or physical-phone acceptance. Screenshots
also exposed Big timer goal text wrapping beyond its box on the phone, so those goals now have two
explicit lines when both goals are present; the final Godot screenshot confirms both fit. Runtime captures and tool results are under
`harness/.state/game-generation/run-hud/` in the parent workspace.

The first phone capture still showed a loading overlay despite the preview reporting ready; later
captures showed the loaded scene. That readiness gap remains. The mobile runtime also logged unknown
LWW-component warnings; this was not a zero-warning runtime run.

The declared-checkpoint tests cover unrelated timer changes, missing preconditions, idle-only checks,
failed actions, failed builds, replanning and restoration without trusting old evidence. The assistant-factory
integration test attempts early expansion through both `build_models` and an inline `buildModel` batch;
neither starts a writer nor reaches the browser. After all declared checks and the gameplay view pass,
the same model request proceeds. Later edits clear final acceptance evidence. This gate concerns custom
model generation; primitive placement, imported prefabs and arbitrary code changes still follow the
prompt's ordering. It is a workflow check, not a semantic proof of gameplay or visual quality.

Candidate 4 used the unchanged rooftop prompt in a new blank scene, with source hashes and the full
candidate saved under `harness/.state/game-generation/rooftop-candidate-4/`. The code and skills remained
unchanged during its run; only this progress report changed. No reviewer repaired the generated project.
The original 145-file project, tool results, images, session and two declared plans are preserved.

| Candidate 4 observation | Evidence and limitation |
| --- | --- |
| First play at 5:52; first token at 7:39 | Keyboard jump and controller walking reached the token. Early route attempts failed. |
| Declared checkpoint passed at 9:29 | First-token, hazard-hit and restart assertions plus a desktop gameplay image; only three functional models preceded this. |
| Full desktop finish at 11:11 | Tools 81–84 used controller walks and keyboard jumps, then asserted three tokens, two checkpoints and `RUN COMPLETE`. This was before the art pass. |
| Art integration required rework | Scene check reported 58 materials against a recommendation of 46. The assistant rebuilt models and reported 44. These are soft limits, not a runtime refusal. |
| First-loop checks repeated at 18:01 | Post-art success, hazard hit and restart passed; the full course was not replayed after the art swap. |
| Later edits lost acceptance | The assistant changed knockback and hit zones. Subsequent hazard and first-token checks failed. The final tool hit the 20-minute deadline. |
| No mobile acceptance | No mobile layout check or mobile-runtime view ran. The service-worker observer recorded no registration changes. |

The final gameplay images show consistent colorful buildings and striped hazards, with a readable
desktop HUD. They do not establish an intuitive route, satisfying movement or action animation; the
finish screenshot is from the earlier primitive version. Across 159 browser calls there were 28 model
placements, including rebuilds, nine failed step runs and one tool deadline failure. These results do
not establish a reliable quality or latency improvement. This diagnostic cap is shorter than the
product's turn limit.

The trial exposed two further coordinator problems. Replanning a test precondition unnecessarily
discarded compilation evidence, and a successful controller-walk route could not satisfy a declared
check without an extra keyboard/click action. Plan-only changes now preserve a current build while
clearing behavioral/view evidence; controller walking can count between the declared before and
outcome assertions. It still does not prove a jump or physical-phone controls. The completion gate,
replanning and walking regressions failed before these corrections and passed after. A factory-level
test also verifies that first-loop checks and mobile review cannot suppress the full-game follow-up.

Candidate 4 exposed another integration gap: `placePrefab` silently ignored `parent`. It used that field
for four hazard triggers, then repaired their parents with Transform patches. Placement now accepts an
editable parent, uses local coordinates under it, and rejects missing, reserved or UI parents before
mutation. The [parenting fixture](../packages/web/validate/fixtures/prefab-parent/README.md) reproduced the
old behavior and verifies the correction. Same-camera browser images show the chair at the origin before
the fix and on its rotated/scaled platform afterward. Moving the platform also moves both attachments;
omitting a child's position places it at the parent origin without a ground lift.

That fixture exposed a separate save defect: undoing a creation and autosaving removed its authored
status, so redo appeared to work but the next save excluded the restored entity. Creation history now
restores that status. A regression fails before the fix and passes after, while still excluding unrelated
runtime entities. In the rebuilt browser, a chair and trigger were placed, saved, undone, saved again,
redone, saved and reopened. Both roots and the chair's internal child retained their hierarchy and local
transforms. History was exercised through the actual toolbar's DOM handlers; earlier coordinate clicks
did not change the scene and are not counted as successful input. Evidence is preserved under
`harness/.state/game-generation/prefab-parent/`. These are editor-tool regressions, not game-quality acceptance.

No Electron e2e was run: workspace instructions prohibit opening Electron. The clockwork-escape and rooftop
trials used the real browser editor tools and OAuth assistant factory, with no scene repair by the
reviewer. All five diagnostic trials timed out before completing acceptance, as recorded above. The older kitchen/Three.js study remains
comparative diagnostic evidence, not a successful trial of these generation changes.

## Cooking candidate 1: normal turn limit, failed final acceptance

The unchanged co-op-kitchen prompt ran in a fresh blank scene for the product's normal
60-minute limit. All 57 frozen source hashes matched when it ended. The original 169-file
project, 23 model placements, 274 browser calls, session and images are preserved under
`harness/.state/game-generation/cooking-candidate-1/`. No reviewer repaired the project.
A host startup dialog was dismissed before gameplay; a separate 61-second diagnostic
occupied the browser driver's shared queue later. This is not a clean latency comparison.

The first-loop success, rejection and restart passed early in the run. Expansion added
onion soup, salad, another board, a preparation counter and a bin. Several later calls
observed a shift end and results state. Their declared completion checks contained only
waits, so the input requirement correctly did not count them as a played completion.
A later completion sequence did include inputs but failed its serving assertion. The
last build again served a dish, then lost final acceptance on subsequent failed checks.
The run ended with `The model did not complete this turn.` Earlier successes do not
establish that final version's complete loop and restart.

The actual mobile screenshot initially showed the default third-person camera. The
generator changed the camera rig to always active; its later Godot capture shows the
overhead kitchen and touch controls. It still shows a large clock and hint covering the
back-row work area, weak station labels and a bare central floor. A passing phone layout
check preceded later edits. No physical-phone or actual touch playthrough was recorded.
Opening the mobile preview added a second client, but does not prove two-player cooperation.
The model exported `Idle` and `Chop` clips, and the generated effects script wired them to
station activity. This is not evidence of visible chopping motion or interruption on both
runtimes; that still needs timed captures or a recording.

Two verification defects were confirmed:

- Four tool calls lost their results at the DevTools CLI's 60-second response deadline,
  while browser work could continue. An inert timer reproduced that failure independently.
  The driver now launches each operation once and polls its stored result with short
  requests. Lost observations never replay actions. A real 61-second operation returned
  with exactly one execution; five focused tests cover lost responses, runtime errors,
  page reloads, closure and deadlines. Ending observation does not cancel browser work.
- With an embedded mobile preview open, desktop `playtest` screenshots could come from
  Godot. The tracker could count them as desktop evidence. Playtest now explicitly captures
  the editor viewport it controls, and the tracker rejects a mobile-framed image as desktop
  evidence. Both regressions failed before the fix and passed after. The same browser HUD fixture request
  returned Godot before the fix and the controlled desktop view after the rebuilt editor
  loaded, with the mobile preview open in both cases. Before/after evidence is under
  `harness/.state/game-generation/playtest-view/`.

Those changes passed all six validation checks with 343 test files and 3,306 tests. Electron e2e remains
excluded by workspace instructions; the dedicated browser fixtures provide runtime evidence.
The updated assistant documentation distinguishes model recommendations from safeguards,
explains movement and jump testing, and separates phone-shaped desktop checks from actual
mobile evidence. These corrections improve verification; they do not establish better games.
A fresh run with the corrected driver is still required before comparing generation quality.

## Actual mobile input and action captures

The assistant can now use `playtest` action `touch` on the actual mobile preview:
one or two canvas-relative contacts, an optional drag destination and a hold up to
five seconds. The existing origin/session/instance-scoped preview transport carries
the requests. The adapter dispatches TouchEvents to the runtime canvas; it does not
call scene actions or grant game progress. With `view:true`, longer holds attempt two
captures during input and one after release. A frame counts as `duringTouch` only if
its entire capture interval falls within the runtime's reported input interval.

The unchanged [Run HUD fixture](../packages/web/validate/fixtures/run-hud/README.md)
verified native primary action → results → first-tap replay in both embedded and
detached previews, including a first-tap scene replay after Escape in the embedded
preview. Timed images show joystick movement and the avatar's running
pose during input, followed by an idle pose after release. A simultaneous second
touch switched the HUD layout while moving. Camera dragging worked in both modes,
including after Escape in the detached preview. Cancellation and minimize/restore
released the contact; closing canceled the pending request and closed the preview.

A fixture-only notice change triggered a real compile and reload. The gesture began
at the diagnostics event and was canceled at bundle publication 99 ms later. The
mobile image displayed the new notice; the original source was restored and rebuilt.
Earlier attempts with unchanged files did not reload and are not counted as evidence.
No generated game was edited for these checks.

Evidence is under `harness/.state/game-generation/mobile-touch/` in the parent
workspace. Captures came from the 1600×720 Godot canvas on an Apple Metal adapter
with `isFallbackAdapter:false`. This establishes browser-runtime input and capture
behavior, not physical-phone performance, authored chopping animation or a complete
generated game. A successful touch response alone does not pass gameplay review.

All six `npm run validate` checks passed: 346 test files and 3,324 tests. The web
bundle, mobile adapter build and runtime manifest check also passed. Electron e2e
was excluded by workspace instructions; the dedicated browser supplied runtime
evidence. Fresh generation and final gameplay/visual acceptance remain outstanding.

## Cooking candidate 2: useful failures, still no final acceptance

The unchanged ordinary co-op-cooking prompt ran for the normal 60-minute turn limit
in a fresh project with the corrected browser driver and actual mobile input tool.
It ended with `The model did not complete this turn`: 232 browser calls, 17 model
placements and 22 failed step sequences. The first playtest began at 8:34. All 81
frozen source files remained unchanged during the trial. The reviewer did not
repair the generated scene. The final 161-file export and all results are under
`harness/.state/game-generation/cooking-candidate-2/` in the parent workspace.

An intermediate desktop round did serve two dishes: its recorded results screen
shows 37 points, two served, one missed and one star. This predates final scene
edits. Ten native touch calls exercised the joystick, primary action and a held
secondary action. Active captures show the food changing, but the knife is too
small to establish readable chopping motion. They do not prove the requested
two-player loop, action interruption on both runtimes or final completion.

The last desktop gameplay capture still has an order card over the shift title,
tiny functional props, a broad empty floor and orange surrounding ground unrelated
to the room. Mobile repeats the timer and puts labels across the small ingredients.
The generator added invisible boundaries after walking out of its camera area;
earlier screenshots and layout checks therefore cannot certify the final scene.
Source clips, a passing layout check and a served order remain insufficient for
the quality bar the creator requested.

Two coordinator defects made iteration less effective:

- A failed named check erased independent successes for unchanged source. It now
  clears that check while retaining the others when the step failure has clean
  runtime logs. Runtime errors, unclassified failures, edits and rebuilds still
  invalidate coverage. The regression failed twice before the fix and passes after.
- Several completion sequences returned successfully but checked a different
  baseline from the plan: `kitchen.lastShift` absent instead of `kitchen.served`
  equal to zero. They correctly did not count, but the boolean status did not
  explain why. The immediate response now includes the expected conditions and
  whether starting state, intervening input or outcome evidence is missing. The
  test reproducing this mismatch fails before the fix and passes after; acceptance
  has not been relaxed. Diagnostic changes passed all six validation checks with
  348 test files and 3,342 tests.

A separate unchanged HUD fixture reproduced interference between native mobile
preview and desktop walking. With the preview embedded, the covered desktop ran
at 5.0 FPS and all three open-floor walks stopped short. Temporarily requesting
normal viewport activity gave 59.6 FPS and all three walks passed. Eight short
action presses worked in each condition, so missed buttons were not established
by this experiment. This proves a test-environment defect, not that every failed
walk in the generated kitchen had the same cause. Desktop playtests now request
normal activity for their duration and restore the current preview policy after
success, failure or cancellation. Native mobile touch keeps its existing policy.

The rebuilt browser editor passed all three fixture walks while keeping the preview
embedded. Captured engine heartbeats rose from about 5 FPS at rest to 37–59 FPS
during input, returning to about 5 afterward. Native mobile primary input displayed
the fixture's results while the covered desktop stayed at 4.9 FPS. A failed HUD
assertion released the activity hold; minimizing during desktop work restored normal
activity afterward, and restoring the embedded preview restored its cap. Tests also
cover cancellation and overlapping holds.
Detached native primary action and first-tap replay also passed in the unchanged
fixture. All six validation checks passed with
349 test files and 3,346 tests; the web bundle build passed. Before/after evidence
and the unchanged-fixture procedure are under `harness/.state/game-generation/viewport-activity/`
and [the Run HUD fixture](../packages/web/validate/fixtures/run-hud/README.md).

These changes improve the editor's ability to test and revise any generated game.
They do not constitute a successful generation trial. Final action readability,
onboarding, complete gameplay and visual acceptance remain outstanding. PR #118
remains unmerged; Electron e2e remains excluded by workspace instructions.

## Cooking candidate 3: functional progress, visual acceptance failed

The unchanged prompt completed normally in 50:20, with the first playtest at 8:45.
All 83 frozen source files matched at termination. The reviewer captured passive
views and exported the project, but did not edit the scene or send gameplay input.
Small offline tests ran in a separate checkout near the end; this is diagnostic
timing, not an idle-machine speed comparison. The final 184-file export, session,
254 browser calls and images are preserved under
`harness/.state/game-generation/cooking-candidate-3/` in the parent workspace.

On the final build, desktop controls served soup and salad, retrieved a rejected
item for reuse and reset a shift. The completion sequence served soup and observed
the three-minute shift's results; it started partway through the shift. This is
evidence of serving and reaching results, not continuous full-round play. Native
mobile touch moved to the crate, picked up a tomato, placed it and completed
chopping. Mobile cooking/serving, Spanish and simultaneous cooperative work remain
unverified. A second connected client alone does not establish cooperation.

The final gameplay images still show a broad empty floor, tiny functional props,
repetitive surfaces and unrelated exterior ground. Mobile names and prompts cover
the central workstations. Two active chopping captures show the held button and
the next frame confirms chopped food, but do not establish readable tool or avatar
motion. The requested visual quality is not met. The layout check also labels a
capture "modal 0" while its image shows ordinary gameplay with no results window;
its passing result cannot certify that window's visible layout.

The generator changed the camera rig to always active after seeing a default
mobile view. That establishes a successful scene adjustment, not its proposed
cause: the existing rig already listens for both enter and stay events. An
isolated runtime fixture is required before changing the kit's trigger behavior.

The next reusable correction addresses asset review. Parallel model builds had
discarded their rendered previews when summarizing results for the coordinator.
They now deliver labelled image content with the next browser-tool response or
the end-of-turn continuation, within the existing shared image budget. Two tests
fail against the frozen source and pass after the fix, checking the coordinator's
actual model context. They also verify one original writer call and one persisted
preview, without requiring another model call per asset. All six validation checks
pass with 350 test files and 3,351 tests. A separate two-model browser smoke check
completed in 47 seconds with no tool errors: both exported preview hashes match
the images delivered in the coordinator's tool result, alongside the scene view.
It explicitly requested this tool path, so it establishes delivery rather than
ordinary-prompt adoption or improved art. Evidence is under
`harness/.state/game-generation/parallel-preview-handoff/`. Electron e2e remains
excluded by workspace instructions.

An isolated avatar fixture also exercised an existing Creator Hub `Crafting` clip
through held input and release in both stock runtimes. Captures show an active pose
and return to idle. A later native walk-away check stopped work while the action
button remained held. Masked locomotion and work-surface alignment remain unverified;
native reload reached a loading-timeout screen, so restart has not passed. The built-in `hammer` identifier produced a
dance-like pose on desktop, so choosing animation by name is insufficient. These
checks are capability research for reusable asset guidance, not a repair or pass
for the generated game. Evidence and remaining cases are under
`harness/.state/game-generation/avatar-motion-research/` in the parent workspace.

## Reusable animation imports and dialog review

The assistant can now search and import 45 existing Creator Hub avatar clips.
Imports accept catalog references, fetch bounded content from the fixed asset host,
verify byte hashes and refuse to overwrite different project files. The browser
check imported `Crafting_emote.glb`, verified all 119,912 saved bytes against its
SHA-256, reused the file on a second import and built an isolated action fixture.
Desktop key holds and native mobile touches show active poses and return to idle
through that imported file. This is integration evidence for one clip, not runtime
certification of the catalog or acceptance of its alignment with a game's tools.
Game-feel guidance now covers selecting, inspecting and interrupting these clips.

The dialog-layout regression also reproduced a false acceptance: the check treated
any measured non-HUD-prefixed node as content for every requested dialog. A score
panel could therefore satisfy a missing results window. The check now requires a
visible measured descendant of that specific dialog, following unnamed intermediate
layout nodes. Tests cover missing content, an empty wrapper, another dialog and a
valid nested panel. The missing/empty cases fail against the previous implementation.
The [browser reproduction](../packages/web/validate/fixtures/modal-visibility/README.md)
keeps its broken dialog explicit; the check must flag it rather than repair the scene.
Before/after browser captures both show only the score HUD with the fixture's source
unchanged. The corrected check reports M1 for `modal 0`; the prior check omitted it.
A separate unused-button issue occurs in both runs, so this is correction of a
missing dialog finding, not an overall pass-to-fail transition. These measurements
exercise the desktop engine's phone layout, separately from native mobile playback.

All six validation checks pass with 352 test files and 3,358 tests, and the web bundle
build passes. Electron e2e remains excluded by workspace instructions. Import,
playback, regression and validation artifacts are under
`harness/.state/game-generation/avatar-motion-research/`. No fresh ordinary-prompt
trial has yet established better game quality from these changes. PR #118 remains
unmerged.

## Cooking candidate 4: coverage improved, presentation still fails

The unchanged ordinary cooking request completed normally in 35 minutes 6 seconds
with the same model and effort. All 1,772 frozen source hashes matched at termination;
the generated 177-file project was exported before review changes. Concurrent isolated
validation means this is diagnostic timing, not a controlled speed benchmark.
Artifacts are under `harness/.state/game-generation/cooking-candidate-4/` in the parent
workspace, including the session, source integrity check and requirement review.

The final desktop build served soup, retained and retrieved a rejected dish, resumed
partly completed chopping, restarted and reached round results. Native mobile input
covered walking and pickup only. Touch chopping/cooking/serving, a full Spanish run
and deliberate cooperative contention remain unverified. The final mobile layout
check passes, and the desktop restart screenshot shows actual dialog content.

The game still fails visual acceptance: food and tools are small, a repeated floor
dominates the shot, and the mobile HUD overlaps part of the upper kitchen. There is
no avatar work animation. The generator read the modeling skill but omitted its
art-direction reference and never searched the newly available avatar catalog.
It stopped with a reported 67 materials against a recommendation of 46 and asked
whether to optimize. That warning does not establish stutter; performance was not
measured. Passing behavioral checks does not close these presentation gaps.

The next guidance revision removes the tool-only fallback for sustained manual
work: the worker, tool and contact must agree, or the motion remains an explicit
prototype limitation. Automatic processes animate their mechanism or material.
The modeling skill now states the essential assembled-game review directly,
including target visibility, active motion and framing, before referring to the
longer art guide. A future ordinary-prompt trial must establish adoption and quality;
the wording change alone is not proof.

Mobile held-action review also previously sampled at one-quarter and 65 percent of
the requested hold. Both samples can occur after a short task, or at the same phase
of a repeating animation. The candidate takes three staggered samples, including
an early one, and retains the post-release capture. Four regression cases fail
against the old timing and pass after the change. Timestamps distinguish captures
inside the actual input interval; holding a button alone does not establish that
work remains active. Native before/after verification is recorded separately under
`harness/.state/game-generation/action-observation/`.

That native comparison now passes: the unchanged avatar fixture returned frames at
approximately 0.19, 0.77 and 2.97 seconds during a four-second hold, then at 4.34
seconds after release. The first frame shows input accepted before the emote has
started; later frames show working arms, and release returns to idle. This verifies
capture timing and lifecycle observation, not that the clip matches chopping or
that every animation period avoids aliasing. All six validation checks pass with
352 test files and 3,362 tests; the web build and both changed skill validators
also pass. Electron e2e remains excluded by workspace instructions.


## Workshop candidate 1: animation adoption, unclear action

A fresh ordinary request for a cooperative radio-repair workshop completed in
26 minutes 6 seconds with 189 browser calls and 12 model placements. All 1,775
source hashes stayed unchanged; the 159-file generated project was exported
before independent review. This is cross-genre evidence, not a paired comparison
with the cooking prompt or a controlled speed benchmark.

The final desktop build passed its declared return, rejection, quota and restart
checks. Releasing repair at 1.6 seconds retained progress. Native touch repaired a
radio placed by the desktop player, verified by its shared state changing from
broken to fixed. That native check preceded the final HUD revisions; the final
native view and tutorial tap do not establish a full native pickup-to-return loop.
Deliberate cooperative contention remains untested.

The generator imported the Crafting avatar clip and connected it to the local
worker's station activity. Its own-camera images still fail to establish readable
worker/tool contact: the repair target is small, labels overlap it, and repeated
flooring dominates the composition. The final native hint fits, but layout checks
do not judge visual hierarchy. The generator acknowledged unclear animation and
then offered another art pass instead of completing it. The reported 55 materials
against a recommendation of 46 is not measured evidence of stutter.

Preserved output, captures, assertions and limitations are in
`harness/.state/game-generation/workshop-candidate-1/` in the parent workspace.
This trial remains a prototype, and PR #118 remains unmerged.


## Desktop action observation

Desktop keyboard tests previously released the keys before a view could be
requested. Because editor tools run sequentially, that path could not show the
middle of a sustained action. Standalone input with `view:true` now captures
three staggered observations during longer holds and one after release, while
preserving the actual hold length. Capture timestamps distinguish active input
from late images; a held key alone does not establish active work. Movement
sampling ends independently of a slow screenshot. The model receives labelled
images rather than image bytes buried in result text.

Regression cases cover short work inside a longer hold, delayed screenshots,
movement sampling and cancellation. The original three cases failed against the
previous implementation. In the real browser, the unchanged avatar fixture
returned no hold images before the change, then working poses at approximately
0.3, 0.9 and 3.1 seconds and an idle pose after release. This proves observation
and lifecycle, not tool alignment or game quality. All six validation checks pass
with 352 test files and 3,367 tests; the web build and changed skill validation
pass. Electron e2e remains excluded by workspace instructions. Evidence is under
`harness/.state/game-generation/desktop-action-observation/` in the parent workspace.

## Workshop candidate 2: better observation, still poor composition

The same ordinary workshop prompt ran in a new blank project with desktop action
captures and the updated lighting guidance. It finished in 33 minutes 7 seconds,
with 168 browser calls and six model placements. All 1,778 source hashes stayed
unchanged; the 147-file project was exported without reviewer repairs. Four
sub-second unit-test runs in another checkout overlapped generation; no heavy
builds did. One run per version, with different generated layouts, objectives and
repairs, cannot establish a causal speed or quality improvement.

The generator used the new desktop action captures and imported the Crafting
clip. Release after 1.8 seconds retained repair progress; the images show a pose
change after release, but do not establish clear hand/tool contact. These desktop
motion observations preceded the final camera/collider revision. Native testing
exposed missing wall collision and a camera area smaller than the room; the
generator repaired both and repeated its checks. On the final build, desktop
input completed delivery, rejection/retry, restart and an eight-radio won shift.
The full round spans several tool calls; the named completion check validates
the eighth delivery and final result from a starting count of seven.

On the final native build, touch input picked up a radio, placed it, and repaired
it. The released image shows the teal repaired radio and updated hint; a shared
state read confirms its kind while the round is running. Native delivery and
simultaneous cooperative work remain untested. The final mobile layout check
passes. Browser runtime evidence is not physical-phone performance evidence.

Visual acceptance still fails: a large patterned floor dominates, action props
remain small, labels obscure the work surface, and the mobile HUD masks the
upper room. Active captures make these deficiencies observable; they do not fix
them. The generator again skipped the art-direction reference and offered more
content while acknowledging unreadable effects. Artifacts and the detailed
review are under `harness/.state/game-generation/workshop-candidate-2/`.

## Material advice and parallel builds

The scene warning previously advised sharing a material across separate model
exports, although the budget counts their material slots separately. It now
recommends reusing model files for repeated props or reducing slots within a
model. Exceeding a recommendation is not evidence of phone stutter, and adding
parcels does not improve rendering performance.

Parallel writers also requested a simplifying rebuild for a valid seven-material
model, contradicting the browser's six-material recommendation and 16-material
safeguard. They now retain the accepted export and its warnings. The explicit
triangle allocation and browser safeguards remain. Regressions reproduce both
the misleading advice and the unnecessary second writer call before the fix.
All six validation checks pass with 352 test files and 3,369 tests, and the web
build passes. The live editor shows the corrected warning on the same saved
55-material scene before and after reload; the reload changed the background
camera, so these captures compare the warning card rather than the scene's art.
Evidence is under `harness/.state/game-generation/material-guidance/` in the
parent workspace. Electron e2e remains excluded by workspace instructions.

## Assembled-game review continuation

The final coverage check could accept desktop/mobile screenshots and a passing
layout result without asking the generator to assess the pixels. Workshop 2
explicitly acknowledged unreadable effects and then offered more content. The
runner replayed the latest desktop gameplay and actual mobile captures
together before finishing a changed game, even when behavioral coverage passed
(removed on 2026-12-02; see "2026-12-02: validate, don't play").
It requested concrete framing, action-readability and art corrections, followed
by comparison views. A covering result window must be closed before assessing
the play area. A still is not proof of animation or a complete mobile loop.

Edits, builds and new turns discard those cached captures. Studio close-ups and
phone-shaped desktop layout images cannot substitute for the two runtime views.
At most two visual-review continuations ran per turn. This tracks a requested
inspection, not a trustworthy aesthetic verdict or verified quality improvement.

The new integration regression fails against the previous runner, which sends
no review follow-up, and passes with both image payloads reaching the model
request. A local replay of Workshop 2's 168 browser calls selects final-build
desktop view 68 and native view 90; it neither reruns the game nor evaluates its
quality. The desktop capture contains the results dialog, so the review still
needs a fresh unobstructed gameplay capture. A real-provider comparison using
the saved images remains pending explicit approval to share those images.
Evidence is under `harness/.state/game-generation/assembled-review-probe/`.

## Completion across bounded playtests

Workshop 2 needed several playtest calls to finish a shift, but the checker only
retained evidence inside one call. The generator replayed rounds and eventually
changed its completion baseline to seven deliveries. The checker now retains
the original starting-state assertion and player input across successive
`steps` calls carrying the same check name on the same running platform. It
reports `inProgress` until the declared outcome is observed, then records the
number of contributing calls and steps. Per-call action and timeout limits are
unchanged. Edits, rebuilds, restarts, failures, platform changes, other checks
and unlabelled input discard partial evidence; status and view calls preserve it.

The regression fails against the previous implementation. In the actual browser,
the unchanged workshop was played from zero deliveries through five repairs and
returns to a won shift. Four completion calls supplied 50 steps. Both checker
versions received the same real results: the new version retained the full
sequence; the old version rejected the final call for lacking its own baseline
and input. This is direct controller-driven evidence, not an assistant-generation
trial or proof of improved art. Native completion remains unverified.

The saved trace also preserves two unsuccessful attempts: a straight route hit
a workbench, and a 60-second assertion timed out with about one second left in
the shift. The test route was moved around the bench and its final waits were
based on the observed time remaining. Each correction was followed by a fresh
round; no authored game files were changed. Evidence is under
`harness/.state/game-generation/continuous-checks/` in the parent workspace.
All six repository checks pass with 354 test files and 3,392 tests; the web build
and changed skill metadata validation also pass. Electron e2e remains excluded
by workspace instructions; the live browser reproduction above covers this
behavior. Generator adoption and its effect on overall generation time have not
been measured.

## Lighting portability follow-up

The same-asset mobile lighting mismatch was traced through the preview entity,
editor relay and pinned mobile source. The editor preserves fixed-time metadata;
the mobile clock path reads the scene-root component instead. The existing
art-direction warning now has a focused reference linked from the initial
game-feel decisions, so it need not wait for a late material review. It covers
fixed-time ownership, deliberate time changes, and the client's fallback when an
override is deleted. No compiler injection or engine modification was made.

The previously tested script is retained as a reusable lighting fixture with
followable before/after steps. Its original mobile captures were re-inspected;
this follow-up did not run another generated game or create new visual evidence.
Metadata preservation and deletion fallback were checked in source. The detailed
trace and source hashes are under
`harness/.state/game-generation/lighting-portability/` in the parent workspace.
This addresses a repeatable cause of misleading asset review, not overall game
polish. The separate provider screenshot comparison still awaits permission;
no saved project images were sent.

Validation: all six repository checks pass (354 test files, 3,392 tests), the
changed skill passes metadata validation, and the real service skill reader
exposes the new reference from game-feel's first page. The reference fits in one
read. No new runtime behavior was introduced; the original paired captures are
the lighting evidence, and Electron was not launched.

## 2026-12-02: validate, don't play (variant under test)

Superseded in part on 2026-12-15: a turn that creates a goal-based game now also plays one restart script, the
LOOP CHECK. See that section below.

The work recorded above made a game turn prove itself by play. The plan declared four checks (first-loop
success, rejection, restart and completion of the whole game), each run with real input. A tracker in the
service cleared that evidence on every edit, held most models back until the first checks passed, appended
a checkpoint status to tool results and sent the assistant back while evidence was missing. On one plain
cooking prompt a turn took 406 s before that work and 1,368 s after it (3,600 s before the same day's
turn-limit fixes).

Where the 1,368 s went, as counted from that run's recording (`worktrees/ceiling/runs/all-plain/recording/`
in the parent workspace, with `worktrees/ceiling/runs/trust/ledger.py`); the listed parts add up to 1,349 s:

| Spent on | Seconds |
| --- | --- |
| Proving, 31 calls | 602 |
| Writing code | 210 |
| Reading | 180 |
| Scene edits | 133 |
| Models | 71 |
| Builds | 63 |
| A conversation summary | 50 |
| The plan | 40 |

Of the proving, 25 play tests took 360 s of tool time and 124 s of the model writing their scripts; a phone
check waited 77 s for a second wave of models; opening the phone preview took 26 s. The first loop was proven
once (47 s), then every check was proven again twice (182 s and 131 s, the last round after a wording edit).

What that proving found: the 25 play tests found a hint line that did not fit one recipe and an awkward
Spanish article, and nothing in the game loop. One picture found a guide arrow hidden behind a crate. The
automatic phone layout check found three real faults. The final phone picture found the wrong phone camera.
The service sent no follow-up for missing evidence in that run: every proof call was made because the
prompt, the skills and the tool descriptions asked for it.

The direction taken from that: build and validate the code, do not run visual tests in every build, and
hold retros on the games that fail, to add or fix skills. Play and visual testing move to an offline
benchmark. The variant under test:

- **The plan is a design brief.** One representative loop, the controls, the camera, the style and the
  feedback. It declares no checks and gates no model. A plan saved with checks and model lists restores
  without an error. (The brief became a design under nine headings the same day: see the next section.)
- **Models are ordered once.** Every model the game needs goes into one `build_models` call as soon as its
  target entities exist and before the game's code, so the models build while the code is written.
- **The whole requested game is built**, and the build is clean after the last change.
- **Then it is validated once and not played.** Machine checks: the scene check, which every build runs
  and answers, and `mobile_check`. Two pictures of the running game, each taken and looked at once: the
  gameplay camera with its HUD on desktop, and the phone runtime. No input, walk, wait or touch. What the
  checks and the pictures show, and the errors the game answered when it was started for them, is fixed in
  one batch; after it the build runs again with its scene check, `mobile_check` once more only if it had
  failed, and no picture is taken again. The phone picture waits for the runtime's loading screen to fade: in the
  recorded run the first one, taken as the preview opened, showed that screen over the game.
- **Play is for what the creator asks.** A message that asks for a test or reports a bug is played to
  reproduce it. A build turn is not that.
- **The reply says what was not done.** What was built, what the machine checks said, what the two
  pictures showed and what was fixed after them, and one plain sentence that the game was not played this
  turn, so its rules are untested by play.

The service keeps a small part of it. In a turn that changes a game it tracks a clean build since the last
change (compiled, ran without errors, and its scene check found no blocker), a phone layout check that
ran, a desktop gameplay picture and a phone-runtime picture. An edit clears only the clean build, and so
does a model that lands: on a stand-in it takes the collider with the renderer, and the models are ordered
before the code, so the build can be older than every landing. A reply
that lacks any of them is sent back once, naming them; after that the reply stands with one line on what was
not done. A phone picture the editor answered it cannot give, because the mobile preview would not open, is
named in that line with its reason and not asked for. Removed: the declared checks and the `check` parameter of
`playtest`, the model gate, the checkpoint status on tool results, the end-of-turn review of the look, the
"prototype" label and the look-only answer of a placed model. The turn limits are unchanged; the 15 minutes
a turn had to finish checking now start at that one follow-up.

What this gives up. A turn that builds a game holds no evidence from play: a rule that never fires, a jump
that cannot be made, an action nobody can read or a touch control that does nothing is found only when
someone plays. The service asks that the phone check ran, not that it passed. The pictures can predate the
turn's fixes, and a model that lands after them is not seen in the scene. A build counts as clean despite
the scene check's warnings: only its blockers (prefab and spawner wiring, and a game script the assistant
wrote that runs on no entity) hold it back. Its findings about game logic and layout (an area no entity carries, a request
nothing answers, a round nothing ends, things outside the parcels, a station or item that draws nothing,
two pick-up spots too close, an open roof edge, a hazard over a goal) come back with every build, and the
assistant may leave them. The layout rules measure boxes and trigger areas, not the shapes of models, and
a scene still called "My Scene" is named to the creator on the card only: the assistant may not change the
title, so the build answer leaves it out. Candidates that raised false alarms on the recorded scenes were dropped: a station's
look sought only in its own children (10 of 12 hits), pick-up spots within one or twice the pick range (3 of
8 and 22 of 28), and a trigger area under a parent a script turns (2 of 4); the stand-in blue still drawn
and a box sunk below the ground hit none of the eleven final scenes. An error the game throws only once it
runs comes back in the answer of the call that starts it for the pictures; the texts ask for it to be fixed
in the batch, and the service still counts the picture taken after it. A game that opens on a card is
pictured under it, and the card is not pressed away.

The scene check moved into the build answer the same day. The eight rules added for it were each measured
on the eleven final scenes and the ten fault moments of the recorded games before they shipped, and their
port gives the same hits as that measurement on every scene and moment. On the largest final scene (137
entities) the thirty rules take 6.8 ms median and 8 ms at most over 200 runs, and they run while the build
waits 3 s for the scene server on the web. The project reads before them (every prefab folder, script and
scene.json, read afresh for each build) were not timed.

This section records a change, not a result. The variant has not been run against a model. Its time on
the cooking prompt, whether the assistant keeps to a single validation pass, and what the checks and the two
pictures catch or miss are for the benchmark and the retros to measure. The unit tests of the service, the
contract and the browser tools and the packages' typechecks pass; no model was called and no browser, engine
or mobile preview was started. The 2 s the phone picture waits come from the runtime's source, where the
loading screen fades for one: they were not measured on the runtime the editor pins.

## 2026-12-02: the assistant writes a design to B's bars (variant under test)

One cooking prompt was built four ways on the old main (`worktrees/ceiling/runs/build-{a,b,c,d}` in the
parent workspace; times read from its postmortem): A, the plain prompt, 406 s and a generic look; B, the
prompt with a design written by hand ("Mercado Rush"), 1,410 s and the reference look; C, the prompt asking
the assistant to write its own design under eight headings with no bar, 1,289 s, coherent colours with
generic objects and scale; D, nine headings each with a bar and one worked example, 1,364 s and B's look.
The brief the validate-don't-play variant kept was five sentences, so a plain prompt still got a plain game.

The change:

- **`plan_game` records D's nine headings:** THE GAME, ONE LOOK, THE PLACE, THE SCREEN, THE LOOP, CONTENT,
  A ROUND, FEEDBACK and THE FIRST TEN SECONDS. Each field's schema description carries its bar. The tool
  description says a bar about something the game does not have (stations, teammates, lives, a second
  language) does not apply, and that what the creator asked for stands over a bar, in a one-line request as
  in a written design, so a rooftop run asked to be "easy to retry" is not held to three lives. A ROUND asks
  a length, a pace and three lives only of a game against the clock, and checkpoints of a course; content
  joins at a stated second or stage. The camera is part of THE PLACE, the controls of THE LOOP, and the
  worker's motion and the tool's contact (or an automatic process's moving mechanism) of FEEDBACK, so
  nothing of the five-sentence brief is lost. ONE LOOK asks for hex values with the three colour names.
  Fields take 40 to 1,000 characters; B's longest section is 458.
- **One worked example**, D's "Faro Rojo", under the nine headings and corrected: it repeated B's star
  numbers that two keepers cannot reach and put black rocks beside "three colours and nothing else". Ships
  now come every 20 s divided by the keepers, stars are per keeper, and its A ROUND states 9 × 30 = 270
  against 220.
- **A design the creator wrote is copied**, word for word under the heading each part fits, every name and
  number kept; only what it leaves out is decided. B's prompt has no place and no screen.
- **A round's arithmetic.** A ROUND's bar asks that the most a round can pay reach the top star for one
  player and for every number of players the stars scale to. When `reach` gives the one-player numbers,
  the service checks them: a top that ceil(seconds ÷ every) × pays cannot reach is refused with the
  shortfall, and nothing is recorded. It checks one player only, so it does not catch B's flaw (below).
- **The look travels.** The service keeps the latest accepted design. Every model writer's first message
  opens with its ONE LOOK word for word, so the palette no longer depends on the style the assistant
  retypes; the recorded answer asks the style for what the look lacks, the material code and the hex of
  a colour it only names (B's look names its three). After a conversation summary the whole design
  follows the summary word for word, and a restored conversation recovers it. A restyle would otherwise go
  through `build_models` under the old look, which every writer is told to keep to: the description asks
  for the design again, with the new ONE LOOK, when the creator changes a recorded game's colours or
  material, and its answer asks a game already built to change only what the design changed (the models
  and panels a new look recolours). A plan saved by an earlier service still marks the conversation as a
  game, and gives its writers no look: its style sentence was only that conversation's first style.
- **game-feel agrees with the design.** Its first minute is THE FIRST TEN SECONDS: one line and no rules
  window, where it asked for an opening card (a game that already opens under a window is still pictured
  under it and not pressed away). A co-op kitchen of 2.4 m stations is about 16 x 12 m, the area B's camera
  framed (16.5 x 12, READ from its composite), not 12 x 8.
- **Validation is unchanged:** one pass, no play. The design asks for nothing to be played, and the system
  rule says it is the brief the shared prompt asks for, written once as the tool's arguments.

Cost per request, counted from the service's own texts (`worktrees/ceiling/runs/trust/faster/design/`
in the parent workspace): every coordinator request carries 6,369 more characters (the `plan_game` tool
from 863 to 7,113, its system rule from 379 to 465, the `build_models` description 33 more). The capped
shared prompt is unchanged at 36,184 of 37,500. Every model-writer request carries 143 more characters
of system prompt, plus the look and the 50 characters that introduce it (B's look: 458); writer requests
are not cached.

What this gives up and what is unknown. No model was run on it. D's evidence is one run on one genre,
with the bars in the creator's message; here they are in a tool schema and a system rule, which a model may
read differently. Whether a plain prompt now gets B's look, how long the design takes to write (B's own
assistant spent about 150 s on its design before placing anything) and whether the writers keep to the
look they are handed (B's three colours became ten materials) are for the benchmark, and so is whether a
restyle is recorded again: if it is not, the writers keep to the old look. The service checks
the one-player numbers only, and only when they are given: B's design passes (270 against 220) and keeps
the flaw its postmortem found, a 319 top star for two cooks that the shift cannot pay. The kit's stand-ins
are still smaller than the bars (a 1 x 0.9 x 0.8 m work station and a 0.3 m pickup item, READ from their
composites), so the design's sizes have to be set on them. Unit tests cover the schema, the check, the
look in every writer's message before and after a summary and after a restore, and old saved plans.

## 2026-12-03: both variants measured against main

The same three prompts were built once each on main (571f671) and with both variants above (a0ace32), with
the same model, effort and limits; a separate conversation then played each game against a fixed checklist.
The plain cooking prompt took 15.4 min against main's 18.8, Mercado Rush (B's prompt) 17.8 against 30.4,
and a rooftop course 8.3 against 13.4. Main stopped the first two at the turn's reading limit with no reply,
so its times there are a minimum. Checklist fails, on the lines both audits tested: 1, 1 and 0 against
main's 2, 2 and 1. One build and one audit per game, and the auditors judged the same symptom differently,
so the fails read as about even with main, not fewer.

## 2026-12-15: one restart check in the validating play (#203)

Validating without play let restart ship broken. On "Haceme un juego donde tengo que juntar 10 monedas." at
main, restart or retry was broken after the creation turn in 4 of 5 audit games: the player was not moved and
re-collected the coin under them, or a client reload kept the server's run. A turn that creates a goal-based
game with independently replayable runs now offers a mid-run restart and a play-again that reset the run where it
is kept and move the player to a safe spawn, and checks that once in the play it already starts for the two
pictures: one `steps` script that makes progress away from spawn, waits for that progress (in `game.state`,
or HUD text for a run kept on the client), uses the game's own restart, waits 2 s and waits for the start
values, with the player back within 2 m of spawn. A fix to what it finds is rechecked once. Everything else in
the section above stands: no other play unless the creator asks.

| Arm | Runs | Restart correct | Turn 1 | Cost |
| --- | --- | --- | --- | --- |
| main | 3 | 0/3 | 312–471 s | $2.16–3.43 |
| main + LOOP CHECK | 4 | 4/4 | 388–454 s | $2.87–3.69 |

A fresh conversation with no history tested restart by play in each game without writing anything, and
its `playtest` traces were graded: state reset, still reset after a wait, and end position. In three runs the
agent wrote a correct restart before the check ran; in the fourth the check caught instant re-collection and
the agent fixed it. One prompt and small samples, graded on the criterion the arm's prompt teaches; the merged
wording was revised after review and not re-benchmarked.

## Genre, footprint and model comparisons

Two ordinary text-only requests went through the default coordinator, starting from one parcel. Each run
ended when the web shell applied its first scene settings change to an in-memory project.

| Creator request | First change | Proposed play |
| --- | --- | --- |
| Make a rooftop parkour game. | 48 × 32 m, six parcels, after 99 s | Wait for the moving gondola or risk an early jump. |
| Make a cozy exploration game set in a forest. | 48 × 48 m, nine parcels, after 94 s | Follow sounds to six mushroom rings to open a lookout. The swarms expired after eight minutes, putting time pressure on the main discovery. |

After the cozy-game guidance changed, the same request produced a plan in 60 s. Four sites south of
a stream can be discovered in any order. The third discovery opens a bridge to the north bank. The
sixth makes the oak bloom, with no deadline for either milestone. The bridge stays when the lanterns
dim 15 minutes after completion. This run ended at plan acceptance. In a separate 54 s run, the
assistant expanded to four parcels before recording a design. The instructions now put the route
and footprint ahead of resizing. The earlier rooftop and forest timings above each stop at a parcel edit.

With that ordering, “Make a puzzle game in a clockmaker’s workshop” produced a 16 × 16 m design in
100 s, before any parcel edit. Turning a gear counter-turns its neighbours. The next clock has a clamped
gear that players can move only indirectly. Solving both clocks unlocks a regulator with a different
gear ratio. The room fits the starting parcel. This was a plan-only run.

The kitchen comparison holds the Bevy camera and lighting fixed across 19 placements from the exported
scene. Grouping the prep and cooking stations reduced the ingredient-to-pass distance measured between
station centers from 22.4 m to 7.5 m. The final frame keeps those positions and replaces three models
commissioned against one concept image. The stove and serving pass stand out, but empty floor still
dominates the foreground. The chopping-board animation received a manual correction.

These windowless renders show the model geometry and composition. Gameplay, HUD readability, player
enjoyment and the 12–15 minute budget for a complete game still need separate evaluation.

### A fresh workshop build

The default Opus coordinator received “Make a puzzle game in a clockmaker’s workshop” again from a
blank project at commit `02d2cad`. It built three coupled dials in a timber workshop on four parcels.
The first SDK build containing the assembled rules and art compiled at **11m04s**. The turn ended at
**11m43s**. The harness used the editor’s authoring tools, model exporter and SDK compiler with a local
scene store, CPU texture painting and native Bevy model previews. It could compile and check the project.
The in-game desktop and mobile views, HUD layout and a live runtime check were unavailable. Production
end-to-end time and player enjoyment still need measurement.

The final project places 20 instances from 11 distinct GLBs. The dials share a readable silhouette and
finish with their controls. A block skyline shows through the rafters.

An isolated execution of the saved puzzle rules checked all 1,728 dial positions in each of three gearings.
Every position was reachable. In 500 seeded final-stage starts, 25 had a one-move solution despite an
advertised par of seven. The game-feel guide now asks authors to select puzzle starts by solution difficulty.
The art guide now calls for checking what is visible through windows and over cutaway walls at player
height. This build predates both refinements.

The saved rules tell players to aim for a red mark. Rays through the center of the exported target
hit the brass backing from the player’s side and the red enamel from behind. Both materials were
present. The model instructions now tell writers to put the cue on the face players approach and
to check it against the prompt the player sees.

### Same request on the previous generator

The previous generator at `0b79ad4` received the same workshop prompt, blank starter, prefab inventory,
Opus 5.5 reasoning setting and headless tools as the draft at `02d2cad`. Each generated a different game.
Both projects imported from ZIP and rebuilt to match their saved SDK and entity outputs.

The elevated camera shows how the four clocks connect. In the draft, the three wheels and their dials
face the player together at eye level. Both frames use static Bevy review lighting and omit the runtime
HUD, avatars and moving hands.

The earlier game gave players four minutes and a limited number of turns. Across its 652 eligible
starting boards, the minimum solution rose from three moves in the first stage to five in the last.
The draft allows turning the gears both ways, saves restoration progress and lets players work at their
own pace. Its larger puzzle has a less reliable difficulty curve, including the one-move finales above.

| Headless generation | Previous | Draft |
| --- | ---: | ---: |
| First compile with artwork and rules assembled | 6m15s | 11m04s |
| End of turn | 6m43s | 11m43s |
| Successful revisions after the first model designs | 3 | 9 |
| Wall time inside local editor tools, counting overlap once | 40s | 71s |

Almost all the extra time came before the assembled build. Each run spent about two seconds compiling
the SDK across five calls. The draft also finished above the recommended triangle budget. One
independent generation per version measures this pair only. Judging whether the extra time bought a
better game still needs players.

### What the forest discoveries change

Four saved designs for “Make a cozy exploration game set in a forest” had players visit six or seven
sites to light lanterns and awaken an oak. In the latest, players can spot the root arch of a fox den
or the crank of a wishing well. Waking either adds one lantern and one journal entry. Any three southern sites
open the same bridge, and the plan describes the choice as “which glow to follow first.” The design
guidance now asks how a particular discovery informs a later action when discovery drives progression.
A scenic walk can reward the player with the place itself. These four runs measured plans and preceded
that change.

### Scoring with more than one player

An archived Mercado Rush game showed a top reward of 319 coins for two cooks. It offered one order at
the start of a 180-second shift and another every 20 seconds. Nine perfect orders at 30 coins each
could pay at most 270. Adding players raised the reward threshold while leaving that schedule intact.
Other generated versions refilled orders on delivery, so their ceiling cannot be inferred from the same
interval. The planner can now check each team's supplied schedule and report all impossible targets in
one reply. The regression exercises the recorded shortfalls for two, three and four players and accepts
a two-player game with more frequent opportunities.

## 2026-12-16: a complete win condition fixes the scope (#206)

#195 refuses a first plan with fewer than 3 areas, a ground under 96 × 64 m or no `progression`, unless
`creatorScope` names what the creator's own words fixed. Before #206 the agent applied that floor to every
first plan, including requests that already say how the game is won: "Haceme un juego donde tengo que
juntar 10 monedas." became a 24-parcel game with an invented time trial and ranking. #206 lets a complete
win condition ("juntar 10 monedas", "survive five waves") fix the scope; a genre, a repeatable activity, a
content count or a milestone on the way still does not.

Two earlier measurements led to the change. Main against a full revert of #195 on the coins prompt (6 runs
against 3): the floor made every plan exactly 96 × 64 m with an invented progression, at 312–525 s and
$2.16–4.05 against the revert's 292–387 s and $1.52–2.73; on the zombie prompt (1 run against 2) it gave the
only plan with progression, at lower cost. Plan-only runs of #206, each stopped at `plan_game`, then exempted
the coins prompt 3/3 (64 × 64 m, no progression) and held the zombie prompt to the floor 3/3.

The measurement below is separate: full creation with #206 against main, three runs per cell, interleaved,
same editor build, Opus 5.5 at medium effort, real `pi.ts` on the editor. Costs are the turn's model cost.

| Prompt | Arm | Plan | Median time | Cost (3 runs) |
| --- | --- | --- | --- | --- |
| Coins | main (6dff269c) | 96 × 64 m, 3–4 areas, progression 3/3 (magnet, gate, big coin) | 523 s | $9.88 |
| Coins | #206 (a2484c4e) | 64 × 64 m, 3 areas, no progression 3/3, `creatorScope` quotes the request | 313 s | $6.12 |
| "Create a zombie wave killer" | main | 96 × 64 m, 3 areas, progression 3/3 | 889 s | $26.17 |
| "Create a zombie wave killer" | #206 | 96 × 64 m, 3–4 areas, progression 3/3 | 1091 s | $31.96 |

The zombie arms plan alike; the cost gap is one #206 run at $14.37 that also had a plan refused for a
`place` over 1000 characters, so it reads as noise at n = 3.

A blind static review (GPT Astra, the six coin games' final code with shuffled labels, no play) scored the
#206 games 7, 9 and 8 and the main games 8, 7 and 7, with 2–3 unrequested rules (timer, records) against 5
(also magnets, gates, a big coin). It found one serious bug, in a #206 game: a coin request that fails is
never retried, so the run cannot be won. The restart defects it found appear in both arms. Timers and
records were added in all six games, so the exemption stops invented progression and land, not those.

Not measured: play by a person or an oracle, other win-condition prompts, and the `quote=` log in
production. The editor bundle in these runs may have carried #204's HUD kit, the same for both arms.


## 2026-12-17: where a turn's time goes, and Scene Kit against conventional (#216, #218)

#216 records each coordinator call's phase (`timing.phases` in `turns.jsonl`: build, loopCheck, repair, checks,
recovery, reply). Same editor on an NVIDIA GPU, Opus 5.5, a fresh scene per run; "coins" is "Haceme un juego donde
tengo que juntar 10 monedas." followed by an edit turn (sand floor and a tree), "zombies" is "Create a zombie wave
killer". Scene Kit is `DCL_SCENE_KIT=1 DCL_MODEL_STUDIO=1 DCL_FAST_MODELS=1` with the Kit bundle. Medians, turn cost.

| Case | Flow | #216, n = 5 | #218, n = 2 |
| --- | --- | --- | --- |
| Coins | Conventional | 569 s, $3.82 | 600 s, $4.04 |
| Coins | Scene Kit | 442 s, $2.73 | 321 s, $2.11 |
| Coins | `DCL_SCENE_KIT=1` alone | – | 494 s, $2.47 |
| Edit | Conventional | 53 s, $0.48 | 64 s, $0.48 |
| Edit | Scene Kit | 52 s, $0.38 | 36 s, $0.22 |
| Zombies | Conventional | 1409 s, $12.35 | 1181 s, $8.38 |
| Zombies | Scene Kit | 940 s, $7.82 | 1051 s, $6.93 |
| Zombies | `DCL_SCENE_KIT=1` alone | – | 1175 s, $12.26 |

At #216, checks after the first clean build took 45–53% of the coordinator's cache reads on new games, most of it
the phone layout: L5 "`hud-restart` covered by the open window" failed in 9 of 20 games, a false positive #218
removes (0 of 12). Validation recovery was about half of each edit turn; #218 asks an art-only turn for its build
and a picture of the change, and recovery fell to 8–17%. Unpassed phone checks left at #218: 3 of 12 games, all
M1/U1 on a dialog whose content was not measured.

The scripted play (LOOP CHECK) took 10–25% of a new game's time; 128 of its 255 runs across these games were
followed by an edit to the game's code before the next one, so it finds real defects. Its cost is in a long tail
(one zombie run spent 542 s in 10 of them, others ran 15–16).

Not established: a general speedup at these sample sizes (blocks in sequence, wide run-to-run variance), equal
game quality, or Scene Kit's catalog against Model Studio and Fast Models: Scene Kit alone cost like the
conventional flow on zombies, so most of the saving comes from those two on these runs.

## 2026-12-18: screen UI from the kit, never by hand (#230)

Before #230 the base prompt described screen UI as `addHudItem` "with UiEntity and Label from
'@dcl/sdk/react-ecs'", and the `scene-ui` guide opened on a raw React-ECS root with its own renderer, so a turn
could mix hand-drawn panels with the kit's in one game. #230 names a kit module for each job in the prompt, marks the
raw example "outside a Studio project", and adds the `ui-drawn-by-hand` scene check (a warning on a build).

Three prompts, one turn each, local editor on this branch, Opus 5.5, a fresh scene per prompt, signed in (a guest
gets no assistant). The UI each turn wrote, read from the synced project:

| Prompt | UI the turn wrote | Bare pieces |
| --- | --- | --- |
| Tropical island: mine gold, sell it, buy a better pickaxe, first to 50 coins wins | `mountCompactHud`, `HudChip`, `HudIconButton`, a shop and a confirm as `DclModal` in `mountWindow`, `UiChoiceGrid` | 0 |
| Obstacle race: a timer, three checkpoints, a results screen with the time and the best time | none of its own: Run Progress's HUD and a UI Theme it placed | 0 |
| Quiz: a host asks five questions, three answers each, a score, a settings menu for the music | 4 × `DclModal`, `DclSwitch`, `UiChoiceGrid`, `HudIconButton`, `mountCompactHud` | 0 |

Turns took 745 s (102 steps), 582 s (52) and 378 s (52). The check never fired, since nothing was drawn by hand:
its finding reaching a turn and being acted on in the same batch is not observed yet, only unit-tested. Seen along
the way: the race turn placed a UI Theme, whose default Dark look made that game black rather than the brand purple,
and ended without a phone check or a playtest.

## 2026-12-22: one shared design, checked in edit mode (#226)

A policy change, recorded here without a benchmark: no before and after runs were measured for it.

- A request recognised as a new game stays read-only until `plan_game` accepts a design. Any other request is never
  locked, even when a plan the assistant recorded on its own is refused.
- `playtest`, `mobile_check` and `ui_layout` leave the assistant's tools. A game is checked by its build, the scene
  checks and views in edit mode, so the scripted play (LOOP CHECK) no longer runs. The 2026-12-17 entry found that it
  caught real defects: watch for those in later runs.
- The whole-game floors (three areas, 96 m, progression) are gone. A new game instead names its shortcut, the change
  that answers it and the payoff, and links the change to a planned action.
- The land grows to the planned footprint before any writer starts, up to 1024 parcels, unless the creator fixed it. An
  area above the published build limit for that footprint is refused.
- A planned clip whose model is still building is reported as pending, not as a mismatch to resolve.

## 2026-12-22: a restart that does not count the last pickup again (#244)

The defect of the 2026-12-15 entry, seen from the client: a button's `onPress` clears the run and calls `movePlayerTo`,
and the script's `update` still finds the player on the last pickup. The scripted play that caught it no longer runs
(#226), so the fix is a runtime module, `localRestart`, that holds scoring until the player is seen at the start.

One turn per request, local editor, Opus 5.5, `DCL_SCENE_KIT=1`, a fresh scene each. No request named the module. Each
game was then played and restarted by hand-driven `playtest` calls.

| Request | Prompt | Restart written | Counter after a restart |
| --- | --- | --- | --- |
| Volcano, step on 3 runes | names the module; "Respawn" still says `movePlayerTo` | `movePlayerTo` | 1/3 in 3 of 3 |
| Volcano, same request | "Respawn" describes the module | `LocalRestart` | 0/3 in 3 of 3 |
| Collect 5 coins | same | `LocalRestart` | 0/5 in 4 of 4 |
| Walk through 4 gates | same | `LocalRestart` | 0/4 in 4 of 4 |
| Shared: 6 crystals, the server keeps the count | same | server resets, `LocalRestart` moves the player | 0/6 in 2 of 2 |

The prompt entry decided it, not the module: with two entries for one job, the turn followed the API list. One run per
row, so this shows the wording can work, not how often. The module writer's text was not exercised.

In a hand-written control scene, a start outside the scene left the player where they were: scoring stayed off, `failed`
came on at 5 s, and walking 3 m away turned scoring back on.

## 2026-12-22: one assistant, without switches (#238)

`DCL_SCENE_KIT`, `DCL_MODEL_STUDIO`, `DCL_FAST_MODELS` and `DCL_FAST_COORDINATOR` are gone, so the tables above that
name them describe setups that no longer exist. Scene Kit and Model Studio are always on. The assistant, its writers and
its reviewers run at medium effort. The short patch tried before a model rewrite ran at low (#232)
until #247 set it to medium too.

The deployed service (v0.3.32) ran with the first three set, the "Scene Kit" rows of the 2026-12-17 entry. Against it:

- A first text-only model draft goes from low effort to medium.
- The assistant no longer writes the first draft of a simple prop itself: a model writer does, one more model call.
- The review of such a prop goes from low effort to medium.

So production loses Fast Models. Measured on main at `8cbba42d` with Opus 5.5, by changing only that flag's effort: eight
fixed briefs (spyglass, alarm clock, dog, tower, gear engine, telescope, console, street lamp), three models per brief and
arm, through the real writer, repair, review and exporter in a browser without the engine. Both arms were reviewed at medium.

| Same brief, 24 models per arm | First draft at low | First draft at medium |
| --- | --- | --- |
| Median time per model | 25.6 s | 63.3 s |
| Mean cost per model | $0.11 | $0.20 |
| Exported at the first try | 21 | 18 |
| Mean score, 1 to 5 | 2.98 | 4.06 |
| Scores of 2 or less | 11 of 48 | 0 of 48 |
| Kept by both judges | 2 | 21 |

Two Claude judges scored each pair from its studio pictures, without labels and in opposite orders. They split on one
pair. The low drafts had parts that do not meet: a lens outside its tube, a console panel propped on its cabinet, clock
hands in pieces. The review at medium did not repair them. The dog is the exception: both arms scored 4.0, and low won
two of its three pairs.

Whole turns in the editor, one or two pairs per request, are too few to compare times: spyglass 33 and 36 s with Fast
Models against 45 and 39 s, clock 55 against 120 s, dog 61 against 38 s. Both judges preferred the medium model in the
three pairs where the assistant had written the draft itself. One observatory pair took 416 s and $2.60 with Fast Models;
without it the turn was cut at the 480 s limit of the test, at $3.36.

Not measured: whole games, a person's judgement, and the medium review of a simple prop on its own.

## 2026-12-24: people as avatars instead of coded models (#264)

Asked for "¿Y si sos vos?", a silent party with six human dancers "con siluetas y colores distintos", the assistant
built each dancer as a coded model. Nothing in its prompt said a person can be an `AvatarShape`. #264 suggests it, on
purpose without "never" or "only".

Plan-only runs of that request, each stopped at its first `plan_game`: real `pi.ts` on the editor, Opus 5.5 at medium
effort, a Blank scene in Simple mode.

| Prompt | Plans with the six dancers as avatars |
| --- | --- |
| main (4cafbc8f) | 0 of 3 |
| A "People" section in game-design: avatars for people, models for "a body or style the creator describes that wearables do not give" | 0 of 3 |
| The same section also says avatars suit people who must look different, and the plan's `models` field repeats the hint | 2 of 3 |

The first wording failed although one of its runs had read `npcs/SKILL.md`: all three planned "stylized" dancers with
their own silhouettes, which its exception allowed. The run that still built models under the second wording had read the
same guide and planned "toy-like stylized humans".

One full turn each way, second wording:

| Arm | Dancers in the scene | Time | Cost |
| --- | --- | --- | --- |
| main | 6 GLB models | 601 s | $6.77 |
| #264 | 6 `AvatarShape` with four baked dances | 741 s | $5.43 |

The game on #264 baked whole cycles with a tail, kept one replay clock per dancer with each dance's own period, and put
the clicks on separate entities at body height, as the recipe in `game-feel/avatar-motion.md` says.

Three runs per row show the wording can work, not how often. Not measured: a round played to the end in either game,
other requests with people, and a request for robots or creatures, which should keep its models.
