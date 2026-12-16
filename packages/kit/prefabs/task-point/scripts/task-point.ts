import type { Entity } from '@dcl/sdk/ecs'
import { registerTask } from '~runtime/tasks'
import { zoneOf } from '~runtime/zoneBus'

export class TaskPoint {
  constructor(
    public src: string,
    public entity: Entity,
    public verb: string = 'Use',
    public range: number = 2,
    public requires: string = '',
    public cost: number = 1,
    public spend: boolean = false,
    public gives: string = '',
    public amount: number = 1,
    public once: boolean = true,
    public cooldown: number = 0.5,
    public shared: boolean = false,
    public success: string = '',
    /** Name of a Task Point that must be completed first, using the same shared setting. */
    public after: string = '',
    /** Only the first successful option with this group name remains available this round. */
    public choice: string = '',
    /** Count successful use as a win for this player or team until round reset. */
    public finish: boolean = false,
    /** On a finish, offer this action to restart just this player or team while keeping wins. */
    public replayVerb: string = '',
    /** Name of a replayable finish the player or team must win on an earlier run. */
    public afterWin: string = '',
    /** Exact name of the one-shot animation on the direct GLB child. */
    public successClip: string = '',
    /** Loop on the child model while this action is available. */
    public readyClip: string = '',
    /** Short clue after the resource count when the player needs more. */
    public needHint: string = ''
  ) {}

  start(): void {
    registerTask({ ...this, name: zoneOf(this.entity) })
  }
}
