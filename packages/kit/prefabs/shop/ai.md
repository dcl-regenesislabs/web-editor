---
prefab: shop
claims-globals: __dclShop_v1
claims-rpc: shop.buy
---

# Shop — AI guide

A shop stand where players spend their Wallet's money: they press E beside it,
pick an item in its window and pay. The Multiplayer Server decides every
purchase, all or nothing. What they buy goes into their bag when an Inventory
is placed and has room, else into their empty hand as a carried item.

The project copy is normally custom/shop/ — check what is on disk, a second
copy is custom/shop_2/. It needs a Wallet in the scene (read custom/wallet/ai.md).
Its script API is the module header in custom/shop/scripts/runtime/shop.ts.

## When to use

Any place players spend what they earned: a tool shop, a seed stall, a potion
counter. Place several, each with its own Name and items. Never hand-roll a
shop window, a buy button or a price check in a script: this prefab does all of
it, on phones too.

## API

Params (set them in the placePrefab request):

- `items`: what it sells and for how much, "Iron Pickaxe > 50, Torch > 5": a
  kind, ">", a whole price of 1 or more. An entry it cannot read is reported.
- `models`: what each item looks like in a hand, "Torch > models/torch.glb".
  The Shop ships models/torch.glb and models/pickaxe.glb; another item needs
  its own .glb (in assets/) or shows as a box, unless a Pickup Item of that
  kind gives it a look.
- `currency`: what it charges in; empty charges in the Wallet's `currency`.
- `title`: the window's title.
- `openVerb`: the prompt word beside the stand.
- `buyVerb`: each item's button.
- `notEnoughText`: shown when the player cannot pay.
- `fullText`: shown when their bag is full (or there is none) and their hands are
  full.
- `cannotBuyText`: shown when a purchase fails for any other reason (no answer from
  the server, no Wallet placed).
- `range`: metres a player can be from it.

Write every text in the scene's language.

To react to a purchase (open a door, count a quest step), on the server:

    import { onPurchase } from './runtime/shop'
    if (isServer()) onPurchase((event) => { if (event.kind === 'Gate Key') openGate(event.player) })

event = { shop, player, kind, price, currency, to: 'bag' | 'hand' }.

## Do / Don't

- DO use kinds other prefabs use: a Work Station's input, a Sell Point's price,
  a kind a script counts with `./runtime/inventory` countOf.
- DO place one Wallet; without it nothing is sold and an error card says so.
- DON'T call spendMoney or giveItem to sell from a script: the Shop does both, and
  gives the money back if the item cannot be handed over.
- DON'T set `currency` unless the scene has a second money: leave it empty.

## Example

"Players mine gold, sell it, and buy a torch": place a Wallet, a Resource Node
with `kind` "Gold Ore", a Sell Point with `prices` "Gold Ore > 10", and a Shop
with `items` "Torch > 20". No script is needed.
