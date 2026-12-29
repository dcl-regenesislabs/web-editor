import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import type { ColorHex } from '~runtime/authoring'
import { mountHomeScreen } from './home'

export class HomeScreen {
  constructor(
    public src: string,
    public entity: Entity,
    /** What it draws with. Drawing is the id of pictures the assistant drew for this game; empty draws the ice cream ones, with the title in words. Text and Rim colour the button's word, Spark the bits that drift by, and Drift is up or down. */
    public art: {
      drawing: string
      text: ColorHex
      rim: ColorHex
      spark: ColorHex
      drift: string
    } = { drawing: '', text: '#FFFFFF', rim: '#7A123C', spark: '#FFE08A', drift: 'down' }
  ) {}

  start(): void {
    if (!isServer()) mountHomeScreen(this.src.replace(/\/?scripts\/?$/, ''), this.art)
  }
}
