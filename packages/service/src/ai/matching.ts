import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import { ToolRefused, type BrowserCall } from './types.ts'

const iconId = /^(?:game-icons|tabler|lucide|pixelarticons|kenney):[a-z0-9][a-z0-9-]*$/
const field = Type.String({ minLength: 1, maxLength: 100 })
export const marksSchema = Type.Array(Type.Object({
  key: field,
  icon: Type.String({ pattern: iconId.source, maxLength: 100 }),
  pair: Type.String({ minLength: 1, maxLength: 160 })
}, { additionalProperties: false }), {
  maxItems: 12, default: [],
  description: 'When matching objects or routes, give each state key a distinct icon and name the pair of surfaces it belongs on. Imports once for world and HUD. Ready IDs include tabler:moon-filled, tabler:bolt-filled, tabler:heart-filled, tabler:leaf-filled and tabler:star-filled. Or use findIcons results. Use [] for no matches, intentional mysteries or a custom physical cue. When promising matching icons, list them here.'
})

interface Mark { key: string; icon: string; pair: string }

export function readMarks(input: unknown): Mark[] | undefined {
  if (!Array.isArray(input) || input.length < 1 || input.length > 12) return
  const marks: Mark[] = []
  for (const row of input) {
    if (!object(row) || typeof row.key !== 'string' || !row.key.trim() || row.key.length > 100 ||
      typeof row.icon !== 'string' || !iconId.test(row.icon) || row.icon.length > 100 ||
      typeof row.pair !== 'string' || !row.pair.trim() || row.pair.length > 160) return
    const key = row.key.trim()
    if (marks.some(mark => mark.key.toLowerCase() === key.toLowerCase() || mark.icon === row.icon)) return
    marks.push({ key, icon: row.icon, pair: row.pair.trim() })
  }
  return marks
}

export async function importMarks(marks: Mark[], call: BrowserCall, signal: AbortSignal) {
  const requests = marks.map(({ icon }) => ({ type: 'addIcon', id: icon }))
  let response: unknown
  try {
    response = JSON.parse(await call('scene_request', {
      request: { type: 'batch', requests }, label: 'Preparing matching symbols'
    }, signal))
  } catch (error) {
    if (error instanceof ToolRefused) throw error
  }
  signal.throwIfAborted()
  const results: unknown[] = object(response) && Array.isArray(response.results) ? response.results : []
  return marks.map(({ key, icon, pair }, i) => {
    const row = results[i]
    const path = object(row) && row.ok === true && object(row.result) ? row.result.path : undefined
    return { key, pair, src: path === 'assets/images/icons/' + icon.replace(':', '-') + '.png' ? path : null }
  })
}

export function reviewMarks(symbols: { key: string; src: string | null }[], sources: Iterable<string>) {
  const missing = symbols.filter(mark => !mark.src).map(mark => mark.key)
  const notes = missing.length ? ['Missing icon imports for ' + JSON.stringify(missing) + '. Check for a readable fallback.'] : []
  const world = [...sources].filter(source => source.includes('surfaceMark'))
  const unchecked = symbols.filter(({ src }) => src && !world.some(source => source.includes(src)))
  if (unchecked.length) {
    notes.push('No direct surfaceMark and texture reference together for ' + JSON.stringify(unchecked.map(mark => mark.key)) +
      '. Check both matching objects from the decision point. Keep working indirect, custom or intentional hidden cues.')
  }
  return notes.length ? '\n' + notes.join('\n') : ''
}

export const markUsage = 'Match by key. On the client import { surfaceMark } from "./runtime/surfaceMark". Attach surfaceMark(parentEntity, src, localPosition, widthInMetres, rotation?) once just outside a dark flat face (default faces -Z). Reuse src on the held display and matching destination, and for HUD textures. For collectibles use mountCompactHud(() => ({goals: items.map(i => ({label:i.name, icon:i.src ?? undefined, done:has(i.key)}))})) from ./runtime/hudKit. Adapt names to your state. Up to three short labels show separately. Keep pending clues opaque and legible. Call .remove() on disposal. Keep pointer events on the original target. For null src use a distinct physical shape.'
