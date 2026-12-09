import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'

const SECTIONS = {
  game: ['THE GAME', 'A name, one specific place at one hour that a person could draw, and what everything in it is made of. ' +
    'Bar: every object is a named real thing from that place, never "a counter", "a box", "a platform" or "a wall".'],
  look: ['ONE LOOK', 'Three named colours with their hex values and nothing else; one material that shows each colour as named; ' +
    'the rule that makes every piece of a kind one family (same base, same top, same trim); a painted sign with an icon of what ' +
    'it does on the front of anything a player works at. Bar: anything a player works at is at least 2.4 m wide and 1.1 m tall, ' +
    'anything carried or collected at least 0.5 m, both reading from the game camera. No text lying on the floor. Every model ' +
    'writer gets this field word for word.'],
  place: ['THE PLACE', 'What surrounds the play area, and where the game camera stands. Bar: a floor with a pattern in the three ' +
    'colours, an edge on every side (walls, a fence, stalls, a kerb) and something overhead or tall (awnings, a roof edge, ' +
    'banners, lamps). The player must feel inside somewhere, not on a slab.'],
  screen: ['THE SCREEN', 'Bar: panels in the three colours, not the default dark ones; an icon for every thing the player handles ' +
    'and for lives; names and numbers from this design. A game in more than one language starts in the player\'s own and has ' +
    'a button that switches every line, the prompts at things included.'],
  loop: ['THE LOOP', 'What the player does from the first action to the payoff, with the key or button of each verb. Bar: one ' +
    'thing comes back and has to be dealt with again; in a co-op game players can pass things to each other.'],
  content: ['CONTENT', 'Bar: three things to make or beat (dishes, foes, obstacles); one at the start, the others joining later, ' +
    'each at a stated second or stage.'],
  round: ['A ROUND', 'Bar: it waits for the player\'s first action; it has a reward with a bonus for speed, stars at three scores ' +
    '(scaled with the number of players when several play) and a "play again" button. A game against the clock (a shift, a match, ' +
    'waves) also has a length, a pace and three lives shown as a thing from the place; a course (a run, a climb) has checkpoints ' +
    'to retry from. State its arithmetic: the most a round can pay reaches the top star for one player, and for every number of ' +
    'players the stars scale to.'],
  feedback: ['FEEDBACK', 'Bar: every action answers at the thing itself with a sound and something that moves: for work held ' +
    'at a thing, the worker\'s motion and the tool\'s contact; for an automatic process, the mechanism or material that moves. ' +
    'The prompt at each thing names the action and the thing. Whatever costs the player (a hit, a fall, a burnt dish, a missed ' +
    'order) also says on screen what was lost.'],
  firstTenSeconds: ['THE FIRST TEN SECONDS', 'Bar: the player arrives facing the place, the first goal slides in, and one line ' +
    'says what to do. No rules window.']
} as const

// Mercado Rush's longest section is 458 characters: a field over the cap costs a resent design
const section = ([heading, bar]: readonly [string, string]) =>
  Type.String({ minLength: 40, maxLength: 1000, description: `${heading}. ${bar}` })
const positive = Type.Number({ exclusiveMinimum: 0 })

export const GAME_PLAN_SCHEMA = Type.Object({
  game: section(SECTIONS.game), look: section(SECTIONS.look), place: section(SECTIONS.place), screen: section(SECTIONS.screen),
  loop: section(SECTIONS.loop), content: section(SECTIONS.content), round: section(SECTIONS.round), feedback: section(SECTIONS.feedback),
  firstTenSeconds: section(SECTIONS.firstTenSeconds),
  reach: Type.Optional(Type.Object({ seconds: positive, every: positive, pays: Type.Number({ minimum: 0 }), top: Type.Number({ minimum: 0 }) }, {
    description: 'A ROUND\'s numbers for one player, when its targets (orders, ships, waves) come at a pace: seconds the round ' +
      'lasts, every the shortest time between two, pays the most one pays with its bonus, top the top star or score. A top that ' +
      'ceil(seconds ÷ every) × pays cannot reach is refused with the shortfall.'
  }))
})

export const GAME_PLAN_DESCRIPTION = 'Record the design of a new game or a substantial redesign before building it: nine headings, ' +
  'each meeting the bar its field states, every name and number decided. A bar about something the game does not have ' +
  '(stations, teammates, lives, a second language) does not apply, and what the creator asked for stands over a bar, in a ' +
  'one-line request as in a written design. When the creator\'s message already carries a design, ' +
  'copy it word for word under the heading each part fits (a list of dishes or levels is CONTENT, a shift or a match is A ROUND), ' +
  'keeping every name and number, and decide only what it leaves out, to the same bars. ' +
  'Not for a static scene or an isolated visual edit. When the creator changes the colours or material of a recorded game, ' +
  'record it again, the new ONE LOOK with every other heading as it was: model writers keep to the last look recorded.\n' +
  'A design at the level wanted, for a game not to reuse (its place, colours and objects are taken):\n' +
  'THE GAME. "Faro Rojo": a lighthouse rock at night in a storm, kept by 1 to 4 keepers. Everything is ship salvage: the pumps ' +
  'are diving helmets on iron barrels, the repair bench is a hatch cover on two anchors, the signal fire is an iron brazier in a ' +
  'ship\'s wheel.\n' +
  'ONE LOOK. Signal red #c0392b, brass yellow #d4a017, deep navy #1f2a44, nothing else. One material: riveted painted iron with ' +
  'a brass band along every top edge. Every station is one family: the same barrel base, hatch-cover top and brass band, and a ' +
  'painted plate on its front with an icon. Stations are 2.4 m wide and 1.1 m tall; the planks, coal sacks and lamps the keepers ' +
  'carry are 0.6 m. No text on the floor.\n' +
  'THE PLACE. A ring of navy rocks with a red rope fence, a chequered red and navy stone floor, the lighthouse tower rising ' +
  'behind with its yellow lamp turning. The camera looks down from the sea side and frames every station.\n' +
  'THE SCREEN. Navy panels with a brass edge: ship cards with the icon of what each needs, the watch clock, the score and three ' +
  'flare icons.\n' +
  'THE LOOP. Keepers carry coal to the brazier (E), pump out the cellar (hold E) and nail planks over leaks (hold E); a leak ' +
  'left alone reopens after 10 s; anything held can be thrown to another keeper (F).\n' +
  'CONTENT. Three storms: rain at the start, waves at 45 s, lightning at 90 s.\n' +
  'A ROUND. A watch lasts 3 minutes and starts when someone first lifts a coal sack. A ship passes every 20 s divided by the ' +
  'number of keepers and needs the fire lit within 60 s; a saved ship pays 20 plus up to 10 for speed; a wreck costs one of ' +
  'three signal flares. Stars at 60, 140 and 220 per keeper, then "play again". The most a watch pays, 9 ships × 30 = 270 per ' +
  'keeper, reaches 220.\n' +
  'FEEDBACK. The keeper rocks the pump handle and hammers each plank home while held, the brazier flares when fed, a saved ' +
  'ship sounds its horn and the keepers cheer, ' +
  'a wreck shakes its card and puts out a flare with "Wrecked: 2 flares left". Each prompt names the action and the thing ' +
  '("Feed the fire").\n' +
  'THE FIRST TEN SECONDS. The keeper arrives facing the brazier, the first ship\'s card slides in, one line says "Feed the fire".\n' +
  'reach: seconds 180, every 20, pays 30, top 220.'

export const GAME_PLAN_RECORDED = 'Design recorded. Its ONE LOOK goes to every model writer word for word: give style only what ' +
  'it lacks, the exact material code and the hex of any colour it only names. Build exactly this design: place the stand-ins, ' +
  'the place\'s pieces too, order every model the game needs in one build_models call, and write the whole game while they build. ' +
  'Over a game already built, change only what the design changed: a new look rebuilds the models and panels it recolours.'

export const GAME_PLAN_RULE = `For a new game or a substantial redesign, call plan_game before implementation. Here the design brief this
prompt asks for is that design, not a short one: even a one-line request gets every heading decided to its bar, at the level of
the tool's worked example. Write it once, as plan_game's arguments, not in chat first. It declares no checks and no model waits
for it. Then build exactly that design, all of it, and validate it once, as VALIDATE, DON'T PLAY says.`

/** What a design hands on: the look every model writer gets, and the design as written. */
export interface RecordedDesign { look: string; text: string }

const HEADINGS = Object.keys(SECTIONS) as Array<keyof typeof SECTIONS>

/** A brief an earlier service took is no design: its style sentence was that conversation's first style, not a look to keep. */
export function designOf(plan: unknown): RecordedDesign | undefined {
  if (!object(plan) || typeof plan.look !== 'string') return undefined
  const sections: string[] = []
  for (const key of HEADINGS) {
    const value = plan[key]
    if (typeof value !== 'string') return undefined
    sections.push(`${SECTIONS[key][0]}. ${value}`)
  }
  return { look: plan.look, text: sections.join('\n') }
}

/** The latest plan in a conversation's entries that plan_game answered without an error; its arguments are on the assistant's call. */
export function recordedDesign(entries: readonly unknown[]): RecordedDesign | undefined {
  const asked = new Map<string, unknown>()
  let recorded: RecordedDesign | undefined
  for (const entry of entries) {
    if (!object(entry) || !object(entry.message)) continue
    const message = entry.message
    if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (const part of message.content) {
        if (object(part) && part.type === 'toolCall' && part.name === 'plan_game' && typeof part.id === 'string') asked.set(part.id, part.arguments)
      }
    } else if (message.role === 'toolResult' && message.toolName === 'plan_game' && message.isError !== true && typeof message.toolCallId === 'string') {
      recorded = designOf(asked.get(message.toolCallId)) ?? recorded
    }
  }
  return recorded
}

const figure = (value: number): string => String(Math.round(value * 100) / 100)
// in floating point 3 × 0.7 is 2.0999999999999996 and 21 ÷ 0.7 is 30.000000000000004
const SLACK = 1e-9

/** Why one player cannot reach a round's top star by the numbers given in reach; undefined when they can, or none were given. */
export function outOfReach(plan: unknown): string | undefined {
  if (!object(plan) || !object(plan.reach)) return undefined
  const { seconds, every, pays, top } = plan.reach
  if (typeof seconds !== 'number' || typeof every !== 'number' || typeof pays !== 'number' || typeof top !== 'number' || every <= 0) return undefined
  const targets = Math.ceil(seconds / every - SLACK)
  const most = targets * pays
  if (most >= top - SLACK * Math.max(1, top)) return undefined
  return `Not recorded: one player cannot reach A ROUND's top star. ${figure(seconds)} s with one every ${figure(every)} s brings at ` +
    `most ${targets}: ${targets} × ${figure(pays)} = ${figure(most)}, ${figure(top - most)} short of the top ${figure(top)}. Change the ` +
    'fewest numbers that reach it (a faster pace, a longer round, a higher pay or a lower top) in A ROUND and in reach, also in a ' +
    'design the creator wrote, say which in your reply, and call plan_game again. pays is what one target pays (a whole wave, ' +
    'not one foe); where the round pays what reach cannot hold (a bonus at the finish), leave reach out instead.'
}
