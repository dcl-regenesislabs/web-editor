import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import type { Entity } from '@dcl/sdk/ecs'
import { DclCloseButton, DclToast } from '~runtime/dclKit'
import { TextAnnouncements as TextAnnouncementsComponent } from '../../components'
import type { AdminToolsValue } from '../../components'
import type { AdminState } from '../../state'
import { announcementUi, recordAnnouncement } from './state'

const WIDTH = 520
const CLOSE = 48
const GAP = 8

export interface AnnouncementOverlayProps {
  self: Entity
  config: AdminToolsValue
  assetBase: string
  state: AdminState
}

export function AnnouncementOverlay(props: AnnouncementOverlayProps): ReactEcs.JSX.Element | null {
  if (!props.config.textAnnouncementControl.isEnabled) return null
  const announcement = TextAnnouncementsComponent.getOrNull(props.self)
  if (announcement === null || announcement.text === '') return null

  recordAnnouncement(props.state, {
    id: announcement.id,
    text: announcement.text,
    author: announcement.author ?? '',
    timestamp: Date.now()
  })

  if (announcementUi.dismissed.has(announcement.id)) return null

  const author = announcement.author ?? ''
  const showAuthor =
    props.config.textAnnouncementControl.showAuthorOnEachAnnouncement && author !== ''

  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-end',
        width: '100%',
        height: '100%'
      }}
    >
      <UiEntity key={announcement.id} uiTransform={{ width: WIDTH + CLOSE + GAP, flexDirection: 'row', alignItems: 'center', margin: { bottom: 96 }, pointerFilter: 'none' }}>
        <DclToast id="announcement" message={showAuthor ? `${announcement.text} — ${author}` : announcement.text} width={WIDTH} />
        <UiEntity uiTransform={{ width: CLOSE, height: CLOSE, margin: { left: GAP }, pointerFilter: 'none' }}>
          <DclCloseButton id="announcement-close" size={CLOSE} onPress={() => { announcementUi.dismissed.add(announcement.id) }} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}
