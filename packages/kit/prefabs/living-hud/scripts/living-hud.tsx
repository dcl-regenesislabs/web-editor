import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import type { ColorHex } from '~runtime/authoring'
import { mountLivingHud } from './hud'

export class LivingHud {
  constructor(
    public src: string,
    public entity: Entity,
    /** What it draws with. Drawing is the id of pictures the assistant drew for this game; empty draws the candy ones. The colours, Level (what fills the vessel) and Face (where words go on the results) come with the drawing. */
    public art: {
      drawing: string
      text: ColorHex
      accent: ColorHex
      light: ColorHex
      rim: ColorHex
      liquid: ColorHex
      level: string
      face: string
    } = { drawing: '', text: '#33102B', accent: '#FA228D', light: '#FFF8EA', rim: '#32071C', liquid: '#D86493', level: '363 929 334 703 147 856 84 919 53 953 47 947 91 913 166 825 422 731', face: '222 227 771 798' }
  ) {}

  start(): void {
    if (!isServer()) mountLivingHud(this.src.replace(/\/?scripts\/?$/, ''), this.art)
  }
}
