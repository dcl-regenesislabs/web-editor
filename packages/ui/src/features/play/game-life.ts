// The Game strip's states, read off the line the game module prints on every
// serverLife transition (`[studio] game-life <state>`, preview only). The editor
// has no view into the played scene's ECS, so the console is the channel; the
// ladder itself stays in serverLife, where the runtime already lives by it.
//
// The strip's EXISTENCE is not read from here — a game scene shows it from the
// moment Play starts (uses-game.ts), because the line above is gated on a
// preview realm the editor's Play never reports, so waiting for it meant no
// strip at all. Until a line arrives the strip reads the clock instead.
//
// Pure: log text in, strip out. The polling half is PlayGame.tsx.

export const GAME_LIFE_MARKER = '[studio] game-life'
// The answer to the assistant playtest's state probe (game.ts `PROBE_LINE`), machinery too.
export const GAME_PROBE_MARKER = '[studio] game-probe'

export type GameLife = 'running' | 'waking' | 'asleep' | 'unreachable'

// serverLife's five rungs, mapped to the states the creator sees. `degraded`
// reads as running on purpose: a hitch names no gesture a creator could take, so
// the lagging state was cut rather than shown as anxiety with no next step. It
// resolves to running or asleep on its own within seconds.
const LADDER = new Map<string, GameLife>([
  ['running', 'running'],
  ['degraded', 'running'],
  ['waking', 'waking'],
  ['asleep', 'asleep'],
  ['unreachable', 'unreachable']
])

/** The last state the played scene reported, or null when it never has one. */
export function parseGameLife(logs: string): GameLife | null {
  let found: GameLife | null = null
  for (const line of logs.split('\n')) {
    const at = line.indexOf(GAME_LIFE_MARKER)
    if (at === -1) continue
    const word = line.slice(at + GAME_LIFE_MARKER.length).trim().split(/\s+/)[0]
    const life = LADDER.get(word)
    if (life !== undefined) found = life
  }
  return found
}

/** True for a line the Game console tab must not show — machinery, not output. */
export function isGameLifeLine(line: string): boolean {
  return line.includes(GAME_LIFE_MARKER) || line.includes(GAME_PROBE_MARKER)
}

/** How long a game scene may stay silent before the strip calls it unreachable. */
export const GAME_SILENT_MS = 20_000

/** The state of a game that has said nothing yet: waking, then out of reach. */
export function silentLife(silentMs: number): GameLife {
  return silentMs >= GAME_SILENT_MS ? 'unreachable' : 'waking'
}

/** The state the strip shows: what the scene reported, or what the clock says while it has reported nothing. */
export function gameLife(reported: GameLife | null, silentMs: number): GameLife {
  return reported ?? silentLife(silentMs)
}

// How the strip reads the console. The scene prints its game-life line ONCE per
// transition, so a transition whose line has scrolled out of the tail between two
// polls is gone for good — the strip would keep showing the state before it.
//
// Two guards, because either alone leaves a hole. The tail is sized far above the
// worst case a scene can print in one poll window, so a transition has to survive
// only ~2s of output rather than ~2s of a 60-line budget; and a poll that finds
// no line at all leaves the last state standing (PlayGame.tsx), so a tail that
// has scrolled past every line can never regress the strip to silence.
export const GAME_POLL_MS = 2000
export const GAME_LOG_TAIL = 400

export interface GameStrip {
  text: string
  /** green when the game is up, red when it cannot be reached, neutral between */
  tone: 'server' | 'danger' | 'default'
  /** the state offers the Logs drawer as its next gesture */
  logs: boolean
}

/** `seconds` is how long this state has been showing — only Waking spends it. */
export function gameStrip(life: GameLife, seconds: number): GameStrip {
  switch (life) {
    case 'running':
      return { text: '● Game running', tone: 'server', logs: false }
    case 'waking':
      return { text: `◐ Waking… ${Math.max(0, Math.floor(seconds))}s`, tone: 'default', logs: false }
    case 'asleep':
      return { text: '○ Game asleep — wakes when a player arrives.', tone: 'default', logs: false }
    case 'unreachable':
      return { text: '✕ Can’t reach the Multiplayer Server —', tone: 'danger', logs: true }
  }
}

// The runtime's error cards print once per session into the Game tab, three
// clicks from the strip the creator is watching — so a scene that runs while
// dropping every message read `● Game running` and nothing else. A state that
// already offers the logs keeps its own wording: it points at the same drawer.
/** The strip with the problems the console has printed, when there are any. */
export function withProblems(strip: GameStrip, problems: number): GameStrip {
  if (problems < 1 || strip.logs) return strip
  return { text: `${strip.text} · ${problems} ${problems === 1 ? 'problem' : 'problems'}`, tone: 'danger', logs: true }
}
