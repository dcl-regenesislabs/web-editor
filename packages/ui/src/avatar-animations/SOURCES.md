# Avatar animation catalog

`catalog.json` records the 45 downloadable clips in the Creator Hub Avatar Animations
pack, as listed in `avatar-animations/references/animation-catalog.md` from
[Decentraland SDK skills, revision 5bfec62](https://github.com/decentraland/sdk-skills/tree/5bfec62d8a72ea25de187d861a64b16e62c0fbf2).
The same reference is pinned in `packages/service/skills/sdk-skills.json`.

Assets are downloaded from `builder-items.decentraland.org/contents/<hash>` only
when imported. This package includes catalog metadata, not the animation binaries.
SHA-256 values come from raw content CIDs, or from the downloaded file for the eight
DAG-PB CIDs. Imports verify the file bytes, cap downloads at 5 MB and reject external
GLB dependencies. A source catalog update requires reviewing refs, filenames,
descriptions and byte hashes; keep `_emote.glb` filenames and unique local paths.

Descriptions and durations aid selection. They do not certify a pose, looping
behavior, avatar retargeting or runtime support. The imported `Crafting` clip has
stationary hold/release evidence in the project's desktop and mobile browser trials;
other clips still require inspection when used. Built-in emote names are a separate
runtime capability and are not substituted for these files.
