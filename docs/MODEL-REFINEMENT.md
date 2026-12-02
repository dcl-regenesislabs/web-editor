# Saved-source model refinement

`build_models` can refine an existing asset by accepting its returned `script`
path alongside `into`. The worker receives the saved source and a correction
brief. The browser checks the source revision before saving, then rebuilds the
same entity. A concurrent edit stops the update instead of overwriting it.

```json
{
  "style": "Cream enamel body, exposed steel spout, black polymer handle",
  "models": [{
    "into": "Electric Kettle",
    "script": "models/src/electric-kettle.js",
    "brief": "Replace the straight pipe-like spout with a curved, tapered pouring spout and a thin open lip. Preserve the body, lid, base, handle, mounts, dimensions and origin.",
    "triangles": 16000
  }]
}
```

This is an editing capability, not a realism guarantee. The coordinator still
needs to inspect the preview and the placed model. A visual critique is a source
of hypotheses: check the source or another angle before changing an allegedly
missing part. A screenshot cannot establish exact camera coordinates.

## Measured experiment

Two ordinary assistant runs used the same coffee-station prompt, model
(`claude-opus-5-5`), effort, camera request and 16,000-triangle allowance per prop.
Both generated a kettle and a tray with a mug through the editor's browser
authoring tools. No imported model or external modeling application was used.

| Trial | Wall time | Result |
|---|---:|---|
| Baseline at `9ae724a` | 143.0 s | Detailed tray, but an unconvincing kettle spout |
| Construction/finish prompt candidate | 119.3 s | Different kettle proportions, simpler tray; no clear overall realism gain |
| Targeted saved-source correction | 67.8 s writer time | Curved, tapered spout; unchanged body, lid, base, handle and mounts |

These are single trials. The first two independently generated their geometry;
their timing difference does not establish a speed improvement. The candidate
preceded the saved-source tool addition and the final material-description edit.
The correction was commissioned separately through the existing OAuth writer.
Its recorded response was then replayed through the actual `build_models` read,
guarded-write and browser-export path to verify integration without another
generation call. It is not evidence that the coordinator independently discovered
and corrected the defect.

The correction changed only the spout code. The prefix containing the body, lid
and base, and the suffix containing the handle and mounts, remained byte-identical.
Triangle count increased from 12,084 to 14,772; both versions use three materials.
The GLB grew from approximately 356 KB to 415 KB. The improvement is modest and
does not demonstrate a polished assembled scene or a playable game.

| Before | After |
|---|---|
| ![Straight kettle spout](model-quality/refinement-before-studio.jpg) | ![Curved and tapered spout](model-quality/refinement-after-studio.jpg) |

These are unaltered screenshots from the browser's Three.js asset preview.
Preview lighting is different from the game renderer's lighting.

## Runtime issue found during verification

Repeated live rebuilding sometimes left only the changed geometry visible in
the desktop scene. Reopening the project restored the complete exported model
at the same camera. A two-part box/sphere fixture also lost its unchanged box,
including on another instance sharing that geometry. Other fresh exports and
component-only swaps between saved models rendered correctly. The exact trigger
and cause remain unresolved; the evidence does not justify an engine patch yet.

| During the failing live replacement | After reopening the same project |
|---|---|
| ![Only the spout remains visible](model-quality/refinement-live-failure.jpg) | ![Complete kettle after reopening](model-quality/refinement-reopened.jpg) |

Reopening is a diagnostic observation, not the acceptance criterion for editing.
Live replacement must preserve the complete model without it. Keep the quality
review open until that behavior is reliable. Do not treat missing runtime geometry
as a reason to regenerate a GLB whose exported geometry is intact.

### Main-branch comparison

The minimal fixture also reproduces on main `3f8f2c4`, using the same source host
(`bed5ad0452`), hardware-GPU browser and existing guest session. The editor-scene
sources and dependency lockfile match the candidate; main's web editor was built
separately. This establishes a pre-existing live-replacement defect, not a new
regression introduced by #118. Repeating the sequence on candidate `9defa9e`
produced the same loss with identical exported model paths and transforms.
It does not identify or fix its underlying cause.

| Main: both parts initially visible | Main: after further live rebuilds |
| --- | --- |
| ![Two complete box-and-sphere instances on main](model-quality/replacement-main-before.jpg) | ![Both boxes disappear on main while spheres remain](model-quality/replacement-main-after.jpg) |

To reproduce in a disposable blank scene, use `buildModel` with the code below
and an explicit identity rotation/unit scale at `(8,0,8)`. Rebuild the same `into`
entity with sphere radii `0.15`, `0.24`, `0.28`, `0.15`, `0.15`, capturing after
each. After the second build, create another entity at `(8.8,0,8)` referencing
that build's returned GLB, also with a complete transform. The observed sequence
lost both unchanged boxes while preserving the spheres. The camera was
`from: (9.8,1.3,6.3)`, `lookAt: (8.35,0.4,8)`.

```js
const body = new THREE.Mesh(
  new THREE.BoxGeometry(0.5, 0.6, 0.4),
  new THREE.MeshStandardMaterial({ color: 0xe96a38, roughness: 0.5 })
);
body.position.y = 0.3;
root.add(body);
const top = new THREE.Mesh(
  new THREE.SphereGeometry(0.15, 32, 16),
  new THREE.MeshStandardMaterial({ color: 0x92c94f, roughness: 0.4 })
);
top.position.y = 0.75;
root.add(top);
```

## Reproduce the source-edit contract

```sh
npx vitest run packages/web/validate/model-refinement.test.ts
npm run validate
npm run build -w @dcl-editor/web
```

The regression uses the real file tools: it checks source delivery, revision
conflicts, repair after a failed export, invalid paths and missing sources.
Browser verification additionally exercised actual file reads/writes, the model
sandbox, GLB export, placement and preview. Electron was not launched because the
workspace prohibits it. This experiment did not test the corrected prop on a
physical phone or establish gameplay, animation or HUD quality.
