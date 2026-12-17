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
| Tool Shop | Shop | Press E: a Torch for 20, and the **Better Pickaxe** upgrade, 30 / 80 / 200 Coins for levels 1 to 3, kept between visits. |
| Daily Chest | Daily Reward | Press E once every 24 hours: 50, 75, 100, 150, then 200 Coins a day while the streak lasts. Missing a day starts it over. |

The first pickaxe costs three trips from rock to stall. The Multiplayer Server decides every
sale, purchase and claim, and saves each player's coins, upgrade level and streak in their
player data.

To try a streak in a playtest, set the chest's `hours` to `0.0167` (one minute), and put it
back to `24` before publishing: players keep the streak they earned under it.
