import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { isMobile } from '@dcl/sdk/platform'
import { mountCompactHud, type CompactHudState } from '~runtime/hudKit'
import { HUD_COLUMN_WIDTH, addHudItem } from '~runtime/hudLayout'
import { sceneUiTheme } from '~runtime/uiTheme'
import { UiButton, UiPanel, UiText, uiSizes } from '~runtime/uiComponents'

export interface HuntHudView {
  hud: CompactHudState
  picker: { name: string; thumb: string; index: number; count: number } | null
  blind: { title: string; seconds: number } | null
}

export interface HuntHudActions {
  previous(): void
  next(): void
}

function Picker(props: { view: NonNullable<HuntHudView['picker']>; actions: HuntHudActions }) {
  const theme = sceneUiTheme()
  const size = uiSizes('hud')
  const hint = isMobile() ? 'E / F or the arrows' : 'E / F to change'
  const thumb = size.button + 2 * size.pad
  return <UiPanel theme={theme} uiTransform={{ width: HUD_COLUMN_WIDTH, height: 4 * size.pad + thumb + size.text + size.small + 20, padding: size.pad, elementId: 'prop-hunt-picker' }}>
    <UiEntity uiTransform={{ width: '100%', height: thumb, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <UiButton theme={theme} label="<" secondary onClick={() => props.actions.previous()} uiTransform={{ width: size.button, height: size.button, elementId: 'prop-hunt-previous' }} />
      <UiEntity uiTransform={{ width: thumb, height: thumb, pointerFilter: 'none' }}
        uiBackground={props.view.thumb === '' ? { color: theme.surface } : { texture: { src: props.view.thumb }, textureMode: 'stretch' }} />
      <UiButton theme={theme} label=">" secondary onClick={() => props.actions.next()} uiTransform={{ width: size.button, height: size.button, elementId: 'prop-hunt-next' }} />
    </UiEntity>
    <UiText value={props.view.name} color={theme.text} size={size.text} align="middle-center" uiTransform={{ width: '100%', height: size.text + 10 }} />
    <UiText value={`${hint} · ${props.view.index + 1}/${props.view.count}`} color={theme.muted} size={size.small} align="middle-center" uiTransform={{ width: '100%', height: size.small + 10 }} />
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
  addHudItem('right', () => view.picker === null ? null : <Picker view={view.picker} actions={actions} />)
  addHudItem('modal', () => view.blind === null ? null : <Blind view={view.blind} />, { open: () => view.blind !== null, centred: true })
}
