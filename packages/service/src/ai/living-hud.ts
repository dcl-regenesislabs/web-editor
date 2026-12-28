import { randomBytes } from 'node:crypto'
import { Type } from 'typebox'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import type { PictureData } from './images.ts'
import type { WalletImages } from './thumbnail.ts'
import type { BrowserCall } from './types.ts'
import { dark, FINISHES, FINISH_NAMES, said, TELL, text, type Finish, type UiStyleResult } from './ui-style.ts'

/** Drawings one sheet may spend: each one after the first is told what the checks found wrong. */
const TRIES = 2
const SHEETS = ['things', 'strips', 'end'] as const
type Sheet = typeof SHEETS[number]

export interface LivingHudBrief {
  theme: string
  finish: Finish
  vessel: string
  strip: string
  eater: string
  token: string
  curtain: string
  parcel: string
  button: string
  text: string
  revise?: string
}

function sheetLines(sheet: Sheet, brief: LivingHudBrief): string[] {
  if (sheet === 'things') return [
    'Exactly six objects in 3 columns and 2 rows, each alone in its cell:',
    `- top left: the player's health as a vessel, ${brief.vessel}. It is FULL: what fills it is bright and glowing with life and reaches almost to its top.`,
    '- top middle: the SAME vessel, identical in size, outline, lid and pose, but EMPTY: its inside is very dark, with soft highlights.',
    `- top right: the thing the player collects, ${brief.token}: compact, bright, readable at a very small size.`,
    `- bottom left: what eats up the time, ${brief.eater}, seen from the side and facing LEFT, at the moment it bites, burns or cuts: its mouth or bite is the leftmost part of it, at half its height.`,
    '- bottom middle: the SAME one, same size and same place, a moment later in the other half of its movement (mouth closed and chewing, flame smaller, blade shut).',
    '- bottom right: the empty mark of the collected thing: the same outline and size, but a dark, dull, almost black hollow of it with no face or bright colour, so nobody takes it for a collected one.'
  ]
  if (sheet === 'strips') return [
    'Exactly three objects stacked in 3 rows, each alone in its row, a wide gap between them:',
    `- top row, across almost the whole width: what the time is made of, ${brief.strip}: one thin straight horizontal strip, about a tenth as tall as it is long, the same thickness and pattern all along, its left end finished and its right end cut straight.`,
    `- middle row, across the WHOLE width and touching both side edges: ${brief.curtain}, hanging down from one straight flat top edge as a curtain with pieces of different lengths: long at both ends, short in the middle. Nothing above its top edge but the backdrop.`,
    `- bottom row, centred, about a third of the width: a wide button of the theme, four times as wide as tall, with something of the theme at its two ends, no taller than the button, and a big plain smooth middle: ${brief.button}.`
  ]
  return [
    'Exactly two objects side by side, a wide gap between them:',
    `- left, a quarter of the width: ${brief.parcel}, in its CLOSED state: plump, tall, about to burst open, full of promise.`,
    `- right, more than half of the width: the same thing OPENED and spread out, seen flat from the front, twice as wide as tall: a lively outline that shows what it was, round one big calm even surface of ${dark(brief.text) ? 'a very LIGHT' : 'a very DARK'} colour, empty and plain, at least two thirds of its width and of its height, with every ornament kept to the rim: words in ${brief.text} go there.`
  ]
}

export function livingHudPrompt(sheet: Sheet, brief: LivingHudBrief, problems: string[]): string {
  const fixes = [...(brief.revise === undefined ? [] : [brief.revise]), ...problems]
  return [
    `Draw one sprite sheet for a video game's HUD, 1536x1024, for this theme: ${brief.theme}`,
    `The finish of ${FINISHES[brief.finish]}. Where the theme asks for another look, follow the theme. Every object is a character or a thing with life in it, never a plain box, badge or icon. Polished commercial game art, the same outline and light on every object.`,
    ...sheetLines(sheet, brief),
    'Rules:',
    '- Everything outside the objects is flat pure magenta #FF00FF: no shadow, glow, smoke or gradient on it. No magenta inside an object; a pink there is a warm one such as #FF2D8E, with a darker rim round it.',
    '- Each object is one piece, cut out along its own outline like a sticker, with nothing loose floating round it. Wide empty gaps between objects.',
    '- No words, letters or numbers anywhere.',
    '- Silhouettes that read at a small size over a busy 3D world. Original art only: nothing from other games, films or brands, and no real logos.',
    ...(fixes.length === 0 ? [] : ['The last drawing had these problems, fix them:', ...fixes.map((fix) => `- ${fix}`)])
  ].join('\n')
}

const PARTS = ['vessel', 'strip', 'eater', 'token', 'curtain', 'parcel', 'button'] as const

function briefOf(args: unknown): LivingHudBrief | null {
  if (!object(args)) return null
  const theme = text(args.theme, 1200)
  const ink = text(args.text, 7)
  const finish = FINISH_NAMES.find((name) => name === args.finish)
  const revise = args.revise === undefined ? undefined : text(args.revise, 500)
  const [vessel, strip, eater, token, curtain, parcel, button] = PARTS.map((part) => text(args[part], 300))
  if (theme === null || finish === undefined || ink === null || !/^#[\da-f]{6}$/i.test(ink) || revise === null ||
    vessel === null || strip === null || eater === null || token === null || curtain === null || parcel === null || button === null) return null
  return { theme, finish, vessel, strip, eater, token, curtain, parcel, button, text: ink, ...(revise === undefined ? {} : { revise }) }
}

const FALLBACK = 'Build the HUD from the kit instead (the UI Theme and ~runtime/hudKit), and place no Living HUD.'

export async function drawLivingHud(args: unknown, call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>, signal?: AbortSignal): Promise<UiStyleResult> {
  const brief = briefOf(args)
  if (brief === null) throw new Error(`draw_living_hud needs theme, finish (${FINISH_NAMES.join(', ')}), ${PARTS.join(', ')} and text (#RRGGBB).`)
  const drawing = randomBytes(4).toString('hex')
  // the sheets are drawn at the same time, so the day has to have room for all of them before the first
  const short = await images.refusal(SHEETS.length)
  if (short !== null) return said(`Nothing was saved. ${short} ${TELL} ${FALLBACK}`)
  let drawings = 0
  // one sheet, drawn until it passes; the browser keeps its pieces. Answers with why there is none, or null
  const draw = async (sheet: Sheet): Promise<string | null> => {
    let problems: string[] = []
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const refused = attempt > 1 ? await images.refusal() : null
      if (refused !== null) return `${refused} ${TELL}`
      let picture: PictureData
      drawings++
      try {
        picture = await images.generate({ prompt: livingHudPrompt(sheet, brief, problems), references: [], format: 'png' }, signal)
      } catch (error) {
        if (signal?.aborted === true) throw error
        return `${error instanceof Error ? error.message : String(error)} ${TELL}`
      }
      const checked: unknown = JSON.parse(await call('scene_request', { request: { type: 'checkLivingSheet', drawing, sheet, image: picture.data, mimeType: picture.mimeType, text: brief.text }, label: 'Checking the living HUD' }, signal))
      problems = object(checked) && Array.isArray(checked.problems) ? checked.problems.filter((p): p is string => typeof p === 'string') : ['The browser did not check the drawing.']
      if (problems.length === 0) return null
    }
    return `No drawing passed the checks: ${problems.join(' ')}`
  }
  const failed = (await Promise.all(SHEETS.map(draw))).find((sheet) => sheet !== null)
  if (failed != null) return said(`Nothing was saved. ${failed} ${FALLBACK}`)
  const saved: unknown = JSON.parse(await call('scene_request', { request: { type: 'saveLivingHud', drawing, text: brief.text }, label: 'Saving the living HUD' }, signal))
  if (!object(saved) || !object(saved.art)) throw new Error('The browser did not save the drawings.')
  const summary = { type: 'text' as const, text: `Drawn and saved (${drawings} drawings). Place the Living HUD prefab (living-hud) and set its art to exactly: ${JSON.stringify(saved.art)}\n` +
    'Then drive it from the game\'s script as its ai.md says. The picture shows its pieces. Look: if one does not read as what it is, call draw_living_hud once more with the same arguments plus revise.' }
  const picture = typeof saved.preview === 'string' ? [{ type: 'image' as const, mimeType: 'image/jpeg', data: saved.preview }] : []
  return { content: [...picture, summary], details: {} }
}

export function livingHudTool(call: BrowserCall, images: Pick<WalletImages, 'refusal' | 'generate'>): ToolDefinition {
  const line = (description: string, maxLength = 300) => Type.String({ maxLength, description })
  return {
    name: 'draw_living_hud', label: 'Draw living HUD',
    description: 'Draw a HUD made of things from the game\'s world instead of bars and boxes, for the Living HUD prefab: a vessel that empties as health, a strip that something eats as time, marks that fill as the player collects, ' +
      'a curtain that comes down when health is low, and a parcel that bursts open into the results. Use it when the creator asks for a UI that is special, alive, original, innovative or surprising, in a game with health, a countdown or things to collect; ' +
      'once per game, beside a UI Theme that fits. It spends three to six drawings and takes one to three minutes. Not for a plain request for a HUD: offer it in one line instead. ' +
      'Think of the theme\'s own objects: pirates have a rum bottle, a fuse and its spark, doubloons, tentacles and a treasure chest that opens into a map.',
    parameters: Type.Object({
      theme: line('Art direction: the world, its materials, colours and mood, and what to avoid. Concrete things, not adjectives', 1200),
      finish: Type.Union(FINISH_NAMES.map((name) => Type.Literal(name)), { description: 'How it is drawn: Cartoon (flat, thick black outlines), Painted (rich materials), Clean (flat, modern), Soft (puffy, round), Neon (lit tubes on dark glass) or Paper (cut paper and ink). The UI style\'s own finish when one was drawn' }),
      vessel: line('Health: a see-through or open thing with something in it that can run out (a bottle of rum, a diving helmet full of air, a lantern of fireflies)'),
      strip: line('Time: one long thin straight thing that is used up from its right end (a fuse, a rope, a candle on its side, a sausage)'),
      eater: line('What uses the strip up, small and full of character, facing left (a spark, a rat, a crab with scissors)'),
      token: line('What the player collects, one object (a doubloon, a pearl, a ghost)'),
      curtain: line('Danger: what comes down from the top of the screen when health is low (ink, tentacles, icicles, vines, cobwebs)'),
      parcel: line('The results: a closed thing and what it opens into, with a big flat face for words ("a treasure chest that opens into a wide map")'),
      button: line('The face of the button to play again: its colour and material, unlike the parcel\'s'),
      text: Type.String({ pattern: '^#[0-9a-fA-F]{6}$', description: 'Text colour on the opened parcel: very dark on a pale one, very light on a dark one' }),
      revise: Type.Optional(line('Only what to change from the last drawing', 500)),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => drawLivingHud(args, call, images, signal)
  }
}
