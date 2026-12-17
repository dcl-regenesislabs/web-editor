import { Type } from '@earendil-works/pi-ai'
import { decisionSchema, readChoice, simulateChoice } from './decision-simulation.ts'
import { object } from '../../../contract/src/assistant.ts'
import { refused } from './opening.ts'

const patterns = {
  investment: 'For earned upgrades use progression.purchase with the real opening payouts. Give a choice before the first purchase. Reinvest to change what you can do. Give the last upgrade a use before reset.',
  collection: 'Teach a behavior by observation. Later finds need a different approach. Point to reachable missing goals before duplicates.',
  survival: 'Alternate warning, pressure and recovery. Let a scarce resource buy safety now or an escape later.',
  traversal: 'Teach a move safely, then combine it with a hazard. Make the risk and benefit visible before a fork.',
  cooperation: 'Give teammates complementary actions and a visible handoff. On delivery clear the holder and record credit separately. A personal return to spawn is not a team restart. Label each action accurately. Recover abandoned jobs and support solo play when appropriate.',
  competition: 'Offer readable counterplay and a way back. Score verified outcomes with comparable starts and keep spectators out of rewards.',
  discovery: 'Let a clue change how an earlier place can be used. Preserve discoveries across visits when appropriate.',
  puzzle: 'Demonstrate one relation, then combine it with a second constraint. Preserve a route to undo mistakes.',
  creation: 'Make the first creation useful in the next experiment. Allow rearrangement without losing scarce supplies.',
  suspense: 'Teach a warning in safety. Later make the player choose between exposure and losing something valuable.',
  atmosphere: 'Use a change in light, sound or perspective as the payoff. Respect a quiet visit or simple finite brief.'
}

type Pattern = keyof typeof patterns
const phrase = (description: string) => Type.String({ minLength: 3, maxLength: 160, description })
const methods = ['Order', 'Timing', 'Budget', 'Delivery', 'Coordination', 'Avoidance', 'Position', 'Construction', 'Deduction', 'Collection', 'Custom'] as const
const route = Type.Object({
  method: Type.Union(methods.map(name => Type.Literal(name)), {
    description: 'Primary rule the server checks. Choose different methods across paths. Visiting icons in different places is still Collection. Use Custom for another mechanic.'
  }),
  miss: phrase('A concrete attempt this rule rejects even after visiting every target. Explain recovery.'),
  label: Type.String({ minLength: 2, maxLength: 30, description: 'Short name shown on the choice.' }),
  ability: phrase('What new tool, action or relationship becomes usable.'),
  objective: phrase('What the player must actually do with it to win.'),
  tradeoff: phrase('What this approach gives up. Indicate the tradeoff before selection.')
}, { additionalProperties: false })
interface Route { method?: typeof methods[number]; miss?: string; label: string; ability: string; objective: string; tradeoff: string }
function validRoutes(value: unknown): value is Route[] {
  return Array.isArray(value) && value.length >= 2 && value.every(v => object(v) &&
    (v.method === undefined || methods.some(method => method === v.method)) &&
    (v.miss === undefined || typeof v.miss === 'string') &&
    [v.label, v.ability, v.objective, v.tradeoff].every(field => typeof field === 'string' && field.trim()))
}
const amount = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })
const units = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
const supply = Type.Object({
  resource: phrase('Name the limiting resource and how it is obtained during this challenge.'),
  start: amount, cost: units, count: units, refund: amount
}, { additionalProperties: false })
type Supply = { resource: string; start: number; cost: number; count: number; refund: number }

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function supplyCheck(value: unknown) {
  if (value === null || value === undefined) return
  if (!object(value) || typeof value.resource !== 'string' || !value.resource.trim()) return { issue: 'Name the required resource.' }
  const { start, cost, count, refund } = value
  if (!isAmount(start) || !isAmount(cost) || !cost || !isAmount(count) || !count || !isAmount(refund))
    return { issue: 'Check the opening balance, unit cost, required count and guaranteed refund.' }
  // The last refund arrives too late to fund the last purchase.
  const minimum = cost + (count - 1) * Math.max(0, cost - refund)
  if (!Number.isSafeInteger(minimum)) return { issue: 'The required starting balance exceeds the safe integer range.' }
  if (minimum > start) return { issue: 'The finale needs at least ' + minimum + ' upfront but starts with ' + start +
    '. Fix play.finale.supply and modules.contract. Only include income the player can earn during the challenge.' }
  return { proof: 'Finale resource check for ' + value.resource + '. Start with ' + start + ' on entry and retry. Spend ' +
    cost + ' per use, refund ' + refund + ' after each, complete ' + count + ' uses. Minimum opening balance ' + minimum +
    '. Trace the last use with capacity and travel. Keep server and HUD consistent.' }
}

const finale = Type.Object({
  supply: Type.Union([supply, Type.Null()], { description: 'Fixed-cost repeated uses in this attempt. Give starting funds, cost per use, required count and guaranteed refund after each use. Exclude income locked during the finale. Null for no fixed spend.' }),
  label: Type.String({ minLength: 2, maxLength: 30, description: 'Distinct playable challenge unlocked by completing every path.' }),
  paths: Type.Array(Type.String({ minLength: 2, maxLength: 30 }), {
    minItems: 2, maxItems: 2, uniqueItems: true, description: 'Exact labels of two paths whose abilities interact here.'
  }),
  objective: phrase('How using one ability changes the problem solved with the other. Reuse existing landmarks and controls.'),
  miss: phrase('A failed combination that earns no win even with both abilities. Explain how to recover.'),
  cue: phrase('How players see the unlock and where to start it.'),
  replay: phrase('What changes the decision when replaying this challenge. Keep prior wins.')
}, { additionalProperties: false })
type Finale = { paths: string[]; supply?: Supply | null } & Record<Exclude<keyof typeof finale.properties, 'paths' | 'supply'>, string>
function validFinale(value: unknown): value is Finale {
  return object(value) && Array.isArray(value.paths) && value.paths.length === 2 &&
    value.paths.every(p => typeof p === 'string' && p.trim()) &&
    [value.label, value.objective, value.miss, value.cue, value.replay].every(v => typeof v === 'string' && v.trim())
}
const afterWin = Type.Object({
  win: phrase('First verified victory. Assume an expert finds the fastest shortcut.'),
  unlock: phrase('A lasting capability, changed place or access earned at that victory.'),
  next: phrase('A playable new goal requiring the unlock, available from victory without resetting.'),
  rule: phrase('Changed server condition that makes the opening solution insufficient. Give a recovery.'),
  cue: phrase('Where players see the change in the world and how they opt in.'),
  mastery: phrase('An immediately playable combination of skills after that goal. State what must change to earn it. A record, more trips or a suggestion to bring a friend alone is insufficient.')
}, { additionalProperties: false, description: 'Default for a new game with wins. Build the next challenge now. Reuse the world. Higher numbers or an identical restart alone are insufficient.' })
type FollowUp = Record<keyof typeof afterWin.properties, string>
function followUp(value: unknown): value is FollowUp {
  return object(value) && Object.keys(afterWin.properties).every(k => typeof value[k] === 'string' && value[k].trim())
}

export const playSchema = Type.Object({
  kind: Type.Union(Object.keys(patterns).map(key => Type.Literal(key)), {
    description: 'Choose the primary activity and borrow relevant techniques. ' + Object.entries(patterns).map(([name, rule]) => name + ' — ' + rule).join(' ')
  }),
  first: phrase('Opening tactic or discovery.'),
  turn: phrase('What the player earns, learns or changes that makes a different move worthwhile.'),
  later: phrase('Concrete new tactic, use or discovery. Imagine removing the score and changing the scenery back. What still plays differently?'),
  cue: phrase('Visible or audible sign that tells the player when to change tactics. Name the object or landmark.'),
  afterWin: Type.Optional(afterWin),
  finale: Type.Optional(finale),
  adaptation: Type.Optional(Type.Object({
    miss: phrase('An attempt that won stage one and fails at the next goal even with infinite resources and time. What observable condition is missing?'),
    masteryMiss: Type.Optional(phrase('Which successful follow-up strategy still fails at mastery with perfect execution, full resources and unlimited speed? Specify the missing decision.')),
    action: phrase('How the player acts differently to recover and satisfy the new condition. Keep the new choice useful on replay.')
  }, { additionalProperties: false, description: 'For a new starter sequence include miss, action and masteryMiss. Implement both tests on the server.' })),
  sequence: Type.Optional(phrase('For a linear follow-up instead of routes, explain what makes a fixed order essential or how a continuing system gives freedom without branches.')),
  routes: Type.Optional(Type.Array(route, { minItems: 2, description: 'For an open game with several ways forward after the first win. Pair with afterWin and finale. Plan two distinct playable paths in the same world. Let players switch without losing earlier clears. Omit for linear play.' })),
  ending: Type.Optional(phrase('Only for a requested short or finite game. Quote the words requesting it in double quotes and describe the ending.')),
  ongoing: Type.Optional(phrase('Only for free play with no victories, titles or completion. What can the player keep changing? Include revisit.')),
  choice: Type.Optional(decisionSchema),
  tradeoff: Type.Optional(phrase('For investment without a fixed pair of options, name a decision that changes an available action even if the score is hidden. Explain any intentional simplicity.')),
  learning: Type.Optional(phrase('For skill-based play, let the first attempt teach the move safely. Name what timing, route or opponent a skilled player can read later.')),
  social: Type.Optional(Type.Object({
    arrival: phrase('First useful move for a late arrival, including spectators.'),
    departure: phrase('Who takes over an abandoned task? Preserve required cooperation and prevent idle payouts.')
  }, { additionalProperties: false, description: 'For shared play only.' })),
  repeat: Type.Optional(phrase('Required for collection scripts. What happens if the player tries the first tactic on a later find after access is earned? Give a different response and recovery, or the creator’s reason to repeat.')),
  revisit: Type.Optional(phrase('For repeat play, what remains and what the player can try differently on return. Omit for a finite ending.')),
  check: Type.Optional(Type.Object({
    path: Type.String({ minLength: 1, maxLength: 100 }),
    request: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'For interaction-driven changes, the exact server request immediately preceding the observation.' })),
    equals: Type.Union([Type.Number(), Type.Boolean(), Type.String({ maxLength: 80 })])
  }, { additionalProperties: false, description: 'When the turn has an observable earned game.state change in the normal Play check, give its exact waitFor path and value. Omit for hidden or player-keyed state.' }))
}, { additionalProperties: false, description: 'For new games decide this before assigning jobs. Keep it brief. Use atmosphere for intentionally simple scenes. Preserve explicit creator rules.' })

export const purchaseSchema = Type.Object({
  start: amount, net: amount, price: amount, chances: Type.Optional(amount),
  bestNet: Type.Optional(Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
    description: 'For variable payouts use net for the lowest successful payout and bestNet for the highest before unlocking, after costs.' })),
  balancePath: Type.Optional(Type.String({ pattern: '^[a-zA-Z_]\\w*(?:\\.[a-zA-Z_]\\w*)*$', maxLength: 80,
    description: 'Shared spendable balance path relative to game.state, e.g. wallet.coins. Omit for private or player-keyed funds.' })),
  meanwhile: Type.Optional(phrase('For more than one success before purchase, what choice or skill changes the next attempt? Honor explicit repetition.')),
  finalUse: phrase('Name a playable goal using the last upgrade. If it increases income, what can that income buy or accomplish?')
}, { additionalProperties: false, description: 'For the first earned upgrade give starting funds, integer net per success, price and any finite number of chances. Include only income from these jobs. Omit for passive or unrelated funding.' })

interface Play {
  kind: Pattern
  first: string
  turn: string
  later: string
  cue: string
  choice?: unknown
  afterWin?: FollowUp
  finale?: Finale
  routes?: Route[]
  adaptation?: { miss: string; action: string; masteryMiss?: string }
  sequence?: string
  ending?: string
  ongoing?: string
  tradeoff?: string
  learning?: string
  social?: { arrival: string; departure: string }
  repeat?: string
  revisit?: string
  check?: { path: string; request?: string; equals: string | number | boolean }
}

function validPlay(value: unknown): value is Play {
  if (!object(value) || typeof value.kind !== 'string' || !Object.hasOwn(patterns, value.kind)) return false
  const check = value.check
  return [value.first, value.turn, value.later, value.cue, value.revisit ?? 'finite'].every(v => typeof v === 'string' && v.trim()) &&
    (check === undefined || (object(check) && typeof check.path === 'string' && (check.request === undefined || typeof check.request === 'string') &&
      (typeof check.equals === 'boolean' || typeof check.equals === 'string' || Number.isFinite(check.equals))))
}

function purchase(plan: Record<string, unknown>) {
  const cost = object(plan.progression) && plan.progression.purchase
  if (!object(cost)) return
  const { start, net, bestNet = net, price, chances } = cost
  if (!isAmount(start) || !isAmount(net) || !isAmount(bestNet) || !isAmount(price)) return
  if (chances !== undefined && !isAmount(chances)) return
  const gap = price - start
  function jobs(income: number) {
    if (gap <= 0) return 0
    return income === 0 ? Infinity : Math.ceil(gap / income)
  }
  return { start, net, bestNet, price, chances, fewest: jobs(bestNet), most: jobs(net),
    balancePath: typeof cost.balancePath === 'string' ? cost.balancePath : undefined,
    meanwhile: typeof cost.meanwhile === 'string' ? cost.meanwhile.trim() : '',
    finalUse: typeof cost.finalUse === 'string' ? cost.finalUse.trim() : '' }
}

const comparable = (s: string) => s.toLowerCase().replace(/[0-9]+/g, '#').replace(/\s+/g, ' ').trim()

function routeConflict(play: Play) {
  if (play.adaptation && (!play.sequence || !play.afterWin || play.routes))
    return 'Use play.adaptation only for a sequence after victory.'
  if (play.routes === undefined) return play.finale === undefined ? undefined : 'Use play.finale only with play.routes.'
  if (play.sequence) return 'Use play.routes for a choice of paths or play.sequence for a fixed order. Pick one.'
  if (!followUp(play.afterWin) || !validRoutes(play.routes) || play.ending)
    return 'Pair play.routes with play.afterWin and provide a label, ability, objective and tradeoff for each route.'
  if (play.routes.some(r => !r.method || !r.miss?.trim()))
    return 'Give each path a method and a recoverable miss.'
  if (new Set(play.routes.map(r => r.method)).size !== play.routes.length)
    return 'Choose different winning rules across routes. Clicking different sets of objects or changing equipment names still repeats the same action. Update the module contract to match.'
  const end = play.finale
  if (end !== undefined) {
    const labels = play.routes.map(r => r.label)
    if (!validFinale(end) || new Set(end.paths).size !== 2 || !end.paths.every(p => labels.includes(p)))
      return 'Use two different existing path labels in play.finale.paths.'
    const funding = supplyCheck(end.supply)
    if (funding?.issue) return funding.issue
    if (play.routes.some(r => comparable(r.label) === comparable(end.label) || comparable(r.objective) === comparable(end.objective))
      || comparable(end.replay) === comparable(end.objective))
      return 'Give the finale its own label, combined objective and replay decision. A new quota is insufficient.'
  }
  for (const key of ['label', 'ability', 'objective', 'miss'] as const) {
    const names = play.routes.map(r => comparable(r[key] ?? ''))
    if (new Set(names).size !== names.length)
      return 'Give each route a different ' + key + '. Changing a number alone leaves the same challenge.'
  }
}

export function continuationConflict(plan: Record<string, unknown>) {
  if (!object(plan.modules)) return
  const play = plan.play
  if (!validPlay(play)) return 'Include play for a new scripted game. Include play.afterWin for games with wins.'
  if (play.ongoing !== undefined) {
    if (!play.ongoing.trim() || !play.revisit || play.ending !== undefined || play.afterWin !== undefined || play.sequence || play.routes || play.finale || play.adaptation)
      return 'Pair play.ongoing with play.revisit only for free play without wins. Earning a title or clearing an objective requires play.afterWin.'
    return
  }
  if (play.afterWin !== undefined) {
    if (!followUp(play.afterWin) || play.ending !== undefined) return 'Supply a complete play.afterWin or an intentional play.ending, never both.'
    const { win, unlock, next, rule, mastery } = play.afterWin
    const normalized = [win, unlock, next, rule].map(comparable)
    if (new Set(normalized).size < normalized.length)
      return 'A higher count or identical task cannot carry the next win. Change play.afterWin with a new action and a condition that makes the opening tactic insufficient.'
    if (play.routes && !validFinale(play.finale))
      return 'Include play.finale for paths. Use two earned abilities together after all paths are complete. Update modules.contract to expose the playable challenge.'
    if (!play.routes && !play.sequence?.trim())
      return 'How does a returning player change their strategy? Add play.routes for different approaches with separate outcomes. For a fixed order or open system explain its design in play.sequence. Update modules.contract where needed.'
    if (!play.routes) {
      if ([win, next].some(goal => comparable(goal) === comparable(mastery)))
        return 'Change play.afterWin.mastery. Combine skills under a new constraint instead of repeating the objective or raising the quota.'
      const test = play.adaptation
      if (!test?.miss?.trim() || !test.action?.trim())
        return 'Add play.adaptation. Even with unlimited time and currency, why would the original winning tactic fail now? Implement the required new action in modules.contract.'
      if ([test.miss, play.first, win].some(v => comparable(v) === comparable(test.action)))
        return 'Change the recovery in play.adaptation.action. A larger quota, higher price or extra waiting repeats the original tactic.'
      const miss = test.masteryMiss?.trim()
      if (!miss || [test.miss, test.action, win, next, mastery].some(v => comparable(v) === comparable(miss)))
        return 'Add a distinct play.adaptation.masteryMiss. Replay the best second-stage strategy perfectly. Which new decision does it miss? Implement that decision in the final win condition.'
    }
    return
  }
  if (play.kind !== 'atmosphere' && !play.ending?.trim())
    return 'What can the player do after winning? Include play.afterWin and implement that next playable goal now. Earning a title counts as winning. Reserve play.ending for a requested short ending and play.ongoing with play.revisit for free play without wins.'
}

export function designConflict(plan: unknown) {
  if (!object(plan)) return
  const cost = purchase(plan)
  if (cost && cost.bestNet < cost.net) return 'Use the lowest successful payout for net and the highest for bestNet.'
  if (cost && (!Number.isFinite(cost.fewest) || cost.chances !== undefined && cost.fewest > cost.chances)) {
    return 'The first required purchase is unreachable. ' +
      (cost.bestNet ? 'It needs ' + cost.fewest + ' successes but only ' + cost.chances + ' are possible.' : 'There is no net income.') +
      ' Fix progression and its matching rules. Keep explicit creator constraints.'
  }
  if (cost && cost.most > 1 && !cost.meanwhile)
    return (cost.net === cost.bestNet ? 'The first purchase needs ' + cost.fewest + ' successes.' :
      'The lowest payout leaves the first purchase out of reach.') +
      ' Supply progression.purchase.meanwhile with a playable decision after one success or the requested repetition. Keep the rules consistent.'
  const play = plan.play
  if (!validPlay(play)) return
  const invalidRoute = routeConflict(play)
  if (invalidRoute) return invalidRoute
  if (play.choice !== undefined) {
    const choice = readChoice(play.choice)
    if (!choice) return 'Check play.choice numbers, names and recovery.'
    const issues = simulateChoice(choice).issues
    if (issues.length) return 'Revise play.choice and the matching rules. ' + issues.join(' ')
  }
  if (play.kind === 'atmosphere') return
  if (object(plan.modules) && play.kind === 'investment' && !play.choice && !cost && !play.tradeoff?.trim())
    return 'An income multiplier alone leaves the same job. Supply play.choice for two commitments, progression.purchase for a fixed upgrade or play.tradeoff for another decision. Include its effect on later action.'
  if (object(plan.modules) && (play.kind === 'cooperation' || play.kind === 'competition') && !play.social)
    return 'Supply play.social with the first useful action on arrival and what happens to a departing player’s job or score.'
  if (play.kind === 'collection' && object(plan.modules) && !(typeof play.repeat === 'string' && play.repeat.trim()))
    return 'Supply play.repeat. After access is earned, show how a later find reacts to the opening tactic and how to adapt. A count gate alone repeats the same action. Respect requested repetition.'
  const normalize = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ')
  if (normalize(play.first) === normalize(play.later))
    return 'The two tactics are identical. Give play.later a different use, condition or discovery, or use atmosphere for an intentionally simple experience.'
}

type Purchase = NonNullable<ReturnType<typeof purchase>>

function purchaseBrief(cost: Purchase) {
  const { start, net, bestNet, price, fewest, most, chances, meanwhile, finalUse } = cost
  let brief = 'First purchase costs ' + price + ' with ' + start + ' initially and '
  if (net === bestNet) {
    brief += net + ' net per success. Earliest after ' + fewest + ' successes'
  } else {
    brief += net + ' to ' + bestNet + ' net per success. '
    brief += Number.isFinite(most) ? fewest + ' to ' + most + ' successes if payouts stay in range' :
      'At least ' + fewest + ' successes with no guaranteed upper bound'
  }
  if (chances !== undefined) {
    brief += ' out of ' + chances
    if (most > chances) brief += '. Access is not guaranteed. Provide a fallback'
  }
  brief += '.'
  if (cost.balancePath) brief += ' Publish the spendable balance at game.state.' + cost.balancePath + '.'
  if (meanwhile) brief += ' While earning, ' + meanwhile
  if (finalUse) brief += ' After the last upgrade, ' + finalUse
  return brief
}

export function purchaseEvidence(cost: Purchase, result: Record<string, unknown>) {
  const { balancePath, price, net, bestNet } = cost
  if (!balancePath || !object(result.game) || !object(result.game.changed)) return ''
  const change = result.game.changed[balancePath]
  if (!object(change) || 'paths' in change) return ''
  const { before, after } = change
  if (!isAmount(before) || !isAmount(after) || after <= before || after >= price || bestNet <= 0) return ''
  const gap = price - after
  const estimate = after - before > bestNet || after - before < net
    ? 'This change is outside the planned range. Check for multiple payments or other income.'
    : 'At the planned best rate that needs at least ' + Math.ceil(gap / bestNet) + (gap <= bestNet ? ' more success.' : ' more successes.')
  return 'Observed balance rose from ' + before + ' to ' + after + ', ' + gap + ' short of the planned price ' + price + '. ' +
    estimate + ' Check what the player can do differently now. ' + (cost.meanwhile || 'Repeat sales alone leave the same task.')
}

export function playDirection(plan: Record<string, unknown>) {
  const cost = purchase(plan)
  const budget = cost && Number.isFinite(cost.fewest) ? purchaseBrief(cost) : ''
  const play = plan.play
  if (!validPlay(play)) return { budget }
  const { kind, first, turn, later, cue, revisit, check } = play
  const change = first + ' → ' + turn + ' → ' + later
  const repeat = typeof play.repeat === 'string' && play.repeat.trim()
  const follow = followUp(play.afterWin) ? play.afterWin : undefined
  const routes = follow && validRoutes(play.routes) ? play.routes : undefined
  const last = routes && validFinale(play.finale) ? play.finale : undefined
  const funding = supplyCheck(last?.supply)?.proof
  const adaptation = follow && !routes && play.sequence && play.adaptation
  const tests = adaptation ? [{ name: 'winsByAdaptation', label: follow.next, miss: adaptation.miss }] : routes?.flatMap(r => r.method && r.miss ? [{ name: 'winsBy' + r.method, label: r.label, miss: r.miss }] : [])
  if (adaptation && follow) tests?.push({ name: 'winsByMastery', label: follow.mastery,
    miss: adaptation.masteryMiss || 'Repeating the previous objective faster must be insufficient.' })
  if (last) tests?.push({ name: 'winsByMastery', label: last.label, miss: last.miss })
  const choice = readChoice(play.choice)
  const simulation = choice && simulateChoice(choice)
  const rules = [change, 'Signal to the player. ' + cue, patterns[kind]]
  if (choice && simulation) {
    rules.push('Decision after the opening. ' + JSON.stringify(choice), simulation.advice)
  }
  if (kind === 'investment') rules.push('Let the first payout change the next job. Offer a playable trade-off before asking for repeat sales. Count opening stock before respawns. Fund a useful first choice or give a productive alternative while restocking. Show the shortfall on refusal. Keep old inputs selectable when an upgrade unlocks a new one. After automation, keep a choice that surplus currency cannot solve.')
  if (play.tradeoff) rules.push('Decision independent of points. ' + play.tradeoff)
  if (typeof play.learning === 'string') rules.push('Practice and mastery. ' + play.learning)
  if (object(play.social)) rules.push('Late join. ' + play.social.arrival, 'When someone leaves. ' + play.social.departure)
  if (repeat) rules.push('When trying the opening tactic later. ' + repeat)
  if (follow) rules.push('After the win. ' + JSON.stringify(follow) +
    ' Build both stages and mastery in this game. Keep an unlocked action available after retry and on return. Share the stage, objective and transition request in the contract.')
  if (routes) rules.push('After the opening victory offer these paths with their tradeoffs. ' + JSON.stringify(routes) +
    ' Reuse the same world. Let players finish each in either order. Reward each once and reveal mastery after completing all paths.')
  if (last) rules.push('Final challenge. ' + JSON.stringify(last) +
    ' Implement it now using both earned abilities in one attempt. Announce on the last path win and offer it first on return. Never award for titles alone.')
  if (funding) rules.push(funding)
  if (adaptation) rules.push('Require the new action in the next server win predicate even with unlimited resources. ' +
    JSON.stringify(adaptation) + ' For mastery offer a playable combination at the second win using the same world. Change the decision before asking for another identical trip. Check a real attempt state changed by this action. More waiting, a higher price or a score target alone is insufficient.')
  if (tests?.length) rules.push('Server must define and call a distinct predicate for each objective before granting credit. ' +
    tests.map(t => t.label + ' uses ' + t.name).join(', ') + '. Reject the planned miss. Show how to recover.')
  if (follow && !routes && play.sequence) rules.push('Reason for this sequence. ' + play.sequence)
  if (play.ending) rules.push('Respect the ending. ' + play.ending)
  if (play.ongoing) rules.push('Keep the activity open without ranks, wins or a final unlock. ' + play.ongoing)
  if (revisit) rules.push('On return. ' + revisit)
  if (check) rules.push('Earned game.state after the change. ' + JSON.stringify(check))
  const continuation = follow ? routes ? 'routes' : 'sequence' : play.ending ? 'finite' : play.ongoing ? 'ongoing' : 'unspecified'
  return {
    budget, purchase: cost, kind, continuation, check, choice, simulation, follow, routes, finale: last, tests, rules: rules.join('\n'),
    art: 'Show the relevant cue in the assigned object at play distance. ' + cue + ' Leave state changes to gameplay.' +
      (routes ? ' Make the paths recognizable through their tools. ' + routes.map(r => r.label + ' — ' + r.ability).join('. ') : '') +
      (last ? ' Reuse the setting for the combined challenge. ' + last.cue : '') +
      (follow ? ' Stage the post-win reveal using these same assets. ' + follow.cue : '') +
      (choice ? ' Show both options before commitment. ' + choice.safe.action + ' → ' + choice.safe.effect + ' or ' +
        choice.alternative.action + ' → ' + choice.alternative.effect + '. Keep the approach and camera clear.' : ''),
    review: 'During the existing loop check compare the intended change ' + JSON.stringify(change) +
      ' with what the player can actually do. Look for ' + JSON.stringify(cue) + '.' +
      (check ? ' When reachable use waitFor ' + JSON.stringify({ path: check.path, equals: check.equals }) +
        ' immediately after ' + (check.request ? 'the action sending ' + check.request : 'the action') + '.' : '') +
      (choice ? ' Trace what each branch enables: ' + choice.safe.use + ' versus ' + choice.alternative.use +
        '. For repeated tasks verify a second commitment after success without restarting. Check that a rejected claim cannot grant credit or strand the next choice. Verify the earned capability affects those actions. A changed label, price or score alone is insufficient. Check recovery: ' + choice.recovery : '') +
      (routes ? ' Check each route has a working selection and a distinct server win rule. Trace each miss after visiting every target. Reject a shared count with different names. Check switching and prior clears.' : '') +
      (funding ? ' ' + funding : '') +
      (adaptation ? ' Test the old tactic with ample resources. ' + adaptation.miss + ' Verify the server requires ' + adaptation.action + '.' +
        (adaptation.masteryMiss ? ' Trace the strongest previous play against mastery. ' + adaptation.masteryMiss : '') : '') +
      (last ? ' Check access before and after all paths. Trace the combined action and replay. ' + last.objective + ' ' + last.replay : '') +
      (follow ? ' Trace the shortest win through ' + follow.unlock + ' into ' + follow.next +
        '. Required change: ' + follow.rule + '. Keep this through repairs. Check access from victory and retry. Report unplayed stages.' : '') +
      (play.ongoing ? ' Check that free play remains available on return. Flag a terminal goal or earned title without a playable follow-up.' : '') +
      (play.social ? ' Trace late join and release on departure. A single client cannot prove cooperation. Preserve shared progress. Use a reversible check and report any retained changes.' : '') +
      (repeat ? ' Check the response to the original tactic after access is earned. ' + repeat : '') +
      (kind === 'investment' ? ' Trace the first payout. What can the player do differently immediately, before reaching the quota? Spend the opening stock before any refill. Check for a useful action when short and a use for the final upgrade. Try buying early and completing a basic job afterward.' : '') +
      ' Separate observed outcomes from untested ones. No additional playthrough.'
  }
}

export type Direction = ReturnType<typeof playDirection>

type Check = NonNullable<Direction['check']>

export function playEvidence(check: Check, result: Record<string, unknown>) {
  if (!Array.isArray(result.steps)) return ''
  let attempted = false
  for (const [index, step] of result.steps.entries()) {
    if (!object(step) || step.action !== 'waitFor' || step.path !== check.path) continue
    attempted = true
    const prior = result.steps[index - 1]
    if (check.request) {
      if (!object(prior) || prior.ok !== true || !['click', 'input', 'walk'].includes(String(prior.action))) continue
      const sent = [prior, step].flatMap(row => Array.isArray(row.requests) ? row.requests.filter(object) : [])
        .filter(request => request.name === check.request)
      if (sent.some(refused)) return 'The planned request was refused. Check the prerequisite, position and feedback before claiming progress.'
      if (sent.length !== 1) continue
    }
    if (step.ok === true && step.changedFromBaseline === true && step.value === check.equals)
      return 'The planned state change was observed. ' +
        (check.request ? 'The expected request was recorded. ' : 'The cause is unverified. ') +
        'Verify its visible cue and new action separately.'
  }
  return attempted ? 'The planned change remains unverified. Check the action, prerequisites and feedback before claiming it worked.' : ''
}
