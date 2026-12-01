// The Lucky Box's decisions, with no SDK: which line a click shows, when the box
// takes another click, and how far the lid is open at each frame.

export const MESSAGE_SECONDS = 3
export const OPEN_SECONDS = 0.4
export const OPEN_DEGREES = 110
// two lines of the 340 px HUD notice at its size-20 text
export const MAX_TEXT_CHARS = 60
export const MIN_COOLDOWN_S = 1
export const MAX_COOLDOWN_S = 600

export interface BoxState {
  /** 0 closed, 1 fully open, moving toward `open` at 1 / OPEN_SECONDS a second. */
  openness: number
  open: boolean
  cooldownLeft: number
  text: string
  textLeft: number
}

export const CLOSED_BOX: BoxState = { openness: 0, open: false, cooldownLeft: 0, text: '', textLeft: 0 }

export function clampCooldown(seconds: number): number {
  if (!Number.isFinite(seconds)) return 5
  return Math.min(MAX_COOLDOWN_S, Math.max(MIN_COOLDOWN_S, seconds))
}

/** The lines worth showing: trimmed, single-spaced, non-empty, cut at MAX_TEXT_CHARS. */
export function messageLines(messages: unknown): string[] {
  if (!Array.isArray(messages)) return []
  const lines: string[] = []
  for (const value of messages) {
    if (typeof value !== 'string') continue
    const text = value.replace(/\s+/g, ' ').trim()
    if (text === '') continue
    const chars = Array.from(text)
    lines.push(chars.length > MAX_TEXT_CHARS ? `${chars.slice(0, MAX_TEXT_CHARS - 1).join('')}…` : text)
  }
  return lines
}

/** `random` is in [0, 1), as Math.random returns. */
export function pickLine(lines: string[], random: number): string {
  if (lines.length === 0) return ''
  const index = Math.min(lines.length - 1, Math.max(0, Math.floor(random * lines.length)))
  return lines[index]
}

/** A click: opens the box and picks a line, or changes nothing while the cooldown runs. */
export function press(state: BoxState, lines: string[], cooldown: number, random: number): BoxState {
  if (state.cooldownLeft > 0) return state
  const text = pickLine(lines, random)
  return { ...state, open: true, cooldownLeft: clampCooldown(cooldown), text, textLeft: text === '' ? 0 : MESSAGE_SECONDS }
}

export function tick(state: BoxState, dt: number): BoxState {
  if (!(dt > 0)) return state
  const cooldownLeft = Math.max(0, state.cooldownLeft - dt)
  const open = state.open && cooldownLeft > 0
  const textLeft = Math.max(0, state.textLeft - dt)
  const step = dt / OPEN_SECONDS
  const openness = open ? Math.min(1, state.openness + step) : Math.max(0, state.openness - step)
  return { openness, open, cooldownLeft, text: textLeft > 0 ? state.text : '', textLeft }
}

export interface BoxPart<T> {
  id: T
  /** has a mesh or collider of its own */
  drawn: boolean
  hasChildren: boolean
}

/**
 * The lid hinge among the root's children: the bare group that holds the lid. Chosen by
 * structure because a Spawner clone carries no Name, and skipping drawn parts keeps the body
 * from being picked when something (a Spawner the editor adds, say) is parented under it.
 */
export function findHinge<T>(children: Array<BoxPart<T>>): T | null {
  return children.find((part) => !part.drawn && part.hasChildren)?.id ?? null
}

/** The lid's angle in degrees for an openness, eased so it pops up and settles. */
export function lidDegrees(openness: number): number {
  const t = Math.min(1, Math.max(0, openness))
  return OPEN_DEGREES * (1 - (1 - t) ** 3)
}
