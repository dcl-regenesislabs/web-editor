import ReactEcs from '@dcl/sdk/react-ecs'
import { sceneUiTheme } from '~runtime/uiTheme'
import { UiButton, uiSizes } from '~runtime/uiComponents'
import { addHudItem } from '~runtime/hudLayout'

export function mountStartButton(read: () => { show: boolean; label: string; pending: boolean }, press: () => void): () => void {
  return addHudItem('top', () => {
    const button = read()
    if (!button.show) return null
    const theme = sceneUiTheme()
    return <UiButton theme={theme} label={button.label} disabled={button.pending} onClick={press}
      uiTransform={{ width: 220, height: uiSizes('window').button, elementId: 'game-flow-start' }} />
  }, { order: 1 })
}
