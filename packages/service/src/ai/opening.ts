import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'

const point = Type.Array(Type.Number(), { minItems: 3, maxItems: 3 })
const name = Type.String({ minLength: 1, maxLength: 100 })
export const openingSchema = Type.Object({
  spawn: point, stand: point, entity: name,
  check: Type.Optional(Type.Object({
    request: name, path: name,
    equals: Type.Union([Type.Boolean(), Type.Number(), Type.String({ maxLength: 100 })])
  }, { additionalProperties: false, description: 'For a named click with a known server request, the exact game.state path and value it earns. Omit for custom probes, variable outcomes or passive discovery.' }))
}, { additionalProperties: false, description: 'On the first world interaction only. Scene-local [x,y,z] spawn and safe standing spot, plus the exact interactive entity name. Keep a clear approach between them.' })

export interface Opening {
  spawn: number[]
  stand: number[]
  entity: string
  check?: { request: string; path: string; equals: string | boolean | number }
}

const validName = (s: unknown) => typeof s === 'string' && !!s.trim() && s.length <= 100
const validPoint = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)

export function validOpening(value: unknown): value is Opening {
  if (!object(value) || !validPoint(value.spawn) || !validPoint(value.stand) || !validName(value.entity)) return false
  const check = value.check
  return check === undefined || (object(check) && validName(check.request) && validName(check.path) &&
    (typeof check.equals === 'boolean' || Number.isFinite(check.equals) || typeof check.equals === 'string' && check.equals.length <= 100))
}

export function firstOpening(moments?: ReadonlyArray<{ opening?: Opening }>) {
  return moments?.find(m => m.opening)?.opening
}

export function openingAdvice(opening?: Opening) {
  if (!opening) return ''
  const { spawn, stand, entity, check } = opening
  const [x, y, z] = stand
  const steps = [
    ...(stand.some((v, i) => v !== spawn[i]) ? [{ action: 'walk', to: { x, y, z } }] : []),
    { action: 'click', entity }, { action: 'waitFor', path: check?.path, equals: check?.equals }
  ]
  return '\nKeep the planned spawn and approach clear. Confirm the cue in the opening view.' +
    (check ? ' For an applicable LOOP CHECK start the existing steps with ' + JSON.stringify(steps) +
      '. Check the request and earned change before reset. Do not add a separate playthrough.' : '')
}

// Only the click and its immediately following observation belong to the same attempt.
export function openingEvidence(opening: Opening, args: Record<string, unknown>, result: unknown) {
  const { entity, check } = opening
  if (!check || args.action !== 'steps' || !Array.isArray(args.steps) || !object(result) || !Array.isArray(result.steps)) return ''
  const steps = result.steps
  for (const [i, step] of args.steps.entries()) {
    if (!object(step) || step.action !== 'click' || step.entity !== entity) continue
    const click = steps[i], observed = steps[i + 1]
    const failed: unknown = typeof result.failedStep === 'number' && result.failedStep <= i ? steps[result.failedStep - 1] : undefined
    if (object(failed) && failed.action === 'walk')
      return 'Opening approach stopped before the click. Check clearance from spawn. The action remains untested.'
    if (!object(click) || click.action !== 'click' || click.ok !== true || !object(click.aimedAt) || click.aimedAt.entity !== entity)
      return 'Opening click unverified. Check the interactive entity and its visible pointer surface.'
    const requests = [click, ...(object(observed) && observed.action === 'waitFor' ? [observed] : [])]
      .flatMap(row => Array.isArray(row.requests) ? row.requests.filter(object) : [])
      .filter(r => r.name === check.request)
    if (requests.some(r => r.refused !== undefined)) return 'Opening request refused. Check reach and eligibility before changing the artwork.'
    if (requests.length !== 1) return 'Opening request unconfirmed. Check the pointer binding and the expected server request.'
    if (!object(observed) || observed.action !== 'waitFor' || observed.ok !== true ||
      observed.path !== check.path || observed.changedFromBaseline !== true || observed.value !== check.equals)
      return 'Opening request observed. The planned state change remains unverified. Check the specific target and outcome.'
    return 'Opening click and request observed. ' + JSON.stringify(check.path) + ' changed to the planned value. Visible feedback still needs a visual check.'
  }
  return ''
}
