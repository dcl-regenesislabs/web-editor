# What changes after the first success?

A generator can put two doors in a scene while giving the player the same job behind both.
The useful question is what a player can **do differently** after going through each door.

## One editable decision

Consider a boat in a storm. At the dock the player can reinforce its hull or raise a sail.
The hull lets them absorb a hit. The sail lets them outrun a squall. The two actions need
different consequences in the server rules, recognizable parts on the boat and a reason
to use each one on the next crossing. If both buttons just add points, the choice has failed.

The Assistant can describe this in the same `plan_game` call. The design goes to three places.

- The art writer gets the cue, both actions and their visible effects in the gameplay view.
- The script writers get costs, distances, work durations, any actual deadline, recovery
  and the later use of each effect. The server writer receives the available decision helper.
- The reviewer gets both intended uses. A clean build or an increased balance leaves these
  uses unverified until they affect play.

For quiet visits, free experimentation or a short hunt, keep the scale the creator asked for.
A return visit can reveal an earlier clue. A cooperative game can require a second person to
finish a handoff. The design should give late arrivals a useful action and specify who can
continue if the current worker leaves.

## Before ordering art

The [simulator](../packages/service/src/ai/decision-simulation.ts) uses a controlled clock
and the same [decision rules](../packages/kit/runtime-modules/pure/decision.ts) available to
the generated server. It checks choices when provided. The following numbers are the
boat fixture, in seconds, from commitment.

| Option | Travel | Work | Fast attempt | Learning attempt | Expiry |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hull | 12 m | 3 | 4.2 | 8 | None |
| Sail | 30 m | 2 | 5 | 10 | 8 |

The fast estimate uses 10 m/s. The learning estimate uses 6 m/s plus three seconds to decide.
The latter is an assumption to expose a tight window. Neither estimate measures an avatar
on the finished terrain. The safe choice should be forgiving. An optional shortcut can
reward practice. A deadline exactly at the first possible completion rejects the claim.
The simulator checks interrupted work, an expired claim, retry and whether remaining funds
let the player switch routes. It flags identical effects and uses. It cannot detect
equivalent ideas in different words.

The helper operates on one state per worker or cooperating team. The generated server owns
eligibility, contact, time, balance and storage. It must check the player's location and
skill, validate the revision, commit the returned state even on expiry, deduct the charge
only once on success, then make the ability usable. A retry clears the current choice and
keeps the choices already tried. Store lasting discoveries through playerData. History in
a live server alone does not establish progress after a reconnect.

For a single click at a destination, set work to zero and call work then claim.
Count carrying time as travel. For a sustained action, start work once and
claim on a later tick after checking contact. Save the result state even on
expiry. On rejection, stop before changing inventory, score or retry state.
Check the next commitment before pressing Restart. The build warning covers a
direct retry of a claim result in the same block. Review wrappers separately.

## Reproduce locally

Run the following commands at the editor root.

```sh
npm test -- packages/kit/src/decision.test.ts packages/service/src/ai/decision-simulation.test.ts
npm test -- packages/service/src/ai/play-design.test.ts packages/service/src/ai/module-writer.test.ts packages/web/src/ai/action-checks.test.ts
npm test -- packages/service/src/ai/pi.test.ts -t 'expires during travel'
npm test -- packages/kit/src/game-harness.test.ts -t 'departing worker'
npm run validate
```

The first command also tests a new use on a return visit, a blocked early finish,
a detour, an encounter with a warning, losing the target and a faster second run.
These are deterministic rule tests. They cannot show whether the art tells a player what
to try, whether a hazard moves on screen or whether a player would choose to come back.

The multiplayer fixture uses the real GameCore server and client logic with simulated
transport. One player disconnects while working. Another takes over, a late joiner sees
the current job and finishes it, and a duplicate claim leaves the team balance unchanged.
A shared connection between two browsers still needs a separate test.

See the [fresh project observations](GAMEPLAY-FINDINGS.md#decisions-in-fresh-projects)
for timings, failures and what was visible in Play.

## After the first win

A player who solves the opening quickly should still have a game to play. For
example, a successful irrigation run can unlock a sluice. The second challenge
requires dividing water between two crops without flooding the first field.
The farms and channels stay in place. The action at the sluice changes what
the player has to reason about.

On starter land a new scripted game records the first victory, unlock,
next objective, changed rule, visible cue and mastery opportunity in
`play.afterWin`. The planner rejects a missing continuation and simple
count substitutions before jobs start. It cannot tell if two paraphrases
amount to the same action. A quiet visit, an activity without wins or an
intentionally short ending can stay that way. Existing designs remain readable.

Titles and completed objectives count as wins even in discovery games. For a
finite exception, `play.ending` includes the words requesting that scope in
double quotes. The planner checks the quote against the current turn. This
checks the words, leaving their meaning for review. For free play without
wins, pair `play.ongoing` with `play.revisit` and check that players can keep
changing the world. Quiet visits can still use `atmosphere`.

For a sequence, `play.adaptation` describes an attempt that fails even with
plenty of time and currency, then the action that makes it work. For example,
the old irrigation routine floods a channel. Close the first sluice before
opening the second. The server writer gets this test with the new objective.
Build review looks for a `winsByAdaptation` check. Test both cases in Play.
At the next victory offer a combination of skills using the same space.
For example, alternate the two sluices to keep both fields watered. The
planner asks for `play.adaptation.masteryMiss` on a new scripted sequence.
Describe how a perfect playthrough of the previous stage can still fail.
Opening the gates faster still floods one field. The reviewer receives that
specific attempt, looks for a separate `winsByMastery` check and highlights its loss on
repair. A visible timer or a suggestion to race a friend proves no such rule.
A function name alone says nothing about whether the rule works.

The optional [campaign helper](../packages/kit/runtime-modules/pure/campaign.ts)
runs on the server. After validating the active objective, the server calls
`advanceCampaign` with the revision the player acted on. A first clear can
pay a permanent reward once. Continuing changes stage. Retrying clears the
win flag while keeping earned access. Full replay uses the `restart` event.
It resets the active stage and win flag, keeps clears and advances the revision.
Authorize shared restarts on the server. The game owns the new rule, world cue,
attempt reset and storage. For a returning player, use the saved count with
`newCampaign` to resume at the next unlocked challenge. Separate personal
records from shared team state. Review flags a retry or restart immediately
overwritten by a direct restore of saved progress to the same variable.
Check the active stage against the world and HUD after replay. Even if two
stages share a world or mode, show the current objective before the attempt.
Review warns about immediately forcing a restored stage to zero. It also
checks for campaigns that call `publishResult` without a visible
`game.newRound()`. The first result for a player sticks within a round.
Lose, retry and win, then check the published result against the HUD.

To review an output, win using the fastest legal tactic. Look for the new
opportunity from the victory camera. Try the old solution on the next goal,
recover from a mistake, then retry and rejoin. Record what stayed unlocked.
A helper import or an offer to play again cannot prove any of these outcomes.

### When the first win is just the beginning

An early choice of equipment says little about what happens after winning.
The planner now asks for a choice of playable paths in `play.routes` or an
explanation in `play.sequence` of why the follow-up depends on a fixed order
or an ongoing system. Each path pairs a new ability with an objective and a
tradeoff. Planning rejects duplicate names, abilities and objectives, including
changes to digits alone. These checks cannot judge how different two rules feel.

For example, winning control of the sluice could open two paths. Divert water
to float a grounded boat while keeping crops alive, or store water and power
a mill in bursts between dry spells. Reuse the same channels and show the
consequence at the boat or wheel. A player can switch after a failed attempt.

After both paths, the player might have to power the mill to lift a lock
while the boat passes. An early release strands the boat. The next passage
could reverse the current so the player has to change when they store water.
The same two controls now solve a problem neither could solve alone.

For a new branching game on starter land, describe that last challenge in
`play.finale`. Give it a distinct label, the two exact path names, a combined
objective, a recoverable miss, an unlock cue and a changed replay. The server
writer gets a separate `winsByMastery` check to implement. Earning the two
abilities allows an attempt. It does not finish the challenge.

Use `play.finale.supply` for a resource spent at a fixed rate. Set it to
`null` for a challenge without a fixed spend. Three deliveries costing two
each need six coins if selling is disabled. A guaranteed refund of one
after each delivery lowers the required initial balance to four. The last
refund arrives too late to fund the last delivery. The planner checks the
declared numbers before launching work. Check generated balances, capacity,
travel and deadlines separately. A script can still diverge from the plan.

Use the route functions in the same campaign module.

1. Restore the owner's server record with
   `resumeRoutes(labels, saved, finaleLabel)`. Keep the optional finale out of
   `labels`. Use unique, stable names. Removing a label drops its completion on restore.
2. Check the actor and objective on the server. Call `updateRoutes` with
   `win` and the attempt revision. Pay only on `firstClear`.
3. Show `routeOptions` with the tradeoffs. Send the chosen label and revision to
   the server. Validate ownership and call `selectRoute`. Reset temporary work
   on an accepted switch. Use `state.route` in the new rules and the HUD.
4. On retry keep the route. Save the full state and publish the new objective
   together with temporary work. Track completed paths with `finished`.
   The stage number only distinguishes the opening from a selected path.

For plans with a finale, the reviewer flags direct `resumeRoutes` calls that
omit its label. Check both a fresh start and a saved game. Calls through
wrappers or spread arguments can need manual inspection.

Once every path is complete, `routeOptions` offers the finale first. Keep using
the same selection and reward functions. Check that a miss with both abilities
leaves the finale unlocked, then try winning it twice. The game owns the
interaction between abilities and any change to the replay.

The build review looks for direct helper calls and field reads. Custom code,
indirect calls and destructuring may need inspection. Even a matching field
read in a HUD cannot prove the server applied the selected ability. Try both
paths, switch after a failure and verify that a return preserves the earlier
win. For remote controls an optional `opening.watch` point lets the editor
flag model bounds crossing the view from the standing spot. Check the actual
camera in Play, especially around arches, windows and moving targets.

### Distinguishing different rules from different props

In an early trial, three careers offered different equipment and destinations.
The server awarded every title for clicking three objects. Test the design by
imagining that all the props have been replaced with plain markers. Which
decision would a player still have to make?

Each planned path now names the main win condition in `method` and a concrete
failed attempt in `miss`. A timing challenge might reject a release before a
bell sounds. A position challenge might reject a mirror that points away from
the receiver. Describe how players see the mistake and try again. Use
`Custom` for a different rule. Treat intentional variants of the same task as
one activity with variations.

Writers receive the predicate names, such as `winsByTiming` and
`winsByPosition`. The build review checks for direct calls and function
declarations in project scripts. It also pairs a call like `this.winsByTiming()`
with a method on the same class. It compares the syntax of the bodies without
names or literal values. Two functions that only vary the target and quota
will look alike. Distinct helpers called through similar wrappers can look
alike too. An indirect callback can go undetected. These are reasons to
inspect the winning and losing actions. They cannot establish that the server
enforces the check or that the activity is enjoyable.


### Recovering from a full work station

A player can spoil a pot in a kiln or burn food in an oven. Telling them
to collect another input can fill their hands and prevent them from
emptying the station. For one or more slots, `stationAction(hand, station)`
in [nextAction](../packages/kit/runtime-modules/pure/nextAction.ts) gives
the server and the HUD the same next step. Recompute it on the server
from current state before accepting a request.

| Station | Empty hands | Matching input | Something else |
| --- | --- | --- | --- |
| Empty | Fetch | Load | Put down |
| Working | Wait | Put down | Put down |
| Ready | Collect | Put down | Put down |
| Spoiled | Clear | Put down | Put down |

The writer supplies a safe place to put things down, validates ownership
and distance, and releases temporary holds on departure. Keep paid upgrades
and earned rewards. For a batch, pass an array with all slots this player can use, including
empty ones. With empty hands, collect ready output first, then clear
spoiled items before fetching more. A player with input can load a free
slot. Otherwise let them set it down safely and retrieve it later.

In Play, take another input during processing. Let the first one spoil.
Follow only the displayed prompts. Can a solo player finish one more job
without restarting? Then disconnect while carrying and check from a second
client. The build warning looks for indexed writes to a published
`holding` field without a visible leave handler. It can miss other names
or a leave handler that does unrelated work. A clean scan cannot confirm
that another player can resume.

### Before the first upgrade

For an upgrade earned through work, `progression.purchase` takes the starting
balance, price and net payout. Add `bestNet` when pay varies and use `net`
for the lowest payout on success. A price of 30 with 5 to 8 earned per job
takes four to six successful jobs from zero. If the player only has four
chances, an expensive path can still need a fallback. Describe a useful
decision available after the first job in `meanwhile`.

Set `balancePath` to a shared field such as `shop.coins`. During normal Play
the first observed increase below the price tells the assistant how much
is still missing. A change can combine several transactions. Check the
actual rules before attributing it to an action. Omit this estimate when
other income or private balances determine what a player can afford.
