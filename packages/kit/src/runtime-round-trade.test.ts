import { expect, it } from 'vitest'
import { balance, buyLevel, freshTrade, gather, held, sell } from '../runtime-modules/pure/roundTrade'
import { MAX_AMOUNT } from '../runtime-modules/pure/walletRules'

it('transfers only what fits, sells once, upgrades and starts a fresh round', () => {
  const start = freshTrade()
  const first = gather(start, 'wood', 7, 3, 4)!
  expect(first).toMatchObject({ remaining: 4, added: 3 })
  const second = gather(first.state, 'Wood', first.remaining, 3, 4)!
  expect(second).toMatchObject({ remaining: 3, added: 1 })
  expect(gather(second.state, 'wood', second.remaining, 1, 4)).toBeNull()
  expect(held(start, 'wood')).toBe(0)
  expect(held(first.state, 'wood')).toBe(3)
  expect(sell(second.state, 'wood', 'coins', 3, 5)).toBeNull()
  const sale = sell(second.state, 'wood', 'coins', 3)!
  expect(sale.earned).toBe(12)
  expect(sell(sale.state, 'wood', 'coins', 3)).toBeNull()
  expect(buyLevel(sale.state, 'coins', [13])).toBeNull()
  const upgraded = buyLevel(sale.state, 'coins', [5])!
  expect(upgraded.level).toBe(1)
  expect(balance(upgraded, 'coins')).toBe(7)
  expect(balance(sale.state, 'coins')).toBe(12)
  expect(buyLevel(upgraded, 'coins', [5])).toBeNull()
  expect(freshTrade()).toEqual({ bag: [], wallet: [], level: 0 })
})

it('refuses invalid settings, depleted stock and partial payment without losing items', () => {
  const state = gather(freshTrade(), 'glass', 2, 5, 5)!.state
  for (const n of [0, -1, NaN, Infinity, 0.5]) {
    expect(gather(state, 'glass', n, 1, 5)).toBeNull()
    expect(gather(state, 'glass', 3, 1, n)).toBeNull()
    expect(sell(state, 'glass', 'credits', n)).toBeNull()
  }
  expect(sell(state, 'glass', 'credits', MAX_AMOUNT)).toBeNull()
  expect(held(state, 'glass')).toBe(2)
})
