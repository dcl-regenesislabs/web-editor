---
prefab: sell-point
---

# Sell Point — AI guide

A market stall that buys what a player carries: they press E beside it holding Gold
Ore and the Multiplayer Server takes the ore and pays 10 Coins into their
Wallet. It refuses anything its prices do not list.

The project copy is normally custom/sell_point/ — check what is on disk, a
second copy is custom/sell_point_2/. It needs a Wallet in the scene (read
custom/wallet/ai.md).

## When to use

Any place players turn what they gather or make into money: an ore buyer, a
fish market, a delivery window that pays. Items reach the hand from a Resource
Node, a Pickup Item, a Work Station or the Inventory's Take out (if placed,
read their ai.md in custom/). Place several, each with its own Name and prices,
for different buyers. Never hand-roll a sell counter, a sell prompt or a price
table in a script: this prefab does all of it, on phones too.

## API

Params (set them in the placePrefab request):

- `prices`: what it buys and for how much, "Gold Ore > 10, Wood > 2": a kind,
  ">", a whole price of 1 or more. Kinds match trimmed and case-insensitively, the same words
  Resource Nodes and Pickup Items use. An entry it cannot read is reported.
- `currency`: what it pays in; empty pays in the Wallet's `currency`.
- `sellVerb`: the prompt word, followed by the held kind. Use the scene's
  language.
- `takeVerb`: the prompt word to take back an item it could not pay for (it
  gives the item back to the hand first; this is only for when it cannot).
- `range`: metres a player can be from it.

Its Name is its station id in `./runtime/carry` (onStation): a script can listen
for the 'put' event there to react to a sale. The money itself is
`./runtime/wallet` (onWallet).

## Do / Don't

- DO make the kinds in `prices` exactly the kinds players hold (a Resource
  Node's `kind`, a Pickup Item's `kind`).
- DO place one Wallet; without it nothing is paid, the player gets the item
  back and an error card says so.
- DON'T call takeFromStation or putOnStation on a Sell Point: it empties itself.
- DON'T set `currency` unless the scene has a second money: leave it empty.

## Example

"Players mine gold and sell it for coins": place a Wallet, a Resource Node with
`kind` "Gold Ore", and a Sell Point near it with `prices` "Gold Ore > 10". No
script is needed. To also buy wood at 2, set `prices` "Gold Ore > 10, Wood > 2"
and add a Resource Node with `kind` "Wood".
