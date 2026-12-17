# Rounds reference (Game Flow)

Lobby, countdown, timed or script-ended rounds, intermission and a podium line. The pure state machine is in flow.ts; game-flow.ts wires it to `game` on the server and paints a sign on clients.

## Participation and rewards

For elimination games with a safe lobby, track actual participation on the server.
Reserve a place at countdown, then confirm the player reached the arena with
`game.positionOf(player)` before adding them to the active roster. Keep late
spectators separate. Disconnected, eliminated or unlocated players cannot earn
a survival reward by remaining on a list. Apply each reward once per round.
Clear round-local state, including resolved hazard IDs, between rounds.

On the client reconcile the current phase and roster at startup and on changes.
The client applies all keys received this frame before calling listeners. Separate
keys can still arrive in separate frames. Put the round ID, phase and eligible
roster in one shared object when the transition needs all three together.
Keep required destinations in shared state. A broadcast may be missed on rejoin.
Check arrival from the first frame after a move. Stop retrying once the player
arrives or the transition changes. A delayed first check can pull a runner back.
Create `const transfer = roundTransfer()` once in client startup. Import from
`./runtime/pure/roundTransfer`. Give entry and return distinct IDs including
the round number. Derive the current target from shared state on each tick.

```ts
const target = shouldMove ? { id: transitionId, position: destination } : null
const status = transfer(game.now(), feet, target)
if (status === 'move' && target) void movePlayerTo({ newRelativePosition: target.position })
```

Use the current local player position for `feet`. Give the height of the
walkable surface. A landing needs feet within one metre vertically and two
metres overall. Show arrival on `arrived`, including after a personal restart.
A server acknowledgement alone cannot confirm which floor the player is on. A null target cancels retries.
Do not switch the target on and off based on distance. When arrival is confirmed,
the same ID stays idle even as the player moves away. Handle `missed` with
a recovery cue. The server still decides who can earn a reward.
A missed transition must leave
a way to play or a clearly communicated wait for the next round. In Play test
a player who stays in the lobby, one elimination, and one earned finish.

For strict survival, use `arenaRound` from `./runtime/pure/arenaRound` on the server
once the entry window ends. Pass the invitees, `p => game.positionOf(p)` and a
position predicate covering all playable areas and shelters, excluding the lobby.
Call `eliminate(p)` for knockout and leave. Each `remaining()` check permanently
drops missing or out-of-bounds players for this attempt. End when empty. Award
only the players returned by `finish()` at the end. A second call returns none.
Games allowing reentry or a grace period need their own eligibility rules.

For a race or escape round, use `raceRound` from `./runtime/pure/raceRound`.
Stage players at the start during the countdown. At GO create the race once.

```ts
const go = game.now()
const fork = [{ ...upperTrail, id: 'upper' }, { ...lowerTrail, id: 'lower' }]
const course = { start, checkpoints: [fork, pass], finish, endsAt: go + durationMs }
const race = raceRound(invited, p => game.positionOf(p), course, go)
```

Each gate uses `{x, y, z, radius}` in scene metres. Put it on visible ground
where the player lands. Allow for different paths and network sampling.
Here either trail leads to the pass, then the finish. Keep gates separated.
On death or leave call `race.eliminate(player)`. For recovery on the same
attempt move back to a safe landing and keep earned checkpoints. For
individual time trials ignore the start trigger while a run is active,
even before checkpoint one. Keep its clock and hits until explicit restart
or completion. Test a first hit followed by another start crossing.
For a recoverable race put the clear destination in `returnTo` on each gate.
On the server use `race.recoveryOf(player, game.now())` and refuse null.
For trap courses pass the full trap list as the third argument and put
the second reserved landing in `alternateReturn` when available. Verify
the returned player can stand still through a full cycle and walk out.
Send that destination with `publishTransfer`. Keep recovery separate from
restarting. Never accept coordinates or a gate ID from the client.
Each tick take one `now = game.now()`. Resolve hazards only before the
deadline. Then read `const { passed, finished, expired, done } = race.sample(now)`.
For marked obstacle exits, set the gate at the approach and copy its
reported `exit: {x, y, z, radius}`. Use `race.sample(now, traps)` instead.
A sampled hit cancels the crossing. Wait for the exit stripe before
showing success. Verify direct entry at the stripe earns nothing.
With `trapMotion`, a jet emits a warning and a burst from the same clock as
contact. Keep the nozzle stationary. Set `spray: 'steam'` for vapor or
`spray: 'none'` if a custom plume already covers the contact volume.
On dry race trails choose `trap: 'jet'` with `rowAt` naming one intermediate
checkpoint and no target. The terrain fits vents across its outbound path.
For each reported row spread `...jetRow(area, vents, startsAt, { spray: 'steam' })`
from `pure/trap` into the shared list. Keep one start time per row across
runners. The split entry drives particles. Cross once during the burst
and again just after it ends. Verify a hit, recovery and a fair crossing.
Use each `{player, count, gateId}` in passed to show the next landmark and
apply the chosen effect once. Signal the tradeoff on the approach. For example,
the upper trail can protect against one hit while the lower earns a bonus
on a successful finish. For time bonuses put `bonusMs` on the checkpoint.
Set a short `sign` on each branch with its landmark symbol and any
non-time effect. Publish `game.setState({ forkHint: forkHint(fork) })`
from `pure/raceRound` once for the current fork. Its text includes the
actual time credit. Show that string at the choice. A travel time
estimate cannot guarantee how long a particular run will take.
Show raw `elapsedMs` as provisional. On done call `race.takeStandings()` once
and pay in ascending `adjustedMs` order. Without bonuses reward each finish immediately.
For individual timed runs compare and display the adjusted finish against
the best. Label raw time separately. Replace directions with earned credit.
From `./runtime/pure/trialRecords` initialize `const record = trialRecords(game)`
once on the server, then call `record(player, finishedMs)` with the adjusted
time. The HUD reads `trialBest(game, myAddress)` by full address. A player
can have a personal record without a leaderboard entry.
At or after endsAt, expired lists the remaining player IDs once. Report time
expiry separately from damage. Omit endsAt for untimed races. End on done.
A late join waits for the next race.
For a free-running course with individual restarts use the Run Progress prefab.

For personal outcomes import `publishResult` on the server and `roundResult`
on the client from `./runtime/pure/roundResult`. Start a new round with
`game.newRound()` when play begins. At settlement call
`publishResult(game, player, { won, message })` with the actual public result.
It returns false for a second result in the same round. Keep private data
out of the message. This helper never changes a wallet or saves a score.
Display `roundResult(game, address)?.message` through intermission. A null
result means the player has no outcome for this round. Never count a roster
reset as a loss. The next `game.newRound()` invalidates the previous results.

For a race, show the finish time immediately. End when all runners
have finished or dropped out. Before the next start, move winners as well
as eliminated players back to the starting area. Verify entry there before
enabling the course. Try standing at the finish through a whole reset.
Give each collapsing surface its own placed entity and match the visible
break to its collision and server rule.

Use `game.playerData<Stats>(player).get()` and `.set(patch)` on the server.
Send a one-time cue to one client with `game.broadcast(name, data, player)`.
Check saved totals after a server restart. A local counter can survive several
rounds without ever reaching storage.

## Contract the code keeps

Written for the placed prefab, so read its params as constructor values or constants in your copy.


There is nothing to import. Game Flow talks through the synced state and messages
every script already has:

- `game.state.flow` — `{ phase, endsAtMs, round, present }`. `phase` is
  `'lobby' | 'round' | 'intermission'`; `endsAtMs` is a `game.now()` instant
  (0 while the lobby is parked or an untimed objective is active); `round` counts rounds PLAYED, from 1; `present`
  is the head count. Read it, never write it.
- `game.round` / `game.onRoundStart` — the engine's round tuple, as always. Game
  Flow starts rounds with `game.newRound()`, so `game.round.number` and
  `game.state.flow.round` differ by the boot round. Key per-round validity on
  `game.round.id`, never on the number: the number counts rounds inside one wake
  of the Multiplayer Server and starts again at 1 after it sleeps, so a token
  written down in one wake would read as current in the next.
- `game.broadcast('announce', { text })` — Game Flow tells every player who won at
  the end of a round. If an Announcer is placed it shows the line; if not,
  nothing happens. Read custom/announcer/ai.md if one is placed.

WHICH SIDE: Game Flow decides everything on the SERVER and every client paints
the sign from `game.state.flow`. Read the state on either side; write nothing,
and call `game.newRound()` only from inside an `if (isServer())` branch.

Params of the prefab's script — set them in the placePrefab request:

- `roundSeconds`: how long a round lasts (default 300). With `endsWhen: 'script'`
  it is only a ceiling. Objective mode ignores this setting.
- `countdownSeconds`: how long the lobby counts down once enough players are in
  (default 10).
- `intermissionSeconds`: how long the winners stay up between rounds (default 10).
- `minPlayers`: players needed before a round starts (default 1).
- `startsWhen`: `'Start button'` (default: with enough players in, a Start
  button starts the countdown, so entering the scene never starts a game) or
  `'enough players'` (it starts by itself). An empty scene goes back to the lobby
  at round 0. Never build your own Start button; set this param. To playtest a
  round: Play, then click the Start button at the top.
- `endsWhen`: `'timer'` ends at the deadline; `'script'` lets the game end it
  early, the deadline a ceiling; `'objective'` has no deadline and lasts until
  the server calls `game.newRound()`.
- `boardKey`: the `game.state` key the winners line is read from (default
  `'leaderboard'`). Point a Leaderboard at the same key.
- `display`: `3D text` or `2D UI`. The screen timer uses UI Theme and includes
  the lobby countdown, current round and intermission. No custom HUD is needed.
- `position`: top, top left, top right or bottom, for the screen timer.
- Words players read, English by default — set them in the game's language:
  `gameTitle` (shown while players gather; empty shows `lobbyLabel`),
  `lobbyLabel` (`LOBBY`), `waitingLabel` (`Waiting for players`), `playersLabel`
  (`{present}/{needed}`, after the waiting label), `startingLabel` (`Starting`),
  `pressStartLabel` (`Press Start to play`), `startButtonLabel` (`Start`),
  `roundLabel` (`ROUND {round}`), `roundOverLabel` (`ROUND {round} OVER`), `nextRoundLabel` (`Next round in`,
  under the countdown between rounds; empty hides that line),
  `winnersLabel` (`Round over — {winners}`), `noWinnersLabel`. Keep the
  `{…}` placeholders; any other empty label falls back to English. They stay as
  set while the game runs: a game that switches language draws its own lines.

For a personal course timer use Run Progress; Game Flow is for shared rounds.

## Source

### `prefabs/game-flow/scripts/pure/flow.ts`

```ts
// Game Flow's phase arithmetic, with no SDK and no I/O.
//
// The loop is lobby → round → intermission → round → …, and every phase is a
// deadline rather than a timer: the server writes when a phase ENDS, and each
// client derives its countdown from that one number against the shared clock.
// A player who joins mid-round therefore lands on the same countdown as
// everyone else without a single extra message.
//
// The lobby parks (endsAtMs 0) while the scene is short of players, so a round
// never burns down in an empty world and the next arrival gets a full lobby.
// With a Start button (`manualStart`) it also stays parked once enough players
// are in, until one of them presses Start: entering the scene, which is what the
// editor's Play does, is not the start of a game.
// An objective round also has endsAtMs 0 and advances on the game's own signal.

export type FlowPhase = 'lobby' | 'round' | 'intermission'

/** What the flow wants the caller to do at this tick. */
export type FlowAction = 'none' | 'startRound' | 'endRound'

export interface FlowConfig {
  roundMs: number
  countdownMs: number
  intermissionMs: number
  minPlayers: number
}

/** The machine's own state. `round` counts rounds PLAYED, from 1. */
export interface FlowState {
  phase: FlowPhase
  endsAtMs: number
  round: number
}

/**
 * What the server publishes. The head count only exists there — a client has no
 * roster — so it rides the fact rather than being counted twice.
 */
export interface FlowFact extends FlowState {
  present: number
}

export const MIN_SECONDS = 1
export const MAX_SECONDS = 3600

/** A creator can type anything into a number field; a 0-second round would spin. */
export function clampSeconds(value: number): number {
  if (!Number.isFinite(value)) return MIN_SECONDS
  return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.round(value)))
}

export function configFromSeconds(
  round: number,
  countdown: number,
  intermission: number,
  minPlayers: number
): FlowConfig {
  return {
    roundMs: clampSeconds(round) * 1000,
    countdownMs: clampSeconds(countdown) * 1000,
    intermissionMs: clampSeconds(intermission) * 1000,
    minPlayers: Number.isFinite(minPlayers) ? Math.max(1, Math.round(minPlayers)) : 1
  }
}

export function lobbyState(): FlowState {
  return { phase: 'lobby', endsAtMs: 0, round: 0 }
}

/** Defensive read: the fact crossed the wire and a script can clobber the key. */
export function asFlowFact(value: unknown): FlowFact | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const phase = record.phase
  if (phase !== 'lobby' && phase !== 'round' && phase !== 'intermission') return null
  const num = (key: string): number => {
    const raw = record[key]
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0
  }
  return { phase, endsAtMs: num('endsAtMs'), round: num('round'), present: num('present') }
}

/**
 * One tick of the machine. Pure: the caller owns the clock, the head count, and
 * the two side effects (`startRound` calls game.newRound, `endRound` closes the
 * round out). Rounds never end here in script mode by accident — the caller
 * decides whether an expired round deadline is the end or only a ceiling.
 */
export function advanceFlow(
  state: FlowState,
  config: FlowConfig,
  present: number,
  nowMs: number,
  manualStart = false
): { state: FlowState; action: FlowAction } {
  if (state.phase === 'round') {
    if (state.endsAtMs > 0 && nowMs >= state.endsAtMs) return { state, action: 'endRound' }
    return { state, action: 'none' }
  }
  const ready = present >= config.minPlayers
  if (state.phase === 'intermission') {
    if (nowMs < state.endsAtMs) return { state, action: 'none' }
    if (!ready) return { state: { phase: 'lobby', endsAtMs: 0, round: state.round }, action: 'none' }
    return { state, action: 'startRound' }
  }
  if (!ready) {
    if (state.endsAtMs === 0) return { state, action: 'none' }
    return { state: { ...state, endsAtMs: 0 }, action: 'none' }
  }
  if (state.endsAtMs === 0) {
    if (manualStart) return { state, action: 'none' }
    return { state: { ...state, endsAtMs: nowMs + config.countdownMs }, action: 'none' }
  }
  if (nowMs >= state.endsAtMs) return { state, action: 'startRound' }
  return { state, action: 'none' }
}

/**
 * A player pressed Start. A new game counts its rounds from 1 again, so the
 * round number a finished game reached does not carry into the next one.
 */
export function pressStart(
  state: FlowState,
  config: FlowConfig,
  present: number,
  nowMs: number
): { state: FlowState; refused?: 'running' | 'players' } {
  if (state.phase !== 'lobby' || state.endsAtMs > 0) return { state, refused: 'running' }
  if (present < config.minPlayers) return { state, refused: 'players' }
  return { state: { phase: 'lobby', endsAtMs: nowMs + config.countdownMs, round: 0 } }
}

// A round carries a deadline, even where a script owns the end: it is the ceiling that
// keeps a forgotten game.newRound() from wedging the loop forever. Only an objective round
// has none (endsAtMs 0), since it is meant to last until its goal is complete.
export function roundState(state: FlowState, config: FlowConfig, nowMs: number, hasDeadline = true): FlowState {
  return { phase: 'round', endsAtMs: hasDeadline ? nowMs + config.roundMs : 0, round: state.round + 1 }
}

export function intermissionState(state: FlowState, config: FlowConfig, nowMs: number): FlowState {
  return { phase: 'intermission', endsAtMs: nowMs + config.intermissionMs, round: state.round }
}

/** Whole seconds left, the way a countdown reads them. */
export function secondsLeft(state: { endsAtMs: number }, nowMs: number): number {
  if (state.endsAtMs === 0) return 0
  return Math.max(0, Math.ceil((state.endsAtMs - nowMs) / 1000))
}

export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const rest = total % 60
  return `${Math.floor(total / 60)}:${rest < 10 ? '0' : ''}${rest}`
}

/** One row of whatever a board key holds — the shapes real games write vary. */
export interface Standing {
  player: string
  score: number
}

const PLAYER_FIELDS = ['player', 'p', 'address', 'wallet', 'name']
const SCORE_FIELDS = ['score', 'points', 'pts', 'value', 'seconds', 'time', 'best']

/**
 * Read a board out of a `game.state` key. Creators write these rows themselves,
 * so the field names differ game to game — anything with a player-ish and a
 * number-ish field is a standing, and anything else is skipped rather than
 * rendered as `[object Object]`.
 */
export function standingsOf(value: unknown): Standing[] {
  if (!Array.isArray(value)) return []
  const out: Standing[] = []
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const playerKey = PLAYER_FIELDS.find((key) => typeof record[key] === 'string' && record[key] !== '')
    const scoreKey = SCORE_FIELDS.find((key) => typeof record[key] === 'number' && Number.isFinite(record[key]))
    if (playerKey === undefined || scoreKey === undefined) continue
    out.push({ player: String(record[playerKey]), score: Number(record[scoreKey]) })
  }
  return out
}

/** Wallets are long; a podium line reads better with the tail. */
export function shortName(player: string): string {
  return player.startsWith('0x') && player.length > 10 ? `${player.slice(0, 6)}…${player.slice(-4)}` : player
}

/**
 * Every word a player reads, so a creator can write them in the game's language. `{round}`,
 * `{present}`, `{needed}` and `{winners}` are filled in where a label names them.
 */
export interface FlowLabels {
  /** The game's name while players gather; empty shows `lobby`. */
  gameTitle: string
  lobby: string
  waiting: string
  players: string
  starting: string
  /** The lobby's line once enough players are in, with a Start button. */
  pressStart: string
  /** The Start button's own label. */
  startButton: string
  round: string
  roundOver: string
  /** Under the winners' countdown, so the break does not read as another round. */
  nextRound: string
  winners: string
  noWinners: string
}

export const DEFAULT_LABELS: FlowLabels = {
  gameTitle: '',
  lobby: 'LOBBY',
  waiting: 'Waiting for players',
  players: '{present}/{needed}',
  starting: 'Starting',
  pressStart: 'Press Start to play',
  startButton: 'Start',
  round: 'ROUND {round}',
  roundOver: 'ROUND {round} OVER',
  nextRound: 'Next round in',
  winners: 'Round over — {winners}',
  noWinners: 'Round over — nobody scored.'
}

/**
 * A cleared field falls back to English rather than a blank line; a line break would split the panel.
 * nextRound is a line of its own, so clearing it drops the line instead.
 */
export function flowLabels(given: Partial<Record<keyof FlowLabels, unknown>>): FlowLabels {
  const out = { ...DEFAULT_LABELS }
  for (const key of Object.keys(DEFAULT_LABELS) as Array<keyof FlowLabels>) {
    const value = given[key]
    if (typeof value !== 'string') continue
    if (value.trim() !== '') out[key] = value.replace(/\s*\n\s*/g, ' ').trim()
    else if (key === 'nextRound') out[key] = ''
  }
  return out
}

export function fillLabel(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))
}

/** Whether the Start button shows: a parked lobby, with enough players in. */
export function canPressStart(fact: FlowFact | null, needed: number): boolean {
  return fact !== null && fact.phase === 'lobby' && fact.endsAtMs === 0 && fact.present >= needed
}

/** The winners line broadcast to every player at the end of a round. */
export function podiumLine(value: unknown, places: number, labels: FlowLabels = DEFAULT_LABELS): string {
  const top = standingsOf(value).slice(0, Math.max(1, places))
  if (top.length === 0) return labels.noWinners
  return fillLabel(labels.winners, { winners: top.map((row, i) => `${i + 1}. ${shortName(row.player)}`).join('  ') })
}

export function panelText(
  fact: FlowFact | null,
  nowMs: number,
  showClock: boolean,
  needed: number,
  labels: FlowLabels = DEFAULT_LABELS,
  manualStart = false
): string {
  const gathering = labels.gameTitle === '' ? labels.lobby : labels.gameTitle
  // before the server's first answer nobody knows the head count yet
  if (fact === null) return `${gathering}\n--:--\n${labels.waiting}`
  const round = { round: fact.round }
  if (fact.phase === 'lobby') {
    if (fact.endsAtMs === 0) {
      if (manualStart && fact.present >= needed) return `${gathering}\n--:--\n${labels.pressStart}`
      return `${gathering}\n--:--\n${labels.waiting} ${fillLabel(labels.players, { present: fact.present, needed })}`
    }
    return `${gathering}\n${formatCountdown(secondsLeft(fact, nowMs))}\n${labels.starting}`
  }
  if (fact.phase === 'intermission') {
    const next = labels.nextRound === '' ? '' : `\n${labels.nextRound}`
    return `${fillLabel(labels.roundOver, round)}\n${formatCountdown(secondsLeft(fact, nowMs))}${next}`
  }
  if (!showClock) return fillLabel(labels.round, round)
  return `${fillLabel(labels.round, round)}\n${formatCountdown(secondsLeft(fact, nowMs))}`
}
```

### `prefabs/game-flow/scripts/game-flow.ts`

```ts
// Lobby, countdown, rounds, winners — the piece that runs a game from start to
// end. Everything it decides is decided once, on the server; the sign on the
// placed entity is what every player draws from those decisions.
//
// The flow rides one shared fact, `game.state.flow` — a phase, the instant that
// phase ends, and the number of rounds played. Nothing here is a timer, so a
// player who joins mid-round reads the same countdown as everybody else, and a
// restart lands everyone on the phase the scene is actually in.
//
// A script may end the round itself with game.newRound(); this piece follows it
// rather than fighting it, and in that mode the round length is only a ceiling —
// when the ceiling fires it goes out through game.newRound() too, so a round
// never ends down two different paths. In objective mode there is no ceiling at all:
// the round lasts until a script calls game.newRound(). See ai.md in this folder.
//
// By default the lobby waits for a player to press Start, so entering the scene
// (the editor's Play) never starts a game by itself. When the last player
// leaves (the editor's Stop) the flow goes back to the lobby at round 0, so the
// next Play starts from the lobby too even if the server stayed awake.
import { TextShape, VisibilityComponent, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from '~runtime/game'
import { onRoundEnd } from '~runtime/roundEnd'
import { mountStatusHud } from '~runtime/statusHud'
import { mountStartButton } from './start-button'
import {
  advanceFlow,
  asFlowFact,
  canPressStart,
  configFromSeconds,
  flowLabels,
  intermissionState,
  lobbyState,
  panelText,
  podiumLine,
  pressStart,
  roundState,
  type FlowConfig,
  type FlowLabels,
  type FlowState
} from './pure/flow'

const FLOW_KEY = 'flow'
const START_REQUEST = 'gameFlow.start'
const ANNOUNCE = 'announce'
const TICK_S = 0.25
const PAINT_S = 0.2
const PODIUM_PLACES = 3

// One Game Flow runs the rounds. A second placed copy still paints its own sign,
// but never drives the phases: two writers on one fact is a fight with no
// winner, and a creator would only see the countdown stutter.
let claimed = false
let clientButton = false

export class GameFlow {
  private primary = false
  private present = new Set<string>()
  private flow: FlowState = lobbyState()
  private accum = 0
  private painted = ''
  private published = ''
  private warnedCeiling = false
  private starting = false

  constructor(
    public src: string,
    public entity: Entity,
    /** Round duration for timer mode and safety ceiling for script mode. */
    public roundSeconds: number = 300,
    /** How long the lobby counts down once enough players are in. */
    public countdownSeconds: number = 10,
    /** How long the winners stay up between rounds. */
    public intermissionSeconds: number = 10,
    /** Players needed before a round starts. */
    public minPlayers: number = 1,
    /** "Start button": the lobby waits until a player presses Start. "enough players": the countdown starts by itself. */
    public startsWhen: 'Start button' | 'enough players' = 'Start button',
    /** End by timer, by script with a time ceiling, or by objective with no time limit. */
    public endsWhen: 'timer' | 'script' | 'objective' = 'timer',
    /** The game.state key the winners come from — the key a Leaderboard shows. */
    public boardKey: string = 'leaderboard',
    public display: '3D text' | '2D UI' = '3D text',
    /** For "2D UI": where the round timer sits on screen. */
    public position: 'top' | 'top left' | 'top right' | 'bottom' = 'top',
    /** The game's name, shown while players gather. Empty shows the lobby label. */
    public gameTitle: string = '',
    public lobbyLabel: string = 'LOBBY',
    /** Shown until a round can start. */
    public waitingLabel: string = 'Waiting for players',
    /** After the waiting label: {present} players in, {needed} to start. */
    public playersLabel: string = '{present}/{needed}',
    public startingLabel: string = 'Starting',
    /** The lobby's line once enough players are in, with a Start button. */
    public pressStartLabel: string = 'Press Start to play',
    public startButtonLabel: string = 'Start',
    /** {round} is the round number. */
    public roundLabel: string = 'ROUND {round}',
    public roundOverLabel: string = 'ROUND {round} OVER',
    /** Under the countdown between rounds; empty hides the line. */
    public nextRoundLabel: string = 'Next round in',
    /** The winners line; {winners} lists them. */
    public winnersLabel: string = 'Round over — {winners}',
    public noWinnersLabel: string = 'Round over — nobody scored.'
  ) {}

  private labelsFor: readonly string[] = []
  private labelsCache: FlowLabels | null = null

  // The 2D panel reads this every frame; rebuild only when an inspector edit changes a label.
  private get labels(): FlowLabels {
    const given = [
      this.gameTitle,
      this.lobbyLabel,
      this.waitingLabel,
      this.playersLabel,
      this.startingLabel,
      this.pressStartLabel,
      this.startButtonLabel,
      this.roundLabel,
      this.roundOverLabel,
      this.nextRoundLabel,
      this.winnersLabel,
      this.noWinnersLabel
    ]
    if (this.labelsCache !== null && given.every((value, i) => value === this.labelsFor[i])) return this.labelsCache
    const [gameTitle, lobby, waiting, players, starting, pressStart, startButton, round, roundOver, nextRound, winners, noWinners] = given
    this.labelsFor = given
    this.labelsCache = flowLabels({ gameTitle, lobby, waiting, players, starting, pressStart, startButton, round, roundOver, nextRound, winners, noWinners })
    return this.labelsCache
  }

  private get manualStart(): boolean {
    return this.startsWhen !== 'enough players'
  }

  private get config(): FlowConfig {
    return configFromSeconds(this.roundSeconds, this.countdownSeconds, this.intermissionSeconds, this.minPlayers)
  }

  start(): void {
    if (isServer()) {
      this.primary = !claimed
      claimed = true
      if (!this.primary) {
        console.log('[gameFlow] a second Game Flow is placed — only the first runs the rounds')
        return
      }
      game.onReady(() => {
        this.flow = lobbyState()
        this.publish()
      })
      game.onPlayerJoin((player) => {
        this.present.add(player)
      })
      game.onPlayerLeave((player) => {
        this.present.delete(player)
        if (this.present.size > 0) return
        this.flow = lobbyState()
        this.publish()
      })
      game.onRequest(START_REQUEST, () => {
        if (!this.manualStart) return { ok: false, reason: 'This game starts by itself' }
        const { state, refused } = pressStart(this.flow, this.config, this.present.size, game.now())
        if (refused === 'running') return { ok: false, reason: 'A game is already running' }
        if (refused === 'players') return { ok: false, reason: 'Waiting for players' }
        this.flow = state
        this.publish()
        return { ok: true }
      })
      // Every round start comes through here — this piece's own and any a script
      // starts — so the two can never both end one round. A round a script ended
      // gets no podium from here: the script that closed it writes its own, and
      // this one would be read from a board the script has not filled yet.
      game.onRoundStart((round) => {
        // Round 1 is the round every scene boots into; the lobby sits in it.
        if (round.number <= 1) return
        this.flow = roundState(this.flow, this.config, game.now(), this.endsWhen !== 'objective')
        this.publish()
      })
      // A game that decides its own winner (a team wiped out) ends the round here and still gets the break.
      onRoundEnd((text) => {
        if (this.flow.phase !== 'round') return false
        game.broadcast(ANNOUNCE, { text: text.trim() === '' ? podiumLine(game.state[this.boardKey], PODIUM_PLACES, this.labels) : text })
        this.flow = intermissionState(this.flow, this.config, game.now())
        this.publish()
        return true
      })
      game.every(TICK_S, () => this.tick())
      return
    }
    if (this.manualStart && this.primaryOnClient()) {
      mountStartButton(
        () => ({ show: canPressStart(asFlowFact(game.state[FLOW_KEY]), this.config.minPlayers), label: this.labels.startButton, pending: this.starting }),
        () => this.askStart()
      )
    }
    if (this.display === '2D UI') {
      VisibilityComponent.createOrReplace(this.entity, { visible: false })
      TextShape.deleteFrom(this.entity)
      mountStatusHud(this.position, () => {
        const [label, value = '', detail] = this.text().split('\n')
        return { label, value, detail }
      })
    }
  }

  update(dt: number): void {
    if (isServer() || this.display === '2D UI') { return }
    this.accum += dt
    if (this.accum < PAINT_S) return
    this.accum = 0
    this.paint()
  }

  // Two placed copies paint two signs, but one Start button is enough.
  private primaryOnClient(): boolean {
    const first = !clientButton
    clientButton = true
    return first
  }

  private askStart(): void {
    if (this.starting) return
    this.starting = true
    game.request<{ ok: boolean; reason?: string }>(START_REQUEST).then((reply) => {
      if (reply?.ok !== true) console.log(`[gameFlow] Start was refused: ${reply?.reason ?? 'no answer'}`)
    }).catch((error: unknown) => {
      console.log(`[gameFlow] could not reach the server to start: ${String(error)}`)
    }).finally(() => {
      this.starting = false
    })
  }

  private tick(): void {
    const config = this.config
    const { state, action } = advanceFlow(this.flow, config, this.present.size, game.now(), this.manualStart)
    this.flow = state
    if (action === 'startRound') {
      game.newRound()
      return
    }
    if (action === 'endRound') {
      // In script mode the deadline is only a ceiling, and ending the round here
      // would skip the script's own close — its payout, its podium, its teleport
      // home — with nothing printed. Go out the same door a script goes out.
      if (this.endsWhen === 'script') {
        this.warnCeiling()
        game.newRound()
        return
      }
      this.announcePodium()
      this.flow = intermissionState(this.flow, config, game.now())
    }
    this.publish()
  }

  private warnCeiling(): void {
    if (this.warnedCeiling) return
    this.warnedCeiling = true
    console.log(
      '[server] Game Flow: The round hit its time ceiling — call game.newRound() from your script, or raise the ceiling.'
    )
  }

  private announcePodium(): void {
    game.broadcast(ANNOUNCE, { text: podiumLine(game.state[this.boardKey], PODIUM_PLACES, this.labels) })
  }

  private publish(): void {
    const fact = { ...this.flow, present: this.present.size }
    const json = JSON.stringify(fact)
    // 4 Hz of an unchanged fact is 4 Hz of wire traffic for nothing.
    if (json === this.published) return
    this.published = json
    game.setState({ [FLOW_KEY]: fact })
  }

  private text(): string {
    const fact = asFlowFact(game.state[FLOW_KEY])
    return panelText(fact, game.now(), this.endsWhen === 'timer', this.config.minPlayers, this.labels, this.manualStart)
  }

  private paint(): void {
    const text = this.text()
    if (text === this.painted) return
    this.painted = text
    TextShape.createOrReplace(this.entity, {
      text,
      fontSize: 3,
      textColor: { r: 1, g: 1, b: 1, a: 1 },
      outlineColor: { r: 0, g: 0, b: 0 },
      outlineWidth: 0.1
    })
  }
}
```

