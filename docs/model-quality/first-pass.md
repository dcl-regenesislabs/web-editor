# First-pass model comparison

The question was how often a first draft exports without an editor warning.
The rate rose from 15/24 to 22/24, a 47% relative increase. A clean export can still
miss a visual detail. One radio put the speaker cloth behind the backing.

| Standard writer | Exported | Warning-free | Median wait | Mean wait |
| --- | ---: | ---: | ---: | ---: |
| Main, ad1f349c | 22/24 | 15/24 | 53.8 s | 50.9 s |
| Revised | 24/24 | 22/24 | 52.8 s | 52.2 s |

Two runs used the same 12 briefs with Astra 6.3 at medium effort. Each request
specified style, materials, dimensions, construction and viewing distance. Up to
three calls ran concurrently. Times include failed drafts and exclude planning,
export and review. No retries or hand edits. The first run informed changes
(8 to 11 clean). A fresh repeat alternated writers (7 to 11 clean).
A longer drafting experiment took a median 92 seconds and exported 9/12.
It was discarded and is excluded from the comparison.

The set covered a kettle, bicycle, fox, radio, diving helmet, chair, manta ray,
archway, backpack, sailing dinghy, boot and orchid. Main failed on the boot and
bicycle. The revised drafts triggered a texture projection warning on the backpack
and a static animation warning on the radio. Mean triangles per export rose from
45,695 to 57,870. These are asset results. Whole games and player preferences
were outside the test.

## What changed in the editor

The same backpack brief produced these two models on the same stand and camera
in the running web editor (Apple Metal). The green outline marks the stand.

| Main | Revised |
| --- | --- |
| ![Original life support pack](pack-main.jpg) | ![Revised life support pack](pack-revised.jpg) |

> Grounded lunar survival game, white insulation, black seals and rescue orange.
> A wearable 0.7 m life support pack, twin side tanks, vented central housing,
> pressure dial, hoses terminating in couplings, and harness straps, visible from one metre.

Replaying the 22 exportable main scripts without regenerating them reduced collapsed
triangles from 19,802 to 2,194. The mean share of textured area stretched more than
12× fell from 2.74% to 1.41%, weighting each model equally. Most of that improvement
came from the two backpacks. An area-weighted comparison across all models gives
more weight to the large gate and boat and shows a smaller change (0.33% to 0.27%).

## Opening camera

These Play captures use the same rainy workshop, models, scripts and player
position. The original heading puts the bell behind the avatar. The second
aims at the bell with `subjectSide: 'right'`. Three presses of E polished the
lip, waist and crown. This replay isolates framing. It
doesn't measure how often the assistant chooses that angle.

| Centered | Framed beside the player |
| --- | --- |
| ![Avatar hiding the bell on the bench](bell-centered.jpg) | ![The same bell visible beside the avatar](bell-offset.jpg) |

## Reproduce the geometry checks

Run `npx vitest run packages/ui/src/three/{craft,craft-studio,model-geometry}.test.ts`
in a shell with brace expansion. The tests cast rays at the fitted surface, check
texture stretch on thin vents and pipework, preserve authored UVs and check
the normals and area of turned end caps.

To compare your own saved model, run the browser validator against the same
`models/src` script on both revisions. Connect to a muted headless Chromium
instance on its local debugging port. The old validator needs the four-view
preview width assertion from this change.

```sh
node packages/web/validate/model-building.mjs --cdp http://127.0.0.1:9222 \
  --script path/to/model.js --out /tmp/model-check
```

Compare the contact sheet and the warnings in `report.json`. This uses no model calls.
