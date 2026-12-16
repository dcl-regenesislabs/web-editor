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

## Where the editor's clips came from

The first four (`Pickup_Floor`, `Pickup_Table`, `swim`, `tread_water`) are the kit's own prefab clips. The rest were
collected from `_emote.glb` files across `decentraland/*`, `decentraland-scenes/*` and `dcl-regenesislabs/*`
(scanned 2026-12-15), keeping one copy per hash and leaving out what Creator Hub's pack or the built-ins already
cover. Each was played on an avatar in the editor (2026-12-16) and described from what the body does.
`Pose_Win` shipped with a second, one-frame `StartingPose_Avatar` animation that the explorer played instead of
the jump; it was removed from the file, which is why its hash differs from the source repo's.

| File | Taken from |
|---|---|
| `hold_rifle_emote.glb` | decentraland/cs-1.6 |
| `hold_pistol_emote.glb` | decentraland/cs-1.6 |
| `hold_dual_emote.glb` | decentraland/cs-1.6 |
| `Rifle_Idle_emote.glb` | agustincarriso/save-the-plaza |
| `BubbleShooter_emote.glb` | decentraland/sdk7-test-scenes |
| `SwordSlash_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash1_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash2_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash3_emote.glb` | decentraland-scenes/horsemans_night |
| `ShoulderPush_emote.glb` | dcl-regenesislabs/Slide-Maze |
| `ShoulderPushFast_emote.glb` | dcl-regenesislabs/Slide-Maze |
| `RageThrow_emote.glb` | decentraland-scenes/snowball-arena-sdk7 |
| `GiantHold_emote.glb` | decentraland-scenes/snowball-arena-sdk7 |
| `GiantThrow_emote.glb` | decentraland-scenes/snowball-arena-sdk7 |
| `ThrowBall_UpperBody_emote.glb` | dcl-regenesislabs/wordcubes |
| `Snowball_Throw_emote.glb` | decentraland/sdk7-test-scenes |
| `Snowball_Make_emote.glb` | decentraland/sdk7-test-scenes |
| `Frozen_emote.glb` | decentraland-scenes/snowball-arena-sdk7 |
| `Pose_Win_emote.glb` | decentraland-scenes/lan-party-2025 |
| `Fist_Pump_Long_emote.glb` | decentraland-scenes/lan-party-2025 |
| `Fist_Pump_Short_emote.glb` | decentraland-scenes/lan-party-2025 |
| `Pose_emote.glb` | decentraland/sdk7-test-scenes |
| `Run_emote.glb` | agustincarriso/dcl-soccer-prototype |
| `Walk_emote.glb` | agustincarriso/dcl-soccer-prototype |
| `Walk_Casual_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `Idle_Casual_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `Dive_Left_emote.glb` | agustincarriso/dcl-soccer-prototype |
| `Dive_Right_emote.glb` | agustincarriso/dcl-soccer-prototype |
| `Float_emote.glb` | decentraland-scenes/lan-party-2025 |
| `Float_Prop_emote.glb` | decentraland-scenes/lan-party-2025 |
| `Float_Bob_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `CoolIdle_emote.glb` | decentraland-scenes/snowball-arena-sdk7 |
| `Mine_emote.glb` | dcl-regenesislabs/web-editor (resource-node) |
| `Hold_emote.glb` | dcl-regenesislabs/wordcubes |
| `Hold_Long_emote.glb` | dcl-regenesislabs/marsh-colony |
| `Hold_Pet_emote.glb` | dcl-regenesislabs/marsh-colony |
| `CarryBasket_emote.glb` | decentraland-scenes/fishing-islands |
| `CatchBasket_emote.glb` | decentraland-scenes/fishing-islands |
| `Mopping_emote.glb` | dcl-regenesislabs/cleantheclub-fork |
| `Button_Front_Left_emote.glb` | dcl-regenesislabs/marsh-colony |
| `Hug1_emote.glb` | decentraland-scenes/dcl_art_week_2025_a20 |
| `Hug2_emote.glb` | decentraland-scenes/dcl_art_week_2025_a20 |
| `Hug_Short_emote.glb` | decentraland-scenes/wellness_week_2024_p4 |
| `CoinToss_emote.glb` | decentraland-scenes/dcl_music_fest_2024_art_5 |
| `Juggle_emote.glb` | decentraland/sdk7-test-scenes |
| `Flag_Wave_emote.glb` | decentraland/dcl-one (docs) |
| `Throw_Money_emote.glb` | decentraland/dcl-one (creators-e2e) |
| `Catwalk_Simple01_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Simple02_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Simple03_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Simple04_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Simple05_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Moderate01_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Moderate02_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Moderate03_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Moderate04_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |
| `Catwalk_Moderate05_emote.glb` | dcl-regenesislabs/Genesis-Plaza-2025 |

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
