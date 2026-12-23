import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { isMobile } from '@dcl/sdk/platform'
import { HudPanel, hudPanelBox, mountCompactHud, type CompactHudState } from '~runtime/hudKit'
import { HUD_COLUMN_WIDTH, addHudItem } from '~runtime/hudLayout'
import { sceneUiShape, sceneUiTheme } from '~runtime/uiTheme'
import { ThemedEntity, UiText, uiSizes } from '~runtime/uiComponents'
import { DclButton, DclText, dclKitPalette } from '~runtime/dclKit'
import { gameScreenSizes } from '~runtime/gameScreens'
import { changedFor } from '~runtime/uiMotion'
import { SLAM, slam } from '~runtime/pure/uiMotion'
import { BODY_LINE, labelHeight } from '~runtime/pure/dclModalLayout'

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
  const name = labelHeight(1, size.text, BODY_LINE)
  const line = labelHeight(1, size.small, BODY_LINE)
  const content = thumb + size.gap + name + line
  const { inner } = hudPanelBox(HUD_COLUMN_WIDTH, content, theme)
  return <HudPanel theme={theme} width={HUD_COLUMN_WIDTH} content={content} uiTransform={{ elementId: 'prop-hunt-picker' }}>
    <UiEntity uiTransform={{ width: '100%', height: thumb, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0,
      margin: { bottom: size.gap }, pointerFilter: 'none' }}>
      <DclButton id="prop-hunt-previous" label="<" variant="secondary" width={size.button} height={size.button} onPress={() => props.actions.previous()} />
      <ThemedEntity uiTransform={{ width: thumb, height: thumb, borderRadius: theme.radius, pointerFilter: 'none' }}
        uiBackground={props.view.thumb === '' ? { color: theme.surface } : { texture: { src: props.view.thumb }, textureMode: 'stretch' }} />
      <DclButton id="prop-hunt-next" label=">" variant="secondary" width={size.button} height={size.button} onPress={() => props.actions.next()} />
    </UiEntity>
    <UiText value={props.view.name} color={theme.text} size={size.text} height={name} room={inner} align="middle-center" font={theme.art?.fonts.title} uiTransform={{ elementId: 'prop-hunt-name' }} />
    <UiText value={`${hint} · ${props.view.index + 1}/${props.view.count}`} color={theme.muted} size={size.small} height={line} room={inner} align="middle-center"
      font={theme.art?.fonts.body} uiTransform={{ elementId: 'prop-hunt-hint' }} />
  </HudPanel>
}

// hunters see nothing while the hiders hide: an opaque screen, the seconds landing one by one
function Blind(props: { view: NonNullable<HuntHudView['blind']> }) {
  const palette = dclKitPalette()
  const art = sceneUiShape().art
  const sizes = gameScreenSizes()
  const width = 900
  const title = labelHeight(1, sizes.statValue, BODY_LINE)
  // the seconds land 1.3 times their size, so the box holds that peak
  const number = labelHeight(1, sizes.countdown * SLAM.from, BODY_LINE)
  const land = slam(changedFor('prop-hunt-blind', String(props.view.seconds)))
  return <UiEntity uiTransform={{ width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerFilter: 'none' }}
    uiBackground={{ color: { r: 0, g: 0, b: 0, a: 0.94 } }}>
    <DclText id="prop-hunt-blind-title" value={props.view.title} size={sizes.statValue} color={palette.title} width={width} height={title} font={art?.fonts.title} />
    <UiEntity uiTransform={{ width, height: number, flexShrink: 0, opacity: land.opacity, pointerFilter: 'none' }}>
      <DclText id="prop-hunt-blind-seconds" value={String(props.view.seconds)} size={sizes.countdown * land.scale} color={palette.primary} width={width} height={number}
        font={art?.fonts.title} />
    </UiEntity>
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
