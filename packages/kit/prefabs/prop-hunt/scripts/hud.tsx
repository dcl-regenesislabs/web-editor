import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { isMobile } from '@dcl/sdk/platform'
import { mountCompactHud, type CompactHudState } from '~runtime/hudKit'
import { addHudItem } from '~runtime/hudLayout'
import { sceneUiTheme } from '~runtime/uiTheme'
import { UiButton, UiPanel, UiText, uiSizes } from '~runtime/uiComponents'

export interface HuntHudView {
  hud: CompactHudState
  picker: { name: string; index: number; count: number } | null
  blind: { title: string; seconds: number } | null
}

export interface HuntHudActions {
  previous(): void
  next(): void
}

function Picker(props: { view: NonNullable<HuntHudView['picker']>; actions: HuntHudActions }) {
  const theme = sceneUiTheme()
  const size = uiSizes('hud')
  const hint = isMobile() ? 'Tap the arrows to change' : 'F / E to change'
  return <UiPanel theme={theme} uiTransform={{ width: 440, height: 2 * size.pad + size.button + size.small + 10, padding: size.pad, elementId: 'prop-hunt-picker' }}>
    <UiEntity uiTransform={{ width: '100%', height: size.button, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
      <UiButton theme={theme} label="<" secondary onClick={() => props.actions.previous()} uiTransform={{ width: size.button, height: size.button, elementId: 'prop-hunt-previous' }} />
      <UiText value={props.view.name} color={theme.text} size={size.text} align="middle-center" uiTransform={{ flexGrow: 1, width: 'auto', height: size.button }} />
      <UiButton theme={theme} label=">" secondary onClick={() => props.actions.next()} uiTransform={{ width: size.button, height: size.button, elementId: 'prop-hunt-next' }} />
    </UiEntity>
    <UiText value={`${hint} · ${props.view.index + 1}/${props.view.count}`} color={theme.muted} size={size.small} align="middle-center" uiTransform={{ height: size.small + 10 }} />
  </UiPanel>
}

function Blind(props: { view: NonNullable<HuntHudView['blind']> }) {
  const theme = sceneUiTheme()
  const size = uiSizes('window')
  return <UiEntity uiTransform={{ width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
    uiBackground={{ color: { r: 0, g: 0, b: 0, a: 0.94 } }}>
    <UiText value={props.view.title} color={theme.text} size={size.title} align="middle-center" uiTransform={{ width: 900, height: size.title * 2 }} />
    <UiText value={String(props.view.seconds)} color={theme.accentText} size={size.title * 2} align="middle-center" mono uiTransform={{ width: 400, height: size.title * 3 }} />
  </UiEntity>
}

export function mountHuntHud(read: () => HuntHudView, actions: HuntHudActions): void {
  let view = read()
  mountCompactHud(() => {
    view = read()
    return view.hud
  })
  addHudItem('bottom', () => view.picker === null ? null : <Picker view={view.picker} actions={actions} />)
  addHudItem('modal', () => view.blind === null ? null : <Blind view={view.blind} />, { open: () => view.blind !== null, centred: true })
}
