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
