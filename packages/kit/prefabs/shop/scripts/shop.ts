import { Name, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { reportProblem } from '~runtime/game'
import { declareInteractButtons } from '~runtime/interactPrompt'
import { parsePrices } from '~runtime/pure/walletRules'
import { registerShop } from '~runtime/shop'
import { mountShopHud } from '~runtime/shopHud'

// over the stand's awning (models/shop.glb tops out at 2.38 m), where the label is not hidden under it
const PROMPT_HEIGHT = 2.75

export class Shop {
  constructor(
    public src: string,
    public entity: Entity,
    /** What it sells and for how much, e.g. "Iron Pickaxe > 50, Torch > 5". */
    public items: string = 'Iron Pickaxe > 50, Torch > 5',
    /** The currency it charges in; empty charges in the Wallet's currency. */
    public currency: string = '',
    /** The window's title. */
    public title: string = 'Shop',
    /** The prompt word beside the stand. */
    public openVerb: string = 'Shop',
    /** Each item's button. */
    public buyVerb: string = 'Buy',
    /** Shown when the player cannot pay for it. */
    public notEnoughText: string = 'Not enough money',
    /** Shown when their bag and hands are full. */
    public fullText: string = 'Your hands are full',
    /** Metres a player can be from it to shop. */
    public range: number = 2
  ) {}

  start(): void {
    const name = Name.getOrNull(this.entity)?.value.trim() ?? ''
    if (name === '') {
      reportProblem('Shop', 'A Shop needs a Name — it is the id scripts use.')
      return
    }
    const list = parsePrices(this.items)
    if (list.bad.length > 0) {
      reportProblem('Shop', `"${name}" cannot read ${list.bad.map((entry) => `"${entry}"`).join(', ')} in its items. Write each as "Kind > price", the price a whole number of 1 or more.`)
    }
    if (list.prices.size === 0) {
      reportProblem('Shop', `"${name}" sells nothing: give it items, e.g. "Iron Pickaxe > 50".`)
      return
    }
    if (!registerShop({ entity: this.entity, name, items: list, currency: this.currency, range: this.range }) || isServer()) return
    declareInteractButtons()
    mountShopHud({
      entity: this.entity,
      name,
      title: this.title,
      openVerb: this.openVerb,
      buyVerb: this.buyVerb,
      range: this.range,
      promptHeight: PROMPT_HEIGHT,
      notEnoughText: this.notEnoughText,
      fullText: this.fullText
    })
  }
}
