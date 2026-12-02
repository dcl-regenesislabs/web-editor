import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { announce, mountAnnouncer } from '~runtime/announce'
import { onZone } from '~runtime/zoneBus'
import type { ZoneName } from '~runtime/authoring'

export class Announcer {
  constructor(
    public src: string,
    public entity: Entity,
    /** How long a message stays up. */
    public holdSeconds: number = 4,
    /** Text size at 1920×1080. */
    public fontSize: number = 20,
    public zone: ZoneName = '',
    public message: string = 'Welcome!',
    public when: 'enter' | 'exit' = 'enter'
  ) {}

  start(): void {
    if (isServer()) { return }
    mountAnnouncer({ style: () => ({ holdSeconds: this.holdSeconds, fontSize: this.fontSize }) })
    if (this.zone !== '') onZone(this.zone, this.when, (event) => {
      if (event.local) announce(this.message)
    })
  }
}
