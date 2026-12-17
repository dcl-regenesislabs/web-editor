import { Name, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { setKindLook } from '../../../src/scripts/runtime/carry'
import { reportProblem } from '../../../src/scripts/runtime/game'
import { declareInteractButtons } from '../../../src/scripts/runtime/interactPrompt'
import { parseLooks } from '../../../src/scripts/runtime/pure/shopRules'
import { parseUpgrades } from '../../../src/scripts/runtime/pure/upgradeRules'
import { parsePrices } from '../../../src/scripts/runtime/pure/walletRules'
import { registerShop } from '../../../src/scripts/runtime/shop'
import { mountShopHud } from '../../../src/scripts/runtime/shopHud'
import { ensureUpgrades } from '../../../src/scripts/runtime/upgrades'

// over the stand's awning (models/shop.glb tops out at 2.38 m), where the label is not hidden under it
const PROMPT_HEIGHT = 2.75

// a project path is kept; anything else is a file in this prefab's folder (src is its scripts/ directory)
function fileIn(src: string, path: string): string {
  const trimmed = path.trim()
  if (trimmed.startsWith('assets/')) return trimmed
  return `${src.replace(/\/scripts\/?$/, '')}/${trimmed}`
}

export class Shop {
  constructor(
    public src: string,
    public entity: Entity,
    /** What it sells and for how much, e.g. "Iron Pickaxe > 50, Torch > 5". */
    public items: string = 'Iron Pickaxe > 50, Torch > 5',
    /** What each item looks like in a hand, e.g. "Torch > models/torch.glb". An item not listed shows as a box, unless a Pickup Item of that kind gives it a look. */
    public models: string = 'Torch > models/torch.glb, Iron Pickaxe > models/pickaxe.glb',
    /** Upgrades it sells, each with a price per level, e.g. "Better Pickaxe > 50 / 120 / 300" (three levels). A player keeps their level; a Resource Node with that upgrade in fasterWith gathers faster for them. Empty for none. */
    public upgrades: string = '',
    /** The currency it charges in; empty charges in the Wallet's currency. */
    public currency: string = '',
    /** The window's title. */
    public title: string = 'Shop',
    /** The prompt word beside the stand. */
    public openVerb: string = 'Shop',
    /** Each item's button. */
    public buyVerb: string = 'Buy',
    /** Each upgrade's button. */
    public upgradeVerb: string = 'Upgrade',
    /** Shown when the player cannot pay for it. */
    public notEnoughText: string = 'Not enough money',
    /** Shown when their bag and hands are full. */
    public fullText: string = 'Your hands are full',
    /** Shown when the purchase fails for any other reason: no answer from the server, or no Wallet in the scene. */
    public cannotBuyText: string = 'You cannot buy that right now',
    /** An upgrade's price once a player has its last level. */
    public maxText: string = 'Max',
    /** An upgrade's level under its name: "{level}" and "{max}" mark where the numbers go. */
    public levelText: string = 'Level {level}/{max}',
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
    const upgrades = parseUpgrades(this.upgrades)
    if (upgrades.bad.length > 0) {
      reportProblem('Shop', `"${name}" cannot read ${upgrades.bad.map((entry) => `"${entry}"`).join(', ')} in its upgrades. Write each as "Name > price / price / price", one whole price of 1 or more per level, and each name once.`)
    }
    if (list.prices.size === 0 && upgrades.upgrades.size === 0) {
      reportProblem('Shop', `"${name}" sells nothing: give it items, e.g. "Iron Pickaxe > 50", or upgrades, e.g. "Better Pickaxe > 50 / 120".`)
      return
    }
    // levels load as players join, so the window shows each player's own from the start
    if (upgrades.upgrades.size > 0) ensureUpgrades()
    if (!registerShop({ entity: this.entity, name, items: list, upgrades: upgrades.upgrades, currency: this.currency, range: this.range }) || isServer()) return
    const looks = parseLooks(this.models)
    if (looks.bad.length > 0) {
      reportProblem('Shop', `"${name}" cannot read ${looks.bad.map((entry) => `"${entry}"`).join(', ')} in its models. Write each as "Kind > models/file.glb".`)
    }
    for (const look of looks.looks) setKindLook(look.kind, fileIn(this.src, look.model))
    declareInteractButtons()
    mountShopHud({
      entity: this.entity,
      name,
      title: this.title,
      openVerb: this.openVerb,
      buyVerb: this.buyVerb,
      upgradeVerb: this.upgradeVerb,
      range: this.range,
      promptHeight: PROMPT_HEIGHT,
      notEnoughText: this.notEnoughText,
      fullText: this.fullText,
      cannotBuyText: this.cannotBuyText,
      maxText: this.maxText,
      levelText: this.levelText
    })
  }
}
