// Prop Hunt's rules, with no SDK and no I/O.
//
// One match is one Game Flow round: hiders get a head start to pick a disguise and
// find a spot while hunters wait blind, then hunters shoot until every hider is found
// or the hunt runs out. Everything a player sees comes from one fact the server
// writes, `game.state.propHunt`, and the phase is derived from its two deadlines on
// the shared clock, so a player who joins late lands in the same phase as everyone.

export type HuntPhase = 'idle' | 'hiding' | 'hunting' | 'over'
export type Team = 'hunters' | 'hiders'

export interface HuntFact {
  /** game.round.id of the round this match belongs to. */
  round: string
  hunters: string[]
  hiders: string[]
  /** game.now() instants: hunters wait until hideUntil, the hunt ends at huntUntil. */
  hideUntil: number
  huntUntil: number
  /** Hits each hider can still take; 0 is found. */
  health: Record<string, number>
  /** Each hider's disguise: the scene name of the model they look like. */
  disguise: Record<string, string>
  winner: '' | Team
}

export interface HuntConfig {
  hideMs: number
  huntMs: number
  hits: number
}

export const MAX_SECONDS = 3600

function seconds(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(MAX_SECONDS, Math.max(1, Math.round(value)))
}

export function huntConfig(hideSeconds: number, huntSeconds: number, hits: number): HuntConfig {
  return {
    hideMs: seconds(hideSeconds, 30) * 1000,
    huntMs: seconds(huntSeconds, 180) * 1000,
    hits: Number.isFinite(hits) ? Math.min(100, Math.max(1, Math.round(hits))) : 10
  }
}

/** The disguise names a creator typed, in order, without blanks or repeats. */
export function nameList(value: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of value.split(',')) {
    const name = raw.trim()
    if (name === '' || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
  }
  return out
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * Splits the players in. Half of them hunt, rounded down so the odd player hides:
 * hunters already have the guns. A player alone hides, so a playtest with one
 * player can still try every disguise.
 */
export function assignTeams(players: readonly string[], random: () => number): { hunters: string[]; hiders: string[] } {
  const shuffled = [...new Set(players)]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = swap
  }
  const huntersCount = shuffled.length < 2 ? 0 : Math.max(1, Math.floor(shuffled.length / 2))
  return { hunters: shuffled.slice(0, huntersCount), hiders: shuffled.slice(huntersCount) }
}

export function newMatch(
  round: string,
  players: readonly string[],
  disguises: readonly string[],
  config: HuntConfig,
  nowMs: number,
  random: () => number
): HuntFact {
  const { hunters, hiders } = assignTeams(players, random)
  const health: Record<string, number> = {}
  const disguise: Record<string, string> = {}
  // A hider with no disguise would be an invisible player, so everyone starts as something.
  for (const hider of hiders) {
    health[hider] = config.hits
    if (disguises.length > 0) disguise[hider] = disguises[Math.floor(random() * disguises.length)]
  }
  return { round, hunters, hiders, hideUntil: nowMs + config.hideMs, huntUntil: nowMs + config.hideMs + config.huntMs, health, disguise, winner: '' }
}

/** Defensive read: the fact crossed the wire and a script can clobber the key. */
export function asHuntFact(value: unknown): HuntFact | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const strings = (raw: unknown): string[] => Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []
  const map = <T>(raw: unknown, keep: (item: unknown) => item is T): Record<string, T> => {
    const out: Record<string, T> = {}
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
    for (const [key, item] of Object.entries(raw)) if (keep(item)) out[key] = item
    return out
  }
  const num = (raw: unknown): number => typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
  const winner = record.winner === 'hunters' || record.winner === 'hiders' ? record.winner : ''
  return {
    round: typeof record.round === 'string' ? record.round : '',
    hunters: strings(record.hunters),
    hiders: strings(record.hiders),
    hideUntil: num(record.hideUntil),
    huntUntil: num(record.huntUntil),
    health: map(record.health, (item): item is number => typeof item === 'number' && Number.isFinite(item)),
    disguise: map(record.disguise, (item): item is string => typeof item === 'string'),
    winner
  }
}

/**
 * Where the match is. `roundRunning` is Game Flow's word: outside its round there is
 * no match, whatever the last fact still says.
 */
export function huntPhase(fact: HuntFact | null, roundRunning: boolean, nowMs: number): HuntPhase {
  if (fact === null || !roundRunning || fact.round === '') return 'idle'
  if (fact.winner !== '') return 'over'
  if (nowMs < fact.hideUntil) return 'hiding'
  return 'hunting'
}

export function teamOf(fact: HuntFact | null, player: string): Team | null {
  if (fact === null) return null
  if (fact.hunters.includes(player)) return 'hunters'
  if (fact.hiders.includes(player)) return 'hiders'
  return null
}

export function hidersLeft(fact: HuntFact): string[] {
  return fact.hiders.filter((hider) => (fact.health[hider] ?? 0) > 0)
}

export function isFound(fact: HuntFact, hider: string): boolean {
  return fact.hiders.includes(hider) && (fact.health[hider] ?? 0) <= 0
}

/** Who has won now, or '' while the match is still on. */
export function decide(fact: HuntFact, nowMs: number): '' | Team {
  if (fact.winner !== '') return fact.winner
  if (fact.hiders.length > 0 && hidersLeft(fact).length === 0) return 'hunters'
  if (nowMs >= fact.huntUntil) return 'hiders'
  return ''
}

export interface ShotCheck {
  fact: HuntFact
  shooter: string
  target: string
  nowMs: number
  shooterAt: { x: number; y: number; z: number } | null
  targetAt: { x: number; y: number; z: number } | null
  /** a position may be missing: a creator's own preview */
  waived?: boolean
  lastHitMs: number
}

export const MIN_HIT_GAP_MS = 250
export const MAX_RANGE_M = 70

/**
 * Whether the server counts a hit a hunter's client reported. The client saw its
 * bullet touch the hider; the server only checks that it could have: the right
 * phase, the right teams, a hider still in, a gap since the last hit, and range.
 */
export function refuseHit(check: ShotCheck): string | null {
  const { fact, shooter, target, nowMs } = check
  if (huntPhase(fact, true, nowMs) !== 'hunting' || nowMs >= fact.huntUntil) return 'not hunting'
  if (!fact.hunters.includes(shooter)) return 'not a hunter'
  if (!fact.hiders.includes(target) || isFound(fact, target)) return 'not a hider in play'
  if (nowMs - check.lastHitMs < MIN_HIT_GAP_MS) return 'too fast'
  if (check.shooterAt === null || check.targetAt === null) return check.waived === true ? null : 'out of range'
  const dx = check.shooterAt.x - check.targetAt.x
  const dy = check.shooterAt.y - check.targetAt.y
  const dz = check.shooterAt.z - check.targetAt.z
  return dx * dx + dy * dy + dz * dz > MAX_RANGE_M * MAX_RANGE_M ? 'out of range' : null
}

export function afterHit(fact: HuntFact, target: string): HuntFact {
  const left = Math.max(0, (fact.health[target] ?? 0) - 1)
  return { ...fact, health: { ...fact.health, [target]: left } }
}

/**
 * A player who left is out of the match. When the last of a team leaves, the other
 * team wins: nobody is left to find them, or nobody is left to find.
 */
export function withoutPlayer(fact: HuntFact, player: string): HuntFact {
  const health = { ...fact.health }
  const disguise = { ...fact.disguise }
  delete health[player]
  delete disguise[player]
  const hunters = fact.hunters.filter((other) => other !== player)
  const hiders = fact.hiders.filter((other) => other !== player)
  let winner = fact.winner
  if (winner === '' && fact.hunters.length > 0 && hunters.length === 0 && hiders.length > 0) winner = 'hiders'
  if (winner === '' && fact.hiders.length > 0 && hiders.length === 0 && hunters.length > 0) winner = 'hunters'
  return { ...fact, hunters, hiders, health, disguise, winner }
}

/** Seconds on the clock for this phase, the way a countdown reads them. */
export function secondsLeft(fact: HuntFact, phase: HuntPhase, nowMs: number): number | null {
  if (phase === 'hiding') return Math.max(0, Math.ceil((fact.hideUntil - nowMs) / 1000))
  if (phase === 'hunting') return Math.max(0, Math.ceil((fact.huntUntil - nowMs) / 1000))
  return null
}

/** One row per player with wins, highest first: the shape a Leaderboard reads. */
export function winsBoard(wins: Record<string, number>, limit = 20): Array<{ player: string; score: number }> {
  return Object.entries(wins)
    .filter(([, score]) => Number.isFinite(score) && score > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([player, score]) => ({ player, score }))
}

export function addWins(wins: Record<string, number>, players: readonly string[]): Record<string, number> {
  const out = { ...wins }
  for (const player of players) out[player] = (out[player] ?? 0) + 1
  return out
}
