import { Type } from 'typebox'
import { object } from '../../../contract/src/assistant.ts'

const SECTIONS = {
  game: ['THE GAME', 'Name the game, its setting, the player\'s role and what they are trying to achieve. Give concrete ' +
    'references for the main objects in that setting.'],
  look: ['ONE LOOK', 'Set a shared art direction with a few identifiable cues from the place. Describe the silhouette and ' +
    'working parts of the main objects from the gameplay camera, the size relative to the player, and the material and finish ' +
    'each function calls for. Give the focal object a recognizable construction from this setting, including a large contour or ' +
    'opening that survives at play distance. Say which accents or finishes tie the kit together. Every model writer gets this field verbatim.'],
  place: ['THE PLACE', 'Lay out a journey through at least three distinct areas, not one arena with props on a flat floor. ' +
    'Give each area a name, a landmark, its own ' +
    'light or weather, and what changes in play, joined by a gate, climb, descent or reveal that opens as the player progresses. ' +
    'Use terrain, elevation and enclosure so the player arrives inside the world, with a closed skyline and somewhere worth reaching. ' +
    'For each area, name what they see first, which objects belong together, where they ' +
    'approach them and which gap or junction creates a decision. For co-op, show where paths cross or players can hand work over. ' +
    'Give the camera angle, the landmarks visible together and the boundary or background that makes this a recognizable place. ' +
    'Model writers share this view.'],
  screen: ['THE SCREEN', 'Decide what the world itself communicates and which remaining state belongs on screen. Keep the ' +
    'route and interaction visible. Map each action to keyboard/mouse and touch, including retry. Localize the prompts and HUD in a multilingual game.'],
  loop: ['THE LOOP', 'Name the owner of the rule and how the player retries. Describe what the player controls and the decision or skill they can improve. When there are alternatives, ' +
    'name the cue the player can notice before choosing and the payoff of each option. In co-op give each player a useful opening move ' +
    'and show how their roles interact. When players want the same thing, name what one can do to another (or why nothing), ' +
    'what stops waiting or hiding from winning, and which moves a rule depends on being off.'],
  content: ['CONTENT', 'Give a playable opening and a later situation that changes how the player uses the central mechanic. ' +
    'Each area introduces a new threat, hazard, tool or route, not only larger numbers. When discovery drives progression, ' +
    'name a finding specific to one site and a later action that uses what the player learned or changed there. ' +
    'For a scenic walk, the sights and sounds along each path can be their own reward. For traversal, account for speed, ' +
    'the occupied route length and what happens along it. A short request leaves the scope open: fill it. Respect a scope ' +
    'or pace the creator states.'],
  session: ['PLAY STRUCTURE', 'Choose the structure the request calls for. For an open-ended experience describe progress, what ' +
    'persists and what welcomes the player back. For cozy or self-paced discovery, make progress toward the main reward ' +
    'cumulative unless the creator asks for time pressure. Wildlife, lighting and weather can cycle while discoveries persist. ' +
    'Use a clock, score or failure condition when it serves the requested game. ' +
    'For scored rounds, check thresholds against actual opportunities and payouts in each phase at each supported player count.'],
  feedback: ['FEEDBACK', 'Describe what visibly or audibly changes where the player acts. Match the response to the ' +
    'action and pace: the working tool touches its target, a landing communicates momentum, or the landscape reveals ' +
    'a previously hidden path. Give a readable warning and recovery when a mistake has a cost.'],
  firstTenSeconds: ['THE FIRST TEN SECONDS', 'From the starting camera, describe the first action or discovery and its visible response. ' +
    'If it needs a tool or target, say when each becomes usable and how the player sees or finds it. ' +
    'In a shared game cover both the first arrival and a player joining the current round or world state.']
} as const

// Mercado Rush's longest section is 458 characters: a field over the cap costs a resent design
const section = ([heading, bar]: readonly [string, string]) =>
  Type.String({ minLength: 40, maxLength: 1000, description: `${heading}. ${bar}` })
const positive = Type.Number({ exclusiveMinimum: 0 })
const text = (description: string) => Type.String({ minLength: 20, maxLength: 400, description })
const MIN_AREAS = 3
const MIN_LONG_SIDE = 96
const MIN_SHORT_SIDE = 64
const scoreBounds = { seconds: positive, every: positive, pays: Type.Number({ minimum: 0 }), top: Type.Number({ minimum: 0 }) }

export const GAME_PLAN_SCHEMA = Type.Object({
  game: section(SECTIONS.game), look: section(SECTIONS.look), place: section(SECTIONS.place), screen: section(SECTIONS.screen),
  loop: section(SECTIONS.loop), content: section(SECTIONS.content), session: section(SECTIONS.session), feedback: section(SECTIONS.feedback),
  firstTenSeconds: section(SECTIONS.firstTenSeconds),
  orderService: Type.Optional(Type.Boolean({ description: 'Set true when creating a kitchen game with live orders and points for serving. Read game-feel/cooking-review.md and scene-ui/SKILL.md together before planning it.' })),
  footprint: Type.Object({ width: positive, depth: positive }, { description: 'Ground footprint in metres along local X and Z, including ' +
    'the playable route, approaches and scenery visible along it. Size it for travel, reveals and the player camera. The starter scene\'s ' +
    '2x2 parcels are not a target. Unless creatorScope applies, plan at least ' + MIN_LONG_SIDE + ' m on the longer side and ' +
    MIN_SHORT_SIDE + ' m on the shorter, up to 128 m, so each area has room to look and play differently. Inside it, size the ' +
    'space a multiplayer game is fought over by how often players should meet: at 10 m/s, players who must keep meeting need a ' +
    'space they cross in a few seconds, and a game of searching, chasing or sneaking needs routes and cover that take longer than that. ' +
    'Respect any land or size the creator specifies. ' +
    'A winding route can be longer than either dimension.' }),
  areas: Type.Optional(Type.Array(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 40 }),
    x: Type.Number(), z: Type.Number(), radius: Type.Number({ minimum: 2, maximum: 60 }),
    height: Type.Number({ minimum: 0, maximum: 60 }),
    landmark: Type.String({ minLength: 3, maxLength: 200, description: 'The tall, lit, distinct object that marks it from afar.' }),
    introduces: Type.String({ minLength: 3, maxLength: 200, description: 'The new threat, tool, puzzle or route met here.' }),
    gate: Type.String({ maxLength: 200, description: 'What keeps it closed until earned and what the player sees when it opens; empty for the arrival.' }),
    mood: Type.String({ minLength: 3, maxLength: 200, description: 'Its light, sound and moving element.' })
  }), {
    minItems: 2, maxItems: 8,
    description: 'At least ' + MIN_AREAS + ' unless creatorScope applies: the areas in the order the player meets them, in scene metres from the ' +
      'base parcel\'s south-west corner (x east, z north), each flat at its height. Put them on at least three height bands and ' +
      'leave 10-25 m between neighbours\' edges for their paths; a path climbs at most 0.4 m per metre of that gap. On an island ' +
      'every area stands at least 0.3 m above the sea (3.3 m at its default 3 m level), and a lake area at least 1.2 m. The ground is built from this list with addons.terrain and the game code ' +
      'keeps the same table, so the world, the models and the rules agree.'
  })),
  progression: Type.Optional(Type.Object({
    earn: text('What play earns and what the player spends it on that lasts and changes how they play: a stronger or different ' +
      'tool, a new ability, an opened route. Give the prices.'),
    tool: text('Besides the main action, something the player places, builds or uses on the world to change the situation: ' +
      'a barricade, a trap, a bridge, a lure.'),
    mastery: text('What playing well gives beyond the base reward: a combo, streak or bonus, how it builds, how it breaks and where it shows.')
  }, { description: 'Required unless creatorScope applies. For a quiet walk or a self-paced collection, say what each becomes there.' })),
  creatorScope: Type.Optional(Type.String({ minLength: 3, maxLength: 300, description: 'Only when something fixes a smaller game: ' +
    'the creator\'s own words naming a single room, a plot, a size, a complete set of rules or a complete win condition (quote ' +
    'them), or land that cannot grow (say so). A complete win condition is an endpoint that decides success with no rule ' +
    'invented: "juntar 10 monedas", "reach the summit within a minute", "survive five waves". A genre or theme ("a zombie wave ' +
    'killer", "a cooking game"), a repeatable activity ("kill zombie waves", "collect coins"), a content count or a milestone on ' +
    'the way ("10 coins open the next level") fixes nothing: leave this out. It lifts the minimums, never what the creator asked ' +
    'for: keep every area, mechanic and size they named.' })),
  reach: Type.Optional(Type.Union([
    Type.Object(scoreBounds),
    Type.Array(Type.Object({ players: Type.Integer({ minimum: 1 }), ...scoreBounds }), { minItems: 1 })
  ], {
    description: 'For paced scoring, give the round length (seconds), shortest interval between scoring opportunities for the whole team (every), ' +
      'maximum payout per opportunity including bonuses (pays), and top target (top). Use one object for solo play. For multiplayer, ' +
      'give a row with players for each supported team size with these rules. Account for extra opportunities from teammates. ' +
      'If refills or separate rewards make this bound inapplicable, describe their scoring in PLAY STRUCTURE and omit those rows.'
  }))
})

export const GAME_PLAN_DESCRIPTION = 'Record the design of a new game or a substantial redesign before building it: nine headings, ' +
  'each meeting the bar its field states, every name and number decided. A bar about something the game does not have ' +
  '(stations, teammates, lives, a second language) does not apply, and what the creator asked for stands over a bar. ' +
  'What a request leaves unsaid is yours to fill with a whole game, not to leave out: an open-ended request gets at least ' +
  MIN_AREAS + ' areas on ' + MIN_LONG_SIDE + ' m of ground and a progression. When the creator\'s message already carries a design, ' +
  'copy it word for word under the heading each part fits, keeping every name and number. Decide only what it leaves open. ' +
  'Choose one action or discovery made possible by this particular setting and build the game around it. ' +
  'Make it immersive and specific to this request: arrival inside the world, sound and light that set the mood of each area, ' +
  'height to climb or look down from, and something to find off the main path. Avoid a generic arena layout. ' +
  'For a timed or competitive game, name the clock trigger, scoring and recovery. For a persistent or quiet experience, ' +
  'say how changes endure and how another player discovers them. Clear progress only when there is a reason in the brief or design. ' +
  'Use plan_game for a substantial game redesign as well. When restyling a recorded game, update ONE LOOK and keep its other decisions.'

const GAME_PLAN_RECORDED = 'Design recorded. Its ONE LOOK and THE PLACE go to every model writer verbatim. Lay out the route and ' +
  'approach space with the actual footprints of the stand-ins. For each model give its neighbors, camera-visible shape, functional ' +
  'parts and finishes. Order the models the game needs with build_models; where a catalog model (findModels) fits ONE LOOK, ' +
  'placing it is an option. For each thing the player\'s avatar does (attacks, is hit, falls, wins, carries, works), ' +
  'search_animations and play the clip that fits; name a motion nothing fits as missing. ' +
  'Implement the game while the models build. For a revision, apply the changes in the recorded design.'

export const GAME_PLAN_RULE = `For a single simple mechanic on existing terrain without new models, resizing or
a substantial redesign, skip plan_game. Decide its owner, input, outcome and reset while implementing it.
For other new games and substantial redesigns call plan_game once before implementation, even for a one-line
request. Preserve the creator's design. In both cases build the whole game and follow the VALIDATE section once.`

interface AreaOrigin { name: string; x: number; z: number; height: number; radius?: number }

export interface RecordedDesign { origins?: AreaOrigin[]; look: string; place: string; text: string; footprint?: { width: number; depth: number } }

const AREAS_HEADING = 'AREAS, in route order:'
const AREAS_RECORDED = '\nBuild the ground from the AREAS with one addons.terrain model at the scene origin, using the same names, ' +
  'positions, radii and heights, and keep that table in src/scripts/world.ts for the game code (world-building skill).'

export function gamePlanReceipt(design: RecordedDesign | undefined): string {
  const areas = design?.text.includes(`\n${AREAS_HEADING}`) === true ? AREAS_RECORDED : ''
  return receipt(design) + areas
}

function receipt(design: RecordedDesign | undefined): string {
  if (!design?.footprint) return GAME_PLAN_RECORDED
  const { width, depth } = design.footprint
  return `${GAME_PLAN_RECORDED}\nPlanned ground: ${width} × ${depth} m. Compare it with the actual parcels in scene.json before placing anything. ` +
    `If it needs additional land, scene_request {type:"sceneSettings",fitArea:{width:${width},depth:${depth}}} grows from the base without removing existing parcels. ` +
    'Set x and z in local metres for an offset layout. Verify the returned parcels cover the route. An older editor can take the ' +
    'full merged parcels list instead. Keep fixed land the creator specified and adapt the design within it.'
}

const HEADINGS = Object.keys(SECTIONS) as Array<keyof typeof SECTIONS>

/** A brief an earlier service took is no design: its style sentence was that conversation's first style, not a look to keep. */
export function designOf(plan: unknown): RecordedDesign | undefined {
  if (!object(plan) || typeof plan.look !== 'string' || typeof plan.place !== 'string') return undefined
  const sections: string[] = []
  for (const key of HEADINGS) {
    const value = key === 'session' ? plan.session ?? plan.round : plan[key]
    if (typeof value !== 'string') return undefined
    const heading = key === 'session' && plan.session === undefined ? 'A ROUND' : SECTIONS[key][0]
    sections.push(`${heading}. ${value}`)
  }
  if (plan.singleView === true) sections.push('SINGLE VIEW. Keep the complete play space visible. Preserve clear approaches, action cues and progression.')
  // Script writers get the design and runtime sources, but cannot read the coordinator's cooking guide.
  if (plan.orderService === true) {
    sections.push('ORDER HUD. On desktop use 30–40 canvas units for dish names and the next action, with explicit DclText sizes. ' +
      'At 657 px height a 20-unit hint renders at 12 px. Allow two lines for longer translations and size the queue to fit. ' +
      'Keep the phone layout separate. Point out the first ingredient from spawn and update the cue from occupied stations and held items.')
  }
  const origins: AreaOrigin[] = []
  if (Array.isArray(plan.areas) && plan.areas.length > 0) {
    for (const area of plan.areas.filter(object)) {
      const { name, x, z, height } = area
      if (typeof name === 'string' && typeof x === 'number' && typeof z === 'number' && typeof height === 'number' &&
        [x, z, height].every(Number.isFinite)) origins.push({
          name, x, z, height, ...(typeof area.radius === 'number' ? { radius: area.radius } : {})
        })
    }
    const rows = plan.areas.filter(object).map((a) =>
      `- ${String(a.name)} at (${String(a.x)}, ${String(a.z)}), radius ${String(a.radius)} m, height ${String(a.height)} m. ` +
      `Landmark: ${String(a.landmark)}. Introduces: ${String(a.introduces)}. Gate: ${String(a.gate || 'none')}. Mood: ${String(a.mood)}.`)
    sections.push(`${AREAS_HEADING}\n${rows.join('\n')}`)
  }
  if (Array.isArray(plan.models)) {
    const targets = plan.models.filter(object).map(({ into, area, at, face, requiredClips, autoplay, placePrefab, also }) => {
      const root = object(placePrefab) ? { name: placePrefab.name, slug: placePrefab.slug, params: placePrefab.params } : undefined
      // the design goes to every writer: copies keep where they stand, the first 12 of a row, and how many there are
      const copies = Array.isArray(also) ? also.filter(object).map(({ into, area, at }) => ({ into, area, at })) : undefined
      return { into, area, at, face, requiredClips, autoplay, root, also: copies?.slice(0, 12), copies: copies && copies.length > 12 ? copies.length : undefined }
    })
    if (targets.length) sections.push('Planned targets. Use root.name for behavior, into for art. ' +
      'At is relative to area when named. Check placement before relying on a target. ' + JSON.stringify(targets))
  }
  const progression = plan.progression
  if (object(progression) && typeof progression.earn === 'string' && typeof progression.tool === 'string' && typeof progression.mastery === 'string') {
    sections.push(`PROGRESSION. Earn and spend: ${progression.earn} Tool: ${progression.tool} Mastery: ${progression.mastery}`)
  }
  const size = plan.footprint
  if (object(size) && typeof size.width === 'number' && typeof size.depth === 'number' &&
      Number.isFinite(size.width) && Number.isFinite(size.depth) && size.width > 0 && size.depth > 0) {
    const footprint = { width: size.width, depth: size.depth }
    sections.push(`GROUND FOOTPRINT. ${footprint.width} × ${footprint.depth} m (width × depth).`)
    return { ...(origins.length ? { origins } : {}), look: plan.look, place: plan.place, text: sections.join('\n'), footprint }
  }
  return { ...(origins.length ? { origins } : {}), look: plan.look, place: plan.place, text: sections.join('\n') }
}

/** A repaired call contains only the patch. Its result records the validated plan. */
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
      const call = asked.get(message.toolCallId)
      const plan = object(call) && call.retry === true && object(message.details) ? message.details.resolvedPlan : call
      recorded = designOf(plan) ?? recorded
    }
  }
  return recorded
}

/** A first plan the creator did not size themselves must be a whole world: what it lacks, or undefined. */
export function underScope(plan: unknown, composition = false): string | undefined {
  if (!object(plan) || (typeof plan.creatorScope === 'string' && plan.creatorScope.trim() !== '')) return undefined
  const lacks: string[] = []
  const areas = Array.isArray(plan.areas) ? plan.areas.length : 0
  if (composition && plan.singleView === true) {
    if (areas) return 'A singleView plan uses the shared place field for its layout. Omit route areas or choose a journey.'
    if (!object(plan.progression)) return 'Keep progression in a single view. Include earn, tool and mastery.'
    return undefined
  }
  if (areas < MIN_AREAS) {
    lacks.push(`areas lists ${areas}: give at least ${MIN_AREAS}, each with its landmark, what it introduces, its gate and its mood.`)
  }
  const size = plan.footprint
  if (object(size) && typeof size.width === 'number' && typeof size.depth === 'number' &&
      (Math.max(size.width, size.depth) < MIN_LONG_SIDE || Math.min(size.width, size.depth) < MIN_SHORT_SIDE)) {
    lacks.push(`footprint is ${figure(size.width)} × ${figure(size.depth)} m: give at least ${MIN_LONG_SIDE} m on the longer side and ${MIN_SHORT_SIDE} m on the shorter.`)
  }
  if (!object(plan.progression)) lacks.push('progression is missing: give earn, tool and mastery.')
  if (lacks.length === 0) return undefined
  return `Design not recorded. The creator left the scope open, so plan a whole game: ${lacks.join(' ')} ` +
    'Then call plan_game again. Only when the creator\'s own words fix a single room, a plot, a size, a complete set of rules ' +
    'or a complete win condition, ' +
    'or the land cannot grow, say which in creatorScope instead.'
}

const figure = (value: number): string => String(Math.round(value * 100) / 100)

const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
/** Whether every passage creatorScope quotes is in the creator's message. Logged only: a paraphrase, a translation
 *  or a request made in an earlier turn would fail it. 'none' means it quoted nothing the matcher recognises, which
 *  includes a passage under three characters and a single-quoted passage with an apostrophe inside. */
export function scopeQuote(plan: unknown, request: string): 'found' | 'missing' | 'none' | undefined {
  if (!object(plan) || typeof plan.creatorScope !== 'string' || plan.creatorScope.trim() === '') return undefined
  // a single quote counts only outside a word, so the apostrophes of "creator's" and "don't" quote nothing
  const quotes = [...plan.creatorScope.matchAll(/"([^"]{3,})"|“([^”]{3,})”|«([^»]{3,})»|‘([^’]{3,})’|(?<![\p{L}\p{N}])'([^']{3,})'(?![\p{L}\p{N}])/gu)]
    .map((match) => plain(match.slice(1).find((part) => part !== undefined) ?? '')).filter((quote) => quote !== '')
  if (quotes.length === 0) return 'none'
  const said = plain(request)
  return quotes.every((quote) => said.includes(quote)) ? 'found' : 'missing'
}
// in floating point 3 × 0.7 is 2.0999999999999996 and 21 ÷ 0.7 is 30.000000000000004
const SLACK = 1e-9

export function outOfReach(plan: unknown): string | undefined {
  if (!object(plan) || plan.reach === undefined) return undefined
  const bounds: unknown[] = Array.isArray(plan.reach) ? plan.reach : [plan.reach]
  const shortfalls: string[] = []
  for (const bound of bounds) {
    if (!object(bound)) continue
    const { seconds, every, pays, top, players = 1 } = bound
    if (typeof seconds !== 'number' || typeof every !== 'number' || typeof pays !== 'number' || typeof top !== 'number' || every <= 0) continue
    const targets = Math.ceil(seconds / every - SLACK)
    const most = targets * pays
    if (most < top - SLACK * Math.max(1, top)) {
      const party = players === 1 ? '1 player' : `${players} players`
      shortfalls.push(`${party} in ${figure(seconds)} s at one opportunity every ${figure(every)} s: ${targets} × ${figure(pays)} = ${figure(most)}, ` +
        `${figure(top - most)} short of the top ${figure(top)}.`)
    }
  }
  if (shortfalls.length === 0) return undefined
  return `Design not recorded. ${shortfalls.join(' ')} Adjust the figures you chose in PLAY STRUCTURE and reach, then call plan_game again. ` +
    'If the creator specified conflicting rules, explain the conflict and preserve their choice of which rule to change.'
}
