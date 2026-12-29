---
prefab: wallet
claims-globals: __dclWallet_v1
claims-state: game.state.wallet
claims-messages: wallet.event
---

# Wallet — AI guide

Every player's in-game money ("Coins 120") that the Multiplayer Server keeps
and, by default, saves with the player's data, so it is still there on their
next visit. A Decentraland-style pill in the right HUD column shows it, and a
"+10 Coins" toast says when the player earns some.

The project copy is normally custom/wallet/ — check what is on disk. Place ONE
per scene: a second one is refused.

## When to use

Any game where players earn money and spend it: sell what they gather, get paid
for a round, buy upgrades or items. A Sell Point pays into it (if placed, read
custom/sell_point/ai.md). Never hand-roll a per-player money map, a coins HUD or
your own Storage rows for money, and never keep money as Inventory items.

## API

Params (set them in the placePrefab request):

- `currency`: the scene's money ("Coins", "Gems"), used wherever a call or a
  Sell Point names no other.
- `startingAmount`: what a player has on their first visit (and after a reset).
- `keepBetweenVisits`: true (default) saves the wallet with the player's data.
  A player who spent everything stays at 0; the starting amount is not given
  again.
- `resetEachRound`: true puts every player back to `startingAmount` when a round
  starts, and one who was away for it when they return (not after the server slept).
- `showOnScreen`: false hides the pill and toasts.
- `label`: the word beside the amount; empty shows `currency`. Use the scene's
  language.

Script API: `src/scripts/runtime/wallet.ts`, imported as `./runtime/wallet`.
Read the module header in that file (moneyOf, walletOf, canAfford, mainCurrency,
onWallet, giveMoney, spendMoney). Never restate it from memory.

The wallet is saved under the key 'wallet' of game.playerData: never write that
key yourself.

## Do / Don't

- DO call `giveMoney` / `spendMoney` only inside `if (isServer())`. They answer
  how much went in and whether it was paid, so check the answer: `spendMoney`
  takes the whole price or nothing, and a player never goes below 0.
- DO give before a player leaves: for one who left (in `onPlayerLeave` too)
  both answer 0 / false and leave their saved wallet alone.
- DON'T keep your own count of a player's money; read `moneyOf`.
- DON'T draw your own money HUD; set `label` or `showOnScreen` instead.

## Example

"Reaching the finish pays 50 coins, and a door opens for 100": place a Wallet
and Trigger Areas named "Finish" and "Paid Door". Then src/scripts/Rewards.ts:

```ts
import { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from './runtime/game'
import { giveMoney, spendMoney } from './runtime/wallet'

export class Rewards {
  constructor(public src: string, public entity: Entity) {}
  start(): void {
    if (!isServer()) return
    game.onEnterArea('Finish', (player) => {
      giveMoney(player, 50)
    })
    game.onEnterArea('Paid Door', (player) => {
      if (spendMoney(player, 100)) game.broadcast('door.open', { player })
    })
  }
}
```
