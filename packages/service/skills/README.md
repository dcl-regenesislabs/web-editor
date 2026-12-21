# SDK guidance for the web assistant

`sdk-skills.json` is generated from the Apache-2.0 licensed
[Decentraland SDK skills](https://github.com/decentraland/sdk-skills) repository.
Its metadata records the source commit and archive SHA-256; `LICENSE` is the upstream license.
The checked-in snapshot ships inside the service image. Startup needs no download.

To update, change the pinned revision in `../scripts/bundle-skills.mjs`, run
`node packages/service/scripts/bundle-skills.mjs` from the repository root, review
the content changes and re-apply the local edits listed below. Then run `npm run validate`
and the service Docker smoke test.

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
repository. The service layers it over the bundle at startup. An editor skill can replace an SDK
skill: `build-ui` loses its `SKILL.md` and keeps its references, which `scene-ui` links to.

The shared assistant prompt includes the essential model helper signatures, surface
names and finish rules. Common model builds do not depend on a separate skill lookup;
`model-building/SKILL.md` supplies the full options and longer examples when needed.

The game prompt and `game-feel/SKILL.md` ask for the whole requested game, validated once in the turn that
builds it: a clean build with its scene check, `mobile_check`, one desktop picture of the running
game, and for a new goal-based game one LOOP CHECK script (progress, the game's own restart, the run back at its
start) in that same play (the prompt's VALIDATE section). The skill's `cooking-review.md`
gives an example request and what each moment of the loop has to show: active work, interruption,
rejection and restart. A state transition and a passing layout check are separate from visible game
quality. The web runner tracks that validation after the game-feel guide is read or a brief is recorded:
a clean build since the last change, a phone layout check that ran, and a desktop gameplay picture.
Mobile Preview requires an explicit request in the current message. It asks for what is missing once, then names it in the reply as not done. It does not track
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

## Local edits to the bundle

`sdk-skills.json` carries seven sentences changed in this repository. Upstream they send the reader into
the running scene to test or walk what was just built; the web assistant validates a game with checks and two
pictures, and plays only one restart script (the LOOP CHECK) for a new goal-based game
(`docs/GAME-GENERATION-QUALITY.md`, 2026-12-02 and 2026-12-15), so each now states the same caution as a fact or a
constraint.
Regenerating the bundle restores the upstream wording: re-apply these as exact replacements in the JSON
text, without re-serialising the file. The desktop app downloads the upstream skills and never sees them.

| Document | Upstream sentence | Here |
| --- | --- | --- |
| `add-3d-models/SKILL.md` | "Walk the route in `third_person` and screenshot from there (**unity-explorer-mcp**)." | "A `third_person` picture from inside the route shows it." |
| `add-3d-models/SKILL.md` | "**Walk every opening before detail work.** Export the greybox and walk the avatar through each doorway with production collider settings: …" | "**Size every opening before detail work.** Each doorway has to pass the avatar with production collider settings: …" |
| `camera-control/SKILL.md` | "Size the area to the full … play space (…), then test every transition in-world: spawn, …" | "…, so that it covers every transition: spawn, …" |
| `camera-control/SKILL.md` | "Then verify the handback in-world (`get_player_state` → `camera.mode` back to a retail mode), including …" | "The handback (`camera.mode` back to a retail mode), including …, shows only in-world …" |
| `npcs/SKILL.md` | "… walk up to the NPC in the Explorer and check it patrols, notices and gives up as designed." | "… whether the NPC patrols, notices and gives up as designed shows only when a player walks up to it in the Explorer." |
| `npcs/references/avatar-shape-npcs.md` | "Verify the seam in-world; the retrigger has not been checked for visible snapping." | "The seam is unverified: the retrigger has not been checked for visible snapping." |
| `npcs/references/avatar-shape-npcs.md` | "Owner reports, not source-verified. Confirm in-world before designing around them." | "Owner reports, not source-verified: treat them as unconfirmed when designing around them." |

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
