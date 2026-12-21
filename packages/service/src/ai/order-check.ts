import { object } from '../../../contract/src/assistant.ts'

type Ticket = number | string
type Snapshot = { round: unknown; ids: Ticket[]; served: number; score: number }
const ticket = (id: unknown): id is Ticket => typeof id === 'string' && id.length > 0 || typeof id === 'number' && Number.isFinite(id)

export const ORDER_CHECK = 'a scored kitchen delivery' as const
export const ORDER_INSTRUCTIONS = 'In desktop Play start the shift, dismiss help and wait for kitchen.orders.0. ' +
  'Return that baseline first. Then play the easiest live ticket through serving with real steps. ' +
  'Wait for kitchen.served to change. Use path "kitchen" on both calls. Check that the served id left orders and score rose. ' +
  'Stop without waiting for the shift or resetting a shared round.'

/** Keep ticket ids only in memory for comparison within one uninterrupted play. */
export function orderCheck(startedAt = Date.now()) {
  let before: Snapshot | undefined
  let verified = false
  let baselines = 0
  let attempts = 0
  let firstMs: number | undefined
  let failures = 0
  let acted = false
  let revised = false
  let retried = false

  function stop() {
    before = undefined
    acted = false
  }

  return {
    stop,
    changed() {
      if (baselines) revised = true
      verified = false
      stop()
    },
    observe(args: Record<string, unknown>, result: unknown) {
      const steps = args.action === 'steps' && Array.isArray(args.steps) ? args.steps : [args]
      if (steps.some(step => object(step) && step.action === 'start')) stop()
      if (!object(result) || result.playing !== true || result.platform !== 'desktop') {
        if (!object(result) || result.ok === false) failures++
        stop()
        return
      }
      if (result.ok === false) {
        failures++
        return
      }
      if (before && !acted && steps.some(step => object(step) && (step.action === 'input' || step.action === 'click'))) {
        acted = true
        attempts++
        if (revised) retried = true
      }
      const game = result.game
      if (!object(game)) return
      const kitchen = object(game.read) && game.read.path === 'kitchen' ? game.read.value : object(game.state) ? game.state.kitchen : undefined
      if (!object(kitchen)) return
      const { orders, served, score, lastServedId } = kitchen
      if (!Array.isArray(orders) || typeof served !== 'number' || typeof score !== 'number') return
      const ids = orders.map(order => object(order) ? order.id : undefined)
      if (!ids.every(ticket)) return
      const round = object(game.round) ? game.round.id : undefined
      if (before && round === before.round && acted && ticket(lastServedId) &&
        before.ids.includes(lastServedId) && !ids.includes(lastServedId) && served === before.served + 1 && score > before.score) {
        verified = true
        firstMs ??= Date.now() - startedAt
      }
      if (!before || round !== before.round || served !== before.served) {
        acted = false
        if (ids.length) baselines++
      }
      before = ids.length ? { round, ids, served, score } : undefined
    },
    verified: () => verified,
    retried: () => retried,
    metrics(): Record<string, number> {
      return {
        'kitchen.required': 1, 'kitchen.baselines': baselines, 'kitchen.attempts': attempts,
        'kitchen.failedCalls': failures, 'kitchen.retried': Number(retried),
        'kitchen.revised': Number(revised), 'kitchen.verified': Number(verified),
        ...(firstMs === undefined ? {} : { 'kitchen.firstServedMs': firstMs })
      }
    }
  }
}
