import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'

const patterns = {
  investment: 'Give a choice before the first purchase. Reinvest to change what you can do. Give the last upgrade a use before reset.',
  collection: 'Teach a behavior by observation. Later finds need a different approach. Point to reachable missing goals before duplicates.',
  survival: 'Alternate warning, pressure and recovery. Let a scarce resource buy safety now or an escape later.',
  traversal: 'Teach a move safely, then combine it with a hazard. Make the risk and benefit visible before a fork.',
  cooperation: 'Give teammates complementary actions and a visible handoff. Recover abandoned jobs and support solo play when appropriate.',
  competition: 'Offer readable counterplay and a way back. Score verified outcomes with comparable starts and keep spectators out of rewards.',
  discovery: 'Let a clue change how an earlier place can be used. Preserve discoveries across visits when appropriate.',
  puzzle: 'Demonstrate one relation, then combine it with a second constraint. Preserve a route to undo mistakes.',
  creation: 'Make the first creation useful in the next experiment. Allow rearrangement without losing scarce supplies.',
  suspense: 'Teach a warning in safety. Later make the player choose between exposure and losing something valuable.',
  atmosphere: 'Use a change in light, sound or perspective as the payoff. Respect a quiet visit or simple finite brief.'
}

type Pattern = keyof typeof patterns
const phrase = (description: string) => Type.String({ minLength: 3, maxLength: 160, description })
export const playSchema = Type.Object({
  kind: Type.Union(Object.keys(patterns).map(key => Type.Literal(key)), {
    description: 'Choose the primary activity and borrow relevant techniques. ' + Object.entries(patterns).map(([name, rule]) => name + ' — ' + rule).join(' ')
  }),
  first: phrase('Opening tactic or discovery.'),
  turn: phrase('What the player earns, learns or changes that makes a different move worthwhile.'),
  later: phrase('Concrete new tactic, use or discovery. Imagine removing the score and changing the scenery back. What still plays differently?'),
  cue: phrase('Visible or audible sign that tells the player when to change tactics. Name the object or landmark.'),
  repeat: Type.Optional(phrase('Required for collection scripts. What happens if the player tries the first tactic on a later find after access is earned? Give a different response and recovery, or the creator’s reason to repeat.')),
  revisit: Type.Optional(phrase('For repeat play, what remains and what the player can try differently on return. Omit for a finite ending.')),
  check: Type.Optional(Type.Object({
    path: Type.String({ minLength: 1, maxLength: 100 }),
    equals: Type.Union([Type.Number(), Type.Boolean(), Type.String({ maxLength: 80 })])
  }, { additionalProperties: false, description: 'When the turn has an observable earned game.state change in the normal Play check, give its exact waitFor path and value. Omit for hidden or player-keyed state.' }))
}, { additionalProperties: false, description: 'For new games decide this before assigning jobs. Keep it brief. Use atmosphere for intentionally simple scenes. Preserve explicit creator rules.' })

const amount = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })
export const purchaseSchema = Type.Object({
  start: amount, net: amount, price: amount, chances: Type.Optional(amount),
  meanwhile: Type.Optional(phrase('For more than one success before purchase, what choice or skill changes the next attempt? Honor explicit repetition.')),
  finalUse: phrase('Name a playable goal using the last upgrade. If it increases income, what can that income buy or accomplish?')
}, { additionalProperties: false, description: 'For a first required purchase with fixed integer earnings, give opening funds, net gain per success after costs, price and, only if finite, total chances before purchase. Omit for variable rewards or other income.' })

interface Play {
  kind: Pattern
  first: string
  turn: string
  later: string
  cue: string
  repeat?: string
  revisit?: string
  check?: { path: string; equals: string | number | boolean }
}

function validPlay(value: unknown): value is Play {
  if (!object(value) || typeof value.kind !== 'string' || !Object.hasOwn(patterns, value.kind)) return false
  const check = value.check
  return [value.first, value.turn, value.later, value.cue, value.revisit ?? 'finite'].every(v => typeof v === 'string' && v.trim()) &&
    (check === undefined || (object(check) && typeof check.path === 'string' &&
      (typeof check.equals === 'boolean' || typeof check.equals === 'string' || Number.isFinite(check.equals))))
}

function purchase(plan: Record<string, unknown>) {
  const cost = object(plan.progression) && plan.progression.purchase
  if (!object(cost)) return
  const { start, net, price, chances } = cost
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  if (!valid(start) || !valid(net) || !valid(price) || !(chances === undefined || valid(chances))) return
  const need = price <= start ? 0 : net === 0 ? Infinity : Math.ceil((price - start) / net)
  return { start, net, price, chances, need,
    meanwhile: typeof cost.meanwhile === 'string' ? cost.meanwhile.trim() : '',
    finalUse: typeof cost.finalUse === 'string' ? cost.finalUse.trim() : '' }
}

export function designConflict(plan: unknown) {
  if (!object(plan)) return
  const cost = purchase(plan)
  if (cost && (!Number.isFinite(cost.need) || cost.chances !== undefined && cost.need > cost.chances)) {
    return 'The first required purchase is unreachable. ' +
      (cost.net ? 'It needs ' + cost.need + ' successes but only ' + cost.chances + ' are possible.' : 'There is no net income.') +
      ' Fix progression and its matching rules. Keep explicit creator constraints.'
  }
  if (cost && cost.need > 1 && !cost.meanwhile)
    return 'The first purchase needs ' + cost.need + ' successes. Supply progression.purchase.meanwhile with a tactical choice available while earning, or record the requested repetition. Keep the rules consistent.'
  const play = plan.play
  if (!validPlay(play) || play.kind === 'atmosphere') return
  if (play.kind === 'collection' && object(plan.modules) && !(typeof play.repeat === 'string' && play.repeat.trim()))
    return 'Supply play.repeat. After access is earned, show how a later find reacts to the opening tactic and how to adapt. A count gate alone repeats the same action. Respect requested repetition.'
  const normalize = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ')
  if (normalize(play.first) === normalize(play.later))
    return 'The two tactics are identical. Give play.later a different use, condition or discovery, or use atmosphere for an intentionally simple experience.'
}

export function playDirection(plan: Record<string, unknown>) {
  const cost = purchase(plan)
  const budget = cost && Number.isFinite(cost.need)
    ? 'First purchase costs ' + cost.price + ' with ' + cost.start + ' initially and ' + cost.net + ' net per success. Earliest after ' + cost.need + ' successes' +
      (cost.chances === undefined ? '.' : ' out of ' + cost.chances + '.') +
      (cost.meanwhile ? ' While earning, ' + cost.meanwhile : '') +
      (cost.finalUse ? ' After the last upgrade, ' + cost.finalUse : '') : ''
  const play = plan.play
  if (!validPlay(play)) return { budget }
  const { kind, first, turn, later, cue, revisit, check } = play
  const change = first + ' → ' + turn + ' → ' + later
  const repeat = typeof play.repeat === 'string' && play.repeat.trim()
  const rules = [change, 'Signal to the player. ' + cue, patterns[kind]]
  if (repeat) rules.push('When trying the opening tactic later. ' + repeat)
  if (revisit) rules.push('On return. ' + revisit)
  if (check) rules.push('Earned game.state after the change. ' + JSON.stringify(check))
  return {
    budget, kind, check, rules: rules.join('\n'),
    art: 'Show the relevant cue in the assigned object at play distance. ' + cue + ' Leave state changes to gameplay.',
    review: 'During the existing loop check compare the intended change ' + JSON.stringify(change) +
      ' with what the player can actually do. Look for ' + JSON.stringify(cue) + '.' +
      (check ? ' When reachable use waitFor ' + JSON.stringify(check) + ' after the action.' : '') +
      (repeat ? ' Check the response to the original tactic after access is earned. ' + repeat : '') +
      (kind === 'investment' ? ' Check for a choice while earning and a use for the final upgrade before reset.' : '') +
      ' Separate observed outcomes from untested ones. No additional playthrough.'
  }
}

export type Direction = ReturnType<typeof playDirection>

export function playEvidence(check: NonNullable<Direction['check']>, result: Record<string, unknown>) {
  if (!Array.isArray(result.steps)) return ''
  for (const step of result.steps) {
    if (!object(step) || step.action !== 'waitFor' || step.path !== check.path) continue
    if (step.ok === true && step.changedFromBaseline === true && step.value === check.equals)
      return 'The planned state change was observed. Verify its visible cue and new action separately.'
  }
  return result.steps.some(step => object(step) && step.action === 'waitFor' && step.path === check.path)
    ? 'The planned change remains unverified. Check the action, prerequisites and feedback before claiming it worked.' : ''
}
