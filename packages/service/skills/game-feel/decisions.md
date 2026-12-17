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

For custom guidance choose from visible, reachable objectives. Keep a selected option when usable.
Offer a way out of a blocked state. Reveal intentional secrets only after their clues. Use
pure/nextAction.ts for competing destinations when available.

During normal Play inspect the first consequence and, when reachable, its effect on the next action.
A changed number alone cannot establish whether the cue was visible or the choice mattered.
Report untested outcomes. Never claim that simulated players proved the game fun.
