import type { Entity } from '@dcl/sdk/ecs'
import type { ColorHex } from '~runtime/authoring'
import { setUiTheme } from '~runtime/uiTheme'
import { normalRecipe } from '~runtime/pure/uiTheme'

export class UiTheme {
  constructor(
    public src: string,
    public entity: Entity,
    /** The accent of the Custom style. */
    public accentColor: ColorHex = '#FF2D55',
    /** Dark or light surfaces for the Custom style. */
    public appearance: 'Dark' | 'Light' = 'Dark',
    /** A whole look for every HUD, window and button: Custom uses Accent Color and Appearance; Racing, Fantasy, Arcade, Cozy and Sci-Fi bring their own colours, corners and pace; Own uses Own Style. */
    public style: 'Custom' | 'Decentraland' | 'Racing' | 'Fantasy' | 'Arcade' | 'Cozy' | 'Sci-Fi' | 'Own' = 'Custom',
    /** The Own style: one of the styles' shapes in your colours and Google Fonts families. The editor draws its pictures when you save. Drawing is the id of a style the assistant drew; clear it to go back to the shape. Window is the shape of that drawing's windows, and Hud says it has pictures for bars, clocks and medals too. */
    public ownStyle: {
      shape: 'Decentraland' | 'Racing' | 'Fantasy' | 'Arcade' | 'Cozy' | 'Sci-Fi'
      panel: ColorHex
      button: ColorHex
      rim: ColorHex
      text: ColorHex
      titleFont: string
      bodyFont: string
      heading: 'As the shape' | 'Ribbon' | 'Rule' | 'Stripe' | 'Band' | 'None'
      drawing: string
      window: 'Frame' | 'Scroll' | 'Sign' | 'Shield'
      hud: boolean
      shapes: boolean
    } = { shape: 'Cozy', panel: '#FFFBEF', button: '#5FA84E', rim: '#E0B465', text: '#6B3F17', titleFont: 'Fredoka', bodyFont: 'Fredoka', heading: 'As the shape', drawing: '', window: 'Frame', hud: false, shapes: false }
  ) {}

  start(): void {
    setUiTheme(this.entity, this.accentColor, this.appearance, this.style, this.style === 'Own' ? normalRecipe(this.ownStyle) : undefined)
  }
}
