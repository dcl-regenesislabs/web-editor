# SDK guidance for the web assistant

`sdk-skills.json` is generated from the Apache-2.0 licensed
[Decentraland SDK skills](https://github.com/decentraland/sdk-skills) repository.
Its metadata records the source commit and archive SHA-256; `LICENSE` is the upstream license.
The checked-in snapshot ships inside the service image. Startup needs no download.

To update, change the pinned revision in `../scripts/bundle-skills.mjs`, run
`node packages/service/scripts/bundle-skills.mjs` from the repository root, and review
the content changes. Then run `npm run validate` and the service Docker smoke test.

The bundle contains Markdown guidance and references only, without executable scripts
or symlinks. Scaffolding, deployment, migration, desktop MCP, issue submission, avatar
and wearable authoring, the standalone scene workflow, marketing kits (`promote-scene`),
session retrospectives (`scene-retro`), playtest surveys (`scene-feedback`, installed by
copying a module from GitHub) and design records (`dcl-gdd` and `dcl-prototype`, which keep
them under `design/`, a path the assistant cannot write) are excluded from the skill catalog:
those workflows need tools this assistant does not have, files it cannot write, or conflict
with the editor. An excluded skill's references stay in the bundle only while a catalogued or
editor skill links into them (`{baseDir}/../sdk-scenes/references/…`); the rest are dropped.

`read_skill` reads only documents in this bundle, with bounded paging and literal search.
An empty search includes a guide page (at most 16,000 characters) and explains the
literal matching, so a mistaken search pattern does not hide the guidance.
It cannot read arbitrary service files, download assets or access project storage.
The web system prompt adapts examples to `src/scripts/`, browser tools and editor actions.

## Editor skills

Every folder here with a `SKILL.md` (including `scene-ui/`, `game-sounds/`, `game-feel/` and `model-building/`) is the editor's own skill, written in this
repository. Both assistants read it: the web service layers it over the bundle at startup, and the
desktop app copies it over the downloaded SDK skills (`packages/desktop/src/skills.ts`, shipped as the
`editor-skills` resource). An editor skill can replace an SDK skill: `build-ui` loses its `SKILL.md` in
both places and keeps its references, which `scene-ui` links to.

The shared assistant prompt includes the essential model helper signatures, surface
names and finish rules. Common model builds do not depend on a separate skill lookup;
`model-building/SKILL.md` supplies the full options and longer examples when needed.

The game prompt and `game-feel/SKILL.md` require one observed playable loop before
content expansion. The skill's `cooking-review.md` gives an example request and
acceptance evidence for active work, interruption, rejection and restart. A state
transition and a passing layout check are separate from visible game quality. The web runner tracks
minimum review coverage after the game-feel guide is read: fresh build, observed interaction, desktop
player view, actual mobile view and passing layout check. It asks for missing evidence at most twice and
labels unresolved results as prototypes. This is not an automated judgment of art, animation or fun.
Parallel model briefs may name requiredClips; missing exports get a repair attempt and remain reported
as incomplete. The coordinator still has to connect motion to gameplay and review it in use.
The browser's `search_animations`/`import_animation` tools expose a fixed catalog of
45 Creator Hub avatar clips. Game-feel routes sustained avatar work through those tools,
with local-worker ownership, prop contact and interruption checks. The catalog is asset
discovery, not a certification that every clip fits every avatar or target runtime.
Model-building's art-direction reference also covers the assembled game's visual review, adapted from
the Texel Atlas inspection method to the editor's GLB authoring and DCL runtimes. Three.js renderer
recipes and material extensions require compatibility evidence before they become generation advice.
Game-feel's `lighting-review.md` routes fixed-time and changing-time scenes through the verified
scene-root API, with explicit ownership and runtime comparison. It documents the pinned mobile
metadata gap without replacing the broader SDK lighting reference or forcing every game to daylight.

## Visual workflow

| Entry point | Scope |
| --- | --- |
| `art-direction/SKILL.md` | Style, composition, asset cohesion and assembled-scene review. |
| `model-building/SKILL.md` | Geometry, pivots, collision-safe refinement and export. |
| `model-building/materials.md` | Surface selection, PBR channels, UV scale and texture/material budgets. |
| `lighting-environment/SKILL.md` | SDK lighting; `game-feel/lighting-review.md` records verified preview differences. |
| `animations-tweens/SKILL.md`, `game-feel/SKILL.md` | Motion APIs and feedback tied to the player's actions. |
| `scene-ui/SKILL.md` | HUD and control layout. |

Material entries are data in the model library, not separate skills. Add a focused
reference when a surface needs a distinct technique; add a skill only when it has
an independently useful workflow and discovery trigger. The older
`model-building/art-direction.md` path forwards readers to the new entry point.
[Source mapping](../../../docs/MODEL-SKILLS.md) records the supplied guides and their
runtime adaptations. No external renderer or paid asset service is installed.
