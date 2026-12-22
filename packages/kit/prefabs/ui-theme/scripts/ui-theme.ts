import type { Entity } from '@dcl/sdk/ecs'
import type { ColorHex } from '~runtime/authoring'
import { setUiTheme } from '~runtime/uiTheme'

export class UiTheme {
  constructor(
    public src: string,
    public entity: Entity,
    /** The accent of the Custom style. */
    public accentColor: ColorHex = '#FF2D55',
    /** Dark or light surfaces for the Custom style. */
    public appearance: 'Dark' | 'Light' = 'Dark',
    /** A whole look for every HUD, window and button: Custom uses Accent Color and Appearance; Racing, Fantasy, Arcade, Cozy and Sci-Fi bring their own colours, corners and pace. */
    public style: 'Custom' | 'Decentraland' | 'Racing' | 'Fantasy' | 'Arcade' | 'Cozy' | 'Sci-Fi' = 'Custom'
  ) {}

  start(): void {
    setUiTheme(this.entity, this.accentColor, this.appearance, this.style)
  }
}
