# SDK guidance for the web assistant

`sdk-skills.json` is generated from the Apache-2.0 licensed
[Decentraland SDK skills](https://github.com/decentraland/sdk-skills) repository.
Its metadata records the source commit and archive SHA-256. `LICENSE` is the upstream license.
The checked-in snapshot ships inside the service image. Startup needs no download.

To update, review upstream changes and set the revision and verified archive digest in
`../scripts/bundle-skills.mjs`. Run `node packages/service/scripts/bundle-skills.mjs`
from the repository root. An optional archive path supports offline regeneration.
Save the prior bundle before updating. Run
`node packages/service/scripts/compare-skills.mjs PREVIOUS_BUNDLE` to list changed catalog
descriptions and Markdown sections. A rename appears as a removal and an addition.
Review the generated diff, run `npm run validate` and the service Docker smoke test.

`../scripts/browser-skills.mjs` selects supported entry points, sections and references.
Unlisted guides and reference files stay out of the bundle, including desktop tools,
manual deployment, dependency installation and new upstream workflows. Keep the
portable level, challenge and social design references from dcl-prototype and dcl-gdd
without requiring an interview or writing design files. The scene UI guide uses the
SDK component reference. The editor resolves catalog assets through findModels.

`read_skill` reads only documents in this bundle, with bounded paging and literal search.
An empty search includes a guide page (at most 16,000 characters) and explains the
literal matching, so a mistaken search pattern does not hide the guidance.
It cannot read arbitrary service files, download assets or access project storage.
The web system prompt adapts examples to `src/scripts/`, browser tools and editor actions.

The [gameplay review](../../../docs/GAMEPLAY-SKILLS.md) lists capability decisions and the
source of the shorter writer instructions. Recheck editor replacements when updating upstream.

## Editor skills

Every folder here with a `SKILL.md` (including `scene-ui/`, `game-sounds/`, `game-feel/` and `model-building/`) is the editor's own skill, written in this
repository. The service layers it over the bundle at startup. An editor skill can replace an SDK
skill: `build-ui` loses its `SKILL.md` and keeps its references, which `scene-ui` links to.

The shared assistant prompt includes the essential model helper signatures, surface
names and finish rules. Common model builds do not depend on a separate skill lookup;
`model-building/SKILL.md` supplies the full options and longer examples when needed.

The game prompt and `game-feel/SKILL.md` ask for the whole requested game, validated once in the turn that
builds it: a clean build with its scene check, `mobile_check`, one desktop and one phone picture of the running
game, and for a new goal-based game one LOOP CHECK script (progress, the game's own restart, the run back at its
start) in that same play (the prompt's VALIDATE section). The skill's `cooking-review.md`
gives an example request and what each moment of the loop has to show: active work, interruption,
rejection and restart. A state transition and a passing layout check are separate from visible game
quality. The web runner tracks that validation after the game-feel guide is read or a brief is recorded:
a clean build since the last change, a phone layout check that ran, a desktop gameplay picture and a
phone picture. It asks for what is missing once, then names it in the reply as not done. It does not track
the LOOP CHECK. This is not an automated judgment of art, animation or fun, and apart from that one restart
check it is no evidence that the game's rules work.
Parallel model briefs may name requiredClips; missing exports get a repair attempt and remain reported
as incomplete. The coordinator still has to connect motion to gameplay.
The browser's `search_animations`/`import_animation` tools expose the explorer's built-in emotes
(played by id) and a catalog of clips: Creator Hub's avatar pack and the editor's own
(`packages/ui/src/avatar-animations/SOURCES.md`). Game-feel routes sustained avatar work through those tools,
with local-worker ownership, prop contact and interruption handling. The catalog is asset
discovery, not a certification that every clip fits every avatar or target runtime.
Model-building's art-direction reference also covers what to look for in the assembled game's two
pictures, adapted from the Texel Atlas inspection method to the editor's GLB authoring and DCL runtimes. Three.js renderer
recipes and material extensions require compatibility evidence before they become generation advice.
Game-feel's `lighting-review.md` routes fixed-time and changing-time scenes through the verified
scene-root API, with explicit ownership and a comparison of the two runtimes' pictures. It documents the pinned mobile
metadata gap without replacing the broader SDK lighting reference or forcing every game to daylight.

`code-review/checklist.json` is not a skill: it has no `SKILL.md`, so neither assistant can read it. The
code reviewer (`src/ai/code-review.ts`), a second model request that reads the scene code a turn wrote beside
that turn, game or not, sends each rule's id, title, ask and look, and each `leaveToMachines` entry's `what`. The `from`
fields record the recording a rule came from and are never sent. Its `extend` notes say how a retro adds,
narrows or retires a rule.

## Visual workflow

| Entry point | Scope |
| --- | --- |
| `art-direction/SKILL.md` | Style, composition, asset cohesion and what to look for in the assembled scene. |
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
