// The asset-packs:: components this prefab reads and writes, defined on the scene
// engine. A component's numeric id is derived from its name, so these decode the
// exact bytes the editor authored — but FIELD ORDER MATTERS (Schemas.Map serializes
// in insertion order), so every spec here is a verbatim copy of the editor registry
// in packages/scene/src/custom-registry.ts, which itself mirrors the Creator Hub.
import { engine, Schemas, VideoPlayer } from '@dcl/sdk/ecs'
import { AUTH_SERVER_PEER_ID } from '@dcl/sdk/network/message-bus-sync'

export enum AdminPermissions {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE'
}

export enum MediaSource {
  VideoURL,
  LiveStream
}

export const Actions = engine.defineComponent('asset-packs::Actions', {
  id: Schemas.Int,
  value: Schemas.Array(
    Schemas.Map({
      name: Schemas.String,
      type: Schemas.String,
      jsonPayload: Schemas.String,
      allowedInBasicView: Schemas.Optional(Schemas.Boolean),
      basicViewId: Schemas.Optional(Schemas.String),
      default: Schemas.Optional(Schemas.Boolean)
    })
  )
})

export const States = engine.defineComponent('asset-packs::States', {
  id: Schemas.Number,
  value: Schemas.Array(Schemas.String),
  defaultValue: Schemas.Optional(Schemas.String),
  currentValue: Schemas.Optional(Schemas.String),
  previousValue: Schemas.Optional(Schemas.String)
})

export const AdminTools = engine.defineComponent('asset-packs::AdminTools', {
  adminPermissions: Schemas.EnumString<AdminPermissions>(AdminPermissions, AdminPermissions.PUBLIC),
  authorizedAdminUsers: Schemas.Map({
    me: Schemas.Boolean,
    sceneOwners: Schemas.Boolean,
    allowList: Schemas.Boolean,
    adminAllowList: Schemas.Array(Schemas.String)
  }),
  moderationControl: Schemas.Map({
    isEnabled: Schemas.Boolean,
    kickCoordinates: Schemas.Map({
      x: Schemas.Number,
      y: Schemas.Number,
      z: Schemas.Number
    }),
    allowNonOwnersManageAdminAllowList: Schemas.Boolean
  }),
  textAnnouncementControl: Schemas.Map({
    isEnabled: Schemas.Boolean,
    playSoundOnEachAnnouncement: Schemas.Boolean,
    showAuthorOnEachAnnouncement: Schemas.Boolean
  }),
  videoControl: Schemas.Map({
    isEnabled: Schemas.Boolean,
    disableVideoPlayersSound: Schemas.Boolean,
    showAuthorOnVideoPlayers: Schemas.Boolean,
    linkAllVideoPlayers: Schemas.Boolean,
    videoPlayers: Schemas.Optional(
      Schemas.Array(
        Schemas.Map({
          entity: Schemas.Int,
          customName: Schemas.String
        })
      )
    )
  }),
  smartItemsControl: Schemas.Map({
    isEnabled: Schemas.Boolean,
    linkAllSmartItems: Schemas.Boolean,
    smartItems: Schemas.Optional(
      Schemas.Array(
        Schemas.Map({
          entity: Schemas.Int,
          customName: Schemas.String,
          defaultAction: Schemas.String
        })
      )
    )
  }),
  // Nothing reads it since the Rewards tab went (creator-hub#1748 dropped it too), but the
  // schema must keep it: placed items carry it and the bytes decode field by field.
  rewardsControl: Schemas.Map({
    isEnabled: Schemas.Boolean,
    rewardItems: Schemas.Optional(
      Schemas.Array(
        Schemas.Map({
          entity: Schemas.Int,
          customName: Schemas.String
        })
      )
    )
  })
})

export const VideoScreen = engine.defineComponent('asset-packs::VideoScreen', {
  thumbnail: Schemas.String,
  defaultMediaSource: Schemas.EnumNumber<MediaSource>(MediaSource, MediaSource.VideoURL),
  defaultURL: Schemas.String
})

export const TextAnnouncements = engine.defineComponent('asset-packs::TextAnnouncements', {
  text: Schemas.String,
  author: Schemas.Optional(Schemas.String),
  id: Schemas.String
})

export const VideoControlState = engine.defineComponent('asset-packs::VideoControlState', {
  endsAt: Schemas.Optional(Schemas.Int64),
  streamKey: Schemas.Optional(Schemas.String)
})

/** Server only: by default the server relays any client's write to these, to every player. */
export function refuseClientWrites(): void {
  const fromServer = (change: { senderAddress: string }): boolean =>
    change.senderAddress.toLowerCase() === AUTH_SERVER_PEER_ID
  AdminTools.validateBeforeChange(fromServer)
  TextAnnouncements.validateBeforeChange(fromServer)
  VideoControlState.validateBeforeChange(fromServer)
  Actions.validateBeforeChange(fromServer)
  // a screen a player's own client created stays theirs to change
  VideoPlayer.validateBeforeChange(
    (change) => fromServer(change) || change.createdBy.toLowerCase() === change.senderAddress.toLowerCase()
  )
}

// Plain mirrors of the schemas above. The component getters return DeepReadonly
// views; these are what the tabs and the message bus pass around.
export interface ActionEntry {
  name: string
  type: string
  jsonPayload: string
}

// Everything is readonly because this is what AdminTools.get() hands back
// (DeepReadonly of the schema) — the tabs receive that value directly, no cast.
export interface VideoPlayerRef {
  readonly entity: number
  readonly customName: string
}

export interface SmartItemRef {
  readonly entity: number
  readonly customName: string
  readonly defaultAction: string
}

export interface RewardItemRef {
  readonly entity: number
  readonly customName: string
}

export interface AdminToolsValue {
  readonly adminPermissions: AdminPermissions
  readonly authorizedAdminUsers: {
    readonly me: boolean
    readonly sceneOwners: boolean
    readonly allowList: boolean
    readonly adminAllowList: readonly string[]
  }
  readonly moderationControl: {
    readonly isEnabled: boolean
    readonly kickCoordinates: { readonly x: number; readonly y: number; readonly z: number }
    readonly allowNonOwnersManageAdminAllowList: boolean
  }
  readonly textAnnouncementControl: {
    readonly isEnabled: boolean
    readonly playSoundOnEachAnnouncement: boolean
    readonly showAuthorOnEachAnnouncement: boolean
  }
  readonly videoControl: {
    readonly isEnabled: boolean
    readonly disableVideoPlayersSound: boolean
    readonly showAuthorOnVideoPlayers: boolean
    readonly linkAllVideoPlayers: boolean
    readonly videoPlayers?: readonly VideoPlayerRef[]
  }
  readonly smartItemsControl: {
    readonly isEnabled: boolean
    readonly linkAllSmartItems: boolean
    readonly smartItems?: readonly SmartItemRef[]
  }
  readonly rewardsControl: {
    readonly isEnabled: boolean
    readonly rewardItems?: readonly RewardItemRef[]
  }
}
