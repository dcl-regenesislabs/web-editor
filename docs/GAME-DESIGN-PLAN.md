# One game design for the Web Editor Assistant

**Architecture and roadmap** · [Edit the design guide](../packages/service/skills/game-design/SKILL.md)

## How a new game is built

```text
Creator prompt
      ↓
Game design + world layout      One plan owns the decisions
      ↓
Check actions, space and jobs, then fit the land
      ↓
Terrain  |  Models  |  Gameplay and HUD
      ↓
Connect the pieces and check the saved project in edit mode
```

Before dispatch, trace the fastest solution with all available abilities in
`playthrough.shortcut`. Describe the cue, the decision it rewards and the
consequence in `playthrough.change`. Describe the payoff in `playthrough.mastery`.
Link `playthrough.action` to the action that implements the change.
Script and HUD writers receive the plan. Artists working on the action see the
same cue. The check catches a missing link or an identical description. It cannot
establish that a choice is interesting or that the finished game enforces it.

Design the world around what the player can do and discover. Choose its
footprint last. Optional named areas let the planner estimate both the route
through their centres and the direct gap from arrival to the farthest area.
For one area the estimate only measures its diameter. These estimates assume
10 m/s on foot and cannot establish which shortcuts are passable. The creator and the game determine the shape, scale and pacing.

With ready Scene Kit jobs, `footprint.fit` asks the editor to grow the land
using `sceneSettings.fitArea` before dispatch. It defaults on for recognized
new game requests. Set it to false for creator-fixed land. A fit stops
at 1024 parcels (512 × 512 m). A design with an area above the published build limit,
20 × log2(parcels + 1) metres, is refused before anything starts. A failed fit leaves the plan
available for correction and starts no writers. A plan without jobs leaves
the land alone. Change **World** in the guide to change the design guidance.

Game rules and visuals use the same named actions. For example, `runtime:shove`
gives the writers the shipped shove API. For a resource race the editor supplies
the round-local trade helper. The server decides when a player can gather, and the
helper calculates what fits in the bag and how much stock remains. An invalid saved
numeric override now surfaces during scene checks. A missing override lets the
script evaluate its own default.

## Changing the experience

Edit the relevant section of the guide and restart the service. For example, to improve replay,
change **Progression**. The coordinator receives this file automatically for every new session.
Keep SDK recipes in the specialist skills. Put testable invariants in the service.
Run the focused examples from the repository root with
`npx vitest run packages/service/src/ai/design-bindings.test.ts packages/service/src/ai/pi.test.ts`.

For **one game**, keep the conversation and ask for a change in plain language. For example,
“Make the upgrade cost 15 coins and keep the island as it is.” The coordinator can update the
recorded decision before editing the affected scripts and HUD. It sends the current revision
and only the field that changed.

```json
{ "revise": "d118c63afe22", "bindings": { "race": { "upgrade": { "price": 15 } } } }
```

The revision ID here is illustrative. The tool returns a new ID and an updated estimate.
It leaves existing assets and code alone until the coordinator applies the edits.
A new chat can inspect the project but does not inherit that conversation’s design record.

The current implementation uses the existing plan fields grouped by the five decisions below.
It adds action bindings, revision checks and edit-mode validation. The tests use simulated
model responses and SDK components. Live appearance, fun and generation speed remain unmeasured.
The roadmap also covers project-wide persistence and verification beyond the current session.


A creator asks for a tropical island race. At spawn they should see a pickaxe in their hand, a seam of gold within reach and the roof of the market beyond it. The first swing, the first sale and the decision to upgrade should all make sense together.

Without shared decisions the planner can describe that scene beautifully while the script writer selects a dance, the model writer creates a tool nobody equips and the HUD announces an upgrade the player cannot use. We need a way to carry a design decision all the way to the scene.

**Recommendation.** Let one AI game designer decide the experience before the first write. Give it a short list of available capabilities. Have ordinary code turn the accepted design into assignments for the existing tools. Every assignment refers to the same objects, actions and values.

**Reading guide** · [Island example](#3-one-worked-example) · [Skill ownership](#4-keep-the-skill-library-small) · [Implementation order](#6-implementation-order)

## 1. What changes

| Today | Proposed |
|---|---|
| The prompt, tool descriptions and skills each give directions about how to finish a game. | One service policy controls what the Assistant can do. Generation ends in edit mode after a clean build and scene checks. |
| A design paragraph, a model brief and a script contract can each specify the same fact. | The design owns each fact once. A writer gets the relevant facts and a specific job. |
| Model positions can be chosen before terrain and parcel changes are confirmed. | The plan names destinations and routes. The editor confirms the land and resolves positions before placement. |
| A script can imitate a familiar mechanic without looking up what ships. | Match requirements to the existing kit first. Identify gaps before commissioning custom code. |
| A small change can lead to another complete generation. | Revise the affected decision and rebuild only work that depends on it. |

### How much planning?

Spend more reasoning on decisions that would be expensive to undo. Decide the complete playable loop, the opening view, the shape of the world and progression together. Leave roof tiles, mesh topology and local implementation details to their owners.

- **New game or substantial redesign.** One coordinated design pass. Derive and check consequences locally. Ask the planner to repair only a rejected decision.
- **Small edit.** Read the current scene and change the relevant decision. A color change should never trigger a new game design.
- **Planning request.** Show the design and stop before any writes. For a normal creation request proceed automatically unless a consequential ambiguity actually prevents safe work.

Extra AI calls should earn their place. Begin with the existing coordinator and writer pool. Measure whether an additional planning pass fixes recurring failures before introducing one.

## 2. From one sentence to an editable scene

```mermaid
flowchart TD
    P[Creator request + current project] --> D[Game designer]
    K[Available parts, clips and skills] --> D
    D --> A[One versioned plan]
    A --> C{Check rules, references and fit}
    C -->|Specific conflict| D
    C -->|Accepted| L[Resolve land and anchors]
    C -->|Accepted| M[Build independent models]
    C -->|Accepted| S[Write rules and HUD]
    L --> W[Attach finished work to the same scene objects]
    M --> W
    S --> W
    W --> B[Build and inspect in edit mode]
    B -->|Missing binding| R[Repair only its owner]
    R --> W
    B -->|Clean| E[Hand back the editable project]
```

The diagram shows dependencies. A model that must fit a cliff waits for the cliff measurements. A handheld tool can start as soon as its size and grip are agreed. The gameplay writer can use stable IDs before final coordinates exist. The editor remains the only writer of project files. This proposal needs no shared server filesystem, new generation service or GPU deployment.

### What the creator sees

> You start with a wood pick on the beach. You can take a safe ridge path or cross the crab flats to reach the exchange faster. Spend your first five coins on a faster pick or save them for the race to 50. A knockout costs the ore in your hand. Each rematch moves the best mining spots.

That is enough for a creator to say “make the crabs steal coins instead.” One revision updates the knockout rule, warning and balance checks. The art stays intact.

### Who decides what

One coordinator makes the design decisions. The existing parallel writers specialize in implementation. Terrain placement, file writes and build checks are editor operations. None needs another AI agent to reinterpret the brief.

### What the plan contains

Keep the existing [plan_game entry point](../packages/service/src/ai/pi.ts). Give the planner one editable record with five sections. Use structured fields where two consumers must agree or a check can catch an error. Keep art direction and rationale in plain language.

| Section | Decision it owns | Who uses it |
|---|---|---|
| Promise | Creator requirements, assumptions, camera, player count, first action and definition of success | Every writer |
| World | Spawn view, zones, route lengths, elevation, hazards, safe areas, intended shortcuts and fixed land | Terrain, placement, encounters |
| Actions | Input, target, prerequisites, equipment, body motion, contact, state change, interruption and feedback | Runtime, animation, props, HUD |
| Progression | State owner, rewards, prices, risk, recovery, win, reset and what survives a return | Server, HUD, level design |
| Art | Shared scale, palette, material choices, landmarks, silhouettes, atmosphere and hero assets | Terrain, models, effects, UI |

The service derives the job list, dependencies and checks from those decisions. The model should never have to restate the plan as a second list of tasks. Each required action must have a destination, a producer and an observable result. Optional fields stay absent when they add nothing. A quiet walk needs no shop, campaign or win screen.

**Example of a conflict.** If two writers need the same ore price, they both read the sale rule. If the HUD writer cannot render that price with the chosen layout, it can change spacing. It cannot round the price or invent a new currency.

## 3. One worked example

> Make a multiplayer game on a tropical island surrounded by sea. Players mine gold rock with a pickaxe, sell the gold at a stand for coins, and buy a better pickaxe at shop. Crabs chase players and knock them out. Players can shove each other. First to 50 coins wins.

The creator specified the setting, actions, opponents, race to 50 and a visible starting pickaxe.

**Assumptions to review.** The first player with 50 spendable coins wins. All players start each race equally. A knockout costs carried ore and preserves banked coins. The densest gold deposits move to different beaches each race. These choices can be changed without rewriting the prompt.

### Design the island from the decisions

- **Arrival.** Frame a copper-roofed exchange through palms. A starter seam catches light in the foreground. A crab moves sideways across the tidal flats. The shop silhouette and the sea establish direction without floating instructions.
- **Choice.** A sheltered ridge has a longer return. A low causeway cuts across the crab grounds and exposes carriers to rivals. Put several veins and more than one approach to the stand so a single player cannot block the loop.
- **Scale.** Place the first seam about 6 m away. Sketch a 60 m contested round trip and a 100 m safe one. Fit land around the routes, approaches, ocean border and distant landmarks. Derive the parcel request from their bounds. Preserve creator-fixed land. Check straight-line alternatives against the available run, jump and glide capabilities. Flag unknown movement values. A long drawn path alone proves nothing.
- **Progression.** The first deposit introduces the choice between saving and upgrading. The shorter route rewards risk. Winning settles the race once and offers a rematch with different resource pressure. An explicit race ending stays a race ending. Additional campaigns need a design reason.

### Trace a single action through the plan

Illustrative data for discussion. IDs link the rows. The service would use the editor’s catalog and project snapshot to resolve paths, supported APIs and engine bindings.

```yaml
equipment:
  pick:
    equippedAt: spawn
    upgrade: iron
    socket: rightHand
actions:
  mine:
    requires: pick
    target: vein
    produces: ore
    motion: two-handed downward strike
    contact: chips and impact sound
    cancelOn: [leaveRange, knockout]
  sell:
    target: exchange
    consumes: ore
    pays: { coins: 5 }
  buyIron:
    target: forge
    costs: { coins: 5 }
    grants: iron
rules:
  mineSeconds: { starting: 5, iron: 2.5 }
  winner: { firstBalance: 50 }
  resetEachRace: [coins, ore, iron]
```

**A useful planning check.** Assume one ore per sale, eight seconds of travel and interaction per trip, and no interruptions. Ten basic trips take 130 seconds. Buying immediately after one sale gives 13 + 10 × 10.5 = 118 seconds before the shop detour. Buying after seven sales gives 91 + 4 × 10.5 = 133 seconds. The early purchase has a 12-second margin. A shop detour longer than that can erase its benefit. Recompute after placing the shop. These are estimates. We have not measured these trips in a game.

### What each writer receives

| Owner | Assignment and proof |
|---|---|
| Terrain | Resolve `vein`, `exchange` and `forge` to walkable positions on confirmed land. Return elevations, approach distances and unobstructed interaction space. |
| Model | Build an identifiable wood pick and iron variant at hand scale. Put the grip at the agreed attachment point. Return the artifact path and bounds. |
| Motion | Resolve a suitable mining swing and attach the pick from spawn through upgrades. Avoid duplicate tools during a strike. Use a push for a shove. If no matching motion exists, mark it missing. |
| Server | Own the balances, inventory, purchases and winner. Validate range, cooldowns and targets. Resolve simultaneous claims once. Release carried items safely on departure. |
| Client and HUD | Render the equipped tier and current balance from that state. Use native pointer feedback for aimed actions. Show why a sale or shove failed. Use the same price as the server. |

**Example of an iteration.** “Make the upgrade cost 15.” Update one price, recompute affordability and travel, update the shop and its display. With the assumptions above, buying after three sales now takes 39 + 105 = 144 seconds. Flag the weak upgrade and suggest a richer vein or another benefit. Preserve the creator's price. Keep terrain, models and animations unchanged unless the creator accepts a corresponding design change.

## 4. Keep the skill library small

One [game design skill](../packages/service/skills/game-design/SKILL.md) owns the planning sequence. Game feel covers implementation. Other skills answer specific questions. They cannot redefine the objective.

| Question | Source of guidance |
|---|---|
| What will the player see, choose and earn? | Game design, including progression and replay |
| What landscape makes these choices interesting? | World building, with movement and encounter examples |
| What makes these objects read as one place? | Art direction and model building |
| Which supported part can perform the action? | Game systems, prefab guides, runtime signatures and the animation catalog |
| How should the player recognize an opportunity, impact or refusal? | Scene UI and game sounds |

Use the [pinned upstream SDK skills](../packages/service/skills/README.md) for API knowledge. Filter unsupported sections at bundle time and keep browser-specific overrides in one reviewed place. Select excerpts by the planned action and the writer's role. Log the skill IDs and revisions used. Adding a technique should normally mean editing one skill and adding one example or regression test.

**Where to change a rule.** Creator requirements constrain the design. The accepted design settles creative decisions. The installed runtime determines what is possible. A capability conflict returns to the designer. A specialist can propose a change but cannot silently substitute a different mechanic. Service code owns tool access and completion policy. Skills cannot override those settings.

## 5. Reuse from main and learn from #224

| Keep from main | Change deliberately |
|---|---|
| [Game plan](../packages/service/src/ai/game-plan.ts) and [Scene Kit plan](../packages/service/src/ai/prefab-plan.ts) | Normalize accepted plans once. Keep the old format readable. Remove duplicate descriptions as fields migrate. |
| [Script writer](../packages/service/src/ai/module-writer.ts) and [model queue](../packages/service/src/ai/model-builds.ts) | Give each writer a small view of one plan revision. Reject stale results before applying them. |
| [Resource Node](../packages/kit/prefabs/resource-node/ai.md), [Sell Point](../packages/kit/prefabs/sell-point/ai.md), [Shop](../packages/kit/prefabs/shop/ai.md), [Shove](../packages/kit/runtime-modules/shove.ts) | Check each behavior against the design. Resource Node supplies a swing while gathering. It still needs an idle equipment binding. Shop upgrades persist across visits. Resolve race-local ownership before selecting the implementation. |
| [Editor animation library](../packages/ui/src/avatar-animations/library.json) and [built-ins](../packages/ui/src/avatar-animations/builtin.json) | Prefer the gathering swing or a verified mining clip and a compatible tool. The built-in push fits a shove. Social gestures belong to celebrations. |
| [Review](../packages/service/src/ai/game-review.ts) and browser build reports | Remove mandatory Play, loop checks, phone layout and mobile screenshot recovery. Keep compilation, scene diagnostics and relevant asset checks. Manual controls remain available. |

Use the failures observed in #224 as regression examples. Bring individual helpers over only when a test demonstrates a gap on main. Main's [carry helper](../packages/kit/runtime-modules/carry.ts) accepts a registered item kind and numeric scale. #224 added entity copies. Passing a vector as the scale returned null even there. Check the API in the open project before writing a binding.

Avoid another prefab catalog, a second gameplay planner, a new orchestration service, a full-game cache or a fixed three-stage campaign. Preserve editable project files and reuse small behaviors across very different games.

### Where the code belongs

- The service owns the plan schema, reference checks and writer assignments. Keep the orchestration in `pi.ts` small. It should accept a plan, dispatch ready work and collect results.
- The browser owns the current scene, capability lookup, placement and build reports. Add shared message shapes to `packages/contract` only when they cross the browser boundary.
- The kit owns reusable mechanics and their tests. Generated projects keep ordinary editable SDK scripts and models. A finished game must run without the planner.
- The skill library owns creative guidance and examples. A bug that can be prevented by a type, binding or calculation belongs in code.

## 6. Implementation order

Each step should reduce an existing source of disagreement. Start with a small working path on this branch. Expand only when the next step has a clear consumer.

| Step | Deliverable | Evidence required to move on |
|---|---|---|
| 1. Establish the boundary | Remove automatic Play and phone tools from the Assistant's available tools, recovery messages, shared instructions and skills. Restrict scene views to edit mode. | A simulated model requests every preview after a HUD edit. No Play input, preview launch or screenshot demand reaches the browser. A failed build still requires a correction. |
| 2. Establish the design | One planning skill, one normalized plan, stable IDs and named assumptions. Use the existing plan receipt and session restore path first. | Reject an unresolved target, missing starter tool, impossible win or incompatible reset before launching writers. A repaired plan keeps unchanged decisions. |
| 3. Connect one action end to end | Resolve equipment, harvest, sale, wallet, shop and win through the existing tools. Add only missing bindings. | From the same design, verify the starting tool, effect of the upgrade, required clip and permissions, reward math and HUD price. A changed price must reach every consumer. |
| 4. Connect the world | Derive footprint, terrain, routes, spawn, hazard placement, hero assets and atmosphere from the same plan. Run independent jobs in parallel. | Moving an anchor updates its dependent placements. Reject out-of-bounds lots, impossible approaches and unbound effects. Report uncertain traversal. |
| 5. Support safe iteration | Store a versioned plan with the project when edits need to survive a new conversation. Record which generated outputs still match their last revision. | A manual edit survives a regeneration. Ignore a delayed response from an older revision. Resume after an interrupted job without creating duplicates. |
| 6. Prove generality | Run identical structural checks on fresh, unrelated prompts. Remove replaced prompts and checks. | A cooperative repair game has shared consequences. A rescue journey changes the next decision. A quiet garden has no forced competition. No prompt-specific branches. |

### What to measure

- **User control.** Zero Assistant-initiated Play sessions, mobile launches and gameplay inputs. Record manual actions separately.
- **Completeness.** List each requested behavior as connected, missing or uncertain, with its evidence. A clean build can establish bindings. Actual contact, difficulty, visual appeal and enjoyment remain human judgments.
- **Time.** Record prompt to accepted design, first clean build and final editable handoff. Track overlapping work by elapsed time, queue waits and retries separately. Keep failed and interrupted runs visible. Under eight minutes is a target for complete examples, never a timeout or permission to drop content.
- **Recovery.** Distinguish stalled browser operations from invalid model scripts. Preserve completed work, stop dependent calls and reconcile scene state before resuming. Instrument the failing phase and tab visibility. Investigate background execution separately.
- **Iteration.** Record which files and assets changed for a price edit, a moved shop and an art-only request. Unexpected changes are regressions.

## Questions for design reviews

1. **One planner, five sections.** Is any decision still owned by two places? Can a writer change the player's goal without revising the plan?
2. **One complete interaction first.** Start with the smallest complete action from equipment to reward. Use a second, unrelated prompt to expose assumptions before adding more helpers.
3. **Plan visibility.** Show a short, readable design summary in the Assistant. Keep IDs and technical bindings behind it. Allow a creator to revise a decision in plain language without requiring approval for every generation.
