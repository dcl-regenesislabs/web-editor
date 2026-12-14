# Avatar animation catalog

`search_animations` searches three sources, merged in `index.ts`. `catalog.test.ts` holds every entry to the
rules below, so a mistake fails `npm run validate` instead of an import.

| File | Source | How a scene plays it |
|---|---|---|
| `builtin.json` | Emotes the explorer resolves by id (`base-emotes`, `base-scene-emotes`) | `triggerEmote({ predefinedEmote: id })`, nothing imported |
| `library.json` | Clips the editor ships: `packages/kit/animations/` | imported to `animations/`, then `triggerSceneEmote` |
| `catalog.json` | Creator Hub's Avatar Animations pack | imported to `animations/`, then `triggerSceneEmote` |

## Adding a clip (`library.json`)

1. Put the clip in `packages/kit/animations/<Name>_emote.glb`: one binary GLB on the Decentraland avatar
   skeleton, its animation inside, no external files, at most 5 MB. The web build copies the folder beside
   the bundle (`packages/web/scripts/build.mjs`) and the editor fetches a clip only when it is imported.
2. Add its entry to `library.json`: `ref` (`editor:<snake_name>`), `name`, `category` (`actions`,
   `movement`, `combat`, `reactions`, `expressions`, `sitting`…), `seconds`, `loop`, `description`, `tags`,
   `filename` and `sha256` (`sha256sum packages/kit/animations/<file>`).
3. Run `npm test -- avatar-animations`.

The description is what the assistant chooses by, and the clip's name is not enough ("hammer" is a dance
among the built-ins). Write what the body does, watched: which hands, how high, whether the avatar stays
in place, where it ends. Tags are the words a game would use for that action ("get hit", "die", "celebrate");
`search.ts` adds synonyms for the common ones. Only add a clip whose license lets creators publish it in
their scenes, and note where it came from in the commit.

## Built-ins (`builtin.json`)

The ids are the ones `peer.decentraland.org/content/entities/active` answers under
`urn:decentraland:off-chain:base-emotes:<id>` or `urn:decentraland:off-chain:base-scene-emotes:<id>`
(checked 2026-12-14), which is where the bevy explorer looks a bare name up
(`crates/collectibles/src/emotes.rs`). Five ids the Unity explorer embeds (`crafting`, `handsintheair`,
`Victory`, `Waving`, `fistpump_short`) are not there and are left out. The loop flags are the catalyst's.
Descriptions of the social emotes come from their names and the SDK skills, not from watching each one.

## Creator Hub (`catalog.json`)

`catalog.json` records the 45 downloadable clips in the Creator Hub Avatar Animations
pack, as listed in `avatar-animations/references/animation-catalog.md` from
[Decentraland SDK skills, revision 5bfec62](https://github.com/decentraland/sdk-skills/tree/5bfec62d8a72ea25de187d861a64b16e62c0fbf2).
The same reference is pinned in `packages/service/skills/sdk-skills.json`.

Assets are downloaded from `builder-items.decentraland.org/contents/<hash>` only
when imported. This package includes catalog metadata, not the animation binaries.
SHA-256 values come from raw content CIDs, or from the downloaded file for the eight
DAG-PB CIDs. A source catalog update requires reviewing refs, filenames,
descriptions and byte hashes; keep `_emote.glb` filenames and unique local paths.

## For every source

Imports verify the file bytes, cap downloads at 5 MB and reject external GLB dependencies.
Descriptions and durations aid selection. They do not certify a pose, looping
behavior, avatar retargeting or runtime support. The imported `Crafting` clip has
stationary hold/release evidence in the project's desktop and mobile browser trials;
other clips still require inspection when used.
