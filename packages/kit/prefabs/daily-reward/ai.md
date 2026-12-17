---
prefab: daily-reward
claims-globals: __dclDailyReward_v1
claims-rpc: daily.claim
claims-state: game.state.daily
---

# Daily Reward — AI guide

A treasure chest that pays each player once a day into their Wallet, more for
every day in a row they come back. They press E at it; then a line over it says
how long until the next one. The Multiplayer Server decides every claim and
keeps each player's streak with their data, so it carries over between visits.

The project copy is normally custom/daily_reward/ — check what is on disk, a
second copy is custom/daily_reward_2/. It needs a Wallet in the scene (read
custom/wallet/ai.md). Its script API is the module header in
custom/daily_reward/scripts/runtime/dailyReward.ts.

## When to use

Anything that brings players back each day: a daily chest, a login bonus, a
streak reward. Never hand-roll a once-a-day check, a timestamp in player data
or a streak counter in a script: this prefab does all of it, on phones too.

## API

Params (set them in the placePrefab request):

- `rewards`: what each day in a row pays, "50 / 75 / 100 / 150 / 200": whole
  amounts of 1 or more. The last repeats; claiming more than twice `hours`
  after the last claim starts over at the first.
- `currency`: what it pays in; empty pays in the Wallet's `currency`.
- `hours`: hours between claims (24). The shortest is one minute (0.0167),
  for trying a streak in a playtest.
- `claimVerb`: the prompt word.
- `readyText`: the line over the chest while a reward waits.
- `waitText`: the line until the next one; {time} is the countdown.
- `claimedText`: shown when a player claims.
- `notNowText`: shown when a claim fails (no answer, no Wallet placed).
- `range`: metres a player can be from it.

In the texts {amount}, {currency} and {day} are replaced. Write every text in
the scene's language.

To react to a claim (a badge for a 7-day streak), on the server:

    import { onDailyClaim } from './runtime/dailyReward'
    if (isServer()) onDailyClaim((event) => { if (event.day >= 7) giveBadge(event.player) })

event = { reward, player, amount, currency, day }.

## Do / Don't

- DO place one Wallet; without it nothing is paid and an error card says so.
- DO give each Daily Reward its own Name: each keeps its own streak.
- DON'T call giveMoney to pay a daily bonus from a script: the chest does it
  and makes sure it pays once.
- DON'T set a small `hours` in a published scene to test it: players keep the
  streak they earned under it.

## Example

"Give players coins every day, more if they keep coming back": place a Wallet
and a Daily Reward with `rewards` "50 / 100 / 150 / 200 / 300". No script is
needed.
