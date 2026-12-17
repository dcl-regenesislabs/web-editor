import { Name, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { mountDailyRewardHud, registerDailyReward } from '../../../src/scripts/runtime/dailyReward'
import { reportProblem } from '../../../src/scripts/runtime/game'
import { declareInteractButtons } from '../../../src/scripts/runtime/interactPrompt'
import { parseRewards } from '../../../src/scripts/runtime/pure/dailyRules'

// over the chest's lid (models/chest.glb tops out at 0.98 m)
const LABEL_HEIGHT = 1.35

export class DailyReward {
  constructor(
    public src: string,
    public entity: Entity,
    /** What each day in a row pays, e.g. "50 / 75 / 100 / 150 / 200". The last repeats; missing a day starts over. */
    public rewards: string = '50 / 75 / 100 / 150 / 200',
    /** The currency it pays in; empty pays in the Wallet's currency. */
    public currency: string = '',
    /** Hours between claims; one minute (0.0167) at least, to try a streak in a playtest. */
    public hours: number = 24,
    /** The prompt word. {amount}, {currency} and {day} are replaced. */
    public claimVerb: string = 'Claim',
    /** The line over the chest while a reward waits. {amount}, {currency} and {day} are replaced. */
    public readyText: string = 'Day {day}: {amount} {currency}',
    /** The line over the chest until the next one. {time} is replaced. */
    public waitText: string = 'Next reward in {time}',
    /** Shown when a player claims. {amount}, {currency} and {day} are replaced. */
    public claimedText: string = '+{amount} {currency} · Day {day}',
    /** Shown when the claim fails: no answer from the server, or no Wallet in the scene. */
    public notNowText: string = 'You cannot claim that right now',
    /** Metres a player can be from it to claim. */
    public range: number = 2
  ) {}

  start(): void {
    const name = Name.getOrNull(this.entity)?.value.trim() ?? ''
    if (name === '') {
      reportProblem('Daily Reward', 'A Daily Reward needs a Name — it is the id scripts use.')
      return
    }
    const list = parseRewards(this.rewards)
    if (list.bad.length > 0) {
      reportProblem('Daily Reward', `"${name}" cannot read ${list.bad.map((entry) => `"${entry}"`).join(', ')} in its rewards. Write whole numbers of 1 or more, one a day, e.g. "50 / 75 / 100".`)
    }
    if (list.rewards.length === 0) {
      reportProblem('Daily Reward', `"${name}" pays nothing: give it rewards, e.g. "50 / 75 / 100".`)
      return
    }
    const hours = this.hours > 0 ? this.hours : 24
    const spec = { entity: this.entity, name, rewards: list.rewards, hours, currency: this.currency, range: this.range }
    if (!registerDailyReward(spec) || isServer()) return
    declareInteractButtons()
    mountDailyRewardHud(spec, {
      claimVerb: this.claimVerb,
      readyText: this.readyText,
      waitText: this.waitText,
      claimedText: this.claimedText,
      notNowText: this.notNowText,
      labelHeight: LABEL_HEIGHT
    })
  }
}
