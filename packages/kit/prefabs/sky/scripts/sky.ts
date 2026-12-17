import type { Entity } from '@dcl/sdk/ecs'
import { applySky } from '~runtime/sky'

export class Sky {
  constructor(
    public src: string,
    public entity: Entity,
    /** The mood: day, morning, golden, dusk, night, snow, desert, spooky or alien */ public mood: string = 'golden',
    /** Hour of the day, 0 to 24, to move the sun; -1 keeps the mood's hour */ public hour: number = -1,
    /** Colour of the light in the shadows, as #rrggbb; empty keeps the mood's */ public ambient: string = '',
    /** How bright the shadows are, 0.2 to 2; -1 keeps the mood's */ public brightness: number = -1,
    /** Compass bearing the sunlight comes from, 0 to 360 (0 = from +z); -1 lets the hour place the sun */ public sunFrom: number = -1
  ) {}

  start(): void {
    applySky(this)
  }
}
