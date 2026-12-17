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

The optional [campaign helper](../packages/kit/runtime-modules/pure/campaign.ts)
runs on the server. After validating the active objective, the server calls
`advanceCampaign` with the revision the player acted on. A first clear can
pay a permanent reward once. Continuing changes stage. Retrying clears the
win flag while keeping earned access. The game owns the new rule, world cue,
attempt reset and storage. For a returning player, use the saved count with
`newCampaign` to resume at the next unlocked challenge. Separate personal
records from shared team state.

To review an output, win using the fastest legal tactic. Look for the new
opportunity from the victory camera. Try the old solution on the next goal,
recover from a mistake, then retry and rejoin. Record what stayed unlocked.
A helper import or an offer to play again cannot prove any of these outcomes.
