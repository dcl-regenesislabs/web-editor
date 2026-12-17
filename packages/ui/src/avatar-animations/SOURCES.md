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
   Every deploy carries the whole folder, so it stays under 20 MiB in all (11.2 MiB on 2026-12-16); past that,
   trim or move clips out before adding more.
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
cover. The clips are Decentraland Foundation and RGL work, cleared with them for use in the editor and in the
scenes creators publish with it. A source that is not a public repository is named by its owner. Each was
played on an avatar in the editor (2026-12-16) and described from what the body does.
`Pose_Win` shipped with a second, one-frame `StartingPose_Avatar` animation that the explorer played instead of
the jump; it was removed from the file, which is why its hash differs from the source repo's.

| File | Taken from |
|---|---|
| `hold_rifle_emote.glb` | decentraland/cs-1.6 |
| `hold_pistol_emote.glb` | decentraland/cs-1.6 |
| `hold_dual_emote.glb` | decentraland/cs-1.6 |
| `Rifle_Idle_emote.glb` | RGL internal scene (Save the Plaza) |
| `BubbleShooter_emote.glb` | decentraland/sdk7-test-scenes |
| `SwordSlash_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash1_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash2_emote.glb` | decentraland-scenes/horsemans_night |
| `SwordSlash3_emote.glb` | decentraland-scenes/horsemans_night |
| `ShoulderPush_emote.glb` | dcl-regenesislabs/Slide-Maze |
| `ShoulderPushFast_emote.glb` | dcl-regenesislabs/Slide-Maze |
| `RageThrow_emote.glb` | Decentraland Foundation scene (Snowball Arena) |
| `GiantHold_emote.glb` | Decentraland Foundation scene (Snowball Arena) |
| `GiantThrow_emote.glb` | Decentraland Foundation scene (Snowball Arena) |
| `ThrowBall_UpperBody_emote.glb` | dcl-regenesislabs/wordcubes |
| `Snowball_Throw_emote.glb` | decentraland/sdk7-test-scenes |
| `Snowball_Make_emote.glb` | decentraland/sdk7-test-scenes |
| `Frozen_emote.glb` | Decentraland Foundation scene (Snowball Arena) |
| `Pose_Win_emote.glb` | Decentraland Foundation event scene (LAN Party 2025) |
| `Fist_Pump_Long_emote.glb` | Decentraland Foundation event scene (LAN Party 2025) |
| `Fist_Pump_Short_emote.glb` | Decentraland Foundation event scene (LAN Party 2025) |
| `Pose_emote.glb` | decentraland/sdk7-test-scenes |
| `Run_emote.glb` | RGL internal scene (soccer prototype) |
| `Walk_emote.glb` | RGL internal scene (soccer prototype) |
| `Walk_Casual_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `Idle_Casual_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `Dive_Left_emote.glb` | RGL internal scene (soccer prototype) |
| `Dive_Right_emote.glb` | RGL internal scene (soccer prototype) |
| `Float_emote.glb` | Decentraland Foundation event scene (LAN Party 2025) |
| `Float_Prop_emote.glb` | Decentraland Foundation event scene (LAN Party 2025) |
| `Float_Bob_emote.glb` | dcl-regenesislabs/jaws-on-the-grid-halloween-jam |
| `CoolIdle_emote.glb` | Decentraland Foundation scene (Snowball Arena) |
| `Mine_emote.glb` | dcl-regenesislabs/web-editor (resource-node) |
| `Hold_emote.glb` | dcl-regenesislabs/wordcubes |
| `Hold_Long_emote.glb` | dcl-regenesislabs/marsh-colony |
| `Hold_Pet_emote.glb` | dcl-regenesislabs/marsh-colony |
| `CarryBasket_emote.glb` | Decentraland Foundation scene (Fishing Islands) |
| `CatchBasket_emote.glb` | Decentraland Foundation scene (Fishing Islands) |
| `Mopping_emote.glb` | RGL internal scene (Clean the Club) |
| `Button_Front_Left_emote.glb` | dcl-regenesislabs/marsh-colony |
| `Hug1_emote.glb` | Decentraland Foundation event scene (Art Week 2025) |
| `Hug2_emote.glb` | Decentraland Foundation event scene (Art Week 2025) |
| `Hug_Short_emote.glb` | Decentraland Foundation event scene (Wellness Week 2024) |
| `CoinToss_emote.glb` | Decentraland Foundation event scene (Music Festival 2024) |
| `Juggle_emote.glb` | decentraland/sdk7-test-scenes |
| `Flag_Wave_emote.glb` | decentraland/dcl-one (docs) |
| `Throw_Money_emote.glb` | decentraland/dcl-one (creators-e2e) |
| `Catwalk_Simple01_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Simple02_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Simple03_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Simple04_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Simple05_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Moderate01_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Moderate02_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Moderate03_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Moderate04_emote.glb` | RGL, Genesis Plaza 2025 |
| `Catwalk_Moderate05_emote.glb` | RGL, Genesis Plaza 2025 |

### Second batch (2026-12-16)

A rescan of the same orgs that also matched `_Emote.glb` and other spellings found 216 distinct clips; these 4 are
the ones a game would use that the library, Creator Hub's pack and the built-ins did not already have (fishing,
potion effects, pick-up, the hammer whack and roasting over a fire were already in Creator Hub's pack, the last one
with its stick). A bowling clip was left out: its scene is a third-party creator's, not cleared to ship here. Each was played on an avatar in
the editor and described from what the body does; `Hammer_Idle` animates a prop node but ships no prop mesh.
`Super_Power_Up`'s animation was renamed to `Super_Power_Up_Avatar`, so its hash differs from the source's.

| File | Taken from |
|---|---|
| `Hammer_Idle_emote.glb` | Decentraland Foundation, Genesis Plaza (fishing and crafting games) |
| `Zombie_emote.glb` | Decentraland Foundation, Genesis Plaza (Halloween event) |
| `Cake_emote.glb` | Decentraland Foundation, Genesis Plaza (party kit) |
| `Super_Power_Up_emote.glb` | Decentraland Foundation event scene (Art Week 2025) |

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
