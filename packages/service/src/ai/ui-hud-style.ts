import { object } from '../../../contract/src/assistant.ts'
import type { PictureData } from './images.ts'
import type { WalletImages } from './thumbnail.ts'
import type { BrowserCall } from './types.ts'

/** Drawings the second sheet may spend. The style is whole without it, so it gets fewer than the first. */
const TRIES = 2

export interface UiHudBrief { theme: string; hud: string; button: string; text: string }

export function uiHudPrompt(brief: UiHudBrief, dark: boolean, problems: string[]): string {
  const middle = dark ? 'LIGHT, as light as the windows of image 2' : 'DARK, about as dark as the windows of image 2'
  return [
    `Draw the second sprite sheet of a game's UI, 1536x1024, for this theme: ${brief.theme}`,
    'Image 1 is the LAYOUT TEMPLATE, grey shapes on magenta. Image 2 is the finished first sheet: the same set, so the same materials, colours, outline, light and level of finish. Take its style, not its pieces.',
    'Repaint each grey shape at its place and size, touching no other, and add none. No two pieces share a silhouette: each is a thing of this theme, never a plain box, and a grey shape that is not a strip only marks how much room there is:',
    '- wide top left: the EMPTY frame of a health bar. Its left end is plain and rounded, for the health mark is pinned on it later; its right end is a thing of the theme that flares a little past the rim, as in the template (a tail, a flame, a horn, a wing). Between them a thin rim, straight and the same all along, with no rivets or marks on it, round one long dark recessed channel, empty and even in colour, nothing over it.',
    `- thin strip under it: what fills that bar, alone: a rounded strip with a highlight along its top, the same from end to end, no frame. Its face: ${brief.button}, or a brighter colour if that is dark.`,
    '- top right: the clock, the time object below seen from the front and drawn whole, with its own outline and no plaque or box behind it; what stands on top of it (a ring, a crown, a valve) no bigger than in the template. The light panel in its middle is its face or window, one plain flat surface, EMPTY: digits go there, so no hands, marks or sand on it.',
    '- the row of five small shapes, left to right, each a thing cut out along its OWN outline like a sticker, never a picture inside a round badge or ring: the coin, the only round one; the health mark; the goal; the score\'s badge, a jagged burst, crest or creature of the theme; and a chunky button to press, a thing of the theme with a plain EMPTY middle for an icon.',
    '- the three medals: one design in gold, silver and bronze, a short ribbon over a round medal whose plain EMPTY face is that metal too, each cut out along its own outline like a sticker: no plate, card or frame behind it.',
    '- large bottom left: the banner of a win, held up or framed by two characters or creatures of the theme at its sides, its outline lively, never a rectangle; the light rectangle in it is one plain calm surface, empty.',
    '- right, under the medals: a ribbon, plank, scroll or strip of the theme for one line of words, its ends cut, torn or folded as in the template, its middle plain and the same all along, its long edges straight.',
    '- bottom right: ONE single title plaque, unlike that ribbon, with ornaments only at its two ends, its middle plain and empty, nothing standing on it.',
    `What they show: ${brief.hud}.`,
    'Rules:',
    '- Everything outside the pieces is flat pure magenta #FF00FF: no shadow, glow or gradient on it. No magenta inside a piece.',
    `- Text in ${brief.text} is set later on the clock's panel, the ribbon, the win's banner, the title plaque and the button to press, so those five middles are ${middle}.`,
    '- Silhouettes that read at a small size over a busy 3D world, edged the way image 2 edges its pieces.',
    '- No words, letters or numbers anywhere, on the clock or the coin either.',
    '- Seen flat from the front, one light from above. Polished commercial game UI, crisp edges.',
    '- Original art only: nothing from other games, films or brands, and no real logos.',
    ...(problems.length === 0 ? [] : ['The last drawing had these problems, fix them:', ...problems.map((problem) => `- ${problem}`)])
  ].join('\n')
}

export interface UiHudResult { ownStyle: Record<string, unknown>; preview?: string; drawings: number }

/** Draws what stays on screen during play to match a style already saved. A failure here answers why rather than throw:
 *  the style is whole without it. */
export async function drawUiHud(brief: UiHudBrief, dark: boolean, ownStyle: Record<string, unknown>, first: PictureData, call: BrowserCall,
  images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<UiHudResult | { failed: string }> {
  try {
    return await tryUiHud(brief, dark, ownStyle, first, call, images, signal)
  } catch (error) {
    if (signal?.aborted === true) throw error
    return { failed: error instanceof Error ? error.message : String(error) }
  }
}

async function tryUiHud(brief: UiHudBrief, dark: boolean, ownStyle: Record<string, unknown>, first: PictureData, call: BrowserCall,
  images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<UiHudResult | { failed: string }> {
  let layout: unknown
  let problems: string[] = []
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const refused = await images.refusal()
    if (refused !== null) return { failed: refused }
    layout ??= JSON.parse(await call('scene_request', { request: { type: 'uiHudTemplate' }, label: 'Drawing the game\'s HUD' }, signal))
    if (!object(layout) || typeof layout.template !== 'string') throw new Error('The browser sent no layout template.')
    const sheet = await images.generate({ prompt: uiHudPrompt(brief, dark, problems), references: [{ mimeType: 'image/png', data: layout.template }, first], format: 'png' }, signal)
    const cut: unknown = JSON.parse(await call('scene_request', { request: { type: 'saveUiHud', image: sheet.data, mimeType: sheet.mimeType, ownStyle }, label: 'Checking the game\'s HUD' }, signal))
    if (!object(cut)) throw new Error('The browser did not cut the drawing.')
    if (object(cut.ownStyle)) return { ownStyle: cut.ownStyle, drawings: attempt, ...(typeof cut.preview === 'string' ? { preview: cut.preview } : {}) }
    problems = Array.isArray(cut.problems) ? cut.problems.filter((p): p is string => typeof p === 'string') : []
  }
  return { failed: problems.join(' ') }
}
