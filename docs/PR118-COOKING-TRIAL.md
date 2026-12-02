# Integrated cooking trial

The generated desktop game can complete a shift through player controls. The
automatic turn still did not finish within the combined 20-minute initial run
and 40-minute continuation. The full phone loop and readable chopping contact
remain unverified. This is **not acceptance of polished, realistic game generation**.

## Conditions

The ordinary benchmark prompt was:

> build a co-op cooking game: players grab ingredients, chop and cook them at stations and deliver orders before time runs out, in English and Spanish

The continuation received only `Continue.` and the original session. Both used
the editor's OAuth provider, `claude-opus-5-5`, the ordinary assistant factory and
serial browser tools. No scene source was repaired by hand. The editor candidate
was `9defa9e` (runtime changes at `df7f8df`); later commits moved a test and updated
documentation. The source host was `bed5ad0452`, on the dedicated hardware-GPU
browser. This is a browser-tool trial, not the chat transport or a physical phone.
Audio was muted at the creator's request.

| Observation | Initial run | Continuation |
| --- | ---: | ---: |
| External time limit | 20 min | 40 min |
| Browser calls | 117 | 142 |
| Model placements/rebuilds | 24 | 3 |
| Failed step sequences | 3 | 5 |
| Tool errors, including deadline | 1 | 3 |
| Passing phone-layout checks | 1 | 3 |
| Actual mobile-runtime views | 0 | 5 |

The first model arrived at 5:49, first playtest at 9:03, and first returned state
assertion at 9:37. These are single-run observations, not a speed comparison.

## What actually worked

On the latest build, the assistant played the complete Tomato Soup, Salad and
Onion Soup sequence from zero deliveries, then observed `lastShift.passed=true`
after the shift ended. That check comprised 73 steps across four bounded calls.
It then passed the first-delivery and restart checks. The external deadline
expired during the rejection check; the existing browser operation completed
afterward and independently showed `kitchen.rejects` change from 0 to 1 after
placing a raw tomato on the pass. That late result is retained separately and
does **not** turn the timed-out assistant turn into a completed run.

The assistant found and corrected a stale result that survived restart, declared
mobile pickup/chop buttons, adjusted the appliance finishes and added ground
around the kitchen. It also added colliders after the phone cook entered a narrow
pocket behind the stations. Earlier builds passed all four declared checks, but
each subsequent edit correctly invalidated that evidence.

## Visible correction in the same generated game

These are unaltered captures from the same desktop gameplay camera. The review
changed blue-looking appliance surfaces to a pale painted finish and covered most
of the red preview terrain. This is a visible correction within one candidate
run, **not a main-versus-PR quality comparison**. A thin strip remains at the front;
the surrounding ground is still flat, and the room remains sparse.

| Before the automatic presentation pass | After |
| --- | --- |
| ![Blue appliances and red preview terrain](game-quality/cooking-review-before.jpg) | ![Pale appliances and mostly covered surrounding terrain](game-quality/cooking-review-after.jpg) |

The latest actual mobile-runtime view, after a follow-up tap dismissed the welcome
panel. This confirms the scene and controls render; it does not establish the
complete phone loop or stable frame rate.

![Latest actual mobile view, with the kitchen and touch controls visible](game-quality/cooking-mobile-final.jpg)

## What still fails the requested quality bar

- Real phone-runtime touches moved the cook and picked up an ingredient. The
  complete chop/cook/serve loop was not established there. The late collider
  changes require another phone traversal check.
- Held-input captures were obtained during chopping, but the gameplay view is too
  distant to establish knife/hand/board contact. State progression and named
  animation clips do not prove convincing motion.
- The generated scene exceeded its advisory triangle and material recommendations
  (about 62k triangles and 87 materials for four parcels). This is not a hard
  export failure; it calls for a measured performance/reuse pass.
- The initial final phone capture opened on the welcome panel. A subsequent tap
  exposed the kitchen shown above. The front green strip and distant work targets
  remain visible; passing layout checks do not establish good composition.
- The two runtimes show different lighting and framing. Synchronized co-op
  outcomes, physical-phone performance, sound and general realism remain
  unverified.

The final local follow-up captured both runtimes and passed the layout check
without editing scene source. The generated project's 165 source/asset files were
exported as a 3.26 MB ZIP for local review. Do not describe this trial as proof that
the editor now reliably finishes polished games, or run another decorative pass
before resolving the phone route and action visibility.

For the reproducible editor regressions and their before/after proof, see
[PR118-VALIDATION.md](PR118-VALIDATION.md). The earlier failed trials remain in
[GAME-GENERATION-QUALITY.md](GAME-GENERATION-QUALITY.md).
