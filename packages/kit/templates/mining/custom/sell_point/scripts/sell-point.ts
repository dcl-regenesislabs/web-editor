import { Name, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { giveItem, onStation, putOnStation, registerStation, takeFromStation } from '../../../src/scripts/runtime/carry'
import { reportProblem } from '../../../src/scripts/runtime/game'
import { declareInteractButtons } from '../../../src/scripts/runtime/interactPrompt'
import { parsePrices, priceOf } from '../../../src/scripts/runtime/pure/walletRules'
import { giveMoney } from '../../../src/scripts/runtime/wallet'
import { settleSale } from './pure/sale'

// over the stall's awning (models/stall.glb tops out at 2.38 m), where the label is not hidden under it
const PROMPT_HEIGHT = 2.75

export class SellPoint {
  constructor(
    public src: string,
    public entity: Entity,
    /** What it buys and for how much, e.g. "Gold Ore > 10, Wood > 2". Anything else is refused. */
    public prices: string = 'Gold Ore > 10',
    /** The currency it pays in; empty pays in the Wallet's currency. */
    public currency: string = '',
    /** The prompt word, followed by what the player holds. */
    public sellVerb: string = 'Sell',
    /** The prompt word to take back an item it could not pay for. */
    public takeVerb: string = 'Take',
    /** Metres a player can be from it to sell. */
    public range: number = 2
  ) {}

  start(): void {
    const name = Name.getOrNull(this.entity)?.value.trim() ?? ''
    if (name === '') {
      reportProblem('Sell Point', 'A Sell Point needs a Name — it is the id scripts use.')
      return
    }
    const list = parsePrices(this.prices)
    if (list.bad.length > 0) {
      reportProblem('Sell Point', `"${name}" cannot read ${list.bad.map((entry) => `"${entry}"`).join(', ')} in its prices. Write each as "Kind > price", the price a whole number of 1 or more.`)
    }
    if (list.prices.size === 0) {
      reportProblem('Sell Point', `"${name}" buys nothing: give it prices, e.g. "Gold Ore > 10".`)
      return
    }
    registerStation({
      entity: this.entity,
      mode: 'counter',
      accepts: [...list.prices.values()].map((entry) => entry.kind).join(', '),
      turns: '',
      combines: '',
      seconds: 1,
      range: this.range,
      itemHeight: 1.05,
      promptHeight: PROMPT_HEIGHT,
      label: 'Sell Point',
      putVerb: this.sellVerb,
      takeVerb: this.takeVerb,
      workVerb: ''
    })
    if (!isServer()) {
      declareInteractButtons()
      return
    }
    const currency = this.currency.trim() === '' ? undefined : this.currency
    onStation(name, (event) => {
      if (event.type !== 'put' || event.player === undefined) return
      const seller = event.player
      // after carry finishes telling everyone about the put, so the sale reads as one step after it
      void Promise.resolve().then(() => {
        const sale = settleSale({
          take: () => takeFromStation(name),
          priceOf: (kind) => priceOf(list, kind),
          pay: (price) => giveMoney(seller, price, currency),
          giveBack: (kind) => giveItem(seller, kind),
          putBack: (kind) => putOnStation(name, kind)
        })
        if (sale.type === 'returned' && sale.reason === 'unpaid') {
          reportProblem('Sell Point', `"${name}" could not pay for ${sale.kind}, so the player got it back: place a Wallet in the scene.`)
        }
      })
    })
  }
}
