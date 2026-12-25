import { Type, type TSchema } from 'typebox'
import { object } from '../../../contract/src/assistant.ts'
import { changesProject } from './game-review.ts'

const INTENTS = ['game', 'scene', 'asset', 'edit', 'plan'] as const
export type Intent = typeof INTENTS[number]

const intentSchema = Type.Optional(Type.Union(INTENTS.map(kind => Type.Literal(kind)), {
  description: 'Set once on the first tool call for this creator message.'
}))

export function withIntent(parameters: TSchema): TSchema {
  if (!Type.IsObject(parameters)) throw Error('Expected object tool arguments.')
  return { ...parameters, properties: { intent: intentSchema, ...parameters.properties } }
}

export function turnIntent() {
  let chosen: Intent | undefined
  let accepted = false
  const needsPlan = () => chosen === 'game' && !accepted
  return {
    needsPlan,
    planningOnly: () => chosen === 'plan',
    accept() { accepted = true },
    // Capture the decision before draft validation so a rejected plan cannot change the request on retry.
    prepare(tool: string, input: unknown) {
      if (!object(input)) return input
      const { intent, ...args } = input
      if (intent !== undefined) {
        const next = INTENTS.find(kind => kind === intent)
        if (!next) throw Error('Choose an intent from ' + INTENTS.join(', ') + '.')
        if (chosen && chosen !== next) throw Error('Keep intent set to ' + chosen + ' for this request.')
        chosen = next
      }
      if (tool === 'plan_game') {
        chosen ??= args.revise ? 'edit' : 'game'
        if (needsPlan() && args.revise) throw Error('Start a new game with a full plan, without revise.')
      }
      return args
    },
    admit(tool: string, args: unknown) {
      if (!object(args)) return
      if (tool === 'plan_game' && chosen === 'plan' && (args.avatarMotions || (!args.revise && (args.models || args.modules || args.sounds)))) {
        throw Error('Planning is read-only. Omit models, modules, sounds and avatarMotions.')
      }
      if (!changesProject(tool, args)) return
      if (chosen === 'plan') throw Error('Planning is read-only. Present the design and stop.')
      if (!chosen || needsPlan()) {
        throw Error('Record an accepted plan_game before changing the project for a new game. Include ready jobs in the plan.' +
          (chosen ? '' : ' For scenery, a standalone asset or an edit, set intent to scene, asset or edit on this call.'))
      }
    }
  }
}
