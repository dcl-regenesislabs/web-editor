import { randomBytes } from 'node:crypto'
import { Type } from 'typebox'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { drawSheets } from './draw-sheets.ts'
import type { WalletImages } from './thumbnail.ts'
import type { BrowserCall } from './types.ts'
import { FINISHES, FINISH_NAMES, said, text, type Finish, type UiStyleResult } from './ui-style.ts'

const SHEETS = ['back', 'logo', 'cast'] as const
type Sheet = typeof SHEETS[number]
const PARTS = ['background', 'letters', 'hero', 'friend', 'button'] as const

export interface HomeScreenBrief {
  theme: string
  finish: Finish
  title: string
  background: string
  letters: string
  hero: string
  friend: string
  button: string
  drift: 'up' | 'down'
  text: string
  revise?: string
}

const CUT_RULES = [
  '- Everything outside the objects is flat pure magenta #FF00FF: no shadow, glow, smoke or gradient on it. No magenta inside an object; a pink there is a warm one such as #FF2D8E, with a darker rim round it.',
  '- Each object is one piece, cut out along its own outline like a sticker, with nothing loose floating round it and nothing cut off by the edge of the picture. Wide empty gaps between objects.'
]

function sheetLines(sheet: Sheet, brief: HomeScreenBrief): string[] {
  if (sheet === 'back') return [
    `Draw the background of a video game's title screen, 1536x1024, full bleed to every edge: ${brief.background}.`,
    'A deep, breathtaking wide view with far, middle and near layers and dramatic light. The middle and the upper half stay calm and simple, since the logo goes over them; what is interesting is at the sides and along the foot.',
    'Rules:', '- No characters, no words, letters or numbers, no interface, no frame.'
  ]
  if (sheet === 'logo') return [
    `Draw ONE video game logo, 1536x1024. It is the title, spelled exactly "${brief.title}": every letter once, in order, accents included${brief.title.includes(' ') ? ', on two lines of about the same length' : ''}.`,
    `The letters are ${brief.letters}. They are the logo's shape: huge, tightly packed, slightly arched, of different sizes, with one or two objects of the theme growing out of them. Never on a plate, in a box or in a circle. It fills most of the picture.`,
    'Rules:', '- No other words, no slogan.', ...CUT_RULES
  ]
  return [
    'Draw one sprite sheet for a video game\'s title screen, 1536x1024. Exactly three objects:',
    `- left, almost half of the width and nearly the whole height: ${brief.hero}, full body, turned a little to the RIGHT.`,
    `- right, in the upper two thirds: ${brief.friend}, full body, turned a little to the LEFT.`,
    `- bottom right, under the second with a wide gap: a wide button, four times as wide as tall, with something of the theme at its two ends and a big plain smooth middle on which words in ${brief.text} read well: ${brief.button}.`,
    'Rules:', '- No words, letters or numbers anywhere.', ...CUT_RULES
  ]
}

export function homeScreenPrompt(sheet: Sheet, brief: HomeScreenBrief, problems: string[]): string {
  const fixes = [...(brief.revise === undefined ? [] : [brief.revise]), ...problems]
  return [
    ...sheetLines(sheet, brief),
    '- Original art only: nothing from other games, films or brands, and no real logos.',
    `The game's theme: ${brief.theme}`,
    `The finish of ${FINISHES[brief.finish]}. Where the theme asks for another look, follow the theme. Polished commercial game art with bold, readable shapes.`,
    ...(fixes.length === 0 ? [] : ['The last drawing had these problems, fix the ones that are about this picture:', ...fixes.map((fix) => `- ${fix}`)])
  ].join('\n')
}

function briefOf(args: unknown): HomeScreenBrief | null {
  if (!object(args)) return null
  const theme = text(args.theme, 1200)
  const title = text(args.title, 32)
  const ink = text(args.text, 7)
  const finish = FINISH_NAMES.find((name) => name === args.finish)
  const revise = args.revise === undefined ? undefined : text(args.revise, 500)
  const [background, letters, hero, friend, button] = PARTS.map((part) => text(args[part], 300))
  if (theme === null || title === null || finish === undefined || ink === null || !/^#[\da-f]{6}$/i.test(ink) || revise === null ||
    background === null || letters === null || hero === null || friend === null || button === null) return null
  return { theme, finish, title: title.replace(/["\n]/g, ''), background, letters, hero, friend, button, drift: args.drift === 'down' ? 'down' : 'up', text: ink, ...(revise === undefined ? {} : { revise }) }
}

export async function drawHomeScreen(args: unknown, call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<UiStyleResult> {
  const brief = briefOf(args)
  if (brief === null) throw new Error(`draw_home_screen needs theme, finish (${FINISH_NAMES.join(', ')}), title, ${PARTS.join(', ')} and text (#RRGGBB).`)
  const drawing = randomBytes(4).toString('hex')
  const { drawings, failed } = await drawSheets(SHEETS, (sheet, problems) => homeScreenPrompt(sheet, brief, problems), async (sheet, picture) => {
    const checked: unknown = JSON.parse(await call('scene_request', { request: { type: 'checkHomeSheet', drawing, sheet, image: picture.data, mimeType: picture.mimeType, text: brief.text }, label: 'Checking the home screen' }, signal))
    return object(checked) && Array.isArray(checked.problems) ? checked.problems.filter((p): p is string => typeof p === 'string') : ['The browser did not check the drawing.']
  }, images, signal)
  if (failed !== undefined) return said(`Nothing was saved. ${failed} Start the game as you would without a home screen, and place no Home Screen.`)
  const saved: unknown = JSON.parse(await call('scene_request', { request: { type: 'saveHomeScreen', drawing, text: brief.text, drift: brief.drift }, label: 'Saving the home screen' }, signal))
  if (!object(saved) || !object(saved.art)) throw new Error('The browser did not save the drawings.')
  const summary = { type: 'text' as const, text: `Drawn and saved (${drawings} drawings). Place the Home Screen prefab (home-screen) and set its art to exactly: ${JSON.stringify(saved.art)}\n` +
    `Then show it from the game's script as its ai.md says. The picture is the screen. Read the logo letter by letter: it must say "${brief.title}". If it is misspelled, or something does not read as what it is, call draw_home_screen once more with the same arguments plus revise.` }
  const picture = typeof saved.preview === 'string' ? [{ type: 'image' as const, mimeType: 'image/jpeg', data: saved.preview }] : []
  return { content: [...picture, summary], details: {} }
}

export function homeScreenTool(call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>): ToolDefinition {
  const line = (description: string, maxLength = 300) => Type.String({ maxLength, description })
  return {
    name: 'draw_home_screen', label: 'Draw home screen',
    description: 'Draw the screen a game opens on, for the Home Screen prefab: a background, the game\'s title as a drawn logo, two characters and the button that starts it. Use it when the creator asks for a home, title, start or welcome screen, a menu to begin with or a logo for the game, ' +
      'or wants a game that looks finished or like a real one; once per game, beside a UI Theme that fits. It spends three to six drawings and takes about a minute. For any other game offer it in one line instead.',
    parameters: Type.Object({
      theme: line('Art direction: the world, its materials, colours and mood, and what to avoid. Concrete things, not adjectives', 1200),
      finish: Type.Union(FINISH_NAMES.map((name) => Type.Literal(name)), { description: 'How it is drawn: Cartoon (flat, thick black outlines), Painted (rich materials), Clean (flat, modern), Soft (puffy, round), Neon (lit tubes on dark glass) or Paper (cut paper and ink). The UI style\'s own finish when one was drawn' }),
      title: line('The game\'s name as the logo spells it, in the creator\'s language: one to three short words', 32),
      background: line('The place, seen wide: what is far, in the middle and near, and its light'),
      letters: line('What the logo\'s letters are made of ("carved driftwood with brass edges and ghost fire")'),
      hero: line('The large character on the left: who it is, its pose and what it holds. Someone from the game'),
      friend: line('The small, funny character on the right, in another pose. A rival, a helper or what is collected, alive'),
      button: line('The face of the button: its colour and material, unlike the background\'s'),
      drift: Type.Union([Type.Literal('up'), Type.Literal('down')], { description: 'Which way the small bits in the air go: up (bubbles, embers) or down (snow, petals, dust)' }),
      text: Type.String({ pattern: '^#[0-9a-fA-F]{6}$', description: 'Colour of the word on the button: very light on a dark or strong button, very dark on a pale one' }),
      revise: Type.Optional(line('Only what to change from the last drawing', 500)),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => drawHomeScreen(args, call, images, signal)
  }
}
