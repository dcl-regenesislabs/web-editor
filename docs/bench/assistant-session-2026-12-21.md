# Assistant generation review · December 18–21, 2026

**Keep this work in draft.** One three-prompt comparison took 21.15% longer overall. A later trio took 22.7% less time, but one game accounted for 47.94 of the 53.51 seconds saved. Both arms missed a requirement on the static scene. A faster response can still leave the creator with more work.

This is an English guide to the 27 Spanish reports below. The [measurement guide](../ASSISTANT-MEASUREMENTS.md) contains the counters, commands, decision criteria and configuration. All comparisons are local. The service times start when the prompt is sent. Guest sign-in, browser startup and follow-up inspection are separate. Record failures and first usable results alongside completed turns. The experiments overlap, so their percentages cannot be added.

## What the assistant can see

```mermaid
flowchart TD
  A[Creator request and current scene] --> B[Coordinator]
  C[Core rules, tool schemas and skill index] --> B
  B --> D[Search skills and inspect project]
  D --> E[Read installed prefab guides and parameter choices]
  E --> F[Plan mechanics, art and owners]
  F --> G[Place and configure prefabs]
  F --> H[Model writers get briefs, visuals and placement]
  F --> I[Script writers get design, contract, jobs and requested runtime sources]
  G --> J[Build and check UI layout]
  H --> J
  I --> J
  J --> K[Desktop Play and state checks]
  K --> L{Check passed?}
  L -->|Yes| M[Report verified results]
  L -->|Repair available| N[Batch fixes and recheck]
  N --> J
  L -->|Still blocked| O[Report missing checks]
  B -->|Explicit request| P[Mobile Preview]
```

The diagram follows a new game. An inspection or a small edit takes a shorter path. The coordinator can inspect a component, search a skill and read code as needed. In the [context audit](assistant-context-2026-12-21.md), both fixed contexts mentioned `MeshCollider` five times. Selecting an entity can add its current value. The schema does not inline the entire SDK. A writer receives the relevant design and references only when the coordinator or product explicitly passes them along.

The [initial triage](assistant-candidates-2026-12-19.md) covered 10 recordings and 23 turns, of which 16 finished. Eight turns had a build or playtest deadline expire while the tab was hidden. Those calls accounted for 63 min 06 s. Visibility at the deadline does not establish the cause or the recoverable time. The [P0 replay](assistant-p0-2026-12-18.md) moved first pictures containing the requested model from 0/3 to 3/3. Waiting for the target has a cost that the end-to-end comparisons must include.

## Evidence by decision

| Decision | Result and limits |
|---|---|
| Compare complete workloads | The [first trio](assistant-main-all-2026-12-21.md) reached its combined early milestones 19.90% sooner and finished 21.15% later. After the [restart fixes](assistant-restart-2026-12-21.md), the [new trio](assistant-trio-2026-12-21.md) took 235.36 → 181.85 s. Only two pairs met their checks. Those two took 194.02 → 137.64 s, first milestones 129.51 → 105.12 s, cost $0.902 → $0.795. The trios used different prompts. |
| Avoid generalizing from a single win | In [three historical prompt pairs](assistant-real-pairs-2026-12-20.md), one game explained the savings. In the [ten-task run](assistant-integral-2026-12-19.md), excluding the benches reversed the sign. |
| Batch independent edits | [Placement instructions](assistant-placement-2026-12-18.md) and the [prefab grid](assistant-prefab-grid-2026-12-18.md) informed the first implementation. [Window coverage](assistant-window-coverage-2026-12-21.md) exposed repeated waits. [Automatic child batching](assistant-child-batches-2026-12-21.md) took 3.054 → 1.499 s in front and 50.012 → 12.912 s fully covered for 15 operations including inspection. One run per cell. |
| Share existing game mechanics | [Eight coin runs](assistant-coin-strategy-2026-12-20.md) led to [Collection Field](assistant-collection-field-2026-12-21.md). Four turns totaled 705.90 → 527.69 s. Median first point came at 93.12 s versus 161.93 s. The [coordination bundle](assistant-coordination-2026-12-21.md) saved 9.27%, below its 10% activation target. |
| Keep mobile support and explicit preview intent separate | [Phone overlap](assistant-phone-overlap-2026-12-18.md) and [paired layout and stop](assistant-layout-stop-2026-12-18.md) predate the [explicit request rule](assistant-mobile-preview-2026-12-21.md). Two coin turns took 199.43 → 142.69 s. Batching and art revisions also differed. Layout checks continue without opening the preview. |
| Leave uncertain shortcuts off | [Early model pictures](assistant-early-view-2026-12-18.md) arrived sooner but the turn took longer. [Fast layout](assistant-fast-layout-2026-12-19.md) missed a HUD element. The [background clock](assistant-background-clock-2026-12-19.md) missed its target. The [script timing study](assistant-script-timing-2026-12-19.md) found no writer queue delay in its two samples. |

## Kitchen case study

The [original run](assistant-kitchen-2026-12-21.md) reached Play quickly. Comparing its [design decisions](assistant-kitchen-decisions-2026-12-21.md) with six earlier kitchens exposed missing teaching and teamwork cues. The [delivery test](assistant-order-check-2026-12-21.md) now checks that the served order disappears and both served count and score increase. The [manually enlarged prototype](kitchen-scale-2026-12-21.md) isolated a missing camera binding. Exclude it from assistant performance comparisons.

| Autonomous generation | Total | First Play picture | First scored delivery | Estimated cost | Remaining issue |
|---|---:|---:|---:|---:|---|
| B2 | 273.30 s | 193.71 s | 213.70 s | $3.35 | Third-person view despite the planned fixed camera |
| C | 293.50 s | 254.79 s | 277.32 s | $3.78 | 12 px action and dish labels, two failed layout checks |
| D | 282.41 s | 245.18 s | 270.21 s | $3.73 | Small stations, unclear first destination and a blocked straight walk |

[Autonomous comparison](kitchen-autonomous-2026-12-21.md) · [Per-run data](kitchen-autonomous-2026-12-21.json)

C restored the camera, but the coordinator read sizing advice that the script writer could not access. D supplied it in the order-game design. The engine measured 18 px actions and 19 px dishes at 1536 × 657. D took 9.10 s longer than B2 and reached the first delivery 56.50 s later. The assistant walked around a station to score. The obstruction remained in the game. With one run per revision, the effect on latency remains uncertain.

## Review and follow-up

- Review the [measurement pipeline](../../packages/service/src/ai/measurements.ts), [report](../../packages/service/src/ai/measurement-report.ts) and [pairing instructions](../ASSISTANT-MEASUREMENTS.md#ganancia-neta-en-pedidos-emparejados) first. Count incomplete work separately.
- Check [model waits](../../packages/service/src/ai/model-inspection.ts), [child batching](../../packages/ui/src/ai/child-batches.ts) and [mobile intent](../../packages/service/src/ai/mobile-preview-request.ts) for changes in ordering, timeouts or extra calls.
- Inspect the [plan passed to writers](../../packages/service/src/ai/game-plan.ts), [order check](../../packages/service/src/ai/order-check.ts), [camera ownership](../../packages/kit/prefabs/camera-rig/scripts/camera-rig.ts) and [restart behavior](../../packages/kit/runtime-modules/localRestart.ts).
- Before rollout, repeat the same prompts on current main and the integrated branch. Alternate the order, keep feature flags and models matched and report each incomplete run. Compare first usable result, total time, then quality and cost.
- Verify a static request has no unwanted animations. For kitchens, measure visible station size, first ingredient discovery, direct paths and two-player handoffs. Test a full round, long labels, a real touch device and scene budgets. Retain the returned game unchanged for grading.

The measurements used the revisions in each report. Integration with the newer UI kit on `ac17319c` was checked separately. The admin changes were already in main via #228. The table below maps the original session commits to their equivalents on this branch, where conflict resolution retained the newer game screens and UI Theme settings.

| Session revision | PR revision | Scope |
|---|---|---|
| `266e7886` | `da378795` | Measure assistant experiments and streamline context, prefabs, game checks and mobile preview |
| `1385110b` | `83eb0523` | Trace the experiments behind assistant checkpoint 266e7886 |
| `cb4cb173` | `9910adbd` | Batch independent child creations to cut scene waits in covered windows |
| `d593dcf2` | `85895d47` | Measure the accumulated assistant against main on three new prompts |
| `57fc03ef` | `08163336` | Record the original co-op kitchen prompt on the accumulated assistant |
| `720e0988` | `fb9d3531` | Compare Kitchen Rush decisions after Boedo felt less complete |
| `3dd8d410` | `46f73d81` | Restore kitchen design cues and verify a scored delivery before handing off |
| `0ae8087a` | `a6b95c9e` | Separate an initial order snapshot from actually attempting service |
| `b641063b` | `b41b306a` | Record two scored kitchen playthroughs and the unresolved camera framing |
| `9d34f4b7` | `c18413d1` | Restore the active Camera Rig when its main camera binding disappears |
| `3d345c6e` | `5d50879e` | Check kitchen scale in the first Play image and record the Boedo playthroughs |
| `a1eb1916` | `2e080645` | Carry kitchen legibility requirements into the design sent to script writers |
| `e2ca05b2` | `3a440748` | Compare two untouched kitchen generations with B2 and separate text scale from time to serve |
