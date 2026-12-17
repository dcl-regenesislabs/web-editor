# Gold Mine

A mining game made only from built-in prefabs and their params, no scripts of its own:
mine gold ore, sell it for coins, buy a better pickaxe, mine faster, and come back every
day for the chest.

Open it in the editor with **Create → Import → A scene folder** (pick this folder), or zip
it and use **Import → A .zip file**. Press Play and walk forward from the spawn.

| Entity | Prefab | What it does here |
| --- | --- | --- |
| Wallet | Wallet | Every player's Coins, shown top right and kept between visits. |
| Gold Rock, Gold Rock 2 | Resource Node | Press E with empty hands: 5 s of swinging gives one Gold Ore. Three uses each, back 30 s after running out. Mines faster with each level of **Better Pickaxe** (50% per level: 5 s, 3.3, 2.5, 2 s). |
| Ore Buyer | Sell Point | Press E holding Gold Ore: 10 Coins. |
| Tool Shop | Shop | Press E: a Torch for 20 (into the bag), and the **Better Pickaxe** upgrade, 30 / 80 / 200 Coins for levels 1 to 3, kept between visits. |
| Inventory | Inventory | Every player's bag (press 1): where a bought Torch goes, kept between visits. |
| Daily Chest | Daily Reward | Press E once every 24 hours: 50, 75, 100, 150, then 200 Coins a day while the streak lasts. Missing a day starts it over. |

The first pickaxe costs three trips from rock to stall. The Multiplayer Server decides every
sale, purchase and claim, and saves each player's coins, upgrade level and streak in their
player data.

To try a streak in a playtest, set the chest's `hours` to `0.0167` (one minute), and put it
back to `24` before publishing: players keep the streak they earned under it.

## In this repo

The folder is an editor export, so most of it is copies: the prefab folders under `custom/`,
the runtime modules they use under `src/scripts/runtime/`, the action icons and the
asset-packs stub. After changing a prefab or runtime module it carries, run
`node scripts/sync-mining-template.mjs`; `scripts/sync-mining-template.test.mjs` fails until
then. The terrain (`models/terrain-*.glb`) is Blank's, and `models/materials/` holds the
library textures the editor writes beside it: about 4.7 MB of the folder's 6.4 MB, none of
it this example's own art.
