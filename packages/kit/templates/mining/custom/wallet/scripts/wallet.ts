import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { registerWallet } from '../../../src/scripts/runtime/wallet'
import { mountWalletHud } from '../../../src/scripts/runtime/walletHud'

export class Wallet {
  constructor(
    public src: string,
    public entity: Entity,
    /** The scene's money, e.g. "Coins" or "Gems": what scripts and Sell Points give when they name no other. */
    public currency: string = 'Coins',
    /** What a player has on their first visit. */
    public startingAmount: number = 0,
    /** The wallet is saved with the player's data and is still there on their next visit. */
    public keepBetweenVisits: boolean = true,
    /** Every player goes back to the starting amount when a new round starts. */
    public resetEachRound: boolean = false,
    /** Shows the player's money on screen. */
    public showOnScreen: boolean = true,
    /** Beside the amount on screen; empty shows the currency's name. */
    public label: string = ''
  ) {}

  start(): void {
    const registered = registerWallet({
      currency: this.currency,
      startingAmount: this.startingAmount,
      keepBetweenVisits: this.keepBetweenVisits,
      resetEachRound: this.resetEachRound
    })
    if (!registered || isServer() || !this.showOnScreen) return
    mountWalletHud({ label: this.label })
  }
}
