import { describe, expect, it } from 'vitest'
import { levelLine, parseLooks, purchaseNotice, readPurchase, settlePurchase, shopCoin, shopColumnNeeds, shopLayout, shopLevelFont, shopPriceText, shopRows, type PurchaseSteps } from '../runtime-modules/pure/shopRules'
import { fasterMs, nextPrice, parseUpgrades, readAllLevels, readLevels, settleUpgrade, type UpgradeSteps } from '../runtime-modules/pure/upgradeRules'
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
    const needs = shopColumnNeeds(items.map((item) => ({ label: item.kind, price: item.price })), currency, 'Max', modal.body)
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

describe('upgrades a Shop sells', () => {
  it('reads "Name > price / price" entries, a price per level, and reports anything else', () => {
    const read = parseUpgrades('Better Pickaxe > 50 / 120 / 300, Lantern > 20\nbroken, Free > 0, Half > 1.5, Better pickaxe > 9')
    expect([...read.upgrades.values()]).toEqual([{ name: 'Better Pickaxe', prices: [50, 120, 300] }, { name: 'Lantern', prices: [20] }])
    expect(read.bad).toEqual(['broken', 'Free > 0', 'Half > 1.5', 'Better pickaxe > 9'])
    expect(parseUpgrades('').upgrades.size).toBe(0)
  })

  it('costs the next level, and nothing past the last', () => {
    const pickaxe = { name: 'Better Pickaxe', prices: [50, 120, 300] }
    expect([0, 1, 2, 3].map((at) => nextPrice(pickaxe, at))).toEqual([50, 120, 300, null])
  })

  function bench(options: { money?: number; level?: number; wallet?: boolean; storeFails?: boolean } = {}) {
    const log: string[] = []
    let money = options.money ?? 100
    let level = options.level ?? 0
    const steps: UpgradeSteps = {
      upgrade: (name) => (name.trim().toLowerCase() === 'better pickaxe' ? { name: 'Better Pickaxe', prices: [50, 120] } : null),
      level: () => level,
      hasWallet: () => options.wallet !== false,
      canAfford: (price) => money >= price,
      spend: (price) => {
        if (money < price) return false
        money -= price
        log.push(`spend ${price}`)
        return true
      },
      setLevel: (_name, next) => {
        if (options.storeFails === true) return false
        level = next
        log.push(`level ${next}`)
        return true
      },
      refund: (price) => {
        money += price
        log.push(`refund ${price}`)
      }
    }
    return { steps, log, money: () => money, level: () => level }
  }

  it('takes the next level\'s price and raises the level by one', () => {
    const b = bench({ money: 200, level: 1 })
    expect(settleUpgrade('better pickaxe', b.steps)).toEqual({ type: 'upgraded', name: 'Better Pickaxe', level: 2, price: 120 })
    expect(b.log).toEqual(['spend 120', 'level 2'])
    expect(b.money()).toBe(80)
  })

  it('takes nothing for an unknown upgrade, without a Wallet, at the last level or when the player is short', () => {
    for (const [name, options, reason] of [
      ['Lantern', {}, 'unknown'],
      ['Better Pickaxe', { wallet: false }, 'no-wallet'],
      ['Better Pickaxe', { level: 2 }, 'maxed'],
      ['Better Pickaxe', { money: 49 }, 'short']
    ] as const) {
      const b = bench(options)
      expect(settleUpgrade(name, b.steps)).toMatchObject({ type: 'refused', reason })
      expect(b.log).toEqual([])
    }
  })

  it('gives the money back when the level cannot be stored', () => {
    const b = bench({ storeFails: true })
    expect(settleUpgrade('Better Pickaxe', b.steps)).toMatchObject({ type: 'refused', reason: 'unknown' })
    expect(b.log).toEqual(['spend 50', 'refund 50'])
    expect(b.money()).toBe(100)
  })

  it('repairs levels from storage and the wire', () => {
    expect(readLevels({ 'Better Pickaxe': 2, Lantern: 0, Bad: -1, Huge: 99, Half: 1.7, Text: 'x' })).toEqual({ 'better pickaxe': 2, huge: 20, half: 1 })
    expect(readLevels(null)).toEqual({})
    expect(readAllLevels({ '0xABC': { lantern: 1 } }).get('0xabc')).toEqual({ lantern: 1 })
  })

  it('makes a gather faster for each level, never shorter than a fifth of a second', () => {
    expect(fasterMs(2500, 0, 25)).toBe(2500)
    expect(fasterMs(2500, 2, 25)).toBe(1667)
    expect(fasterMs(2500, 4, 25)).toBe(1250)
    expect(fasterMs(2500, 20, 1000)).toBe(200)
    expect(fasterMs(100, 3, 50)).toBe(100)
    expect(fasterMs(2500, 2, 0)).toBe(2500)
  })

  it('lists upgrades after the items, the player\'s level under the name and the next price', () => {
    const rows = shopRows([{ kind: 'Torch', price: 5 }], [{ name: 'Better Pickaxe', prices: [50, 120] }, { name: 'Lantern', prices: [20] }],
      () => 1, 'Level {level}/{max}')
    expect(rows).toEqual([
      { kind: 'Torch', label: 'Torch', level: '', price: 5, upgrade: false },
      { kind: 'Better Pickaxe', label: 'Better Pickaxe', level: 'Level 1/2', price: 120, upgrade: true },
      { kind: 'Lantern', label: 'Lantern', level: 'Level 1/1', price: null, upgrade: true }
    ])
    expect(levelLine('Nivel', 2, 3)).toBe('Nivel 2/3')
    expect(levelLine('{level} de {max}', 2, 3)).toBe('2 de 3')
  })

  // the level is what a player came to the row for: it never shares a line with a long name, and both show whole on
  // a phone beside the Torch's price
  it('fits an upgrade\'s name and level whole on a phone', () => {
    const modal = DCL_MODAL_SIZES.phone
    const inner = DCL_MODAL_WIDTHS.medium.phone - 2 * modal.pad
    const rows = shopRows([{ kind: 'Torch', price: 5 }], [{ name: 'Better Pickaxe', prices: [20, 40, 80] }], () => 3, 'Level {level}/{max}')
    const needs = shopColumnNeeds(rows, 'Coins', 'Max', modal.body)
    const layout = shopLayout(rows.length, 0, true, { button: modal.button, gap: 12, inner, buyWidth: 2 * modal.button, nameNeed: needs.name, priceNeed: needs.price })
    expect(sansTextWidth('Better Pickaxe', modal.body)).toBeLessThanOrEqual(layout.columns.name)
    expect(sansTextWidth('Level 3/3', shopLevelFont(modal.body))).toBeLessThanOrEqual(layout.columns.name)
  })
})

describe('purchaseNotice', () => {
  it('says nothing over the bag\'s own "+1" when the item went into the bag', () => {
    expect(purchaseNotice({ ok: true, to: 'bag' })).toBe('none')
  })

  it('names the item put in the hand and the level an upgrade reached', () => {
    expect(purchaseNotice({ ok: true, to: 'hand' })).toBe('item')
    expect(purchaseNotice({ ok: true, to: 'upgrade' })).toBe('level')
  })

  it('says why a purchase was refused, except to a player who walked away', () => {
    expect(purchaseNotice({ ok: false, reason: 'short' })).toBe('refusal')
    expect(purchaseNotice({ ok: false, reason: 'error' })).toBe('refusal')
    expect(purchaseNotice({ ok: false, reason: 'far' })).toBe('none')
  })
})
