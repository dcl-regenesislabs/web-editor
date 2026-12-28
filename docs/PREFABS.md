# Prefabs

A prefab is a group of entities with components, saved as a self-contained folder
and placed by copy. It is the editor's reuse unit: a door, a lift, a whole admin
panel. Logic rides along on the existing `asset-packs::Script` component — there
are no prefab-specific engine objects, no runtime library and no npm dependency
in the scene.

This is the engineering doc. The creator-facing description lives in `README.md`.

Prior design notes are in `docs/PREFABS-RESEARCH.md`; where the two disagree,
this file wins — the research doc still describes an earlier
`assets/prefabs/<name>/prefab.json` sketch that was dropped in favour of the
Creator Hub format below.

## Design decisions

1. **A prefab is only entities + components.** No special engine objects.
2. **Copy-on-place, no live link.** Editing a prefab does not change instances
   already placed, and editing an instance does not change the prefab. The only
   thing an instance remembers is where it came from:
   `inspector::CustomAsset { assetId }` stamped on its root.
3. **The on-disk format is the Creator Hub custom-asset folder, verbatim**, so
   folders round-trip between this editor and the Hub.

## Folder format

One prefab is one folder. In a project it lives at `<project>/custom/<slug>/`;
the slug is deduped `_2`, `_3`, … so a second "Door" never overwrites the first.

```
custom/door/
  data.json        { id, name, category: "custom", tags, origin?, requiredPermissions?,
                     requiresSdk?, spawnable?, drivenBy?, hidden? }
  composite.json   { version, components: [{ name, data: { "<localId>": { json } } }] }
  thumbnail.png    optional
  ai.md            the assistant's guide to this prefab — required iff the
                   folder's scripts import a runtime module (see below)
  models/door.glb  bundled resources, relative structure preserved
  scripts/door.ts
```

`composite.json` is the Hub's asset composite, **not** `main.composite`: it
carries no embedded `jsonSchema`, and its component names are composite-side
(`core::Transform`, `core-schema::Name`, `asset-packs::Script`). The editor's
snapshot keys protocol components by their SDK export name (`Transform`), so
every read and write goes through `compositeComponentName()` /
`snapshotComponentName()` in `packages/scene/src/composite.ts`.

`data.json.id` is a uuid and is the identity an instance points at. Renaming a
prefab rewrites `name` only — the folder is never moved, because instances
resolve their `{assetPath}` resources through it.

`parsePrefabData` is a **whitelist**: a field the parser does not read is
dropped on the next write. A new key must land as a type and a parse branch in
the same edit, or the feature fails silently with no error anywhere.

### Items a creator drives

Some kit items do nothing until the creator's own code speaks to them, and their
params never say so — an Announcer offers hold seconds and font size, and the
`game.broadcast('announce', …)` that makes it speak lived only in `ai.md`, which
the assistant reads and the creator does not.

`data.json.drivenBy = { rule, code, next }` states the missing line in the
prefab's own data: one sentence naming who sends it, the literal line to write,
and one sentence naming the exact next gesture. The placed item's Script card
renders it under that item's params, with the line offered for copying
(`panels/views/drive-hint.ts` picks the row — always the script the prefab
installed, never a reaction the creator added beside it).

The field is optional and all-or-nothing: a partial declaration parses as none,
so an item with nothing to say (Game Flow, Server Clock, Spawner, Admin Tools,
Video Screen, the furniture) never grows an empty row. Announcer, Leaderboard,
Trigger Area and Health & Respawn ship one; `builtin-kit.test.ts` holds each
line to the verb its `ai.md` teaches.

### Spawnable prefabs

Every prefab can be cloned at runtime — there is no marker to set.
`data.json.spawnable = { max: 1..1024, instancing?: 'onDemand' | 'perPlayer' }`
only overrides the defaults (max 64, on demand) for prefabs that need to; kit
prefabs ship one. Cloning changes nothing about the folder — the same composite
is placed by hand and cloned by code — but the editor regenerates
`src/scripts/spawnables.ts`, a table of snapshots compiled from every prefab
folder in the project, installed as one `asset-packs::Script`
row on entity 0 at priority `-100` and published at module scope. Clones are
built by `runtime/spawner.ts`, vendored beside it.

The `-100` buys nothing on its own and nothing may depend on it: script priority
orders `engine.addSystem` update systems only, it sorts **descending** (so −100
runs LAST, not first), and `start()` order is unrelated to it. The registry is
correct because `registerSpawnables()` runs at module scope, and every module
body evaluates before the first `start()`.

Two things are deliberately NOT in `data.json`:

- **the sync mode.** `'server'` / `'planned'` / `'seeded'` / `'perPlayer'` is an
  argument at pool-open, so it is a property of the consumer, not of the prefab.
  The guarantee chips a card shows are derived by scanning consumers.
- **`core-schema::Name`**, which is stripped from every snapshot entity: clones
  must never bind name-keyed lookups, since every clone would answer to the same
  name.

`max` is a hard cap on concurrently-alive clones. Releasing a client-local clone
deletes its entities and the next acquire builds fresh from the snapshot, so
"release then re-acquire" is a clean slate by construction; only a `'server'`
pool (single entity in v1, because its synced id must stay stable) reuses one.
A `'server'` pool arms a refusing validator on **every** component it syncs and
records it in the protected-sync ledger, so the card's "read-only on clients"
chip is a guarantee the runtime implements, not a claim about `syncEntity`
(which is last-write-wins on its own).

The `'planned'` driver is opt-in: `plan()` installs its ledger subscription and
its per-frame drain on the first `pool.sync(tuple)`. A consumer that schedules
its own spawns pays for neither, and `PoolOptions`
takes a `ledger` key and a `died` predicate so a consumer that *does* drive the
queue can point the suppression at the ledger it actually reports on.

The generated registry also carries `import './game-config'` whenever
`src/scripts/game-config.ts` exists. Nothing else imports it, and a module no
bundle entry reaches never runs — without that line `__dclGameConfig_v1` is never
published and every kit prefab silently falls back to its hard-coded defaults.

For the same reason it emits a `COMPONENTS` table — every SDK component its
snapshots name, imported from `@dcl/sdk/ecs` and handed to `registerSpawnables`
beside the snapshots. Those definitions are behind `/* @__PURE__ */` calls, so a
component the scene's own code never imports is tree-shaken out of the bundle and
`engine.getComponentOrNull('core::Billboard')` answers null: the placed copy keeps
its Billboard and the clone loses it, silently. Only components the editor can
author are mapped (an import of an export the scene's SDK pin lacks would break
the creator's build); everything else resolves through the engine at clone time.

### Placement

Placement is a **derived** state, never stored: it is read back from the scene as
(does the project hold an instance of this prefab?) × (does that instance carry
`inspector::Inert`?). The three answers are `Unplaced`, `From the start` and
`When spawned`, and one derivation (`prefabs/placement.ts`) feeds the property
sheet, the card chip, the hierarchy badge and the scene check, so they cannot
disagree.

"When spawned" is one marker — `inspector::Inert` — written by the context
menu's move gesture; the folder's eye writes the editor-only `inspector::Hide`
separately when you want the viewport to show only what the game starts with. The projection (`packages/scene/src/inert.ts`, called once at the top of
`buildComposite`) covers the marked entity **and its whole Transform subtree**,
dropping `asset-packs::Script`, `MeshCollider` and `TriggerArea` and forcing
`VisibilityComponent {visible:false}`. The live snapshot is untouched, which is
what keeps the inspector honest and makes Save-over-prefab recapture clean.

**Every prefab is spawnable.** There is no toggle and no eligibility: the
generated registry ships a snapshot for every prefab in the project, a prefab
picker lists them all, and picking one (or spawning it from a script) just
works. Creation asks two things (`panels/CreatePrefabDialog.tsx`): a name, and
**Appears** — *From the start* (the selection stays as a placed copy) or *When
spawned* (it stays in the scene too, marked `inspector::Inert` and shown in the
tree's **When spawned** folder; the built game leaves it out and brings copies
in while playing).

There is no settings sheet. The scene tree's two folders — **From the start**
and **When spawned** (`panels/TreeFolder.tsx`, `panels/root-split.ts`) — ARE the
placement control: the right-click menu moves an entity between them, minting
the prefab when it is not one yet (`panels/EntityContextMenu.tsx`). Max alive
defaults to 64; a kit prefab overrides it in its own `data.json`
(`spawnable.ts` `effectiveSpawnable`). The When-spawned folder's eye hides its
entities in the editor viewport only (`viewport/hidden.ts`).

**A folder is not a Spawner.** Something that should simply be there when a
player arrives belongs in *From the start* — the exact entity you authored,
placed once. A Spawner brings in fresh pooled **copies** while the game runs —
respawnable, capped by `atMostAtOnce`, bounded by `disappearsAfter`, and
decided by the Multiplayer Server so every player sees the same one. There is
deliberately no "when the game starts" trigger: that job is the folder's.

### Scene checks

`features/editor/scene-checks.ts` is a registry of pure lints over the project
(prefab folders, script texts, the scene snapshot, the Game Config, scene.json).
`BUILTIN_SCENE_CHECKS` in `scene-check-rules.ts` registers thirty-four:
`outside-scene-bounds`, `config-shadowing`, `server-pool-multi-entity`,
`bespoke-script-on-kit-instance`, `empty-prefab-ref`, `unspawnable-prefab-ref`,
`prefab-missing-from-registry`, `uncaptured-spawn-script`, `spawn-prefab-body-height`,
`spawnable-trigger-area`, `prefab-runtime-import`, `mixed-pool-authority`,
`spawner-nested-spawn`, `spawner-click-no-collider`, `spawner-nothing-picked`,
`spawner-pool-overrun`, `zone-name-unmatched`, `message-unanswered`,
`round-never-ends`, `broadcast-unsent`, `server-read-at-module-scope`,
`client-only-call-on-server`, `scene-over-budget`, `swallowed-request-error`,
`ambiguous-attached-script`, `script-runs-nowhere`, `carry-draws-nothing`, `carry-still-a-box`,
`look-children-on-phones`, `pick-sources-too-close`, `raised-edge-open`,
`hazard-reaches-target`, `no-thumbnail` and `scene-title-unset`.
`server-read-at-module-scope` and `client-only-call-on-server` are
the sides rules (`features/editor/scene-check-sides.ts`): `isServer()` read at
the top of a file, where it is false on both sides, and a client-only call left
inside an `if (isServer())` branch, where it resolves and does nothing.
`swallowed-request-error` (`features/editor/scene-check-requests.ts`) warns on a
`game.request` whose `.catch` (or `catch {}` around an awaited one) calls
nothing, throws nothing and never reads the error — the player's key did
nothing and no one said why. The runtime cards every refused request on the
client anyway, once per name and kind of refusal (`gameCore.ts` `reportRefused`).
Five are the Spawner's and live in their own file
(`features/editor/scene-check-spawner.ts`), registered by the same table.
`mixed-pool-authority` is a `blocker` for one prefab claimed by two spawn
authorities, which breaks two different ways: two *different* pool modes throw
out of `openPool` the second time and take that script's `start()` with it,
while `game.layout` and a Spawner share one mode (layout ≡ seeded) and so quietly
share one **pool** — the layout's `releaseAll()` each round reclaims the copies
the Spawner made. The claim scan reads `game.layout` calls as well as the
Spawner's `spawn` param, so a layout can be one of the two authorities.
The three remaining `spawner-*` rules are warnings for the Spawner's silent
failures: a spawnable prefab with a Spawner inside it (every copy carries an
inert one), a parent without a collider under a click-triggered Spawner (clicks
pass straight through it), and `spawner-pool-overrun` — the Spawners aimed at
one prefab asking, between them, for more copies than the prefab's max alive, so
`acquire()` returns null and the copies past the ceiling simply never appear.
It stays a warning because the game still runs. There is no zone-name rule
because there is no zone name: what sets a Spawner off is derived from where it
sits.
`unspawnable-prefab-ref` catches the value that used to kill a whole scene: a
`prefab`/`prefabList` param pointed at a prefab the project no longer has (a
state `prefab-options.ts` deliberately preserves rather than silently emptying),
which made `openPool` throw out of `start()` and, in sdk-commands' runner, abort
every later script and `main()` with it. Three more guard spawned copies.
`prefab-missing-from-registry` is a `blocker` for a prefab something spawns that
the saved `src/scripts/spawnables.ts` has no snapshot of (a missing registry
counts as empty; one the editor did not generate is not read).
`uncaptured-spawn-script` is a `blocker` for a script attached to an inert source
that a live spawner uses but that its saved prefab lacks, since copies come from
the folder (`scene-check-spawn-scripts.ts`). `spawn-prefab-body-height` warns when
a spawned prefab's GLB and its box collider differ in height by 10× or more
(`prefabs/body-height.ts`, measured in `scene-check-context.ts`).
`ambiguous-attached-script` blocks a build when an attached script the assistant
wrote exports more than one entry point. A `blocker` or
`play-blocker` finding stops Play with the card's "Play anyway" as the one-press
override. Simple mode shows no card and holds no Play: there the findings reach only the
assistant, with each build, and `ai/view-note.ts` tells it what to do with them. There is deliberately **no rule about a copy differing from its
prefab**: an ordinary placed prefab whose params a creator tuned is "drifted" by
the structural diff, and linting that fired on the walkthrough itself and
turned every editing session into noise. The update pill is the only prefab-sync UI that
appears on its own; reconciling a copy with its prefab is the creator's own
gesture — right-click the copy → *Save over prefab* / *Update from prefab*
(`actions/drift.ts`). `instanceDrift` still excludes **nested instance roots**
from its capture (`drift.ts` `withoutNestedInstances`, entities carrying
`inspector::CustomAsset`): nesting is unsupported, so a prefab parked on a
placed instance was never drift of that instance.
This is deliberately NOT `scene-health.ts`, which parses the dev
server's log stream — different question, different source.

Eight rules come from the recorded generated games, each measured on their
final scenes before it shipped. `script-runs-nowhere`
(`scene-check-script-use.ts`) names a script under `src/scripts/` that exports
`start()` or a class built with `(src, entity)`, is attached to no entity, and
whose entry no other script reaches (by building or extending a class it
exports, under any name, importing its `start()` or a function that builds
one, or calling one through a namespace import), so the game it holds never
runs; a script another hands on where the check cannot follow
(`attach(Hud, entity)`) gets a warning that it may run on no entity. It is a
`blocker` only in a build, for a script the assistant wrote in the same turn or
since its last clean build; on the card it is a warning and never holds Play,
since a script the creator removed from its entity in the inspector keeps its
file. The rest are warnings. `carry-draws-nothing`, `carry-still-a-box` and
`look-children-on-phones` (`scene-check-carry.ts`) read Work Stations and Pickup
Items: one that draws nothing itself or through a child (a station may instead
have a model on its spot, within 0.6 m across and 1.5 m up or down), one still
only a box once the assistant ordered models, and a look whose drawn children
phones leave on view. `pick-sources-too-close` (`scene-check-picks.ts`) names two
pick-up sources of different kinds less than 1.6 m apart on one floor, with one
spot in reach of both.
`raised-edge-open` and `hazard-reaches-target` (`scene-check-falls.ts`) read box
colliders and trigger areas. The first warns of a floor 2 m or more up, level to
within 5°, with an open edge (no wall, rail or floor just beyond it that stays
put or moves with it; a tipped box is floor where a player can stand on it and
the floor goes on 1 m, over it or the next box) that a shove can throw a player
over (1.85 m at knockback 6, 7.3 m at 14), or that a player jogging straight off
it (8 m/s) comes down beyond the scene's edge (11.3 m out from 10 m up), unless
a square box that stays put stops them on the way: one rising 0.8 m past their
feet, or a floor the check measures itself. Sprints, jumps and runs off a corner
go further. The second warns of a hurting or shoving area whose reach, swept by
a spinning or sliding parent, covers a collectible, the finish, a spawn or the
way to the next floor.
`scene-title-unset` warns on the card while scene.json still says "My Scene";
the name is the creator's to pick, so a build's answer leaves it out. The Publish dialog says it too,
with a missing thumbnail, in Simple mode only, which has no card (`readListingGap` in
`publish-preflight.ts`), and its link leaves the request in the assistant's composer, unsent. Positions
go through every parent's rotation and scale (`scene-check-space.ts`), as
`areaVolume` does at run time.

The assistant's `build` runs the same registry on what it built
(`actions/verify-build.ts`) and answers it as `run.check`, without touching the
card. The service adds which model builds are still in flight, so
`carry-draws-nothing` and `carry-still-a-box` wait for a model still being built,
and `carry-still-a-box` stays quiet until the first `build_models` (on the card it
never fires). It also adds the files written in the turn or since the last clean
build, which `script-runs-nowhere` blocks on; the desktop's Claude CLI sends
neither, so its builds get that rule as a warning. A blocker leaves the build unclean for the
turn's tracker; warnings never do, and a check that cannot run says why and
blocks nothing.

Findings gate **Play**, not Deploy. `playBlockingFindings()` has exactly one
caller (`actions/playback.ts`), and `startPublish` does not consult it, so a
scene with a `blocker` can still be published. Closing that needs the findings
keyed by project dir — `PublishModal` also mounts from the home Picker with no
scene open, where the module-global set would be stale or another project's —
plus a one-press override in the modal, since publishing a scene the creator
knows is imperfect has to stay possible.

### Local entity ids

Authored entity ids inside a prefab follow the Hub's convention exactly:

| case | ids |
| --- | --- |
| single entity | `"0"` |
| multiple | roots at `512 + index`, everything else at `512 + rootCount + n` |

A **single-root** prefab omits its root `Transform` entirely — the drop position
supplies it at instantiation. A **multi-root** prefab keeps each root's
Transform with its position rebased on the selection centroid, and instantiation
creates one container entity to hold the group together.

### Placeholders

Two substitution schemes travel in the composite.

**`{assetPath}`** — every project file path, rewritten at capture and resolved to
the prefab folder at instantiation. Rewritten at:

- `GltfContainer.src`, `AudioSource.audioClipUrl`, `VideoPlayer.src`,
  `asset-packs::Placeholder.src` (creator-hub#1287)
- `Material` pbr `texture` / `alphaTexture` / `emissiveTexture` / `bumpTexture`,
  and unlit `texture`
- `asset-packs::Script` `value[].path`
- `src` inside an Action's `jsonPayload` for `show_image`, `play_custom_emote`
  and `play_sound`

`https://` values are left alone. Paths are made relative to the *common base
path* of everything captured, matching the Hub.

**Entity/component refs** — id-bearing components (`asset-packs::Actions`,
`States`, `Counter`) store `id: "{self}"`. A Trigger's `actions[].id` /
`conditions[].id` become `{self:asset-packs::Actions}` when they point at their
own entity and `{<localId>:asset-packs::Actions}` when they point at another
entity in the prefab.

**Script layout entity params** (an addition over the Hub, which does not remap
them at all). `Script.value[].layout` is a JSON *string* of
`{ params: { name: { type, value } }, actions }`. A param with `type: "entity"`
holds a raw engine id, which is meaningless outside the scene that produced it;
it is stored as the marker `{entity:<localId>}` and re-resolved on placement. A
param with `type: "action"` gets the `.entity` of its `{ entity, action }` value
remapped the same way.

### Never captured

Editor-only state, the same exclusion list the Hub uses:
`inspector::Selection`, `Nodes`, `TransformConfig`, `Hide`, `Lock`, `Ground`,
`Tile`, `CustomAsset`, and `core-schema::Network-Entity`.

Code-spawned entities are excluded too, subtree and all (`authoredOnly` in
`capture.ts`, keyed on `isRuntimeEntity` against the provenance baseline). The
script that spawned them ships with the prefab and recreates them on every run —
a baked copy would double them at runtime and strand hundreds of orphans in the
scene root when the instance is deleted. Capture reports how many were left out;
a selection that is entirely code-spawned is refused.

### AI guides (`ai.md`)

A prefab whose scripts expose an API other scripts import ships `ai.md` next to
its `data.json`. It is prefab content like any other file: `copyTree` carries it
into `custom/<slug>/` with zero extra plumbing, `.origin-hashes.json` covers it,
the Update chip refreshes it, and it deploys with the scene. Because the copy
travels with the folder, a guide always describes the exact code on disk in that
project.

The rule is a biconditional, enforced in `packages/ui/src/prefabs/guides.test.ts`:
**`ai.md` exists iff the folder's scripts import a `~runtime/` module other than
`~runtime/seat`.** Reaching for the shared runtime is what makes a prefab something
other scripts talk to (`zoneBus`, `timeSync`, `rpc`), and it auto-forbids a guide
on admin-tools, which exposes no API. The 23 seats import only `~runtime/seat`,
their shared behaviour, which is not an API either.

| property | rule |
| --- | --- |
| front-matter | `prefab: <folder>`, plus `claims-globals:` / `claims-rpc:` / `claims-messages:` naming every `globalThis` key, rpc method or comms message the folder DEFINES. Tested globally unique — a wire-name collision between two prefabs is a failing test, not a runtime mystery. |
| shape | `# <Name> — AI guide` + purpose, `## When to use`, `## API`, optional extras, `## Do / Don't`, `## Example`. Order is tested. |
| size | hard cap 6,144 bytes, target ≤ 4 KB. The cap is what stops the monotonic growth that made the old system prompt unmaintainable. |
| duplication | MOVE, never duplicate: a rule lives in `ASSISTANT_PROMPT` (`packages/contract/src/assistant-prompt.ts`) or in a guide, never both. `guides.test.ts` lint-bans per-prefab vocabulary from it. |
| params | every inspector param name of every script the composite references must appear in the guide (word-boundary matched, so a rename fails the test). |

The assistant is told which guides exist, not what they say: `PrefabEntry.hasGuide`
feeds `buildGuideIndex` (`packages/ui/src/ai/roster.ts`), which emits one
`[Prefab guides]` line per project copy — folder, name, version, truncated
description, guide path — and the core prompt makes reading the guide mandatory
before touching that prefab. The prompt therefore stays O(1) in prefab count.
`docs/AI-ASSISTANT.md` has the assistant-side detail; the authoring rules are in
`.claude/skills/add-builtin-prefab/SKILL.md`.

Shared runtime modules are documented once, in the master's header comment in
`packages/kit/runtime-modules/` — a project holds one vendored copy, byte-identical
to the master by test, so "the module header" points at the same text for every consumer.
Guides link there instead of restating signatures.

## Provenance

`data.json.origin` is this editor's extension field (the Hub ignores it):

```jsonc
{ "source": "builtin" | "user" | "import" | "github",
  "url": "…", "commit": "…", "author": "…", "importedAt": "…",
  "project": "…" }  // the scene (scene.json display.title) the prefab was created in
```

| source | meaning | badge |
| --- | --- | --- |
| `builtin` | ships with the app, read-only in the library | Built in |
| `user` | the creator made it | Made here |
| `import` | came from a folder or a `.zip` someone shared | Imported |
| `github` | fetched from a GitHub URL, pinned to a commit SHA | GitHub |

Provenance is a fact, not a label: saving an imported prefab to the library
**keeps** its `import`/`github` origin rather than restamping it as `user`. Only
a prefab with no origin (or one already `user`/`builtin`) becomes `user` — and
the record's other fields (like `project`) ride along untouched.

Creating a prefab **always files it into the cross-scene library too** while
signed in (signed out, it stays project-only). A project deleted from the terminal must not
take the only copy with it. The origin's `project` field names the scene it was
made in, shown as "made in <scene>" on library cards.

## Versioning

`data.json` optionally carries `version` (semver string) and
`changelog: [{ version, notes }]`; every built-in ships both, and
`builtin.test.ts` enforces that the latest changelog entry matches `version`.
`compareVersions` in `format.ts` is the one comparator (missing = `0.0.0`).

**Editing a built-in prefab is a version bump**, and it is enforced rather than
remembered: `packages/kit/prefab-digests.json` records a SHA-256 over every
file each built-in ships, beside the version it shipped under, and
`scripts/sync-prefab-digests.test.mjs` fails on a moved digest under an unchanged
version. Bump `version`, add the changelog entry, then run
`node scripts/sync-prefab-digests.mjs`. The reason is `outdated.ts`: the update
offer exists only while the master's version is ahead of the project copy's, so a
folder edited without a bump reaches no scene that already holds it.

Copying a library prefab into a project also writes
`custom/<slug>/.origin-hashes.json` — sha256 of every copied file, hashed
renderer-side over the data-layer (dotfiles excluded). That manifest is how
`updatePrefabCopy(id)` (`prefabs/update.ts`) tells local edits from pristine
master files: with modified files and no `force`, it reports them and writes
nothing; with no manifest at all, every carried script is reported as
potentially modified. The update itself overwrites the copy in place (the shell's
`prefabLibraryUpdateCopy` — the folder path never changes, instances resolve
resources through it), writes a fresh manifest, then re-merges the Script
layout of every placed instance whose `CustomAsset.assetId` matches: fresh
parse supplies params and defaults, edited values survive by name (the same
`mergeLayout` the Script inspector's refresh uses).

### Script params across versions

A prefab update must never break a placed scene, so the layout re-merge
(`mergeLayout` in `script/parser.ts` — the same function behind the inspector's
↻ refresh) guarantees, for every placed instance:

- **A param the new script dropped vanishes silently.** Its stored value goes
  with it; nothing errors, nothing else changes.
- **A param the new script added appears with its declared default.**
- **A stored value survives only while the new script would still accept it.**
  Same name but a different declared type, an enum whose stored value is no
  longer in the option list, or a value whose stored shape does not fit the
  declared type (a string where a number belongs, a junk entity ref) — all fall
  back to the new default. Never a crash, never a mistyped value written.
- **The fresh parse owns everything but the value** — order, types, defaults,
  enum options, optionality, doc lines. Order matters beyond cosmetics: the
  runner passes params positionally (`Object.values` in insertion order), so
  the merged layout always lists params in the new constructor's order.
- **The merge is idempotent** — re-running an update rewrites nothing.

The Spawner's own 10→6 param cut is the pinned regression for all of this:
`prefabs/versioning.test.ts` replays a pre-cut layout (insideZone, clickable,
scatterRadius, showMarker) against the shipped script. Consequence for script
authors: renaming a param is a value reset for every placed instance — if the
old value must carry over, keep the old name.

`prefab-store.ts` exposes `outdated` — project copies older than the built-in
master with the same id, each with the changelog entries the copy is missing
(`prefabs/outdated.ts`). The idempotent copy-in path reports `outdatedReuse`
when it hands back a stale existing copy, and placement says so in the status
toast.

The UI for all of this is an "Update" chip on the project card in the Prefabs
tab and an "Update available" chip on the inspector's "Instance of…" strip;
both open `panels/PrefabUpdate.tsx` — the version jump, the missing changelog
entries, and Update/Cancel. When `updatePrefabCopy` reports locally-modified
files the dialog lists them and swaps the button for a two-step
`ConfirmButton` that re-runs with `force`.

## Library

The library is a *source*, never a runtime dependency — a scene never reads from
it. Placing any library prefab copies its folder into the project's `custom/`
first, so a scene is always self-contained and deployable.

| scope | location |
| --- | --- |
| `builtin` | `packages/kit/prefabs/`, served next to `editor.js` as `prefabs/catalog.json` + its files (`packages/web/scripts/prefab-catalog.mjs`), every file held to the hash the catalog gives it |
| `user` | the signed-in wallet's library on the project service (`/prefabs`, `packages/web/src/shell/user-prefabs.ts`); none when signed out |

Adding a built-in prefab is adding a folder — nothing registers it in code.

The library is owned by the web shell (`packages/web/src/shell/prefab-library.ts`),
reached through `EditorShell`. The shell writes a copy straight into the open
project's files rather than through the data-layer RPC — the one write path in
the prefab system that does; the editor reads the folder back through the data
layer, and `ensureContentMapped` covers the engine's content map.

Copy-in is idempotent per project: if `custom/*/data.json` already holds that
prefab id, the existing folder is reused. Consequence — if you edit your project
copy and place the library prefab again, you get your edited copy.

## Permissions

A prefab that needs scene permissions declares them in
`data.json.requiredPermissions`. Instantiation merges them into the project's
`scene.json` through the data-layer and reports what it added in the toast. The
merge is additive only — nothing is ever removed.

## Instantiation

`instantiatePrefab(folder, position)` in `packages/ui/src/prefabs/instantiate.ts`:

1. read + parse the folder, substitute `{assetPath}` → `custom/<slug>`
2. `ensureContentMapped` every `.glb`/`.gltf` so the engine can resolve it
3. `allocateNamedEntities` for fresh ids (names deduped against the scene)
4. allocate component ids off `asset-packs::Counter` on entity 0 — the same
   counter the Hub uses, so ids stay unique across both tools
5. write every component with `writeComponent`, remapping `Transform.parent`,
   trigger refs and script layouts to the new ids
6. inject the root Transform at the drop position (or a container for a
   multi-root prefab)
7. stamp `inspector::CustomAsset { assetId }` on the root
8. merge `requiredPermissions` into `scene.json`

Every write goes through `packages/scene/src/inspector.ts`, so undo, autosave and
the BroadcastChannel bus mirror come for free.

## Known limitations

- **Placing a prefab is not one undo step.** The entities a placement creates are
  not recorded in history — only the component writes are, one step each — so ⌘Z
  strips the copy's components instead of removing it, and redo is not a round
  trip. Delete the instance instead of relying on undo. (Deleting *is* one step:
  `captureEntityDelete` takes the subtree first and undo re-creates it, under
  fresh engine ids.)
- **Out-of-subtree references are nulled, not preserved.** A Trigger, a script
  entity param or a `Transform.parent` pointing outside the captured selection is
  cleared (to `null`, `0` or the scene root) with a warning. The Hub throws here;
  we warn, because a partial capture is more useful than a refused one.
- **Deleting a prefab breaks instances already placed from it.** Instances point
  at `custom/<slug>/…` for their models, textures and scripts — instantiation
  does not copy resources a second time. The confirm dialog says so.
- **Resources from divergent trees collide by basename.** When captured files
  live in unrelated folders (`models/door.glb` + `src/scripts/door.ts`) the
  common base path is empty and every file bundles at the prefab-folder root by
  filename. Two files with the same basename overwrite each other. This is
  Creator Hub behaviour, kept for round-trip fidelity.
- **Material video textures ARE remapped** (`videoPlayerRefSites` in
  `format.ts`): capture writes `{self}` for a self-reference and
  `{entity:<localId>}` for another in-prefab entity (a raw number is ambiguous —
  local id 0 vs. cleared); instantiate resolves both and leaves foreign raw
  numbers alone. Out-of-prefab refs are cleared with a warning.
- **`core-schema::Sync-Components` is not written.** The Hub stores component
  *names* there, which is its inspector's representation, not the SDK's
  `{ componentIds: number[] }` schema. Scripts that need sync call `syncEntity`
  themselves.
- **A GitHub ref with a slash is misread.** `parseGithubPrefabUrl` assumes a
  single-segment ref, so a branch named `feat/x` is parsed as ref + subpath and
  404s. Use a tag or a SHA.
- **There is no editor-side avatar mannequin.** A prefab anchored to the avatar
  has nothing to preview against while the scene is stopped — spawning
  non-authored viewport entities has no affordance today, so such a prefab must
  ship its anchors pre-positioned and say in its `ai.md` that the placement only
  previews in Play.
- **A "When spawned" instance loses its script on the server too.** The
  save-time projection that suppresses inert ghosts drops `asset-packs::Script`
  from the built composite (and `MeshCollider`, `TriggerArea`, and both of
  `GltfContainer`'s collision masks — a GLB carries its own collision, so
  leaving them made an invisible ghost a solid wall). The projection is
  **lossless**: everything it removes or rewrites is carried beside it in
  `inspector::InertBackup`, and `restoreInert` puts it back in `pullSnapshot`,
  because `main.composite` is the only persistent store of authored data and a
  one-way projection would delete the creator's scripts on the next reopen. What
  the mode still costs is the server half — a prefab whose server behaviour
  matters (Health & Respawn's hit points) must stay in **From the start**. The property sheet now
  defaults that way for anything with a server half, and the
  `spawned-only-server-half` scene check flags an instance that is ghosted
  anyway — both off the one predicate, `keepsServerHalf` in `prefabs/placement.ts`.
- **Guarantee chips read the code textually, not through a type checker.**
  Attribution is per consumer: a call in `spawner.ts` is resolved against
  the params of the Script rows that run `spawner.ts`, and only against
  params the parser typed `prefab`/`prefabList`; comments and string contents are
  masked, so a `pool(…, 'server')` written in a doc string is not a call. What is
  left is one over-attribution *inside* one script — a pool opened on a local
  (`openPool(ref, 'seeded')`, where `ref` came out of `this.arenas` three
  functions ago) is credited to every prefab that script's own `PrefabRef` params
  point at and that it actually reads. The chips refresh on panel mount, on a
  prefab-list change and on the reload button — not on every script save.
- **A clone only carries components the scene bundle contains.** `@dcl/sdk/ecs`
  defines every component behind a `/* @__PURE__ */` call, so one the scene's own
  code never imports is tree-shaken away and the engine cannot answer for it by
  name — the wave-2 probe logged `[spawner] unknown component 'core::Billboard'`.
  The generated registry now emits a `COMPONENTS` table (name → the SDK export)
  next to `SNAPSHOTS` and hands it to `registerSpawnables`, which keeps the import
  alive; the mapped set is what the editor can author (`ALLOWED_COMPONENTS`).
  Components no module exports — `asset-packs::…`, a hand-written composite's own
  — still resolve through the engine, where their composite defines them, and a
  miss is never cached in case that happens after the first clone. A project
  holding a `src/scripts/runtime/spawner.ts` older than the table is re-vendored
  before the registry is written, since the emitted call would not compile
  against it.
- **Render tests assert structure, not appearance.** `vitest.workspace.ts` runs a
  second `ui-dom` project (`packages/ui/vitest.dom.config.ts`, `happy-dom`) over
  `src/**/*.test.tsx` under the same `npm test`, and `PrefabSheet.tsx`,
  `TableEditor.tsx`, `SceneChecksCard.tsx`, `game-config-view.tsx` and
  `PrefabsPanel.tsx` are each mounted through the four-function harness in
  `src/test/render.tsx`. What no test covers is CSS: queries are class- and
  aria-label-based, `happy-dom` applies no stylesheet and the shadow-root registry
  is bypassed, so layout, tone and overflow bugs (the ~8-character card chips) are
  still only caught by eye — the showcase (`npm run design-system`) is where a
  primitive gets that pass.
- **`storage.ts` and `instantiate.ts` have no unit tests.** They are data-layer
  and engine IO with no test doubles in this repo: the node project covers the
  pure modules (`format.ts`, `capture.ts`, `provenance.ts`) and the shipped
  built-in prefab, and the `ui-dom` project covers the panels above, but nothing
  drives the engine bridge.

## Code map

| file | role |
| --- | --- |
| `packages/ui/src/prefabs/format.ts` | the format itself — ids, placeholders, refs, layout remap, parsers. Pure. |
| `packages/ui/src/prefabs/capture.ts` | selection → composite + resource list. Pure. |
| `packages/ui/src/prefabs/storage.ts` | folder read/write/rename/delete over the data-layer |
| `packages/ui/src/prefabs/instantiate.ts` | composite → live entities |
| `packages/ui/src/prefabs/library.ts` | renderer half of the global library + import |
| `packages/ui/src/prefabs/provenance.ts` | origin labels and detail lines. Pure. |
| `packages/ui/src/prefabs/versioning.ts` | manifest shape, modified-file diff, layout merge. Pure. |
| `packages/ui/src/prefabs/outdated.ts` | copy-vs-master version comparison. Pure. |
| `packages/ui/src/prefabs/hashes.ts` | `.origin-hashes.json` IO + sha256 over the data-layer |
| `packages/ui/src/prefabs/update.ts` | update a project copy to the built-in master |
| `packages/ui/src/prefabs/spawnable.ts` | `data.json.spawnable` reads/writes and the clone snapshot compiler. Pure. |
| `packages/ui/src/prefabs/codegen.ts` | renders `src/scripts/spawnables.ts` + the generation-time lint. Pure. |
| `packages/ui/src/prefabs/vendoring.ts` | runtime-import extraction, transitive closure, import rewriting. Pure. |
| `packages/ui/src/prefabs/generate.ts` | the registry write: render, vendor the runtime, install the entity-0 Script row |
| `packages/ui/src/prefabs/drift.ts` | instance-vs-folder structural diff (`.origin-hashes.json` keeps its folder-*file* job). Pure. |
| `packages/ui/src/prefabs/placement.ts` | the three placement states, the server-half predicate, the anchor default. Pure. |
| `packages/ui/src/prefabs/guarantees.ts` | pool-open scan → guarantee chips; mode is read off the consumer, never `data.json`. Pure. |
| `packages/ui/src/prefabs/consumers.ts` | the impure half of the above: every project script's text, cached |
| `packages/ui/src/panels/PrefabSheet.tsx` | the property sheet: Placement, Spawnable, Instancing, Guarantees |
| `packages/ui/src/actions/ghost.ts` | placement writes — the two ghost markers in one undo step |
| `packages/ui/src/panels/views/prefab-options.ts` | `PrefabRef` dropdown options, including a ref that stopped being valid. Pure. |
| `packages/ui/src/panels/views/script-params.tsx` | the param editors, incl. the prefab and prefab-list pickers |
| `packages/ui/src/features/editor/scene-checks.ts` | the check registry, the findings store and the Play gate |
| `packages/ui/src/features/editor/scene-check-model.ts` | how a project is read for a check: script rows, instances, spawner calls. Pure. |
| `packages/ui/src/features/editor/scene-check-rules.ts` | the check-id table and eight of the eleven rules, with their copy. Pure. |
| `packages/ui/src/features/editor/scene-check-spawner.ts` | the Spawner's three rules, split out to keep the file above under the size ceiling. Pure. |
| `packages/ui/src/features/editor/scene-check-context.ts` | context collection over the data layer + debounce |
| `packages/ui/src/features/editor/SceneChecksCard.tsx` | the card, its fix buttons and "Play anyway" |
| `packages/scene/src/inert.ts` | the save-time "Editing only" projection and its `restoreInert` inverse. Pure. |
| `packages/ui/src/actions/spawnables.ts` | the Spawnable toggle and an explicit regenerate |
| `packages/ui/src/actions/drift.ts` | Save over prefab / Update from prefab — run from the entity right-click menu |
| `packages/ui/src/panels/PrefabDriftDialog.tsx` | the drift-diff dialog, currently unwired: the right-click verbs run directly |
| `packages/ui/src/panels/prefab-widgets.tsx` | the instance strip, the update badge and a card's runtime chips |
| `packages/ui/src/gameconfig/normalize.ts` | the `editor::GameConfig` value shape and its column readers. Pure. |
| `packages/ui/src/gameconfig/codegen.ts` | renders `src/scripts/game-config.ts`. Pure. |
| `packages/ui/src/gameconfig/generate.ts` | the game-config write (write-if-changed, composite untouched) |
| `packages/ui/src/panels/views/game-config-view.tsx` | the Game Config editor |
| `packages/ui/src/panels/GameConfigModal.tsx` | its entry point — the table button in the Scene panel head. The component lives on entity 0, which the hierarchy never lists, so nothing else can reach it. |
| `packages/ui/src/ds/TableEditor.tsx` | the spreadsheet-plus-row-detail DS primitive it renders with |
| `packages/kit/runtime-modules/spawner.ts` | the clone runner — mirrors the SDK's `runtime-script.js` |
| `packages/kit/runtime-modules/outcomes.ts` | sequenced, server-validated gameplay events |
| `packages/kit/runtime-modules/serverState.ts` | server-private state, opt-in `Storage` persistence |
| `packages/kit/runtime-modules/protectedSync.ts` | synced + server-validated components in one call |
| `packages/kit/runtime-modules/rng.ts` | seeded draws and the draw-order invariant |
| `packages/ui/src/prefabs/runtime-masters.ts` | the bundled runtime-module masters, read by the vendoring path |
| `scripts/sync-runtime-modules.mjs` | resolves `~runtime/` across the built-ins; its test asserts which prefabs use the runtime and fails on a specifier naming no master |
| `scripts/sync-mining-template.mjs` | rewrites the Gold Mine example's copies (prefab folders, their runtime modules, icons, stub) from their masters, the way the editor writes them; its test fails while they differ |
| `packages/kit/src/runtime-spawner.test.ts` | the Spawner against the SDK's own `runtime-script.js` |
| `packages/ui/src/panels/Prefabs.tsx` | the Prefabs panel (a left-dock tab), drop layer, instance strip |
| `packages/ui/src/panels/PrefabUpdate.tsx` | the update dialog both chips open |
| `packages/ui/src/panels/prefab-store.ts` | reactive store shared by the three surfaces |
| `packages/web/src/shell/prefab-library.ts` | the library and the copy into a project |
| `packages/scene/src/composite.ts` | composite ⇄ snapshot component names |

The module lives in `packages/ui`, not `packages/scene`, because it needs the
data-layer RPC, `gltf-refs` and `ensureContentMapped` — none of which can be
imported into the sdk-commands-compiled scene bundle.

## Built-in prefabs

Shipped in `packages/kit/prefabs/` (no registration — the library lists any
folder there with a `data.json`). To add one, follow the
`add-builtin-prefab` skill (`.claude/skills/add-builtin-prefab/SKILL.md`).

- **admin-tools** — the Admin Tools panel (below).
- **motion-path** moves decorative children on a loop in Play. Place the root at the center
  with the model at local zero. Set `pattern` to `orbit` or `eight`, then set the full `width`
  and `depth` in metres. Set `speed` in m/s and `phase` as a fraction of one lap.
  Positive `lift` adds vertical motion above and below the center. `faceTravel` turns the
  child's local -Z toward travel. Use level ground and allow clearance for the whole loop.
  Motion runs locally for decoration. Keep interactions and colliders on separate entities.
- **ambient-particles** places a local emitter. Choose fireflies, bubbles, sparks, smoke or snow.
  The source covers a square with sides of `spread` metres. Snow falls from the source, the
  other effects rise. Adjust `density` and horizontal `drift` independently for each instance.
- **23 seats** (`wooden-chair`, `classic-bench`, `large-couch`, …, plus two
  model-less spots: `sit-spot` to parent under any imported furniture, and
  `sit-spot-edge` for ledges/pool rims) — ports of the Hub's Seats category,
  collapsed into one browsable "Seats" card in the Prefabs tab via `data.json`'s
  optional `group` field (any prefabs sharing a `group` value render as a single
  drill-down card; a text filter searches the members flat). Each is a GLB root
  plus hidden "Sit Spot" child entities carrying only a Transform. The
  behaviour is one shared module, `runtime-modules/seat.ts`, a port of the
  Hub's current `Seat.ts` (creator-hub#1354); each folder's `scripts/seat.ts` is
  a thin class declaring its params (`hoverText`, `takenMessage`) and its
  `@action` methods (`sit`, `markAsFree`), which the composite's
  `asset-packs::Actions` offer as `call_script_method` to other smart items and
  the Admin Tools panel. Each spot gets its pointer collider and hover at
  runtime and a Free/Taken `asset-packs::States` synced under the spot's entity
  number, so every player sees which spots are taken and a taken one says
  `takenMessage`. Clicking sits the player with `movePlayerTo` onto the spot
  (the nearest free one if it is taken), then a looping emote — the predefined
  `sittingChair1/2` via `triggerEmote` by default, or the scene-bundled emote
  `.glb`s listed in the wrapper's `SCENE_EMOTES` const via `triggerSceneEmote`
  (how `sit-spot-edge` gets Genesis Plaza's `Sit_Edge1/2_emote.glb`
  legs-dangling pose). No AvatarAttach; walking cancels the emote engine-side,
  and walking 1.5 m away frees the spot. Declares
  `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE` + `ALLOW_TO_TRIGGER_AVATAR_EMOTE`.
  Because a sit spot is invisible at runtime, the editor
  draws a ghost seated persona over every "…Sit Spot…" entity while the scene is
  stopped (`packages/scene/src/viewport/seat-marker.ts`).
- **video-screen** — a port of the Hub's `video_screen` smart item: GLB screen,
  `VideoPlayer` with a default stream, `GltfNodeModifiers` streaming the material
  from its own player via `videoTexture.videoPlayerEntity: "{self}"`, and an
  `asset-packs::VideoScreen` config the admin message bus seeds from. Place one
  (or several) and link them in the Admin Tools inspector — or turn on "Link all
  video players".
- **server-clock** — first of the multiplayer game kit: a `TextShape` that shows
  the Multiplayer Server's clock, NTP-synced and identical for every player.
  Requires an authoritative scene (any scene created from the current templates).
  Its script carries its own server half (`initTimeSync()` registers the
  server-side responder) and imports the modules it needs from the project's one
  shared runtime (`~runtime/timeSync` in the repo, rewritten to
  `../../../src/scripts/runtime/timeSync` when the folder is placed —
  `builtin.test.ts` fails if a prefab carries a `scripts/runtime/` folder of its
  own). Script params: `label`, `utc`, `display` (`'3D text'` shows floating
  text at the entity; `'2D UI'` removes the TextShape and renders a screen
  overlay via react-ecs `addUiRenderer`, so it coexists with admin-tools and
  any other UI) and `position` (where the 2D overlay sits). No permissions.
  Grouped in the drawer under `Multiplayer Server` with the zone authority. Ships
  `ai.md` (the time-sync API and how to express a shared deadline).
- **trigger-zone** — a named `core::TriggerArea` volume (box, 4×3×4 scale, mask 8
  = the local avatar only) plus `scripts/trigger-zone.ts`. **The zone's id is the
  entity's Name**, matched case- and whitespace-insensitively — there is no
  `zoneId` param, because two spellings of one zone is the silent failure this
  prefab exists to remove. The script owns the entity's
  `triggerAreaEventsSystem` callbacks (the SDK keeps exactly one per
  (entity, event), so a second subscriber silently replaces the detector) and
  publishes occupancy on the zone bus; consumers call `isInZone(name)` /
  `playersInZone(name)` / `onZone(name, kind, fn)` from the scene's one copy at
  `src/scripts/runtime/zoneBus.ts`. Params: `who` (`this player` / `any player` → collision
  mask 8 vs 4), `fireWhen` (`every time` / `once per player` / `once ever`) and
  `exitDelay` (exit hysteresis, seconds — deliberately not a "cooldown", which is
  a reaction's own concern). Ships `ai.md`: the guide the assistant must read
  before writing zone code (bus API, where a reaction script goes, sizing).
  Imports `~runtime/zoneBus`, which pulls
  `pure/zoneRegistry.ts` in with it. Detection is client-side
  always — the headless server has no avatar colliders, so a zone never fires
  there; server-validated zones are a separate prefab. Serverless: no
  `requiresSdk`, no permissions.

- **camera-rig** ("Camera Rig") — a fixed game camera for games played on a
  board, arena or kitchen the player should see whole (the default third-person
  camera trails the avatar and hides most of such an area). One entity: its
  position is where the camera looks, its rotation is which way is up on screen,
  and its scale (12×4×12 by default) is the area — both what the camera frames
  and a mask-8 `core::TriggerArea`, so the editor draws the volume while
  building and nothing shows while playing. While the local player is inside
  (or always), `scripts/camera-rig.ts` points `MainCamera` at a `VirtualCamera`
  on a separate root entity (the rig's scale must not reach the camera), and
  hands the default camera back on the way out. The distance that fits the
  whole area is exact — the box's eight corners projected for the player's real
  canvas aspect (`UiCanvasInformation`, falling back to 1600/720 on `isMobile()`
  and 16/9 elsewhere), plus a wider margin on phones for the touch buttons; the
  math is `runtime-modules/pure/cameraRig.ts`, tested in `runtime-pure.test.ts`.
  Params: `mode` (`top-down` / `isometric` / `follow`), `activeWhen`
  (`inside this area` / `always`), `angle`, `distance` (0 = fit), `fitSize`
  (0 = the rig's scale) and `transitionSeconds`. Top-down is 88°, not 90°, so a
  flattened camera forward still has a heading. Several rigs share
  `__dclCameraRig_v1`: the one entered last owns the screen, and a rig only
  clears a `MainCamera` it wrote. Stays on long-stable SDK surface (the `$case`
  transition literal, not `VirtualCamera.Transition`; `fov` passed as a value an
  older pin's types accept). Not `requiresSdk`, no permissions; the explorer
  allows ForceCamera by default. Unverified live: whether movement keys stay
  camera-relative under a scene camera, and whether the explorer's free camera
  in Play mode wins over the rig. Ships `ai.md`.

- **sea** ("Sea", group Landscape) — water as stacked see-through planes, more
  opaque the deeper they sit, each with the ripple maps drifting its own way
  (`Tween.setTextureMoveContinuous`; no turning layer, whose edges would show).
  The item is the centre of the surface. Params: `width`, `length`, `depth`,
  `color`, `layers` (2–5), `flow` and `swim`. Water at least 1.6 m deep is
  swimmable: the script drives the player with `AvatarMovement` while they are
  in it — a full-body swim clip while moving (robtfm's `swim.glb`), a treading
  clip made on the official rig while still, swimming where the camera looks so
  players dive to the bottom, Jump swimming up, a float back to the surface.
  Swimming starts chest-deep and stops once the seabed lifts the player, so the
  shore stays walkable. Pair it with `terrain.sea.water: false`, which keeps the
  terrain's shore surf and drops its own flat water. Phones have no
  `AvatarMovement`, so there the sea floats the swimmer with a push against
  gravity and puts the game's own movement settings back when they leave; every
  sea in a scene shares that one hold on the player. No permissions.
- **sky** ("Sky", group Landscape) — the scene's time of day and light from one
  `mood` (day, morning, golden, dusk, night, snow, desert, spooky, alien): it
  writes `SkyboxTime` and `GlobalLight` (ambient colour and brightness, and the
  sun's direction when `sunFrom` is set) on the scene root, on clients only.
  `hour`, `ambient`, `brightness` and `sunFrom` override the mood. Phones
  follow `SkyboxTime` only. New outdoor games use [scene lighting](SCENE-GENERATION.md#worlds-with-their-own-look)
  directly. Avoid placing this prefab over an authored sky, since it resets
  the hour and ambient settings in Play. No permissions.
- **cattails**, **seagull** (group Landscape) — animated decor from the
  fishing-islands scene: reeds swaying in their own clip, and a gull flapping
  its `fly` clip; a game circles the gulls itself.

### The Multiplayer Server kit

Seven prefabs. All but the Spawner are
`requiresSdk: "auth-server"`; only Health & Respawn and Prop Hunt need a scene permission,
and the folder facts are guarded by
`packages/ui/src/prefabs/builtin-kit.test.ts`. All but the Spawner carry
`group: "Multiplayer Server"` and sit behind the group tile; the **Spawner**
deliberately does not — making something appear is the first thing a beginner
reaches for, so its card sits beside Trigger Zone, it spawns client-side, and
it carries no `requiresSdk` gate (the pool modules it imports compile on the SDK
pin every editor scene gets, the same one the generated `spawnables.ts` already
lands in any scene with a prefab). None imports another's
folder — they meet on `globalThis` keys, `game.state` keys and message names,
listed in `packages/kit/runtime-modules/README.md`.

**The game kit** — Game Flow, Health & Respawn, Run Progress, Announcer and Leaderboard are
built on `runtime-modules/game.ts`: they share the project's one copy of the
`game` closure, they talk to each other only through `game.state` keys and `game.broadcast` /
`game.onRequest` names, and their own contracts are guarded by
`packages/ui/src/prefabs/builtin-game-kit.test.ts` (folder facts, params, the
pure halves) and `packages/kit/src/prefab-game-kit.test.ts` (the wiring,
booted against a mock engine).

**The pre-game family is gone:** round-loop, level-slots, wave-director and
player-rig predated the `game` module and shipped `hidden: true`, so no creator
could place one; they were deleted with the `game` API split into request and
broadcast. Game Flow and Health & Respawn are their successors. The library
(`packages/web/src/shell/prefab-library.ts`) still filters `hidden` builtins —
nothing ships with the flag today, and it is ignored on user-scope prefabs so a
project copy filed to the library cannot vanish with it.

- **game-flow** ("Game Flow") — lobby, countdown, rounds, winners. One phase
  machine published as `game.state.flow` (`{phase, endsAtMs, round, present}`);
  nothing here is a timer, so a player joining mid-round derives the same
  countdown from the one deadline. The lobby parks while the scene is short of
  `minPlayers` and, with `startsWhen: 'Start button'` (the default), until a
  player presses the Start button (`gameFlow.start`), so the editor's Play never
  starts a game by itself; Start counts rounds from 1, and the last player
  leaving (the editor's Stop) puts the flow back in the lobby at round 0. Rounds are started with `game.newRound()` — which means
  `game.state.flow.round` (rounds PLAYED) trails `game.round.number` (the
  engine's seed counter) by the boot round. Every round start routes through one
  `game.onRoundStart`, this piece's own and any a script fires, which is the
  double-fire prevention: with `endsWhen: 'script'` a creator's
  `game.newRound()` owns the end, `roundSeconds` is only the ceiling that keeps
  a forgotten call from wedging the loop, and the sign hides a clock it does not
  own. At the end of a round it reads `boardKey` off `game.state` and tells every
  player the winners with `game.broadcast('announce', …)` — the Announcer's channel,
  dropped quietly when none is placed. A second placed copy paints its sign and
  drives nothing. Params: `roundSeconds`, `countdownSeconds`,
  `intermissionSeconds`, `minPlayers`, `endsWhen` (`timer` / `script`),
  `boardKey`.
  Server code ends a running round early with the results line and the break
  through `endRound(text)` from the shared `roundEnd` module (Prop Hunt does).
- **health-respawn** ("Health & Respawn") — server-owned hit points in
  `game.state.health` and death/life state in `game.state.healthLife`. Server
  scripts can damage, heal or kill a player. The sweep detects lethal damage or
  falling below `dieBelowHeight`, counts each death once, waits `respawnDelay`,
  then refills health and targets that player's client with a respawn message.
  The shared `respawn` module can supply a personal checkpoint destination;
  otherwise the client uses `respawnAt`. `protectionSeconds` prevents damage and
  repeated fall deaths while the server catches up with the move. Params:
  `respawnAt`, `maxHealth`, `dieBelowHeight`, `respawnDelay`, `protectionSeconds`,
  `healthBar` (publishes `game.state.healthBar`; Run Progress hides hit points
  only when it is false). Requires `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`.
  It also receives `harmPlayer(player, amount)` from the shared `harm` module, so
  another prefab (Enemies' touch) hurts players without importing this folder.
- **enemies** ("Enemies") — copies of an enemy prefab appear at the spot on a
  timer and chase the nearest player, the same for everyone. The server keeps
  each enemy as a straight leg `{from, to, start, end}` and writes the next one
  every half second into `game.state.enemies`; every client draws its own
  `'seeded'` copies and interpolates the leg on `game.now()`, so motion is smooth
  at two small writes a second and late joiners read positions from the state.
  No pathfinding: enemies walk straight and gather round their target. Hits go
  through the `enemies.hit` request (server checks the enemy, the range and the
  rate); defeats are broadcast as `enemies.defeated`. Touch damage goes through
  the `harm` module to Health & Respawn. Params: `enemy`, `everySeconds`,
  `atMostAtOnce`, `speed`, `hitsToDefeat`, `touchDamage`, `spreadMeters`, `active`
  (`'during a round'` follows Game Flow's `round` phase).
- **prop-hunt** ("Prop Hunt") — a complete prop hunt on top of Game Flow, adapted
  from Venetian Hunt: each Game Flow round is one match. The server splits the
  players into hunters and hiders, gives each hider a random disguise, and
  writes the match to
  `game.state.propHunt`. Hunters wait frozen and blind for `hideSeconds`, then
  shoot for `huntSeconds`; a hunter's client flies its own bullet and requests
  `propHunt.hit`, which the server checks (phase, teams, rate, range). While a
  match runs every avatar but the hunters' is hidden and each client draws every
  hider as a copy of their disguise; a hit blinks it and shows a health bar.
  The prefab ships nine props under `props/` (the looks offered when
  `disguises` is empty; a name there can also be a scene model) and places two
  of each as decoy children. The server ends the round through the
  `roundEnd` module, so Game Flow shows the result and takes its break, and
  keeps each player's wins in `boardKey`. Params: `disguises`, `hideSeconds`,
  `huntSeconds`, `hitsToFind`, `hidersStart`, `huntersStart`, `boardKey`.
  Requires `ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE`. `gun.glb` is "Low-Poly AGM-1" by
  TastyTony (Sketchfab, CC-BY-4.0); the props and `muzzle.glb` come from the
  Venetian Hunt scene, the props from the Creator Hub asset packs; `shot.mp3` is
  the editor's CC0 `cannon` sound (rubberduck, OpenGameArt; see
  `packages/ui/src/sounds/CREDITS.md`).
- **task-point** ("Task Point") — a nearby E or touch action. Independent points
  can require, consume and grant named resources for one player or the team.
  Use `after` for a prerequisite name, `choice` for an exclusive group and
  `finish` for a winning action. The server checks range, cooldown, cost and
  prior use. The prompt shows missing requirements. Set `replayVerb` on a finish
  for personal or team replay. Use `afterWin` to unlock a different action on a
  later run. Round start clears progress and win history. Set `successClip` to play a
  named animation once on its only direct GLB child. Use the hooks in
  `runtime-modules/tasks.ts` for HUD and lasting visual changes. See the
  [guide](../packages/kit/prefabs/task-point/ai.md).
- **run-progress** ("Run Progress") — independently timed courses, backed by
  server-validated Trigger Area entries. Ordered checkpoints, one pickup per
  collectible, a finish that requires every goal, personal best time and a
  personal restart all share `runtime/runs.ts`. Health & Respawn performs the
  moves, while `runtime/gameHud.tsx` draws controls, progress and results; its
  `hud` param picks the full HUD, one big centred timer, or nothing.
  A missing spawn marker falls back to its area's floor, then to Health &
  Respawn.
  Local entries predict HUD progress and hide collected visuals immediately;
  server state confirms them, and rejection or expiry rolls them back.
  Keep custom-script visuals on plain entities and name them in `collectibleVisuals`
  so updating a Trigger Area cannot remove them.
  Configure named areas and safe markers in its inspector; static geometry
  stays authored and editable. The bundled moving-platform script animates an
  authored platform from the shared clock. Its guide describes the setup and
  the playthrough needed to verify the route.
- **ui-theme** ("UI Theme") — one per scene: an accent color and Dark/Light
  appearance that Run Progress, Announcer and the 2D displays of Game Flow,
  Server Clock and Leaderboard draw with, through `runtime/uiTheme.ts` and
  `runtime/uiComponents.tsx`. Edits preview while paused. Custom HUDs reuse the
  same palette and pass `UI_CANVAS` so they keep clear of the Explorer's
  reserved screen space. Params: `accentColor`, `appearance`.
- **living-hud** ("Living HUD") — health, time, a goal, danger and the results as things instead of
  bars: a vessel that empties, a strip something eats, marks that fill, a curtain and a parcel that
  opens. Its own pictures are candy; the assistant's `draw_living_hud` draws others for a game and
  `art` names them. Client only; the game drives it with `setLivingHud`, `flyToken` and
  `showLivingResult` from its `scripts/hud.tsx`.
- **home-screen** ("Home Screen") — the screen a game opens on: a background, the logo, two characters
  and a button that starts the game, all gently moving. Its own pictures are ice cream in space, with the
  title in words; the assistant's `draw_home_screen` draws others for a game and `art` names them. Client
  only; the game shows it with `showHomeScreen` from its `scripts/home.tsx`, which holds the player still
  until the button is pressed.
- **window** ("Window") — a window on each player's screen, in the "Scene UI"
  group beside the UI Theme and self-driving: a title, text, optional image and
  up to three buttons, drawn by `runtime/screenWindow.tsx` as dcl-one's Modal
  with `DclModal` from `runtime/dclKit.tsx`, the kit of dcl-one components
  (modal, button, tag, progress bar, toast, switch, checkbox, tabs, dropdown,
  input) a script can also build its own UI from. The colors, radii and spacing are `runtime/pure/dclUi.ts`, generated
  from dcl-one `library/ui/foundations` by `scripts/sync-dcl-ui.mjs` (this repo
  only reads dcl-one; a design change arrives by re-running it). Client only, no
  game module, so no Multiplayer Server SDK. A window's id is its entity Name;
  `opens` is the scene start, a Trigger Zone's enter (`zoneBus`, the local
  player only, with `closeOnLeave` on exit) or a script's `openWindow`. One is
  open at a time. A button `close`s it, `open window`s another by Name or
  `stay open`s, and always reaches `onWindowButton`. Every box has a fixed size
  computed from the content (the text's wrapped lines estimated from the font
  size), because the renderer does not grow an auto-height panel around its
  children. On desktop it frees the cursor through `PointerLock` while open, so
  its buttons can be clicked. Params: `title`, `text`, `image`, `size`,
  `opens`, `zone`, `closeOnLeave`, `showClose`, `buttons`.
- **announcer** ("Announcer") — one line on every player's client for a few
  seconds, drawn with `@dcl/sdk/react-ecs`. It registers the single blue handler
  for the `announce` name; green code anywhere calls
  `game.broadcast('announce', { text })`. A moment, never a fact: a player who arrives
  afterwards never sees it. It draws through
  `ReactEcsRenderer.addUiRenderer(this.entity, …)`, which is additive and
  per-entity, so it and admin-tools both draw in one scene with nothing to
  claim. Params: `holdSeconds`, `fontSize`.

- **leaderboard** ("Leaderboard") — `board.glb` (a panel with rounded corners inset in a
  frame, a pill header with a gold star at each side of the title, and two legs, generated by
  `scripts/generate-leaderboard.mjs`) with a `Board Title` text on the header and one
  card per place (rank badge, avatar, name, score), built by `scripts/board-cards.ts`,
  showing one board. Each part of the model is its own node, which the script paints
  in the UI Theme's colours through `GltfNodeModifiers`. A pure reader: it paints whatever sits under the
  `boardKey` it is pointed at in `game.state` and decides nothing, so the board a
  script keeps is the board every player sees and a late joiner gets it from the
  CRDT snapshot. Creators name their own row fields, so a row is anything with a
  player-ish string (`player`/`p`/`address`/`wallet`/`name`) and a number
  (`score`/`points`/`pts`/`value`/`seconds`/`time`/`best`), and shows a row's
  `name`, or a connected player's display name, instead of the wallet; it sorts the rows
  itself, so the writer's order does not matter, and an `asc` board renders its
  scores as m:ss. Two placements on two keys are two boards; two on one key show
  the same places. All-time boards are the documented `game.saved` fold, not a
  store of its own. Params: `title`, `boardKey`, `sort`, `rows`.
- **spawner** ("Spawner") — makes copies of a prefab appear while the game runs:
  on a click, when a player walks into a zone, on a timer, at scene load, or
  when another script asks. **A spot's id is its entity Name**, the same handle
  the creator, the inspector and another script already share, so a lever
  elsewhere calls `requestSpawn('Crate Spawner')` and nothing is wired by hand;
  placement uniquifies Names, so a second "Crate Spawner" is "Crate Spawner 2"
  and gets its own spot. Params: `spawn` (the prefab), `when` (`when clicked` /
  `when a player enters` / `every few seconds` /
  `when a script asks`), `everySeconds`, `hoverLabel`, `atMostAtOnce`,
  `disappearsAfter`, `where` (`at this spawner` / `at the player` / `custom
  spot` — picking custom materializes a "Spawn Spot" child carrying the
  prefab's model, positioned with the gizmos and hidden at runtime in every
  mode; `actions/spawn-spot.ts` owns the gesture, wired from the inspector AND
  the assistant's executor). What sets a spot off is derived from its parent (a
  Trigger Zone parent is the walk-in area, any other parent is the button, no
  parent means the spawner itself is); spread and marker visibility are derived
  too, never params.
  Copies are **client-local**: the trigger fires on this player's game and the
  copy is built right there — nothing crosses the wire, nothing is stored, and
  a fresh play starts with none. Not `requiresSdk` (in an auth-server scene the
  server half stands down whole — every trigger is a player's gesture). Copies
  land at the **world** transform `where` picks — the Spawner's own by default
  (`pure/worldTransform.ts` composes the chain) — with a deterministic offset
  (`pure/spawnScatter.ts` derives the spread from `atMostAtOnce`). The prefab's own script opens the pool
  (`pool(this.spawn, 'seeded')`) rather than a carried module, which is what
  makes the guarantee chips and "Not used yet" read correctly — a `pool()` call
  inside the shared `runtime/` is invisible to the scan. `requestSpawn` /
  `retireSpawned` live in `spawnPoints.ts`, which holds the registry as
  module state. Imports `spawnPoints.ts`, `spawner.ts`, `zoneBus.ts`
  and the modules the pool machinery pulls in. Copies appear **at the
  Spawner** — there is no runtime-computed spawn position. Ships `ai.md`; the
  right-click gesture below is the primary way it gets placed.

- **landscape-\*** (group "Landscape": Snowy Hills, Green Hills, Desert Dunes,
  Tropical Beach, Autumn Forest, Spooky Woods, Volcano, Rocky Canyon, Alien Planet,
  City Skyline) — a scene's surroundings: hills, dunes, cliffs or a skyline along
  every edge of a 2×2 scene, with low-poly trees, rocks, crystals or buildings, and
  a flat 20 m middle at height 0 for the game. No guide: the assistant never places
  them and builds terrain with `addons.terrain` instead, and the Prefabs tab no longer
  offers them (`RETIRED_BUILTINS` in `packages/ui/src/panels/terrain-group.ts`): the
  Terrain card replaces them. They stay in the kit so scenes that placed them keep
  them and still get updates. Generated, not modelled: `node scripts/generate-terrain.mjs` makes
  each from seeded noise, coloured by two small textures baked from its colours (the
  mobile explorer ignores vertex colours), plus an invisible `ground_collider`; the test regenerates
  them and checks the committed files are byte-identical. About 3,000 to 8,400
  triangles plus 1,200 for the collider, 170 to 380 KB.

- **landscape-ocean** ("Ocean") and **island** ("Island") — water games. The
  Ocean is a script and no model: `scripts/ocean.ts` lays the sea of Cozy Fishing
  (`fishing-islands`, `waterPond.ts`) over every parcel in scene.json, wherever the
  Ocean is placed, five see-through layers that bob and drift, the lowest nearly
  opaque as the floor, with a painted texture on phones. The explorer draws its own
  ground at height 0 in every parcel and hides what is under it, so the sea stands
  on it, surface at 1.2 m; players wade. An Island (14 m, palms, a flat top 9 m wide
  at 1.5 m) is the land, as many as a game needs; `scripts/island.ts` rolls Cozy
  Fishing's foam rings (`islands.ts`) off its shore. Every motion is set per frame
  (the mobile client skips TweenSequence) and the layers drift by shrinking, never
  past the scene's edge, which the phone explorer draws. The generator makes the
  sea plane, the island, its foam band (`water/wave.glb`, around its real shore) and
  both thumbnails; `PoolBake_normal.png`, `water.png`, `wave_island_rim.png` and
  `waterNormalHint.gltf` are Cozy Fishing's. Past the scene's edge the explorer
  draws its own ground and the horizon, so the Ocean also walls the scene in: one
  reef piece (`reef/reef_<n>.glb`, two generated variants, 16 m of sandstone
  boulders 10–12 m high with palms, under 500 triangles, an invisible box collider)
  on every outer side of every parcel, its back 0.2 m inside the edge
  (`reefPieces` in `scripts/pure/sea.ts`). It is made for a 6×6 scene. Retired
  with the landscapes: neither the Prefabs tab nor the assistant offers it for new
  ground, which terrain and the Sea build instead.

- **pickup-item** ("Pickup Item") and **work-station** ("Work Station") — things
  a player carries, built on `runtime/carry.ts` over the `game` module, so both
  are `requiresSdk: "auth-server"`, ungrouped (a creator looking for "pick up"
  does not look in Multiplayer Server) and self-driving. The server owns
  `game.state.carry`: which items are away from home and where (a hand, a
  station, the floor, used up), which item sits on each station and its banked
  work. One request name (`carry.act`) carries every player action, refused
  unless the server's view of the player is within the thing's range; one
  broadcast (`carry.event`) tells clients what changed. A player's own action
  is applied at once through `pure/carryPrediction.ts` and rolled back on
  refusal or after 3 s unconfirmed, the Run Progress pattern. The rules both
  sides run are `pure/carryRules.ts`. An item's id is its entity Name, a station's
  is its Name, a kind is a plain word; all three match like zone names. The look
  in a hand, on a station or on the floor is a collider-free copy of the kind's
  Pickup Item model (its GltfContainer or MeshRenderer and Material, children
  included), held with `AvatarAttach` `AAPT_RIGHT_HAND`; a placed "one item" is
  hidden while away. A kind only a station makes gets its look from a Pickup Item
  with `supply: 'look only'`. Supply "endless" mints `<name>#<n>` per pick.
  Stations hold one item: "hold to work" progresses while a player holds F and
  stays near, "timed" progresses alone and chains into the next recipe (so a
  burn is a recipe), `combines` merges a second kind put on top. Every round
  start empties hands and stations. No carry pose: no carry clip ships, and the
  SDK pin has no call to stop a looping emote (the engine has `stopEmote` and
  upper-body masks; a pose needs both reaching the SDK plus a clip).
  For object interactions use native pointer events with hover text and highlighting.
  For actions usable without aiming, `runtime/interactPrompt.ts` puts the nearest
  action or held item hint in the bottom HUD. Phones omit key names. Carry builds
  every verb and notice through the lookup a game gives `setWords` (the text as
  given by default, and when the lookup throws), with the verb or line and the
  kind looked up apart (a line whose words leave out "{item}" names no kind), so
  a language button switches them on the next frame. A refusal that names a kind
  travels as its "{item}" line plus the kind; ids, recipes, events, requests and
  synced state keep the given words. Both prefabs declare E as the phone's main
  button (plus F where used, and jump, which declaring would otherwise hide).
  Spawner copies cannot be pickups: they are client-local and nameless.

- **inventory** ("Inventory") — every player's bag, built on
  `runtime/inventory.ts` over `game` and `carry`, so `requiresSdk:
  "auth-server"`, ungrouped beside the carry cards and self-driving. One per
  scene: a second registration is refused with an error card. The server keeps
  a bag per present player (an ordered list of `{ kind, count }`, kinds matched
  like carry kinds) and publishes them in `game.state.inventory`, keyed by
  wallet. With `keepBetweenVisits` (default) a bag is read from and written to
  `game.playerData` under the key `inventory`, whose write-behind store loads
  the record before a player's first handler and flushes it on leave; off, a
  bag lasts the visit. `emptyEachRound` empties every bag at round start.
  `slots` (kinds at once), `stackSize` (most of one kind) and `accepts` (a kind
  list, empty takes anything) bound what fits; the rules are
  `pure/inventoryRules.ts`, where an add answers how many went in and a remove
  takes all or nothing. `inventory.act` carries the window's two actions:
  `store` moves the held item in through carry's `takeItem`, `take` moves one
  out through `giveItem` into an empty hand, so a Work Station still works on
  it. `inventory.event` tells clients about every add, remove, store and take.
  A bag keeps at most 64 kinds (`kindLimit`, also with `slots` 0), the most
  `readBag` keeps from storage. Every bag rides the one `inventory` state key,
  so it grows with the room: about 4 KB, the dev warning's threshold, at 16
  players with full 8-kind bags, and every bag change shares that key's
  publish budget. The HUD (`runtime/inventoryHud.tsx`) is drawn with the
  Decentraland UI kit (`dclKit.tsx`), like the Wallet: a pill in the right
  column (`inventory-button`: the bag icon, the total, the title and, on
  desktop, the 1 key) and the kit's `DclModal` in the layout's modal slot, a row
  per kind with a Take out button, fitted with `contentHeight`; scene UI does
  not scroll, so it shows 3 kinds a page on a phone and 8 on desktop with
  arrows to the rest. Desktop captures
  the cursor for the camera and scene UI can't be clicked while it is, so the
  bag opens with the 1 key (`IA_ACTION_3`, declared as a touch button with the
  `bag` action icon on phones), frees the cursor through `PointerLock` while
  open and captures it again on close when it was. No client prediction: the
  window follows the published state. Params: `slots`, `stackSize`, `accepts`,
  `keepBetweenVisits`, `emptyEachRound`, `title`, `storeVerb`, `takeVerb`,
  `emptyText`, `fullText`, `handsFullText`, `emptyHandsText`.
- **wallet** ("Wallet") — every player's in-game money, built on
  `runtime/wallet.ts` over `game`, so `requiresSdk: "auth-server"`, ungrouped
  and self-driving. One per scene: a second registration is refused with an
  error card. The server keeps a wallet per present player (an ordered list of
  `{ currency, amount }`, currencies matched trimmed and case-insensitively,
  whole amounts up to 10^12, at most 16 currencies) and publishes them in
  `game.state.wallet`, keyed by wallet address. With `keepBetweenVisits`
  (default) it is read from and written to `game.playerData` under the key
  `wallet`; a first visit (no saved record) starts at `startingAmount`, a saved
  empty wallet stays empty. `resetEachRound` puts every present player back to
  `startingAmount` at round start. `giveMoney` answers how much went in,
  `spendMoney` takes all or nothing; both touch only a present player, so an
  award to one who left never replaces what they saved. The rules are
  `pure/walletRules.ts`. `wallet.event` tells clients about every earn, spend
  and reset; the HUD (`runtime/walletHud.tsx`) is drawn with the Decentraland UI kit
  (`dclKit.tsx`): a brand pill in the right column (`wallet-money`) with a
  coin, the amount and the currency, and a `showDclToast` "+10 Coins" on the
  player's own earn; both follow a placed UI Theme.
  Params: `currency`, `startingAmount`, `keepBetweenVisits`, `resetEachRound`,
  `showOnScreen`, `label`.
- **sell-point** ("Sell Point") — a market stall that buys the held item
  (`models/stall.glb`, made by `scripts/generate-sell-point.mjs`: a counter
  whose top is at the 1.05 m `itemHeight`, a striped awning, gold coins), built on
  carry's `registerStation` in `counter` mode with `accepts` set to the kinds
  its `prices` list ("Gold Ore > 10, Wood > 2", parsed by `parsePrices` in
  `pure/walletRules.ts`; an unreadable entry, or no price at all, is an error
  card). So the prompt, the range, the phone buttons and "does not go here"
  are carry's. On the server it listens to its own station's `put`, takes the
  item back off with `takeFromStation` and pays the price with `giveMoney`, in
  `currency` or the Wallet's (`scripts/pure/sale.ts`, tested on its own). When
  nothing was paid (no Wallet, a balance at its ceiling) the item goes back to
  the seller's hand with `giveItem`, else onto the counter, and an error card
  says why. A price must be 1 or more. Carry's station error cards say "Sell
  Point" (`StationSpec.label`). `requiresSdk: "auth-server"`, self-driving,
  needs a Wallet. Params: `prices`, `currency`, `sellVerb`, `takeVerb`, `range`.
- **shop** ("Shop") — a shop stand where players spend the Wallet's money
  (`models/shop.glb`, made by `scripts/generate-shop.mjs`: the Sell Point's
  counter under a blue awning, with a shelf of goods), built on
  `runtime/shop.ts` over `game`, `wallet`, `inventory` and `carry`. Its `items`
  are a price list read by `parsePrices`. E beside it opens its window
  (`runtime/shopHud.tsx`, `dclKit`'s modal: a row per item with a coin, its
  price and a Buy button faded while the player cannot afford it; 3 a page on a
  phone, 5 on desktop). Buy sends one `shop.buy` request; the server checks the
  player is present and in range, then settles it with `settlePurchase`
  (`pure/shopRules.ts`): the item is for sale, a Wallet is placed, the player
  has the whole price and somewhere to put it (the bag when an Inventory is
  placed and has room, else an empty hand), and only then spends and hands
  over, giving the money back if the hand-over fails. `onPurchase` tells server
  scripts. Its `models` ("Torch > models/torch.glb", read by `parseLooks`) set
  each item's look in a hand with carry's `setKindLook`; `torch.glb` and
  `pickaxe.glb` come from the same generator, centred on their grip.
  Its `upgrades` ("Better Pickaxe > 50 / 120 / 300", read by `parseUpgrades` in
  `pure/upgradeRules.ts`) sell levels a player keeps: each follows the items as a
  row with its name over the player's level (`levelText`, "Level 1/3"), the next
  level's price and an `upgradeVerb` button, `maxText` at the last level. The same `shop.buy`
  request settles one with `settleUpgrade` (a Wallet, not at the last level, the
  whole price, then spend and raise, refunding if the level cannot be stored).
  Levels live in `runtime/upgrades.ts`: `game.playerData` key `upgrades` for
  present players, published as `game.state.upgrades`, told as `upgrades.event`.
  `requiresSdk: "auth-server"`, self-driving, needs a Wallet. Params: `items`,
  `models`, `upgrades`, `currency`, `title`, `openVerb`, `buyVerb`,
  `upgradeVerb`, `notEnoughText`, `fullText`, `cannotBuyText`, `maxText`,
  `levelText`, `range`.
- **daily-reward** ("Daily Reward") — a treasure chest that pays each player
  once a day (`models/chest.glb`, made by `scripts/generate-daily-reward.mjs`: a
  wooden chest with a rounded lid and gold bands on a stone plinth), built on
  `runtime/dailyReward.ts` over `game` and `wallet`. Its `rewards` ("50 / 75 /
  100 / 150 / 200", read by `parseRewards`) are what each day in a row pays, the
  last repeating. E beside it sends one `daily.claim` request; the server checks
  the player is present and in range, then settles it with `settleClaim`
  (`pure/dailyRules.ts`): a claim waits `hours` (one minute at least) since the last, one within twice
  that keeps the streak and a later one starts over at day 1; the record is
  written first and put back if the payment fails, so a claim pays once. Each
  player's records live in `game.playerData` under `daily`, by reward Name, and
  are published in `game.state.daily` so a line over the chest shows the day's
  reward or a countdown. `onDailyClaim` tells server scripts. `requiresSdk:
  "auth-server"`, self-driving, needs a Wallet. Params: `rewards`, `currency`,
  `hours`, `claimVerb`, `readyText`, `waitText`, `claimedText`, `notNowText`,
  `range`.

  The coin prefabs meet in the **Gold Mine** example,
  `packages/kit/templates/mining/`: a whole scene folder, opened with Import → A
  scene folder (every new scene is still Blank). Two Resource Nodes give Gold
  Ore with `fasterWith` "Better Pickaxe", a Sell Point buys it at 10, a Shop
  sells a Torch (into the Inventory's bag) and the upgrade at 30 / 80 / 200,
  and a Daily Reward pays every 24 hours, with no script of its own. It was
  placed and exported from the editor, plus the `inspector::SceneMetadata` row
  the editor does not save. `packages/kit/src/mining-template.test.ts` keeps its
  params agreeing (the stall buys what the rocks give, the shop sells the
  upgrade they name, the chest is on 24 hours, nothing within another's range)
  and its prefabs at the kit's versions. Being an export, it carries copies of
  its prefabs and of the runtime modules they use: `node
  scripts/sync-mining-template.mjs` rewrites them from the masters, and
  `scripts/sync-mining-template.test.mjs` fails while they differ, so a master
  edit reaches the example in the same change.
- **resource-node** ("Resource Node") — a rock, tree or fishing spot players
  gather from, built on `runtime/harvest.ts` over `game` and `carry`, so
  `requiresSdk: "auth-server"`, ungrouped beside the carry cards and
  self-driving. A node's id is its entity Name. E (the phone's main button,
  only while the hand is empty) sends one `harvest.act` request; the server
  records the one gatherer in `game.state.harvest` and, on a 0.1 s tick, hands
  the node's kind over with carry's `giveItem` once the player has stayed
  within range for `seconds`. Walking away or leaving cancels without using
  anything, and so does a hand that filled meanwhile. After `uses` the node is
  empty until `respawnSeconds` pass or the next round starts. By default
  (`whenEmpty: "show timer"`) it stays in place and solid under a billboard
  `TextShape` counting down from the server's `backAt` (`emptyText`, or
  `emptyRoundText` when it only returns with a round), because a node that
  vanished silently read as broken in the first playtest. `"hide"` hides it and
  drops its own collider (MeshCollider and the GltfContainer masks, restored on
  return).
  There is no client prediction: the bar follows the server's `since` on the
  shared clock, so it starts one round trip after the press. Hold is not used
  because the prompt only holds the secondary button, and E is the phone's
  main one. The rules are `pure/harvestRules.ts`; `harvest.event` tells
  clients about every gather, empty and return. A player gathers one node at a
  time, and `refillNode` keeps a gather in progress.
  It ships as an example for gold ore (a generated `models/rock.glb` with a
  `models/ore.glb` lump for the hand, `scripts/generate-resource-node.mjs`) that
  the assistant is told to replace for any other node; the scene check
  `resource-node-still-example` warns of a node that gives another kind but
  keeps the rock or the lump. The look in the hand is `heldModel`, set with
  carry's `setKindLook` and held by its origin at `PALM_OFFSET`; a Pickup Item
  of the kind overrides it. `held-model-off-hand` measures every held model
  (`storedModelBox`) and warns of one off-centre or too big.
  How gathering feels lives in `runtime/gatherFeel.ts`, on each client from the
  published state: the player turns to the node (`movePlayerTo`), the `tool`
  hangs off the right-hand anchor, the `swingEmote` loops once they stand
  still, and each blow plays `hitSound` and a burst of `chipColor` chips timed
  to the emote's impact (0.55 s into each 1.03 s swing); the item lands with
  `doneSound` and the `takeEmote`. The explorer draws nothing of a scene's first
  particle system, so an invisible burst goes first when a gather starts.
  Params: `kind`, `gatherVerb`, `seconds`, `uses`, `respawnSeconds`,
  `whenEmpty`, `emptyText`, `emptyRoundText`, `range`, `barHeight`,
  `heldModel`, `tool`, `swingEmote`, `takeEmote`, `hitSound`, `doneSound`,
  `chipColor`, `fasterWith`, `fasterPercent`. With `fasterWith` naming an
  upgrade a Shop sells, the server reads the gatherer's level as they start and
  stores their own gather length in the node's row (`ms`, from `fasterMs`:
  `fasterPercent`% faster per level, never under 0.2 s); the bar and the
  hand-over follow it. The default swing has faster copies
  (`emotes/Mine_{150,200,250}_emote.glb`, `scripts/generate-fast-swings.mjs`
  divides its keyframe times): `pickSwing` (`pure/harvestRules.ts`) picks the fastest one
  that does not outrun the gather and times the strikes to it. A gather takes
  5 s by default and an upgrade 50% a level (5, 3.3, 2.5, 2 s).

**Right-click → Add a spawner.** The one gesture that configures a prefab for
you (`actions/prefabs.ts` `uiAddSpawnerFor`, the menu item directly under
*Create prefab…*): it resolves the `spawner` slug through the same
`resolvePrefabSource` path as a manual drop (so a project that has forked
`custom/spawner/` gets its own copy, not the built-in), places it, parents it to
the clicked entity with **one explicit Transform write** of
`{position 0,0,0, rotation identity, scale 1, parent}` — `reparentEntitiesTo`
preserves world placement and would have left the Spawner at the camera drop
point — and pre-sets its settings from what was clicked: a `TriggerArea`
entity gets `when: 'when a player enters'` + `insideZone: <that entity's Name>`,
anything else gets `when: 'when clicked'` + `clickable: <that entity>`. The
whole post-placement half is one `withHistorySuppressed` batch pushed as a
single `HistoryEntry[]`, so ⌘Z restores a plain freshly-placed Spawner in one
press instead of unwinding twenty writes.

## The admin-tools prefab

The first built-in prefab is a port of the Creator Hub's `admin_toolkit` smart
item: one entity carrying `asset-packs::AdminTools` (config, edited through the
Admin Tools inspector view) and `asset-packs::Script` pointing at
`{assetPath}/scripts/admin.tsx`.

```
packages/kit/prefabs/admin-tools/
  data.json          origin builtin; requiredPermissions USE_FETCH, USE_WEB3_API,
                     USE_WEBSOCKET, ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE
  composite.json     one entity "0", no Transform
  icons/             panel chrome + one subfolder per tab
  scripts/
    admin.tsx        panel shell: tab bar, chrome, admin gating, the ONLY
                     function-valued export in the module
    types.ts         TabProps / TabSpec — the contract every tab implements
    state.ts         mutable panel state; react-ecs re-renders off it each frame
    components.ts    the asset-packs components the prefab touches
    api.ts           endpoints + the signedFetch wrapper
    actions.ts       ~150-line local action dispatcher (not the Hub's interpreter)
    message-bus.ts   wallet-validated comms commands + per-frame revert
    icons.ts         iconPath()/createIcons() — every texture path in the prefab
    ui.tsx           shared react-ecs primitives
    tabs/*.tsx       one file per tab, each exporting a TabComponent and a TabSpec
```

Adding a tab is adding a file under `tabs/` and listing its `TabSpec` in
`admin.tsx`'s `TABS` array.

Things worth knowing before touching it:

- **sdk-commands picks the script class with
  `Object.values(module).find(exp => typeof exp === 'function')`.** `admin.tsx`
  must keep exporting exactly one function-valued binding, and must not export a
  `start` function (that switches the runtime to functional-script mode).
- **The `src` constructor argument is the script's *directory*, not its file
  path.** `assetBase()` handles both; the shell derives the prefab root from it
  and passes it to every tab as `TabProps.assetBase`. Tabs build texture paths
  with `iconPath(base, 'video/eye.png')` — never hardcode `icons/`, or the second
  copy (`custom/admin-tools_2/`) loses its textures.
- **The announcement overlay renders for every player**, outside the admin gate;
  the panel itself is inside it. `admin.tsx`'s `render()` mounts
  `<AnnouncementOverlay/>` unconditionally and `this.panel(...)` only for admins.
- **Admin gating** is `signedFetch /scene-admin`, with everyone an admin in local
  preview (Hub precedent — without it the panel is untestable offline).
- **The panel is scene-wide, and so is everything `start()` registers**: one
  comms bus, one synced video state under a fixed sync id, one drain system the
  engine refuses to add twice. A module-scope `started` flag stops a second
  item with a console line naming the fix (delete it) instead of throwing.
- **Endpoints are hardcoded** (`comms-gatekeeper.decentraland.<org|zone>`)
  exactly as they are in the Hub runtime, with the org/zone switch driven by the
  realm's network id.
- **The Smart Items tab runs** `play_animation`, `play_sound`, `set_visibility`,
  `set_state`, `play_video_stream` and `call_script_method`. The last is what
  Creator Hub's script-backed smart items (doors, buttons, levers, platforms,
  seats) author on their Actions since creator-hub#1667: `actions.ts` looks the
  instance up in `globalThis.__DCL_SCRIPT_INSTANCES__` by `<entity>:<scriptPath>`
  (a payload still holding `{assetPath}/` matches the entity's script with that
  file name) and calls `methodName` with `params` positionally.
- **No Rewards tab.** Creator Hub dropped its Rewards control (creator-hub#1748;
  rewards live in the `wearable_dispenser` smart item now), and so did this
  panel. `rewardsControl` stays in the `asset-packs::AdminTools` schema and in the
  inspector's write, unedited, because placed items carry it.
- **Not ported:** the DCL Cast presentation-bot flow (this SDK pin exposes only
  `getActiveVideoStreams` from `~system/CommsApi` — no pub/sub transport).
- **Creator Hub's own Admin Tools is a script now** (creator-hub#1748): its
  `admin_toolkit` carries `asset-packs::Script` with `AdminTools.ts` and no
  `asset-packs::AdminTools` component, so a scene made with it opens here as a
  Script card whose object and list params the inspector edits directly (see
  `packages/ui/src/script/parser.ts`), not in the Admin Tools view.
- **`asset-packs::AdminTools` is deliberately absent from `ALLOWED_COMPONENTS`,**
  so it stays out of the Add-Component picker: the config with no `admin.tsx`
  behind it would do nothing. The inspector still renders it for placed prefabs.
- `packages/kit/prefabs/tsconfig.json` type-checks the prefab scripts against
  `@dcl/sdk` as part of the kit workspace `typecheck`, so drift is caught here
  rather than in a creator's project.
