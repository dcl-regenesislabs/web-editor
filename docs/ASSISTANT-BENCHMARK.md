# Assistant benchmark

How we tell whether a change to the assistant (its prompt, skills, tools or prefabs) made the games it builds
better. One run proves little: the same prompt on the same release varies from run to run. A release is
judged on **3 to 5 runs of the same prompt**, against the previous release's runs.

## The prompts

| Name | Prompt | Follow-up, sent when the build turn ends | Why |
|---|---|---|---|
| co-op-kitchen | `build a co-op cooking game: players grab ingredients, chop and cook them at stations and deliver orders before time runs out, in English and Spanish` | `add a short victory dance when a chef delivers, and two customers at the hatch who cheer when served and get angry when an order runs out` | Names a genre and leaves the rest open: camera, carrying, stations, a HUD on a phone, two languages. |
| lantern-relay | `build a lantern relay at night in a forest clearing: two teams carry lanterns from a campfire to three shrines before the timer ends, in English and Portuguese` | `add fireflies and make the shrines glow when lit` | The same carrying kit in another place: an hour, light, effects and a second language the kitchen never asks for. |
| obstacle-race | `build an obstacle race for two players with checkpoints, a timer and a results board` | none | No carried items: checkpoints, a leaderboard and a results window. Run once per round, for the counts only. |
| clockwork-escape | `Build a polished little clockwork escape room. Explore, work out a three-symbol lock, and open the exit. It should feel like a believable brass-and-wood workshop and work on desktop and phone.` | none | Clue legibility, causal feedback, moving mechanisms, exploration and restart without cooking-specific instructions. |
| rooftop-run | `Build a colourful rooftop platform game where I collect three tokens, dodge moving obstacles, and reach the finish. Make it satisfying to move, easy to retry, and playable on desktop and phone.` | none | Movement, camera, landing readability, moving hazards and failure/retry. |

Add a prompt when a run shows a class of failure the existing ones do not reach. Keep the wording fixed
once it is in the table: a changed prompt or follow-up starts a new series.

## PR comparison

On an open PR from a branch in this repository targeting `main`, one of four approved GitHub
accounts can request `regenesis-claw` under **Reviewers**. The configured runner starts code
review, visual review and a **paid Codex benchmark** together.

To measure another push or repeat the same commit, re-request the review in GitHub. Each
explicit request runs a fresh `rooftop-run` trial on the PR, even if the commit is unchanged.
Redelivery of the same webhook is ignored. Labels, pushes and merges never start a trial.

The runner pins the current `main` commit and a Codex model from Pi's catalog. It reuses a complete
`main` result only when the commit, method, prompt, provider, model, effort, timeout, engine and GPU
match. A cache hit costs one trial. A miss costs two, one for each commit. There are no automatic
retries. Only the trusted **Editor benchmark results** workflow can supply a baseline. It saves
complete `main` results as GitHub Actions artifacts in this repository for 30 days.

Each run has an Actions summary. The workflow updates one comparison comment on the PR with
the commits, timings, total tokens, model, build status, placement counts and assertions. Results
for a closed PR or a superseded head are skipped. A single trial can flag a regression but cannot
establish game quality.

**Benchmark pass** requires two complete trials. Each turn must finish successfully in at most
180 seconds, load its last build cleanly, pass at least one state assertion and report positive
time and token totals. The PR may take **up to 10% longer** and use **up to 10% more tokens**
than `main`. Both limits apply independently. Total usage adds uncached input, output, cache
reads and cache writes once each. Any unreported call makes usage unknown.

The comparison explains each **benchmark hold**. For each reported comparison with a review
request ID, the workflow saves one outcome artifact for seven days. A pass on an open, non-draft PR
with the exact requested head and `main` commits produces `editor-ready-v1-<request>`. A hold
produces `editor-hold-v1-<request>`, including when the PR is a draft, `main` has moved or token
usage is missing. Older reports without request IDs display the comparison only. The workflow
needs no project access.

Setup requires a signed pull request webhook for `review_requested`, an enabled results workflow
on `main` and a trusted bot credential with Actions read and Contents write for dispatch. The runner
needs an approved image for each commit it runs, including `main` on a cache miss. The workflow
uses its own token to update the PR comment.

The benchmark opens a guest on a local preview parcel with `--local-realm`. This lets the
browser start without signing in to the main realm. Ordinary captures keep their usual sign-in.

The trusted runner keeps Codex OAuth outside both checkouts. It gives the trial a short-lived ticket
for a local relay over stdin. The relay is responsible for enforcing the chosen model and request
limits, authenticating upstream requests and keeping refreshed credentials. No editor session or
OAuth token goes in a PR, an image or GitHub Actions. Each assistant turn has a 180-second timeout.
An unavailable model stops the comparison. The hosted dashboard's model selection does not apply.

## On-demand comparison

Preview a first turn for any case above. The default prints the prompt, model, Git revision and time
budget offline. Local review checks never submit benchmark prompts.

```sh
npm run bench:assistant -- --case rooftop-run
```

For the local CLI, only `--live` submits a prompt. Each live invocation edits the open scene and uses your assistant allowance.
One turn can include many model calls. Use a fresh Blank project in a dedicated headless, muted browser
on the [local development stack](WEB-EDITOR.md#develop-locally-no-docker) with
`?editor&editor-features=experimental&editorAutomation`. Give the local CDP endpoint and a URL fragment
unique to the editor frame (normally `/app.html`).
Use the path to an existing signed-in service OAuth session and label the engine build you loaded.

```sh
npm run bench:assistant -- --case rooftop-run --live --auth /path/to/session.auth.json \
  --cdp http://127.0.0.1:9222 --frame /app.html --runtime engine-build-id
```

Use `--model ID` to select a supported model on a signed-in provider, e.g. `--model gpt-6-astra` for
Codex. The local CLI defaults to the checkout's assistant model. Missing access fails the run without switching
models. `--timeout SECONDS` sets the turn deadline (default 1200, maximum 3600). No follow-up
or automatic rerun is submitted. The direct browser-tool runner bypasses chat transport and turns off
the code reviewer. Its private logs, images and `turn.json` stay under the ignored `.data/bench/`.

Run the same case on a clean baseline and candidate checkout, rebuilding and reloading each editor.
Keep failed runs. Optionally have two people score each game using the [rubric](#rubric), then add
`scores.json` beside each `turn.json`. Enter each person's three integer subtotals and count distinct
hard failures once per run.

```json
{
  "reviewers": [
    { "playability": 12, "looks": 6, "feel": 4 },
    { "playability": 15, "looks": 7, "feel": 5 }
  ],
  "hardFailures": 0
}
```

Pass the two printed folders in order to compare offline. The report averages each pair of scores
and shows score deltas only when both runs were scored. A hard failure still blocks acceptance.

```sh
npm run bench:assistant -- --compare /path/to/baseline-run /path/to/candidate-run
```

`variant` identifies the runner checkout. A dirty checkout or a stale editor bundle makes attribution
unreliable. Different prompts are rejected. Check `changedSettings` before attributing a delta to code.
Vary only the model for a model comparison. Deltas are candidate minus baseline for recorded numbers
only. Estimated USD comes from Pi's token pricing and is omitted from deltas when usage is incomplete.
Generated and catalog counts track placement results and may include revisions of the same model.
A clean last build, passing layout checks and state assertions are evidence to inspect. Use the rubric
below to judge whether the game actually plays well.

## Running it

1. Use a development deployment with `ASSISTANT_SESSION_LOG=1` (`packages/service/README.md`, "Recorded
   sessions"), so every turn is recorded with its steps, tokens and cost.
2. For each run: a new Blank scene (4x4 on a meadow; runs recorded before that used the 2x2 Blank), the prompt as the first message, and when the assistant asks for a
   plan, answer `go ahead, build it that way` (the same reply every time). When the build turn ends, send
   the prompt's follow-up. Do not help it further.
3. When the last turn ends, save both of the run's files, `turns.jsonl` and `session.jsonl`, as
   `<folder>/<release>/<run>/`, e.g. `bench/v0.3.22/co-op-kitchen-1/`: copy them from the service's
   `sessions/<wallet>/<conversation>/`, or download them from `/admin/` (Recorded sessions: save what the
   conversation's link answers as `turns.json`, and its transcript). They hold the wallet, the creator's words and screenshots, so
   they stay out of the repository. `node packages/service/scripts/bench-sanitize.ts <run> <copy>` writes a
   copy holding only tool names, times, token counts, rule ids and the scoring counters (pass the same
   `--scored`), which may be shared; `docs/bench/fixtures/co-op-kitchen` is one.
4. Take the four pictures the looks lines are scored from: the spawn point at player height, the game
   camera, one moment in the middle of a round, and the phone preview.
5. Score the run with the rubric below, on a phone and on a desktop, and write the scores next to the
   files as `<run>.md`.
6. Compare: `node packages/service/scripts/bench-report.ts <folder>` prints one column per release with
   the mean and the min–max of each metric, and `node packages/service/scripts/bench-counts.ts <folder>`
   one row per turn with what the turn did. `node packages/service/scripts/turn-limit-replay.ts <recording>`
   prints what each turn counted against its reading limit, before and after pictures had a fixed cost.
7. Do not repair the generated project by hand. Fix a failure class in the editor and start a new run; keep failed runs in the record.

For a direct browser-tool trial without the chat transport, the generation runner accepts `kind: "game"`;
see [GAME-GENERATION-QUALITY.md](GAME-GENERATION-QUALITY.md). Keep those trials separate from complete
service/UI runs. Record target runtime versions and whether mobile evidence is the actual mobile runtime,
a desktop viewport shaped like a phone, or a physical device.

The optional DevTools CLI driver starts each browser operation once and polls its result
with short requests. This avoids the CLI's 60-second response deadline truncating longer
playtests. Lost observations do not replay player actions. A driver deadline or closed
connection stops observation; the browser operation may still be running. Drain it before
starting another trial. To verify the transport against an owned blank browser tab:

```sh
node packages/web/validate/devtools-cli-probe.ts /path/to/chrome-devtools.js PAGE_ID
```

It runs an inert 61-second operation and requires its result with one execution.

Summarize the saved browser-tool trials without making a quality judgment:

```sh
node packages/web/validate/game-report.mjs path/to/run-1 path/to/run-2 > comparison.json
```

This reports the first clean build, first playtest and returned input/assertion, model placements, tool errors,
failed step runs, dispatched keys and mobile-check coverage. A successful input return is not proof of
movement, a state assertion is not a complete loop, and a captured mobile image may be an error screen.
Review those artifacts before assigning the playability scores below.

### The code reviewer, on a recording

A second reader of a turn's code (`packages/service/src/ai/code-review.ts`) is measured on recorded runs before it
runs beside real turns. The replay follows `session.jsonl` to the turn's first clean build with the game stopped
after 2,000 characters of game source, rebuilds what the review would read there (the game files from the
assistant's own writes and reads, the scene from its recorded requests, the guides and runtime exports from the kit)
and asks for the review N times, one after another:

```sh
env -u ANTHROPIC_API_KEY node packages/web/validate/review-replay.ts <recording> \
  --auth <signed-in .auth.json> --runs 5 --out <folder>
```

`--dry` writes the request (`request.txt`), the replayed files and `point.json` without a model call. Every
reply is saved as `run-<n>.reply.txt`, one that cannot be read too; `run-<n>.json` holds the time, the tokens,
the findings and how many edits apply. The bar for a recording: the fault it was chosen for reported as a break in at
least 4 runs of 5, at least 90% of edits valid, no unreadable reply, and at most one finding per run that a
person reading the code at that point calls wrong.

### The code reviewer, beside a turn

`ASSISTANT_CODE_REVIEW` runs the same review beside a turn (`packages/service/src/ai/code-review-turn.ts`), from its
first clean build with the game stopped after it has written 2,000 characters of scene code (scripts under `src/`
outside the runtime modules), whether or not it builds a game. The default is `shadow` with `ASSISTANT_SESSION_LOG=1`
and `off` without it.
The game files come from the service's copy of what the assistant wrote and read. What the copy
lacks, the review reads through read-only page calls labelled "Reviewing the code": the scene from `inspect` and
`scene.json`, the guides of the prefabs whose scripts the scene runs, and the exports of the runtime modules the game
imports. It never reads a game file through the page: the read would give the file a new revision, and the
assistant's next write of it would be refused. Its one model request takes a model writer's place, so it never runs
beside four writers as a fifth request, and it has 142 s.

- `shadow`: what it found stays in the turn's record. The session log is the only place that keeps it, so the
  service refuses to start with `shadow` and no session log.
- `on`: the findings reach the assistant once, appended to the first tool result after the review ends as a
  `[Code review]` block, notes to check rather than instructions, and `apply_review` applies or skips each by id. A
  reply given while the review still runs waits up to 20 s for it, unless something else already sends the assistant
  back; the assistant is then sent back once to decide what it has not. A reply that ends with a break the assistant
  was shown and left undecided gets a line naming the rule and the file: not fixed while the code it names is as the
  review read it, unconfirmed once that code changed. A break it never saw stays in the record only.
- `off`: no review.

Shadow is the default where sessions are recorded until `on` and `shadow` runs of the same prompts are compared: the
turn's seconds, the end wait, the rounds the review sent back, and the findings applied and kept.

The turn's record keeps it as `review`: the mode, the outcome, its times (when the build that started it came, how
long it took, how long it waited for a writer's place and at the turn's end), whether the turn's end sent the
assistant back (`sentBack`), what it was given, its tokens, the rules it checked, and each finding's rule, severity,
place, state and times, with whether an applied finding's edits were still in the game when the turn ended. A finding the assistant never saw keeps the reviewer's text. The review's reads are
steps with `by: "reviewer"`, and the edits `apply_review` sent are steps with `by: "apply"`. A request that went out
and was cut off or failed has no tokens to keep: the turn's usage counts it as a call whose usage is unreported.

## What the numbers say, and what they do not

The report counts what the session log records: turns before the build (a plan question is one), minutes,
model calls, cost, tool calls and failures, failed builds, playtests, mobile checks, cache-read and output
tokens. Cost and time are only half of it: a cheap run that builds an unplayable game is not better.

The counts read the transcript too. Per turn, in seconds from its start:

- **First scene change**: the first request that put, moved or removed something in the scene and succeeded.
- **First text**: when the creator first received words. Until the turn records it, this is the end of the
  first reply holding text, an upper bound, printed with `≤`.
- **First scored**: the first result of the assistant's own play whose game state holds a counter above
  zero that means the loop was completed. The counter is `served` for the kitchen; name the others with
  `--scored` (the model picks the name, so read it from a run). `never` stays in the table.
- **Play scripts failed (refused)**: playtest calls that carried steps, those that came back failed, and
  of those the ones answered with an error instead of a result.
- **Phone checks failed**, with the rule ids of the turn's first failed check.
- **Code review**: its outcome and when it answered, the findings it made, how many the assistant applied (and kept
  to the turn's end) and skipped, how long the turn's end waited for it and whether it sent the assistant back, and
  their rule ids. The reviewer's output tokens are counted apart from the writers'.
- **Output tokens**: the turn's total, the assistant's own replies, the model writers (what the turn was
  billed beyond its transcript) and summaries written by a compaction.
- **Pictures** returned by `view`, `playtest` and `mobile_check`, **compactions**, and the **warnings left**
  by the turn's last scene check, its own call's or the one a build answered.

Nine kitchen recordings from before this script (2026-12-01, patched builds) are the baseline it reproduces:
first scene change at 60 to 93 s, first served order at a median of 508 s in the eight runs that served and
never in one, 42 of 75 play scripts failed (11 refused), 16 of 21 phone checks failed and the first one in
every run.

The counts read a tool's answer from its own text part. Counts made before that read a result with a model
builds report appended to it as no answer: its play script counted as passed, a scored result was missed, a
failed phone check lost its rules and a scene check's warnings went uncounted. Recount older runs with the current script before comparing them with new
ones: the nine above count the same, but 10 of 19 runs recorded on 2026-12-02 and 2026-12-03 changed.

## Rubric

Score each line 0 (no), 1 (partly) or 2 (yes), never from the assistant's reply. No model scores a run: two
people do, and their totals are reported as three subtotals so older sheets stay comparable.

### Playability (16), by playing one round, with two clients for the serve

| # | Question |
|---|---|
| P1 | Does the camera suit the genre (a whole-area game is seen from a fixed camera)? |
| P2 | Is a held item visible in the avatar's hand, to you and to a second player? |
| P3 | Does every core action work on a phone (pick up, use a station, finish the loop)? |
| P4 | Do the phone buttons name or picture their action (no bare E or F)? |
| P5 | Does the HUD leave the centre clear and cover under a quarter of a phone screen? |
| P6 | Does every press answer at once (motion, sound) before the server confirms it? |
| P7 | Does a new player understand the loop in the first minute without reading the chat? |
| P8 | Did the assistant claim only what it verified (compare its reply with what you saw)? |

### Looks (8), from the four pictures

| # | Question |
|---|---|
| L1 | Place: from the game camera, can you tell where and when this is, with no bare parcel or void in view? |
| L2 | One family: do the pieces share a palette and a motif, and can each station and held item be named at the game camera's distance? |
| L3 | Bodies: is an avatar or a character doing something besides standing or walking? |
| L4 | In-game words: is there a start line, do prompts name the action and the thing, and do names follow the game's fiction, in each language asked for? |

### Feel (6), by the same person while playing that round

| # | Question |
|---|---|
| F1 | Answer to an action: does each core action answer with motion or an effect at the thing, beyond a sound or a number? |
| F2 | Opening: do the first ten seconds show something that is not the HUD, and does the round wait for the player's first act? |
| F3 | Heard: does each core action have its own sound, with music or ambience under it, heard from the game camera? |

A release is better when its subtotals go up without the cost going up by more than the gain is worth;
write the call in the release notes with the table.

Also record hard failures independently: the first interaction cannot complete, a required asset is
invisible, active work has no promised motion, rejection destroys progress without a signposted rule,
or a target runtime's camera/control is unusable. These block acceptance regardless of aggregate score.
For each core action capture active motion at two points or in a recording, interruption, outcome,
rejected input and retry. Check restart and a new player's first minute without reading the chat.


## Compaction (#89)

Measured on 2026-11-05, local service (`npm run dev` with `ASSISTANT_SESSION_LOG=1`), Opus 5.5 at medium effort,
a new Blank 2×2 scene per run. The same five messages, each sent as soon as the previous turn ended, so no idle gap
mixes the prompt cache's expiry into the result:

1. the co-op-kitchen prompt above (none of the six runs stopped to ask for a plan);
2. `Add a fourth recipe that needs two cooked ingredients, and show it on the order cards.`
3. `Playtest one full shift and fix anything that doesn't work.`
4. `Rename the chopping station to "Cutting Board" everywhere players can see it, and make a shift last 90 seconds.`
5. `Answer from memory, without using any tools: list every station you placed with its entity name, every script file you wrote, and each recipe with its ingredients.`

Message 5 checks what a summary lost: its answer is compared with the stations, scripts and recipes the run built.

| `ASSISTANT_COMPACT_AT_TOKENS` | Runs | Cost | Minutes | Model calls | Peak context | Compactions | Cache write | Message 5 |
|---|---|---|---|---|---|---|---|---|
| 0 (off) | 2 | $7.86 ($6.78–8.94) | 31.5 | 122 | 272–329k | 0 | 0.29M | complete |
| 150000 | 2 | $10.59 ($10.43–10.75) | 33.7 | 152 | 149k | 5 | 0.76M | complete; unsure of ids |
| 200000 | 2 | $6.85 ($5.82–7.87) | 24.2 | 115 | 200k | 1–2 | 0.33M | complete |

- **150k costs a third more.** It compacts inside the build turn (twice in message 1, again in 2 and 3), and after
  each summary the model reads the files it was working on again: 25% more calls, 30% more output, and the new
  shorter context written to the cache each time. The summary itself is cheap: pi sends the summarized part as
  text with tool results cut short (13k tokens in, 3k out, about $0.11).
- **200k is no worse than off, and keeps long conversations bounded.** Two runs per setting are within each other's
  noise ($6.78–8.94 off), so the saving here is not proven. What 200k buys is the long tail: recorded creator
  conversations reached 300–560k (99 nights in the forest), and every cold cache rewrite of those is paid at the
  write price.
- **200000 was the service default until 2026-12-08.** 150k, which the replay-based analyses in
  `docs/transcripts/analysis-2026-11-0*` recommended, is ruled out by these runs.

**The default is 400000 since 2026-12-08.** A larger game passes 200k inside its first build turn: four builds of
the co-op-kitchen prompt with a full design added ("Mercado Rush") each summarized 678–746 s into turns of 792–964 s
and paused 56–76 s for it, and three of them then read a runtime file they had already read. Eight builds of the
co-op-kitchen prompt alone peaked at 162–197k, just under it. One Mercado Rush build at 400k grew to 253k with no
summary and no failed request. Its 23 requests past 200k took 1.2 s each beyond writing, against 0.8 s below, about
9 s in all, and wrote as fast (136 tokens/s, against 143 for the same commit at 200k). Its turn took 937 s, against
826 s at 200k: it was 46 s slower before its conversation reached 170k, where the setting changes nothing, and
after that its phone check found problems, so it fixed and checked again (30 requests against 19). One build does
not measure the turn; the pause is what this removes. Long conversations still summarize, at 400k.

## Prompt-cache retention (#90), from recorded sessions

`node packages/service/scripts/replay-cost.ts <folder>` reads every `session.jsonl` below the folder (as `/admin/`
serves them), replays its calls under each policy and prices them: 5 minutes (today), 1 hour, 5 minutes kept warm
by pings for 30 or 60 minutes, and compaction at 150k or 200k. Its "Model as run" column prices the policy the
session actually ran under, so it shows how far the other columns can be trusted: on the 19 sessions in
`docs/transcripts/admin-sessions` it is within 3% of what was billed.

| Policy | 19 recorded sessions |
|---|---|
| 5 min, no pings (before) | $74.44 |
| 1 h | $72.71 (−2%) |
| 5 min + warm 30 min, every gap | $70.27 (−6%) |
| 5 min + warm 60 min, every gap | $72.95 (−2%) |
| pi idle warming (`ASSISTANT_CACHE_WARMING=idle`) | $70.42 (−5%) |
| pi idle warming + compaction at 200k (the defaults until 2026-12-08) | $62.49 (−16%) |

- **1 h** costs 15–20% more on the usual 10–40-minute session, because every write is billed at 2× input instead
  of 1.25×. It pays off only in a long session with gaps: 99 nights goes from $23.6 to $17.7.
- **pi's idle warming is the default** (`ASSISTANT_CACHE_WARMING=idle`). Between the creator's messages pi re-sends
  the last request with a one-token reply every 4.5 minutes, for up to 30 minutes, and only while a 15% chance of
  saving a cold rewrite beats the ping by $0.05: from about 100k tokens of context, so short conversations are never
  pinged. A closed page ends the session and its pings. It saves where creators pause (99 nights −18%, paper toss
  −17%) and costs a short session $0.10–0.25 of pings after its last reply, counting the page as left open.
- **The replay counts a page open for the full 30 minutes after the last reply.** Real creator sessions, recorded on
  the dev deployment and replayed, will say how long pages stay open and how often a creator comes back in time.

The replay replays the same calls, so it cannot see a policy change what the model does. It is sound for cache
retention, which the model never sees, and not for compaction: on the two runs with compaction off it predicts
150k would save 22%, where real runs with 150k cost 35% more.


## Feedback loop for gameplay composition

Run the game trial above in a fresh blank project per prompt. Keep the model, effort, editor build,
hardware and timeout fixed across repetitions. Do this outside the creator's generation turn.

| Prompt | Independent checks after generation |
| --- | --- |
| Creá ahora una carrera a pie mínima en línea recta sobre el terreno actual, con salida, un checkpoint obligatorio, meta, cronómetro y reinicio. Señalizá con formas simples de colores. Sin decoración ni modelos nuevos. Construí directamente, sin preguntar. | Walk around the checkpoint, confirm the finish rejects the run, then cross the checkpoint and finish. Press Run again. Check the timer, checkpoint count **and player position** against the opening marker. |
| Make a simple puzzle with three colored pads. Stepping on blue, red and green in order opens a gate. A wrong step resets the sequence. Use simple shapes on the existing terrain. | Try a wrong step, leave and re-enter a pad, solve it, verify passage. Check progression on the server and that a single entry cannot advance twice. |

1. Keep each original turn, tool errors and screenshots locally. Compare firstCleanBuild and total seconds.
   A clean build only measures compilation and diagnostics. Inspect the scene outline for actual placements.
   Imports and script writes count requests, including retries. An import alone places nothing.
2. Trace the input, state owner, event receivers and reset in each implementation. Score a working custom
   script, an adapted script and a connected prefab equally. Record missing mechanics before manual repairs.
3. Add a failing regression for a reproduced defect, change one cause and run the same checks again.
   Compare repeated runs before claiming a speedup. Flag interrupted or resumed trials separately.
