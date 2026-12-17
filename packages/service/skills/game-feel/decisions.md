# Design a change in how the player plays

Use the creator's pace and constraints. Think through two short trips before ordering art.
On the first, teach one satisfying action through its effect in the world. On the next, give the player
a reason to change how they use that action. Record this once in plan_game.play. Put the rule and the
state the writers share in modules.contract. Include the cue in the relevant model brief. Keep the
initial choices readable without a tutorial panel.

## Choose the source of enjoyment

Borrow a technique where it fits the setting. Pick one primary activity. Let the other systems support it.

| Activity | Opening | How to deepen it | Check for a shallow design |
| --- | --- | --- | --- |
| Investment or production | Complete a small order by hand | A machine frees a worker but takes space or creates a supply problem | Would both purchases only multiply income? |
| Collection | Notice a tell and act on it | Have a second behavior respond to the same approach differently. Make a repeat useful without requiring a grind | Can the player finish by camping one source? |
| Survival | Learn the warning and retreat | Spend cover or repair it while exposed. Give a breather to prepare | Does waiting safely win? |
| Traversal | Learn one move with safe recovery | Offer a shorter exposed path and a longer reliable one, then combine the move with another constraint | Can gliding skip the whole decision? |
| Cooperation | Let each arrival finish a useful job | Cross two workflows at a shared tool, handoff or rescue. Release a departed player's work | Does a second player change how the first plays? |
| Competition | Practice the scoring action immediately | Show a rival's intention early enough to counter it. Keep scored equipment comparable | Can idle spectators earn rank? |
| Discovery | Show a mystery in a familiar place | Teach a clue elsewhere that changes how the first place works | Is every discovery the same click on a different prop? |
| Puzzle | Let the player predict a result before committing | Combine two learned relationships. Allow undo or local recovery | Does the solution require guessing hidden state? |
| Creation or sandbox | Make something that responds | Use the result as a tool or ingredient. Let the player revise it | Is there more than one viable configuration? |
| Suspense | Teach a safe warning before a threat | Make a useful action betray the player's position, then offer a new refuge | Is the threat avoidable by skill? |
| Atmosphere | Reward attention to a sound or moving focal point | Reward a new viewpoint with a different sight, sound or perspective | Would scoring or a timer spoil the visit? |

## Try the decision before writing

For a genuine commitment between two approaches, use play.choice. Start with one safe action
and let the choice change what can happen next. A lamp can reveal tracks for a search. The
same fuel spent on a furnace can melt a new passage. Let players see what each will do,
what they give up and how to earn another chance. A price difference alone is weak.
Keep a free visit, a simple hunt or an open puzzle free of artificial commitments.

For each branch give travel in metres from the choice, sustained work at the destination in seconds,
and a window only when the activity has real pressure. Include the guaranteed balance for
priced options. The editor tries both branches, an interruption, expiry and a replay locally.
If a learning attempt is tight, teach through a safe trial. Keep a skill shortcut dependent
on earning progress. Introduce later pressure by changing what competes for attention.

For single-click handoffs use zero work. Carrying time belongs to travel. A visual
payoff can continue after success. If the player must hold a tool, start work on
arrival and claim later. Save the returned state on refusal and stop before
granting credit or clearing the held item. Try a second pickup without resetting.

Use pure/decision when available. Keep one server state per player or crew. Only charge when
the effect is earned. Connect the effect to a later server action, a visible change and its
HUD cue. Let an interrupted worker cancel and keep their earlier progress. On departure
release ownership. Require a different person to finish only for a cooperative handoff.
Preserve history across attempts and use playerData for lasting records. In competition
separate earned records from round strength and award verified participants only.
For a discovery, revisiting an earlier landmark can reveal something new without a reset.

## Keep rewards useful

Choose the lightest system that carries the idea. A shortcut, changed relationship, technique or
revealed place may suffice. Keep a deliberate ending. For replay, make the second attempt meaningfully
different or offer a fair personal record. Preserve earned discoveries on a round reset. Decide what a
late arrival sees and who owns a shared restart.

For a local exchange or mutually exclusive tools, use Task Point cost, spend, choice and after.
For a shop selling items use Wallet and Shop with Inventory or an empty hand. For a fixed first
purchase calculate net earnings after replacing consumed supplies, including each losing branch.
Give a broke player a way to earn again. Explain refusals where the decision happens. Confirm that
buying the item changes what can be done next. Use game.playerData for individual lasting progress,
game.state for shared live facts. Revalidate prices, ownership and rewards on the server.

For collection scripts include play.repeat. Imagine trying the first action on a later find
after all access checks pass. Give the player a readable response that rewards adapting.
For example, a creature that mimics the player's steps can be led onto a pad by walking away.
Keep a simple hunt when requested. Put collectible objects off the approach centreline with
a clear view from third person, including at later stops. Check the state after a pointer action.

At fixed controls, keep both the controls and their effect in view. Offset buildings that
would block the target from the operating position. Test returning with a carried item.
For a distant interaction, face the approach toward the target. Check that the target is visible
from the launch point and within pointer range. When the player must turn, show where to look.
Change the instruction once they arrive. Offer another way to activate an essential distant action.

For custom guidance choose from visible, reachable objectives. Keep a selected option when usable.
Offer a way out of a blocked state. Reveal intentional secrets only after their clues. Use
pure/nextAction.ts for competing destinations when available.

During normal Play inspect the first consequence and, when reachable, its effect on the next action.
A changed number alone cannot establish whether the cue was visible or the choice mattered.
Report untested outcomes. Never claim that simulated players proved the game fun.

## Play past the first win

Imagine a practiced player clearing the opening immediately. What do they see now?
For games with wins, put the answer in play.afterWin. Build it in this generation.
Make the first victory visibly transform a familiar place, unlock a new ability or change
a relationship. Let the player choose the new task right there. Give it a different
rule that makes the first solution insufficient and a fair way to recover. Then give
the practiced player a reason to return, such as a new combination or rival strategy.
Repurpose earlier landmarks and tools. A higher quota, a timer or an empty wallet
alone leaves the player doing the same job.

Keep the initial victory satisfying. Offer retry independently of continuing. Check a
return after winning and a miss on the new task. Keep earned access and clear temporary
work. In a shared game decide who can advance the team. Earning a title or completing a
personal goal counts as a win even in discovery. For a requested short game,
put the creator’s exact words in double quotes in play.ending. For a sandbox
without wins, use play.ongoing with play.revisit. A quiet visit can use atmosphere.

For an open game use play.routes when the new goal can be solved in different ways.
Show what each approach lets players do and what they give up. Keep new tools visible
at the places where they work. Give each approach its own success condition. An
experienced player can switch without repeating the introduction. On a return visit,
show which approach remains unexplored. A linear story can keep its sequence. Use play.adaptation.masteryMiss to describe
a perfect second-stage run that fails at the final challenge. For example, opening
every lock in order still drains the reservoir unless the player diverts flow.
Keep a faster repeat as an optional record.

For a first earned upgrade give progression.purchase the lowest net payout
and bestNet for the highest. Use balancePath for a shared spendable balance.
If the first payout falls short, make another move worthwhile immediately.
A courier might reserve a fragile parcel for a team delivery or pack a
small one for a shortcut. Count stock before the first refill. A player one unit short
should know how to get it. Check a refusal, then see whether a productive choice
remains once automatic income covers the price. A timed event near the end of
a round needs its full response window or a clear cancellation rule.

For each path give a different winning method and a missed attempt that teaches
a recovery. If every task can be solved by visiting all objects and clicking the
last marker, change what players must do. Delivery should require a decision
about cargo, destination or carrying it safely. For remote aiming, show the target
from the firing position. Clear foreground walls and give an alignment cue near
the control, driven by the same state as scoring. Clear old instructions on a
hit, miss or change of objective.

For open games with multiple paths, plan a playable finale. Combine two earlier
abilities in one decision. A tool earned on one path can alter the timing,
risks or reachable places for another. Show the new opportunity at the last
victory and on return. Reuse the setting. Let players retry without repeating
the earlier work. On a replay change which strategy works, for example by
moving a receiver or changing what the crew must protect. Keep short endings,
linear stories and quiet visits when the creator calls for them.
