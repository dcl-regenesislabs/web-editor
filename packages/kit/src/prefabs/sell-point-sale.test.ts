import { describe, expect, it } from 'vitest'
import { settleSale, type SaleSteps } from '../../prefabs/sell-point/scripts/pure/sale'

function counter(options: { on?: string | null; price?: number | null; paid?: number; handTakes?: boolean } = {}) {
  const log: string[] = []
  let on = options.on === undefined ? 'Gold Ore' : options.on
  const steps: SaleSteps = {
    take: () => {
      const kind = on
      on = null
      log.push(`take ${kind}`)
      return kind
    },
    priceOf: () => (options.price === undefined ? 10 : options.price),
    pay: (price) => {
      log.push(`pay ${price}`)
      return options.paid === undefined ? price : options.paid
    },
    giveBack: (kind) => {
      log.push(`hand ${kind}`)
      return options.handTakes !== false
    },
    putBack: (kind) => {
      on = kind
      log.push(`counter ${kind}`)
      return true
    }
  }
  return { steps, log, onCounter: () => on }
}

describe('a sale at the Sell Point', () => {
  it('takes the item off the counter and pays its price', () => {
    const { steps, log, onCounter } = counter()
    expect(settleSale(steps)).toEqual({ type: 'paid', kind: 'Gold Ore', price: 10 })
    expect(log).toEqual(['take Gold Ore', 'pay 10'])
    expect(onCounter()).toBeNull()
  })

  // no Wallet placed, or a balance at its ceiling: giveMoney answers 0, and the player keeps what they mined
  it('gives the item back to the hand when nothing was paid', () => {
    const { steps, log, onCounter } = counter({ paid: 0 })
    expect(settleSale(steps)).toEqual({ type: 'returned', kind: 'Gold Ore', reason: 'unpaid' })
    expect(log).toEqual(['take Gold Ore', 'pay 10', 'hand Gold Ore'])
    expect(onCounter()).toBeNull()
  })

  it('leaves it on the counter when the hand cannot take it back', () => {
    const { steps, log, onCounter } = counter({ paid: 0, handTakes: false })
    expect(settleSale(steps).type).toBe('returned')
    expect(log).toEqual(['take Gold Ore', 'pay 10', 'hand Gold Ore', 'counter Gold Ore'])
    expect(onCounter()).toBe('Gold Ore')
  })

  it('never takes an item it has no price for, and does nothing on an empty counter', () => {
    const unpriced = counter({ price: null })
    expect(settleSale(unpriced.steps)).toEqual({ type: 'returned', kind: 'Gold Ore', reason: 'unpriced' })
    expect(unpriced.log).not.toContain('pay 10')
    const empty = counter({ on: null })
    expect(settleSale(empty.steps)).toEqual({ type: 'nothing' })
    expect(empty.log).toEqual(['take null'])
  })
})
