# tower-of-madness — the build guide, as a scene that runs

Tower of Madness (docs/BUILD-A-MULTIPLAYER-GAME.md) as what a creator would have
on disk at the end of the build: five kit prefabs placed, eleven chunk prefabs
created, one Trigger Area named **Start**, and an `src/scripts/` tree of four
attached scripts plus five files nothing attaches (`race-ui.ts` and `pure/*`).

Its consumers:

| consumer | what it proves |
|---|---|
| `packages/kit/src/tower-of-madness.test.ts` | the loop runs — the tower stacks the chunks the seed asked for, a finish is validated in the game and refused when it should be, the boards come out of a closed round. Real `game` module, mocked engine, in the `npx vitest run` gate. |
| `packages/ui/src/prefabs/tower-fixture.test.ts` | every attached script exports exactly one class, so the SDK runner cannot construct a helper. |
| `packages/ui/src/features/editor/scene-check-spawner.test.ts` | the Spawner scene checks say nothing about the walkthrough's own scripts and chunks. |
| `packages/kit/fixtures/tower-of-madness/tsconfig.json` | the scripts compile against the real SDK signatures. Runs inside `npm run typecheck -w @dcl-editor/kit`. |

## Files

| file | what it is |
|---|---|
| `scripts/` | the creator's `src/scripts/` tree, verbatim. `tower-builder.ts`, `madness-race.ts`, `round-results.ts`, `clock-board.ts` are attached to entities; `race-ui.ts` and `pure/*` are imported by them. |
| `scripts/tower-probe.ts` | an observer that publishes what the server did, as log lines and TextShapes, for a run in a real scene to read. Not part of the game. |
| `scripts/runtime/*.ts` | **repo-only stand-ins.** One line each, re-exporting `packages/kit/runtime-modules/`. In a real scene the editor writes these files itself the moment a script says `import { game } from './runtime/game'`; here they are what points tsc and vitest at the shipped masters. A scene built from the fixture must not copy this directory: the module has to come from the editor's generation pass. |
| `prefabs.json` | the prefab folders. Five `builtin` entries are copied straight out of `packages/kit/prefabs/`, so a kit prefab changing shape changes this scene. The eleven chunks are a table of ids, kinds and the shared height; no folder ships for them. |
| `scene-composite.json` | `assets/scene/main.composite` — the plinth, the Start gate, the Tower anchor, the placed kit, the two boards, the clock sign, and every Script row with its params. |
| `composite-fragment.json` | entity 527: the observer's Script row. |

## The chunks are placeholders

This repo ships no tower models, and no chunk folders: a chunk is a row in
`prefabs.json` (id, name, `kind`), meant as a floor slab plus four stepping
blocks in a per-kind pattern. **Which** chunk stands on **which** floor is
what everything here measures, and that is unaffected: make the eleven chunk
prefabs from real GLBs and every claim reads the same.

## Numbers, and where they come from

- **Round length is 60 s** (`round-results.ts`'s `roundSeconds` param) with a 5 s
  break, short enough to watch a whole round close. Game Flow's
  own round length is the 180 s ceiling above it. Both are the guide's own
  numbers — the settings table in its "Set the params" step carries these.
- **Chunk height is 6 m and the base sits at y=2**, the top of the plinth. The
  original scene's 10.821 m came from its models.

## Running it

```sh
npx vitest run packages/kit/src/tower-of-madness.test.ts   # the loop
```
