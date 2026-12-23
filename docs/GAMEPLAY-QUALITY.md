# Making generated games feel deliberate

The editor already shares a design. Players need the parts of a game to agree on what just happened, where it happened and when. The highest priority is to make the editor supply and test that coordination. Let the model design the rules, art, interactions and tuning.

## What the comparison revealed

I inspected [the reference's update loop](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/index.ts#L123-L144) and compared it with exported projects and Play observations. The reference was read as source. There was no controlled side-by-side play session.

| Area | What the reference does | Where generation fell short |
| --- | --- | --- |
| Movement | [Engine timing](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/avatar.ts#L46-L55) feeds a [simulation](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/sim/rider.ts#L86) with separate traction, sliding, airborne and recovery states. | All four projects that controlled the player's movement imported the kit's movement helper. None read `AvatarMovementInfo`. One already stepped physics at 60 Hz and still corrected its avatar against a separate target position. A fixed rate alone cannot keep them together. |
| Camera | [The camera](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/camera.ts#L86-L120) accounts for the avatar, terrain under the eye, clearance, turns and jumps separately. | One export smoothed heading and pitch while following the corrected player position directly. This can pass corrections through to the view. The reported glitch still needs a frame trace to isolate it. |
| Feedback | [Landing strength](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/index.ts#L166-L181) changes audio, camera response and effects together. | An export classified impacts by matching English words in a message and emitted the same ten particles. A gentle scrape and a collision could look alike. Translating that message could change behavior. |
| Contact | [Poses](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/tools/poses.ts) and [equipment](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/src/board.ts) are authored around the same body. | The stone game accepted a pickup inside a 2.5 m radius. At the start the nearest pile's centre was 1.92 m away. The avatar reached toward empty ground while the UI reported success. |
| Iteration | [A driver](https://github.com/robtfm/last-light/blob/606bf85fa999567233e444c62339cbc79e13b3a2/tools/bot.ts) exercises actual movement rules repeatedly. | [Edit-mode review](../packages/service/src/ai/game-review.ts) checks builds and bindings. A function behind the first input can still fail. [Code review](../packages/service/src/ai/code-review-turn.ts) defaults to shadow mode. |

The strongest signal here is the pickup. The script, inventory, HUD and animation all worked. None of them checked where the hand was when the stone changed ownership.

## What to build

Use the same [action IDs](../packages/service/src/ai/design-bindings.ts) from planning through testing. Choose capabilities from what each action does. A skate and a surfboard both need controlled travel. Catching, carrying and throwing can span three different animation modes. A hidden clue can stay hidden.

1. **Prove one interaction.** Extend the [existing replay harness](WEB-ASSISTANT.md#real-preview-checks-with-the-running-service) with a trace of input, actual player position, camera transform, current clip, target transform and action events. Use an isolated disposable preview for QA. Exercise start, sustained input, interruption, completion, retry and exit. Record the first failed transition and preserve its inputs. Keep ordinary generation in edit mode while measuring the value and time of this check.
2. **Give each action one owner.** Before [parallel script writing](../packages/service/src/ai/module-writer.ts), generate a typed interface from the plan. One controller consumes input and advances state. Publish pose, velocity, support surface and contact events. A contact carries an action ID, sequence, phase, point, normal, material and strength. Predict reversible local feedback immediately. The server validates shared rewards. Confirmation must never play the effect twice.
3. **Provide reusable implementations.** Start with contact and release, projectile travel and recovery, and a follow camera. Share surface samples between visible geometry and collision, as the [course sampler](../packages/kit/runtime-modules/pure/course.ts) already does for track geometry. Give the camera bounded lookahead, collision clearance, independent position and rotation damping and history reset on cuts. Keep fixed, first-person and authored cameras available. Tune lens, lag and shake per experience.
4. **Coordinate the art with the physics.** Give the prop builder a pivot, scale, grip and contact surface. Give the avatar a feasible target and a contact time. For a pickup, enter reach, turn, grasp, attach and recover. Release a throw at the hand with the player's velocity. Use the same contact to choose the sound, mark, particles and reaction. The material and strength should distinguish a pebble on water from a hammer on metal. A quiet exploration game may need only an audible creak.
5. **Repair the failed part.** Replay identical inputs at 30, 60 and 120 Hz and with missed updates. Check for lost input, duplicate outcomes, unreachable contacts, camera intersections, unexpected view jumps, time to first response and ownership after reset. Allow authored cuts and intended failures. Repair the responsible module, then rerun that trace. Keep human review for taste, readability, surprise and comfort.

## Changes under test

- Physical actions default to the player's [own avatar](EMOTES.md#actions-in-generated-games), with separate choices for movement, full-body actions, upper-body actions while walking and supported prefab motions. New plans specify the exceptions for ordinary travel, menus and world events. The generator can still omit a necessary action or pick the wrong pose.
- The [clock](../packages/kit/runtime-modules/ride.ts) uses elapsed movement time from the engine and falls back to scene time when unavailable. It advances local physics at 120 steps per simulated second. It returns fractional seconds for presentation and flags gaps over 250 ms for resynchronization. The [motion controller](MOTION.md) uses that clock for surface travel, coordinates the follow camera and emits contact events. Writers receive the interface for movement clips. They can still ignore it or use a custom controller.
- A [build check](../packages/web/src/ai/sdk-calls.ts) catches wrong capitalization on common directly imported SDK math methods in edited scripts. It found the real `Quaternion.Slerp` failure in one of 11 saved exports and flagged none of the other ten. The replay took about 4–31 ms per project on this machine. It cannot prove an input path works.

### Clock experiment

In a muted headless editor, a fresh flat test scene moved the avatar at 1 m/s on X. After 90 warmup ticks, three runs each compared 600 updates to the actual X displacement. The table shows the largest absolute position error in each run. All three estimates used exactly the same updates.

| Estimate | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Accumulated scene time | 17.01 mm | 17.06 mm | 18.63 mm |
| Completed movement steps only | 8.32 mm | 8.34 mm | 8.34 mm |
| Steps plus velocity × remaining seconds | 0.027 mm | 0.020 mm | 0.029 mm |

The test scene used the helper source inline. The hosted build test separately checks import from the kit. The small errors apply to constant speed on clear ground. At a collision use the resolved contact and actual avatar movement. This experiment says nothing about camera comfort, steering or impact quality.

Run `npm test -- packages/kit/src/prefabs/ride.test.ts plan-motion.test game-review.test packages/web/src/ai/tools.test.ts` for the deterministic checks. The jump test covers 30, 60, 120 and 144 Hz plus irregular updates. To repeat the live measurement, accumulate scene seconds and simulated seconds separately, record actual player X before each new velocity command, and compare displacement with each estimate. Discard runs interrupted by a reset or blocked path.

<details>
<summary>Repeat the timing experiment in a blank test scene</summary>

Use an empty flat scene with at least 20 m of clear space east of spawn. Create `src/scripts/ClockProbe.ts`, attach it to the terrain, start Play, and look for the summary in the scene logs after about 12 seconds. This deliberately moves the local test avatar. Stop Play after the measurement. The probe below imports the kit helper directly.

```ts
import { AvatarMovement, AvatarMovementInfo, engine, Transform, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { createMovementClock } from './runtime/ride'

export class ClockProbe {
  constructor(public src: string, public entity: Entity) {}
  private clock = createMovementClock()
  private ticks = 0
  private origin = 0
  private simulated = 0
  private scene = 0
  private reports = 0
  private gaps = 0
  private peakMm = [0, 0, 0]

  update(dt: number) {
    if (isServer() || this.ticks >= 691) return
    const x = Transform.getOrNull(engine.PlayerEntity)?.position.x
    if (x === undefined || !Number.isFinite(x) || x === 0 || ++this.ticks <= 90) return
    if (this.ticks === 91) this.origin = x
    else {
      if (AvatarMovementInfo.getOrNull(engine.PlayerEntity)) this.reports++
      const frame = this.clock.advance(dt, seconds => { this.simulated += seconds })
      if (frame.discontinuity) this.gaps++
      this.scene += dt
      const estimates = [this.scene, this.simulated, this.simulated + frame.remainder]
      estimates.forEach((d, i) => {
        this.peakMm[i] = Math.max(this.peakMm[i], 1000 * Math.abs(d - (x - this.origin)))
      })
    }
    if (this.ticks === 691) {
      AvatarMovement.deleteFrom(engine.PlayerEntity)
      console.log(JSON.stringify({ reports: this.reports, gaps: this.gaps, peakMm: this.peakMm }))
    } else {
      AvatarMovement.createOrReplace(engine.PlayerEntity, {
        velocity: { x: 1, y: 0, z: 0 }, orientation: 270, groundDirection: { x: 0, y: -1, z: 0 }
      })
    }
  }
}
```

For comparable results expect 600 engine reports and zero gaps. Read the three peak errors in the same order as the table.

</details>

## Generation time and evidence

These were single-prompt Astra 6.3 runs from blank scenes across development revisions, before the new clock and final prompt edits. Times include model and code generation and repair, excluding browser startup and the separate play session. The same race prompt produced two different outcomes.

| Request | Plan submitted | First build starts | Turn ends | Observed in Play |
| --- | ---: | ---: | ---: | --- |
| Downhill race A | 1m48 | 5m08 | 6m09 | Finished, restarted and dismounted. Poor feel reported. |
| Downhill race B | 1m47 | 5m05 | 7m00 | Camera call failed despite a clean build. |
| Figure skating | 1m29 | 3m35 | 4m28 | Jump, spin, full progress and reset. |
| Surfing | 1m18 | 3m29 | 4m21 | Steered and attempted to duck. Hit the gate. |
| Lakeside throw | 1m17 | 3m15 | 4m06 | Walked 3.8 m during the throw and hit a target in a single preview. Pickup failed earlier with several previews open. |

Most elapsed time preceded the first build. Measure how much generated controller code a shared runtime can remove before adding another model review. No extra wait was added.

### Prompt audit

[The coordinator](../packages/service/src/ai/pi.ts) went from 74,181 to 72,447 characters in the local comparison after trimming repeated planning guidance and clarifying build claims. These are characters before task content and tool schemas. The separate writer prompts below exclude the task-specific design, supplied source and attachments. Prompt size alone does not predict speed.

| Layer | Characters | Recommendation |
| --- | ---: | --- |
| Shared assistant and guardrails | 38,164 + 909 | Keep safety, tool protocol and the single intent decision. Move runtime examples beside the API they use. |
| Planning rule and design skill | 2,179 + 5,719 | Keep decisions in the skill and validation in the schema. Avoid repeating the field list. |
| Model dispatch and craft | 1,021 + 2,340 | Keep common art direction. Route construction techniques to relevant model writers. |
| Prefab composition and skill index | 10,802 + 11,299 | Use a compact index. Load specific recipes after choosing actions and capabilities. |
| Model creation, revision, visual review | 28,207 / 17,534 / 1,796 | Keep revision separate. Measure the benefit of each review on matched assets. |
| Script creation and code review | 5,457 / 3,420 | Send each writer the typed interface and relevant helper signatures. Replace repeated API warnings with diagnostics. |

## How to judge progress

Repeat matched prompts from the [benchmark](ASSISTANT-BENCHMARK.md) with the same model and settings. Include continuous motion, a throw while walking, timed work, a quiet discovery and a game combining unfamiliar actions. Use several fresh generations per prompt. Include failures and the slowest builds. Compare time to a working first interaction, total generation time and blind ratings from two people playing both versions. Keep a nine-minute generation target and report the proportion over it. A 40% quality gain and consistent reference-level results remain unproven.
