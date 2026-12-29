// The board's reading and rendering, with no SDK and no I/O.
//
// A Leaderboard is a pure reader: the server writes rows into a `game.state` key
// and this turns them into panel text. Creators name those fields themselves —
// one game writes `{ player, seconds }`, the next `{ p, pts }` — so a row is
// anything with a player-ish string and a number, and anything else is skipped
// rather than painted as [object Object].
import { cleanName } from '~runtime/pure/playerName'

export type BoardSort = 'desc' | 'asc'

export interface BoardRow {
  rank: number
  player: string
  score: number
  name?: string
}

const PLAYER_FIELDS = ['player', 'p', 'address', 'wallet', 'name']
const SCORE_FIELDS = ['score', 'points', 'pts', 'value', 'seconds', 'time', 'best']

export const MAX_ROWS = 25

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Wallets are long; a board row reads better with the tail. */
export function shortName(player: string): string {
  return player.startsWith('0x') && player.length > 10 ? `${player.slice(0, 6)}…${player.slice(-4)}` : player
}

/** The display name the writer stored or the viewer resolved, else the short wallet. */
export function rowLabel(row: { player: string; name?: string }): string {
  return cleanName(row.name ?? '') || cleanName(shortName(row.player))
}

/** Whole seconds as m:ss — how an 'asc' board's times want to read. */
export function formatScore(score: number, sort: BoardSort): string {
  if (sort === 'desc') return `${Math.round(score)}`
  const total = Math.max(0, Math.floor(score))
  const rest = total % 60
  return `${Math.floor(total / 60)}:${rest < 10 ? '0' : ''}${rest}`
}

export function clampRows(value: number): number {
  if (!Number.isFinite(value)) return 8
  return Math.min(MAX_ROWS, Math.max(1, Math.round(value)))
}

/**
 * The visible rows of whatever sits under the board key. Sorting here rather than
 * trusting the writer's order is what lets one key feed a "highest wins" board and
 * a "lowest wins" board at once.
 */
export function boardRows(value: unknown, sort: BoardSort, limit: number): BoardRow[] {
  if (!Array.isArray(value)) return []
  const rows: { player: string; score: number; name?: string }[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const playerKey = PLAYER_FIELDS.find((key) => typeof item[key] === 'string' && item[key] !== '')
    const scoreKey = SCORE_FIELDS.find((key) => typeof item[key] === 'number' && Number.isFinite(item[key]))
    if (playerKey === undefined || scoreKey === undefined) continue
    const name = playerKey !== 'name' && typeof item.name === 'string' && item.name.trim() !== '' ? item.name : undefined
    rows.push({ player: String(item[playerKey]), score: Number(item[scoreKey]), ...(name === undefined ? {} : { name }) })
  }
  rows.sort((a, b) => (sort === 'desc' ? b.score - a.score : a.score - b.score))
  return rows.slice(0, clampRows(limit)).map((row, index) => ({ rank: index + 1, ...row }))
}

export function renderPanel(title: string, rows: BoardRow[], sort: BoardSort, placeholder: string): string {
  const lines = [title.trim().toUpperCase(), '']
  if (rows.length === 0) {
    lines.push(placeholder)
    return lines.join('\n')
  }
  for (const row of rows) lines.push(`${row.rank}. ${rowLabel(row)}   ${formatScore(row.score, sort)}`)
  return lines.join('\n')
}

export interface RowSlot { y: number; height: number }

/** The centre and height of each of `count` rows stacked from `top` down to `bottom`, `gap` apart. */
export function rowSlots(count: number, top: number, bottom: number, gap: number): RowSlot[] {
  const n = Math.max(1, Math.round(count))
  const height = Math.max(0.01, (top - bottom - gap * (n - 1)) / n)
  return Array.from({ length: n }, (_, i) => ({ y: top - height / 2 - i * (height + gap), height }))
}

export type RankTone = 'gold' | 'silver' | 'bronze' | 'plain'

export function rankTone(rank: number): RankTone {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'plain'
}

/** A name short enough for its row: longer ones end in an ellipsis. */
export function fitName(name: string, max: number): string {
  return name.length > max ? `${name.slice(0, Math.max(1, max - 1))}…` : name
}

/** The prefab's folder from the script's own location, so a second copy finds its own textures. */
export function prefabBase(scriptSrc: string): string {
  const slash = scriptSrc.lastIndexOf('/')
  const dir = (/\.tsx?$/.test(scriptSrc) && slash > -1 ? scriptSrc.slice(0, slash) : scriptSrc).replace(/\/+$/, '')
  if (dir === 'scripts') return ''
  return dir.endsWith('/scripts') ? dir.slice(0, -'/scripts'.length) : dir
}

export interface BoardColor { r: number; g: number; b: number; a: number }

/** The colours a 3D board takes from the scene's UI Theme. */
export interface BoardPalette {
  frame: BoardColor
  /** The frame around the panel: the accent, lighter. */
  trim: BoardColor
  header: BoardColor
  /** The medallions behind the stars: the accent, darker than the header. */
  deep: BoardColor
  card: BoardColor
  divider: BoardColor
  plainBadge: BoardColor
  /** Text on each surface: white or near-black, whichever reads. */
  onFrame: BoardColor
  onHeader: BoardColor
  onCard: BoardColor
  onPlainBadge: BoardColor
}

const WHITE: BoardColor = { r: 1, g: 1, b: 1, a: 1 }
const INK: BoardColor = { r: 0.08, g: 0.07, b: 0.12, a: 1 }

function mixColor(a: BoardColor, b: BoardColor, weight: number): BoardColor {
  return { r: a.r + (b.r - a.r) * weight, g: a.g + (b.g - a.g) * weight, b: a.b + (b.b - a.b) * weight, a: 1 }
}

function lightness(color: BoardColor): number {
  const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return linear(color.r) * 0.2126 + linear(color.g) * 0.7152 + linear(color.b) * 0.0722
}

export function textOn(surface: BoardColor): BoardColor {
  return lightness(surface) > 0.3 ? INK : WHITE
}

/**
 * The board in the scene's colours: the frame is the theme's accent, the header and the
 * cards are the accent pulled toward the theme's panel (darker on Dark, lighter on Light),
 * so a board in a jungle game is green and in a lava game red without anyone picking.
 */
export function boardPalette(theme: { accent: BoardColor; panel: BoardColor; text: BoardColor }): BoardPalette {
  const frame = { ...theme.accent, a: 1 }
  const header = mixColor(frame, theme.panel, 0.45)
  const card = mixColor(frame, theme.panel, 0.35)
  const plainBadge = mixColor(frame, WHITE, 0.15)
  return {
    frame, header, card, plainBadge,
    trim: mixColor(frame, WHITE, 0.35),
    deep: mixColor(frame, theme.panel, 0.6),
    divider: mixColor(card, theme.text, 0.35),
    onFrame: textOn(frame), onHeader: textOn(header), onCard: textOn(card), onPlainBadge: textOn(plainBadge)
  }
}
