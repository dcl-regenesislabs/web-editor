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
    public success: string = ''
  ) {}

  start(): void {
    registerTask({ ...this, name: zoneOf(this.entity) })
  }
}
