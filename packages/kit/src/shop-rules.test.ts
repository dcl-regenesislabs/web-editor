import { describe, expect, it } from 'vitest'
import { parseLooks, readPurchase, settlePurchase, shopCoin, shopColumnNeeds, shopLayout, shopPriceText, type PurchaseSteps } from '../runtime-modules/pure/shopRules'
import { DCL_MODAL_SIZES, DCL_MODAL_WIDTHS, sansTextWidth } from '../runtime-modules/pure/dclModalLayout'

function counter(options: { money?: number; wallet?: boolean; bag?: boolean; hand?: boolean; deliverFails?: boolean } = {}) {
  const log: string[] = []
  let money = options.money ?? 100
  const catalog = new Map([['iron pickaxe', { kind: 'Iron Pickaxe', price: 50 }], ['torch', { kind: 'Torch', price: 5 }]])
  const steps: PurchaseSteps = {
    item: (kind) => catalog.get(kind.trim().toLowerCase()) ?? null,
    hasWallet: () => options.wallet !== false,
    canAfford: (price) => money >= price,
    room: () => (options.bag === true ? 'bag' : options.hand === false ? null : 'hand'),
    spend: (price) => {
      if (money < price) return false
      money -= price
      log.push(`spend ${price}`)
      return true
    },
    deliver: (kind, to) => {
      log.push(`deliver ${kind} to ${to}`)
      return options.deliverFails !== true
    },
    refund: (price) => {
      money += price
      log.push(`refund ${price}`)
    }
  }
  return { steps, log, money: () => money }
}

describe('a purchase at the Shop', () => {
  it('takes the whole price and hands the item over, by its catalog name', () => {
    const { steps, log, money } = counter()
    expect(settlePurchase('iron pickaxe', steps)).toEqual({ type: 'bought', kind: 'Iron Pickaxe', price: 50, to: 'hand' })
    expect(log).toEqual(['spend 50', 'deliver Iron Pickaxe to hand'])
    expect(money()).toBe(50)
  })

  it('puts it in the bag when the bag has room', () => {
    const { steps, log } = counter({ bag: true })
    expect(settlePurchase('Torch', steps)).toMatchObject({ type: 'bought', to: 'bag' })
    expect(log).toEqual(['spend 5', 'deliver Torch to bag'])
  })

  // every refusal is decided before any money moves
  it('takes nothing for what it does not sell, without a Wallet, when the player is short or has nowhere to put it', () => {
    const cases: Array<[Parameters<typeof counter>[0], string, string]> = [
      [{}, 'Gem', 'unknown'],
      [{ wallet: false }, 'Torch', 'no-wallet'],
      [{ money: 49 }, 'Iron Pickaxe', 'short'],
      [{ hand: false }, 'Torch', 'no-room']
    ]
    for (const [options, kind, reason] of cases) {
      const { steps, log, money } = counter(options)
      expect(settlePurchase(kind, steps)).toMatchObject({ type: 'refused', reason })
      expect(log).toEqual([])
      expect(money()).toBe(options?.money ?? 100)
    }
  })

  it('gives the money back when the item cannot be handed over after all', () => {
    const { steps, log, money } = counter({ deliverFails: true })
    expect(settlePurchase('Torch', steps)).toEqual({ type: 'refused', kind: 'Torch', reason: 'no-room' })
    expect(log).toEqual(['spend 5', 'deliver Torch to hand', 'refund 5'])
    expect(money()).toBe(100)
  })
})

describe('what a client asks the Shop', () => {
  it('is a shop and an item, both short words', () => {
    expect(readPurchase({ shop: ' Tools ', kind: 'Torch' })).toEqual({ shop: 'Tools', kind: 'Torch' })
    expect(readPurchase({ shop: 'Tools' })).toBeNull()
    expect(readPurchase({ shop: '', kind: 'Torch' })).toBeNull()
    expect(readPurchase({ shop: 'Tools', kind: 'x'.repeat(65) })).toBeNull()
    expect(readPurchase('Tools')).toBeNull()
  })
})

describe('the Shop window', () => {
  const DEFAULT_ITEMS = [{ kind: 'Iron Pickaxe', price: 50 }, { kind: 'Torch', price: 5 }]
  // buyWidth: a "Buy" button, the kit's narrowest (two button heights), or at most 36% of the row as the window caps it
  const sizesFor = (phone: boolean, items = DEFAULT_ITEMS, currency = 'Coins', buy: 'Buy' | 'widest' = 'widest') => {
    const modal = DCL_MODAL_SIZES[phone ? 'phone' : 'desktop']
    const inner = DCL_MODAL_WIDTHS.medium[phone ? 'phone' : 'desktop'] - 2 * modal.pad
    const needs = shopColumnNeeds(items, currency, modal.body)
    const buyWidth = buy === 'Buy' ? 2 * modal.button : Math.round(inner * 0.36)
    return { modal, inner, sizes: { button: modal.button, gap: phone ? 12 : 10, inner, buyWidth, nameNeed: needs.name, priceNeed: needs.price } }
  }

  it('shows 3 items a page on a phone and 5 on desktop, with arrows past that', () => {
    expect(shopLayout(2, 0, true, sizesFor(true).sizes)).toMatchObject({ pages: 1, shown: 2, pager: 0 })
    const phone = shopLayout(7, 9, true, sizesFor(true).sizes)
    expect(phone).toMatchObject({ perPage: 3, pages: 3, page: 2, first: 6, shown: 1 })
    expect(phone.pager).toBeGreaterThan(0)
    expect(shopLayout(7, 0, false, sizesFor(false).sizes)).toMatchObject({ perPage: 5, pages: 2, shown: 5 })
  })

  // a full page, its title and its close button stay inside the tallest a modal gets, on both
  it('fits a full page inside the modal, and its columns inside the width', () => {
    for (const phone of [true, false]) {
      const { modal, inner, sizes } = sizesFor(phone)
      const layout = shopLayout(20, 0, phone, sizes)
      expect(2 * modal.pad + 60 + modal.section + layout.content).toBeLessThanOrEqual(modal.maxHeight)
      expect(layout.columns.name + layout.columns.price + layout.columns.buy + sizes.gap).toBeLessThanOrEqual(inner)
      expect(layout.columns.name + layout.columns.price + layout.columns.buy + sizes.gap).toBe(inner)
    }
  })

  // the price is what a player decides on: its number and currency word always show whole. "Iron Pickaxe" shows
  // whole beside them too, except on a phone beside a wide word (Monedas, Doubloons), where the name is cut instead
  it('gives the price column the room its words need', () => {
    for (const phone of [true, false]) {
      for (const [price, currency] of [[1500, 'Coins'], [50, 'Credits'], [50, 'Monedas'], [5, 'Doubloons']] as const) {
        const items = [{ kind: 'Iron Pickaxe', price }, { kind: 'Torch', price: 5 }]
        const { modal, sizes } = sizesFor(phone, items, currency, 'Buy')
        const layout = shopLayout(items.length, 0, phone, sizes)
        const coin = shopCoin(modal.body)
        expect(sansTextWidth(shopPriceText(price, currency), modal.body)).toBeLessThanOrEqual(layout.columns.price - coin.size - coin.space)
        if (!phone || currency === 'Coins' || currency === 'Credits') expect(sansTextWidth('Iron Pickaxe', modal.body)).toBeLessThanOrEqual(layout.columns.name)
      }
    }
  })
})

describe('what a Shop\'s items look like in a hand', () => {
  it('reads "Kind > model" entries and reports anything else', () => {
    expect(parseLooks('Torch > models/torch.glb; Gem>assets/gem.GLTF\nIron Pickaxe > models/pickaxe.glb, , Rope, Lamp > lamp.png, > x.glb')).toEqual({
      looks: [{ kind: 'Torch', model: 'models/torch.glb' }, { kind: 'Gem', model: 'assets/gem.GLTF' }, { kind: 'Iron Pickaxe', model: 'models/pickaxe.glb' }],
      bad: ['Rope', 'Lamp > lamp.png', '> x.glb']
    })
  })
})
