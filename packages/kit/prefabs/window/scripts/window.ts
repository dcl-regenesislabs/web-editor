import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import type { ZoneName } from '~runtime/authoring'
import { registerScreenWindow } from '~runtime/screenWindow'

export class Window {
  constructor(
    public src: string,
    public entity: Entity,
    public title: string = 'Welcome',
    /** What the window says. Type \n to start a new line. */
    public text: string = 'Explore the scene and have fun.',
    /** An image in the scene shown above the text in a 16:9 box (another shape is stretched), e.g. assets/images/map.png; empty shows none. */
    public image: string = '',
    public size: 'small' | 'medium' | 'large' = 'medium',
    /** When it opens by itself; "from a script" waits for openWindow with this entity's Name. */
    public opens: 'when the scene starts' | 'when a player enters a zone' | 'from a script' = 'when the scene starts',
    /** The Trigger Zone that opens it, when it opens on entering a zone. */
    public zone: ZoneName = '',
    /** Closes when the player walks out of that zone. */
    public closeOnLeave: boolean = true,
    /** An X in the corner, and a tap outside the window, close it. */
    public showClose: boolean = true,
    /** Up to three; the last one is the main button. Each closes the window, opens the Window with that Name, or stays open, and always tells scripts. */
    public buttons: { label: string; does: 'close' | 'open window' | 'stay open'; window: string }[] = [{ label: 'OK', does: 'close', window: '' }]
  ) {}

  start(): void {
    if (isServer()) return
    registerScreenWindow({
      entity: this.entity,
      title: this.title,
      text: this.text,
      image: this.image,
      size: this.size,
      buttons: this.buttons,
      showClose: this.showClose,
      opens: this.opens,
      zone: this.zone,
      closeOnLeave: this.closeOnLeave
    })
  }
}
