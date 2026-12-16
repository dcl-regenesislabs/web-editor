import { Name, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { onStation, registerStation, takeFromStation } from '~runtime/carry'
import { reportProblem } from '~runtime/game'
import { declareInteractButtons } from '~runtime/interactPrompt'
import { parsePrices, priceOf } from '~runtime/pure/walletRules'
import { giveMoney } from '~runtime/wallet'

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
    /** Metres a player can be from it to sell. */
    public range: number = 2
  ) {}

  start(): void {
    const name = Name.getOrNull(this.entity)?.value.trim() ?? ''
    const list = parsePrices(this.prices)
    if (list.bad.length > 0) {
      reportProblem('Sell Point', `"${name}" cannot read ${list.bad.map((entry) => `"${entry}"`).join(', ')} in its prices. Write each as "Kind > price".`)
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
      putVerb: this.sellVerb,
      takeVerb: '',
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
        const kind = takeFromStation(name)
        const price = kind === null ? null : priceOf(list, kind)
        if (price !== null && price > 0) giveMoney(seller, price, currency)
      })
    })
  }
}
