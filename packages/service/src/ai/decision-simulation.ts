import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import { decide, newDecision, type Decision, type Option } from '../../../kit/runtime-modules/pure/decision.ts'
import { taskDeadline } from '../../../kit/runtime-modules/pure/taskDeadline.ts'
import { advancePhase } from '../../../kit/runtime-modules/pure/phase.ts'

const text = (description: string) => Type.String({ minLength: 2, maxLength: 110, description })
const quantity = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })
const option = Type.Object({
  action: text('Concrete input and place.'),
  effect: text('Distinct capability or change in the world.'),
  use: text('A later action that actually uses this effect.'),
  metres: Type.Number({ minimum: 0, description: 'Distance travelled after choosing, before work.' }),
  work: Type.Number({ minimum: 0, description: 'Seconds of sustained work at the destination. Use 0 for a single click, delivery or handoff. Travel and one-shot visual effects do not require waiting.' }),
  window: Type.Optional(Type.Number({ exclusiveMinimum: 0, description: 'Only for real time pressure. Seconds from choosing until expiry, including travel and work.' })),
  cost: Type.Optional(quantity)
}, { additionalProperties: false })

export const decisionSchema = Type.Object({
  safe: option, alternative: option,
  recovery: text('What stays earned after a mistake and where to try again.'),
  funds: Type.Optional(Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: 'Guaranteed spendable balance here, only for priced choices.' })),
  partner: Type.Optional(Type.Boolean({ description: 'True only when another player MUST finish the handoff.' }))
}, { additionalProperties: false, description: 'For a substantial game with two mutually exclusive approaches, model one real decision here. A safe way to learn and a different tool, route or risk with its own use. Use the same rules in the scripts. Omit for a simple hunt, free exploration or other play without a commitment.' })

type Approach = Option & { metres: number }
export interface Choice extends Decision {
  safe: Approach
  alternative: Approach
  funds?: number
}

const amount = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const duration = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(Math.ceil(n * 1000)) && n >= 0
const words = (s: unknown): s is string => typeof s === 'string' && !!s.trim()
const valid = (v: unknown): v is Approach => object(v) && [v.action, v.effect, v.use].every(words) &&
  duration(v.metres) && duration(v.work) && (v.window === undefined || duration(v.window)) && amount(v.cost ?? 0)

export function readChoice(value: unknown): Choice | undefined {
  if (!object(value) || !valid(value.safe) || !valid(value.alternative) || !words(value.recovery) ||
    !amount(value.funds ?? 0) || value.partner !== undefined && typeof value.partner !== 'boolean') return
  return { safe: value.safe, alternative: value.alternative, recovery: value.recovery,
    funds: typeof value.funds === 'number' ? value.funds : undefined, partner: value.partner }
}

function attempt(rules: Choice, pick: 'safe' | 'alternative') {
  const option = rules[pick]
  const workMs = Math.ceil(option.work * 1000)
  const travel = Math.ceil(option.metres * 100)
  const fast = travel + workMs
  const learning = taskDeadline(0, { distanceM: option.metres, speedMps: 6, workMs, decisionMs: 3000 })!
  const expires = option.window === undefined ? null : Math.ceil(option.window * 1000)
  const funds = rules.funds ?? 0
  const choose = { type: 'choose', pick } as const
  const first = decide(rules, newDecision(), choose, 'owner', 0, 0, funds)
  const start = decide(rules, first.state, { type: 'work' }, 'owner', first.state.revision, travel)
  const worker = rules.partner ? 'partner' : 'owner'
  const finish = (time: number) => decide(rules, start.state, { type: 'claim' }, worker, start.state.revision, time, funds)
  const won = finish(fast)
  const cancel = decide(rules, start.state, { type: 'cancel' }, 'owner', start.state.revision, travel)
  const retry = decide(rules, cancel.state, choose, 'owner', cancel.state.revision, travel + 1, funds)
  const restart = decide(rules, won.state, { type: 'retry' }, 'owner', won.state.revision, fast + 1)
  const next = decide(rules, restart.state, { type: 'choose', pick: pick === 'safe' ? 'alternative' : 'safe' },
    'owner', restart.state.revision, fast + 2, funds - won.charge)
  const miss = expires === null ? null : finish(expires)
  const late = expires !== null && advancePhase({ phase: 0, phaseStartMs: 0 }, [expires, 0], fast).phase !== 0
  return { fast, learning, late, slack: expires === null ? null : expires - learning,
    success: won.accepted && won.state.earned === pick && won.charge === (option.cost ?? 0),
    interrupted: cancel.accepted && !cancel.state.earned && retry.accepted,
    expired: miss && !miss.accepted && !miss.charge && !miss.state.active && !miss.state.earned,
    canSwitch: next.accepted && next.state.history.includes(pick) }
}

export function simulateChoice(rules: Choice) {
  const safe = attempt(rules, 'safe')
  const alternative = attempt(rules, 'alternative')
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  const same = (key: 'effect' | 'use') => normalize(rules.safe[key]) === normalize(rules.alternative[key])
  const issues: string[] = []
  if (same('effect') || same('use')) issues.push('Give each option a distinct capability and a different later use.')
  for (const key of ['safe', 'alternative'] as const) {
    const result = key === 'safe' ? safe : alternative
    if ((rules[key].cost ?? 0) > (rules.funds ?? 0)) issues.push(key + ' costs more than the guaranteed funds at this decision.')
    else if (result.late) issues.push(key + ' needs at least ' + result.fast + ' ms at 10 m/s and must finish before expiry.')
    else if (!result.success || !result.interrupted || result.expired === false) issues.push(key + ' cannot complete and recover using these rules.')
  }
  const describe = (row: typeof safe) => row.fast + '/' + row.learning + 'ms' +
    (row.slack === null ? '' : ' with ' + row.slack + 'ms learning margin')
  const notes = ['Approach estimates at 10 m/s vs 6 m/s plus 3s to decide. Safe ' + describe(safe) + ', alternative ' + describe(alternative) + '.']
  if (rules.safe.work || rules.alternative.work)
    notes.push('For positive work start on arrival and claim from a later server tick after the required seconds. Never grant on a rejected claim.')
  if (safe.slack !== null && safe.slack <= 0) notes.push('Protect a first attempt with practice or delay the pressure.')
  if (!safe.canSwitch || !alternative.canSwitch) notes.push('Show how to replenish funds to try the other option on replay.')
  return { safe, alternative, issues, advice: notes.join(' ') }
}
