# PR #118: evidence for review

The editor changes are on `feat/model-generation-quality`, including the gameplay
workflow and saved-source refinement. This is an incremental tooling improvement;
it does not establish arbitrary realistic game generation.

## Verified changes

| Problem | Result | Reproducible evidence |
|---|---|---|
| Run HUD labels and replay controls escape measurement; phone goals overflow | Labels and targets are measurable; phone goals fit on two lines | Six render regressions and the [browser fixture](../packages/web/validate/fixtures/run-hud/README.md) |
| A missing/empty dialog can pass the mobile check using unrelated HUD content | The requested dialog must contain measurable content | Three failing-before modal cases |
| Redo after an autosaved undo drops the placed prefab from the next save | The authored parent and child persist after redo/save | One round-trip save regression |
| Delegated refinement can rebuild unrelated parts | Saved source is supplied to the writer; revision conflicts stop stale writes | Four [source-refinement integration cases](../packages/web/validate/model-refinement.test.ts) and the [kettle experiment](MODEL-REFINEMENT.md) |
| Completion claims can precede checking the requested game | Declared success, rejection, restart and completion checks; later edits invalidate evidence | Game-plan, review and assistant-factory tests; [generation trials](GAME-GENERATION-QUALITY.md) |
| A screenshot after release hides ongoing action | Timed desktop/mobile captures identify frames actually obtained during input | Capture tests and action-observation trials in the generation report |

On main `3f8f2c4`, the three HUD/modal/save test files produce **10 failures and
one pass**. On the candidate, all eleven pass. This comparison uses the same test
files and dependencies in a separate checkout; it does not substitute for visual
or gameplay acceptance.

```sh
npx vitest run packages/desktop/src/prefabs/run-hud.test.ts packages/ui/src/ai/mobile-check.test.ts packages/ui/src/core/history-save.test.ts
npx vitest run packages/web/validate/model-refinement.test.ts
npm run validate
npm run build -w @dcl-editor/web
```

The full local gate passes all six checks and **3,415 tests**. GitHub's validation
and service-image checks pass at `9defa9e`. The cross-package source-refinement
test lives in the web validation suite so the service-only install does not need
browser workspace dependencies.

## Visible phone HUD fix

Unaltered captures of the same fixture, camera and phone layout in the actual
mobile preview. Before, the collected-goal line extends below the timer panel.
After, both goal lines fit. This is a HUD regression fix, not generated-game art.

| Before | After |
|---|---|
| ![Goal text spills below the phone panel](game-quality/run-hud-before.jpg) | ![Both goal lines fit](game-quality/run-hud-after.jpg) |

## Limits

The previous [model comparisons](MODEL-QUALITY.md) and source-refinement
experiment demonstrate specific prop changes, not a general realism improvement.
A live model-replacement rendering problem also reproduces on main `3f8f2c4`;
the minimal reproduction, main-branch comparison and failing/reopened captures
are retained in the refinement report. Its cause remains unresolved.

Electron e2e was not run because workspace instructions prohibit launching
Electron. Browser trials use the dedicated test browser; physical-phone
performance and multiplayer acceptance remain unmeasured. The fresh integrated
cooking trial is [recorded separately](PR118-COOKING-TRIAL.md), including the
60-minute combined timeout, observed desktop completion, late rejection result
and unfinished phone loop. Audio was muted at the
creator's request, so this trial cannot certify sound quality.
