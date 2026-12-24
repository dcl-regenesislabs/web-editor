import { Type } from 'typebox'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import type { PictureData } from './images.ts'
import type { WalletImages } from './thumbnail.ts'
import type { BrowserCall } from './types.ts'
import { drawUiHud } from './ui-hud-style.ts'

/** Drawings a wallet gets a day: ten styles or more. */
export const DEFAULT_UI_STYLES_PER_DAY = 30
/** Drawings one call may spend: each one after the first is told what the checks found wrong. */
const TRIES = 3

const WINDOWS = ['Frame', 'Scroll', 'Sign', 'Shield'] as const
type WindowShape = typeof WINDOWS[number]
/** Ways to draw a sheet, from the theme and the creator's words: references, not rules. The theme's own art direction wins. */
export const FINISHES = {
  Cartoon: 'a bold cartoon sticker: flat vector art, thick near-black outlines round every piece, a hard offset shadow inside the piece\'s own outline, few flat saturated colours. No bevels, gloss, filigree or realistic texture',
  Painted: 'a big-budget fantasy game: rich materials with depth, bevels and small highlights, painted detail in the corners',
  Clean: 'a modern sports or quiz game: flat crisp shapes, confident angles and cuts, two or three colours, thin even edges. No texture, ornament or outline heavier than it needs',
  Soft: 'a cozy toy world: puffy rounded forms like clay, felt or balloons, gentle shading, warm friendly colours, thick soft edges and no black lines',
  Neon: 'an arcade at night: dark glassy pieces edged with lit tubes, the light kept inside each piece, two or three electric colours',
  Paper: 'a storybook: cut paper, ink and watercolour, uneven hand-made edges, visible paper grain kept very faint, a layered cut-out look'
} as const
export type Finish = keyof typeof FINISHES
export const FINISH_NAMES = Object.keys(FINISHES) as Finish[]

const FRAME = 'one calm, solid panel for text (the light area)'
const BANNER = '- wide bottom left: the title banner, a proud plaque of its own that sits over the window\'s top edge: a different shape and face from the window, ' +
  'not a small copy of it; its middle plain, for text. Banner face:'
/** What the left of the sheet holds for each window shape. */
function windowLines(shape: WindowShape, panel: string, banner: string, props: string): string[] {
  const objects = (where: string) => `- ${where}: two separate objects that will stick out past the window's lower corners, ${props}. The diamonds only mark their centres: draw each object over its diamond, about 170 pixels wide and tall so it hides it, cut out along its own outline with magenta right up to it, like a sticker. Never a round picture or badge: no scenery, sky, ground, disc, plate or frame behind it.`
  if (shape === 'Scroll') return [
    `- big left: one loose flat sheet of paper, nothing attached to it (parchment, cloth, hide or what suits the theme), its left and right edges torn and uneven as in the template, a little darker toward them, the rest ${FRAME}. No frame, wood, metal, rope, rod or curl at its top, foot or sides. Paper: ${panel}.`,
    '- wide top left: one roller, the rod the paper rolls on, lying flat: a turned knob at each end (the outer sixth) and between them a plain round rod, the same all along. The only rod on the sheet: the game itself lays it over the paper\'s ends.',
    objects('the two small diamonds right of the paper, the upper one for the left corner')
  ]
  if (shape === 'Sign') return [
    `- big top left: the sign's lower board (planks, metal, stone or what suits the theme), a sturdy border round ${FRAME}, with no chain or rope on it. Panel: ${panel}.`,
    `${BANNER.replace("sits over the window's top edge", 'hangs above that board').replace('its middle plain', 'its ends pointed as in the template, its middle plain')} ${banner}.`,
    '- the tall thin shape: one straight vertical chain (or rope) with a ring at its top end, the same all along, filling the height, magenta showing on both sides of it and through its links: nothing behind it. The boards hang from two of it.',
    objects('the two small diamonds under the board')
  ]
  if (shape === 'Shield') return [
    `- big top left: the window as a shield, in exactly the template's outline, a sturdy decorated border round ${FRAME}, which stays plain from side to side down to where the shield narrows. Panel: ${panel}.`,
    `- the rectangle right of it: a plain window of the same materials for longer texts, its border round ${FRAME} of the same colour as the shield's.`,
    `${BANNER.replace("the window's top edge", "the shield's upper part").replace('a proud plaque of its own', 'a ribbon with folded swallow tails as in the template')} ${banner}.`,
    objects('the two small diamonds under that window, the upper one for the left corner')
  ]
  return [
    `- big top left: the window, a sturdy decorated border round ${FRAME}. Panel: ${panel}.`,
    `${BANNER} ${banner}.`,
    objects('the two small diamonds right of the window, the upper one for the left corner')
  ]
}

export interface UiStyleBrief {
  theme: string
  emblem: string
  panel: string
  banner: string
  button: string
  window: WindowShape
  finish: Finish
  props: string
  hud: string
  text: string
  titleFont: string
  bodyFont: string
  revise?: string
}

export function uiStylePrompt(brief: UiStyleBrief, problems: string[]): string {
  const fixes = [...(brief.revise === undefined ? [] : [brief.revise]), ...problems]
  return [
    `Draw one sprite sheet of game UI pieces, 1536x1024, for this theme: ${brief.theme}`,
    'The reference is the LAYOUT TEMPLATE, plain on purpose. Every grey shape is one piece; repaint each at exactly the same place and size, and add no others:',
    ...windowLines(brief.window, brief.panel, brief.banner, brief.props),
    `- top right: the main button, its WHOLE face raised and glossy, the brightest thing on the sheet, clearly pressable. Button face: ${brief.button}. ` +
      'Below it the quieter second button; below that a small counter chip.',
    '- small circle under the counter chip, left of the large one: the close button with a clear X.',
    `- large circle: the emblem, ${brief.emblem}. It fills the circle and keeps its own outline: no disc or plate behind it.`,
    `The finish of ${FINISHES[brief.finish]}. Where the theme above asks for another look, follow the theme. Let the theme decide the border's material and silhouette, not a generic box.`,
    'Rules:',
    '- Everything outside the pieces is flat pure magenta #FF00FF: no shadow, glow or gradient on it, neon included: a tube is lit inside its piece. No magenta inside a piece; a pink there is a warm one such as #FF2D8E, with a darker rim round it.',
    `- Text in ${brief.text} is set later on the panel, the banner, the second button and the chip, so all four middles are ${dark(brief.text) ? 'LIGHT, as light as the panel: no dark wood, metal or cloth there' : 'DARK, about as dark as the panel'}. The main button is not one of them: its middle is filled with its own bright colour.`,
    '- No words, letters or numbers anywhere.',
    '- The pieces that hold text (but for a shield) are stretched in the middle: put every ornament in the corners (the outer quarter), nothing in the middle of a side or standing on top, and keep the sides ' +
      'between them straight, upright (never slanted) and the same all along, but for a paper\'s torn edges.',
    '- Seen flat from the front, left and right symmetrical, one light from above, the same materials on every piece. Polished commercial game UI, crisp edges.',
    '- Original art only: nothing from other games, films or brands, and no real logos.',
    ...(fixes.length === 0 ? [] : ['The last drawing had these problems, fix them:', ...fixes.map((fix) => `- ${fix}`)])
  ].join('\n')
}

export function dark(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b < 128
}

export function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max ? value.trim() : null
}

function briefOf(args: unknown): UiStyleBrief | null {
  if (!object(args)) return null
  const theme = text(args.theme, 1200)
  const emblem = text(args.emblem, 300)
  const panel = text(args.panel, 200)
  const banner = text(args.banner, 200)
  const button = text(args.button, 200)
  const ink = text(args.text, 7)
  const window = args.window === undefined ? 'Frame' : WINDOWS.find((shape) => shape === args.window)
  const finish = args.finish === undefined ? 'Painted' : FINISH_NAMES.find((name) => name === args.finish)
  const props = text(args.props, 300)
  const hud = text(args.hud, 300)
  const titleFont = text(args.titleFont, 40)
  const bodyFont = text(args.bodyFont, 40)
  const revise = args.revise === undefined ? undefined : text(args.revise, 500)
  if (theme === null || emblem === null || panel === null || banner === null || button === null || window === undefined || finish === undefined || props === null || hud === null || ink === null || !/^#[\da-f]{6}$/i.test(ink) ||
    titleFont === null || bodyFont === null || revise === null) return null
  return { theme, emblem, panel, banner, button, window, finish, props, hud, text: ink, titleFont, bodyFont, ...(revise === undefined ? {} : { revise }) }
}

export type UiStyleResult = { content: Array<{ type: 'text'; text: string } | { type: 'image'; mimeType: string; data: string }>; details: Record<string, never> }
export const said = (message: string): UiStyleResult => ({ content: [{ type: 'text', text: message }], details: {} })
// without this the assistant falls back quietly, and the creator sees a plainer style with no reason why
export const TELL = 'In your reply tell the creator, in plain words, why their style was not drawn and when it can be.'
const FALLBACK = 'Give the UI Theme an Own style without a drawing instead: a shape, colours and fonts in ownStyle (custom/ui_theme/ai.md).'

export async function drawUiStyle(args: unknown, call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<UiStyleResult> {
  const brief = briefOf(args)
  if (brief === null) throw new Error(`draw_ui_style needs theme, window (Frame, Scroll, Sign or Shield), finish (${FINISH_NAMES.join(', ')}), props, hud, emblem, panel, banner, button, text (#RRGGBB), titleFont and bodyFont.`)
  const refused = await images.refusal()
  if (refused !== null) return said(`${refused} ${TELL} ${FALLBACK}`)
  const layout: unknown = JSON.parse(await call('scene_request', { request: { type: 'uiSheetTemplate', window: brief.window }, label: 'Drawing the UI style' }, signal))
  if (!object(layout) || typeof layout.template !== 'string') throw new Error('The browser sent no layout template.')
  const references: PictureData[] = [{ mimeType: 'image/png', data: layout.template }]
  let problems: string[] = []
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const spent = attempt > 1 ? await images.refusal() : null
    if (spent !== null) return said(`No drawing passed the checks, so nothing was saved, and there are no more tries: ${spent} ${TELL} ${FALLBACK}`)
    let sheet: PictureData
    try {
      sheet = await images.generate({ prompt: uiStylePrompt(brief, problems), references, format: 'png' }, signal)
    } catch (error) {
      if (signal?.aborted === true) throw error
      return said(`${error instanceof Error ? error.message : String(error)} ${TELL} ${FALLBACK}`)
    }
    const cut: unknown = JSON.parse(await call('scene_request', {
      request: { type: 'saveUiStyle', image: sheet.data, mimeType: sheet.mimeType, text: brief.text, titleFont: brief.titleFont, bodyFont: brief.bodyFont, window: brief.window },
      label: 'Checking the UI style'
    }, signal))
    if (!object(cut)) throw new Error('The browser did not cut the drawing.')
    if (object(cut.ownStyle)) {
      const hud = await drawUiHud(brief, dark(brief.text), cut.ownStyle, sheet, call, images, signal)
      const drawn = 'failed' in hud ? null : hud
      const spent = attempt + (drawn?.drawings ?? 0)
      const summary = { type: 'text' as const, text: `Drawn and saved (${spent} ${spent === 1 ? 'drawing' : 'drawings'}). Set the UI Theme's style to "Own" and its ownStyle to exactly: ` +
        `${JSON.stringify(drawn?.ownStyle ?? cut.ownStyle)}\nThe first picture shows its window${drawn === null ? '' : ', the second its bar, clock, counters, medals and win banner'}, with stand-in text and fonts. ` +
        `${'failed' in hud ? `Its bars, clocks and medals stay the kit's plain ones in the style's colours: ${hud.failed} ` : ''}Look: if it does not read as the theme or something is broken, ` +
        'call draw_ui_style once more with the same arguments plus revise.' }
      const pictures = [cut.preview, drawn?.preview].filter((picture): picture is string => typeof picture === 'string')
      return { content: [...pictures.map((data) => ({ type: 'image' as const, mimeType: 'image/jpeg', data })), summary], details: {} }
    }
    problems = Array.isArray(cut.problems) ? cut.problems.filter((p): p is string => typeof p === 'string') : []
  }
  return said(`No drawing passed the checks, so nothing was saved: ${problems.join(' ')} ${FALLBACK}`)
}

export function uiStyleTool(call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>): ToolDefinition {
  const line = (description: string, maxLength: number) => Type.String({ maxLength, description })
  return {
    name: 'draw_ui_style', label: 'Draw UI style',
    description: 'Draw a UI style of the game\'s own with an image model: the window, title banner, buttons, counter chip, close button, an emblem and two objects beside the window, ' +
      'then the health bar, clock, coin and other marks, medals, ribbon, round button and win banner of its HUD, each with a silhouette of its own, cut, checked and saved for the UI Theme prefab\'s Own style, which every kit window, button and HUD chip then draws with. Use it when the creator asks for ' +
      'a UI in a theme that no built-in UI Theme style is (football, Halloween, pirates, candy), once per game; it takes two to five minutes. Not for ' +
      'changing text, layout or fonts, nor for a theme a built-in style fits. revise draws it again with what to change.',
    parameters: Type.Object({
      theme: line('Art direction: the world, its materials and motifs, the mood, and what to avoid. Concrete things (goalposts, chalk lines, laurels), not adjectives', 1200),
      window: Type.Union(WINDOWS.map((shape) => Type.Literal(shape)), { description: 'The window\'s silhouette. Scroll: paper between two rollers (pirates, quests, magic, ancient worlds). ' +
        'Sign: boards hanging on chains or ropes (western, farm, tavern, jungle, workshop). Shield: a crest shape for short messages, with plain windows for the rest (knights, sports, tournaments, heroes). ' +
        'Frame: a decorated rectangle, only when none of the others suits the theme' }),
      finish: Type.Union(FINISH_NAMES.map((name) => Type.Literal(name)), { description: 'How it is drawn, the one closest to the game and the creator\'s words. Vary it between games, and put any look they name in theme, which wins. ' +
        'Cartoon: flat art with thick black outlines (funny, zombies, street, party). Painted: rich materials (epic, medieval, fantasy, pirates). Clean: flat and modern (sports, racing, quiz). ' +
        'Soft: puffy and round (farm, pets, kids, cooking). Neon: lit tubes on dark glass (arcade, space, disco). Paper: cut paper and ink (tales, mystery, watercolour)' }),
      props: line('Two different small objects of the theme that stick out past the window\'s lower corners: "left: ...; right: ...". Compact ones that read at a small size (a lantern, a compass, a boot), whole things rather than scenes, and not the emblem\'s object', 300),
      hud: line('What the HUD shows, one object of the theme each: "time: ...; coin: ...; health: ...; goal: ...". Time is an object with a wide flat face or window for the digits (a pocket watch, a diving helmet, a radar, a tombstone); goal is what the player collects or counts (a pearl, a star, a ghost)', 300),
      emblem: line('One object or crest that says the theme at a glance', 300),
      panel: line('The window\'s calm background: colour with a hex, and at most one very faint pattern', 200),
      banner: line('The title banner\'s face: material and colour, unlike the panel', 200),
      button: line('The main button\'s face: one bright colour, unlike the panel', 200),
      text: Type.String({ pattern: '^#[0-9a-fA-F]{6}$', description: 'Text colour on the panel, banner, second button and chip: very light on dark art, very dark on pale art' }),
      titleFont: line('Google Fonts family for titles and buttons: a heavy display face that reads at small sizes on a button, with solid letters: never a thin, script or text face, nor an outlined, striped or neon-tube one such as Monoton', 40),
      bodyFont: line('Google Fonts family for body text, easy to read, with a bold weight', 40),
      revise: Type.Optional(line('Only what to change from the last drawing', 500)),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => drawUiStyle(args, call, images, signal)
  }
}
