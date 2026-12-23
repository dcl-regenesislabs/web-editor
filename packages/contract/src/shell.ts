// The host ↔ UI contract: the web target (packages/web/src/shell) exposes
// `window.editorShell` implementing `EditorShell`, and the ui package consumes it.

import type { ProjectImportResult, ProjectPackages, ProjectSync, SyncConflictChoice, SyncStatus } from './projects'
import type { PublishProgress, PublishWorld, PublishedScene, ScenePublishResult } from './publish'
import type { PreviewTouchRequest, PreviewTouchResult } from './preview-touch'
import type { PhoneLink } from './phone-tunnel'

// Per-project metadata shown on the home/picker screen.
export interface ProjectInfo {
  path: string
  name: string // folder name (fallback / sub-label)
  title: string // display.title from scene.json, else folder name
  world: string | null // worldConfiguration.name (a DCL Name) if a World
  parcels: number // parcel count
  thumbnail: string | null // data URL of the scene thumbnail, if any
  lastOpened?: number // epoch ms of the last open (for "last opened" sort)
  missing?: boolean // the folder (or its scene.json) is gone — greyed, remove-only
  sync?: ProjectSync // where the account's copy stands; absent: the shell keeps no such copy
  remoteOnly?: boolean // on the account, not on this device yet: opening it downloads it
  published?: PublishedScene // the last publish made from this device
  deletedAt?: number // epoch ms it went into the shell's own trash
}

// Payload of the `servers-ready` event: where the renderer should attach.
export interface ServersReady {
  realm: string
  systemScene: string
  position: string // base parcel, "x,y"
  spawn: string // authored spawn point in DCL world space, "x,y,z" ('' if unknown)
  spawnPoints: string // scene.json's spawnPoints, verbatim JSON (drawn in the viewport)
}

// Full state returned by getState() — app config plus runtime info.
export interface HostState {
  projects: ProjectInfo[]
  logs: string[]
}

// ---- Scene build events ----
// The shell builds the scene itself and reports the build as data.
export interface SceneBuildDiagnostic {
  severity: 'error' | 'warning'
  message: string
  file?: string // project-relative
  line?: number
  column?: number
}

export type SceneBuildEvent =
  // a project is being opened or was closed: what came before is another project's
  | { type: 'sessionStarted' }
  // `changed`: the project files written since the previous build started, and those of builds that failed since one worked
  | { type: 'buildStarted'; changed: string[] }
  | { type: 'diagnostics'; diagnostics: SceneBuildDiagnostic[] }
  // the scene the engine loads on its next reload is this build
  | { type: 'bundleSaved' }
  | { type: 'failed'; message: string }

// ---- AI assistant ----
// The in-app assistant runs in the assistant service (packages/service); the web
// shell relays prompts to it and the page renders the streamed events below.
export type AiProvider = 'claude' | 'codex'

// One selectable backend, as reported to the chat UI. `available` is false when
// the CLI binary isn't installed (or, best-effort, isn't logged in) — the UI
// disables it and shows `reason`.
export interface AiProviderInfo {
  id: AiProvider
  label: string
  available: boolean
  models: string[]
  defaultModel: string
  reason?: string
}

// A single user turn to run. `text` is the prompt the user typed; `context` is
// editor state the assistant should see but the user shouldn't have to retype
// (the selected entity + its components) — it's prepended to the prompt, not
// shown in the chat bubble. The shell keeps the per-provider session and
// resumes it, so turns chain into one conversation until aiReset().
export interface AiSendParams {
  provider: AiProvider
  model?: string
  text: string
  context?: string
  // Pasted/attached images, as data URLs. Main writes them to temp files and
  // hands the CLI paths (claude reads them with its Read tool; codex takes -i).
  images?: AiImageAttachment[]
}

export interface AiImageAttachment {
  name: string
  dataUrl: string
}

export interface AiTurnUsage {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  /** USD at the model's API rates, not the plan's bill. */
  cost: number
  calls: number
}

// Streamed over the `ai-event` channel while a turn runs. `turnId` correlates
// events to the send() that started them. Text arrives incrementally (`text`);
// `tool` marks a file the assistant read/edited; `done` ends the turn.
export type AiEvent =
  | { kind: 'started'; turnId: string }
  | { kind: 'text'; turnId: string; text: string }
  | { kind: 'tool'; turnId: string; tool: string; detail: string; label?: string }
  // resumable: a limit paused the turn and the same conversation can continue (hosted only)
  | { kind: 'error'; turnId: string; message: string; resumable?: boolean }
  // usage: what the turn's model calls cost, when the provider reported it
  | { kind: 'done'; turnId: string; ok: boolean; usage?: AiTurnUsage }

// One wallet's assistant chat on one project, kept for display only; `owner` names that pair.
export interface AiTranscript {
  owner: string
  load(): Promise<unknown>
  save(messages: unknown): Promise<void>
}

// ---- Scene settings (scene.json) ----
// The editable subset of a project's scene.json. Reading collapses spawn-point
// axis ranges ([min,max]) to their midpoint; saving writes plain numbers and
// preserves every scene.json field the editor doesn't model.
export interface SpawnPointSetting {
  name: string
  default: boolean
  position: { x: number; y: number; z: number }
  cameraTarget?: { x: number; y: number; z: number }
}

export interface SceneSettings {
  title: string
  description: string
  thumbnailPath: string | null // project-relative display.navmapThumbnail
  thumbnail: string | null // that image as a data URL, for preview (read-only)
  contactName: string
  contactEmail: string
  parcels: string[] // "x,y"
  base: string // must be one of `parcels`
  spawnPoints: SpawnPointSetting[]
}

export interface PhonePreviewState {
  mode: 'embedded' | 'minimized' | 'tab' | 'closed'
  url: string | null
  ready: boolean
}

export interface PhonePreviewCapture {
  mimeType: 'image/jpeg'
  image: string
  width: number
  height: number
}

export interface PreviewCaptureSignal {
  reason: unknown
  throwIfAborted(): void
  addEventListener(type: 'abort', listener: () => void, options?: { once: boolean }): void
  removeEventListener(type: 'abort', listener: () => void): void
}

// `no-scene`: the scene servers are still starting;
// `unavailable`: the runtime is missing or unreachable, the launch was cancelled, or a pop-up was blocked.
export type OpenPreview =
  | { ok: true }
  | { ok: false; reason: 'no-scene' | 'unavailable' }

// ---- Prefab library (cross-scene) ----
// Prefabs live in a project as `custom/<slug>/` folders, but the library that
// spans projects lives outside any scene: read-only builtins shipped with the
// app, plus the user's own collection (the wallet's library on the project
// service). The shell owns both trees; the
// renderer only ever names entries by `ref` and
// parses the raw data.json text with its own defensive parser — the prefab
// format stays in the ui package rather than leaking into this contract.
export type PrefabLibraryScope = 'builtin' | 'user'

export interface PrefabLibraryEntry {
  ref: string // opaque handle: "<scope>:<folder>"
  scope: PrefabLibraryScope
  data: string // the entry's data.json, verbatim
  thumbnail?: string // thumbnail.png as a data URL, when the folder ships one
}

// A copy of a library prefab into the open project. `reused` means the project
// already had this prefab (same data.json id) and nothing was copied.
export interface PrefabCopyResult {
  folder: string // project-relative, "custom/<slug>"
  name: string
  reused: boolean
}

// how the line of an open that downloads the scene from the account starts; what follows is how far it is
export const DOWNLOADING_SCENE = 'Downloading from your account…'

// The bridge exposed to the renderer as `window.editorShell`.
export interface EditorShell {
  openProject: (dir: string) => Promise<void>
  // the open project again on its current files (its parcels changed), staying in the editor;
  // absent means openProject
  relaunchProject?: (dir: string) => Promise<void>
  // stop the current project's dev server when returning to the picker
  closeProject?: () => Promise<void>
  getState: () => Promise<HostState>
  // display only, but for DOWNLOADING_SCENE, which Simple mode's loading screen shows
  onStackLog: (cb: (line: string) => void) => void
  // typed build reports (see SceneBuildEvent); when present, onStackLog lines are for reading only
  onBuildEvent?: (cb: (event: SceneBuildEvent) => void) => void
  onServersReady?: (cb: (info: ServersReady) => void) => void
  // pull the cached ready payload on (re)mount — covers Cmd+R reload, where the
  // push doesn't re-fire; resolves null on first load (servers not up yet)
  requestReady?: () => Promise<ServersReady | null>
  onServersError?: (cb: (message: string) => void) => void
  // ---- Home / scene management ----
  // move the scene folder to the OS Trash (confirmed in main); resolves true if deleted
  deleteProject?: (dir: string) => Promise<boolean>
  // a shell whose delete is its own trash: what is in it, and putting one back
  trashedProjects?: () => Promise<ProjectInfo[]>
  restoreProject?: (dir: string) => Promise<boolean>
  // ---- Project sync (see SyncStatus) ----
  syncStatus?: () => Promise<SyncStatus>
  // returns an unsubscribe function
  onSyncStatus?: (cb: (status: SyncStatus) => void) => () => void
  resolveSyncConflict?: (dir: string, choice: SyncConflictChoice) => Promise<void>
  // ---- Import / export ----
  // save the project's source files as a .zip download
  exportProject?: (dir: string) => Promise<void>
  // make a project from a picked .zip or folder; null when the picker was dismissed
  importProject?: (kind: 'zip' | 'folder') => Promise<ProjectImportResult | null>
  // false where the browser cannot pick a folder
  canImportFolder?: boolean
  // ---- Sharing a copy (web, signed in) ----
  // the link another account opens to make its own copy of the scene; null while it is not shared
  projectShareLink?: (dir: string) => Promise<string | null>
  // on: answers the link, the same one each time; off: null, and that link stops working for good
  setProjectShared?: (dir: string, shared: boolean) => Promise<string | null>
  // ---- npm packages (see ProjectPackages) ----
  // where the project's packages stand; null when it asks for none
  projectPackages?: (dir: string) => Promise<ProjectPackages | null>
  // returns an unsubscribe function
  onProjectPackages?: (cb: (dir: string, packages: ProjectPackages) => void) => () => void
  // set the scene's display.title in scene.json (folder path is unchanged)
  renameProject?: (dir: string, title: string) => Promise<void>
  // copy the scene folder to "<name> copy"; resolves the new path (or null)
  duplicateProject?: (dir: string) => Promise<string | null>
  // scaffold a new scene from the Blank starter; resolves its id (or null)
  createScene?: (name: string) => Promise<string | null>
  // ---- Decentraland account ----
  // open a URL in a new browser tab
  openExternal?: (url: string) => Promise<void>
  // ---- Publish to Worlds ----
  // kill the running publish job (user cancel, or cleanup after renderer failure)
  publishStop?: () => Promise<void>
  // publish the scene to `world` (see ScenePublishResult); publishStop cancels it
  publishScene?: (dir: string, world: string, onProgress: (progress: PublishProgress) => void) => Promise<ScenePublishResult>
  // the worlds the signed-in wallet can publish to, where the shell is the one that knows
  publishWorlds?: () => Promise<PublishWorld[]>
  // publish to a shared world, for a wallet without a NAME: the shell's service lends a
  // zone of one of its pool NAMEs and signs there (ScenePublishResult.published.world names it)
  publishShared?: (dir: string, onProgress: (progress: PublishProgress) => void) => Promise<ScenePublishResult>
  // ---- Scene settings ----
  // read the editable subset of the scene's scene.json (+ thumbnail preview)
  /** Entity ids authored into the project's main.composite — the ground truth for
      which entities the creator owns, independent of anything the running scene
      reports. Empty array when the project has no composite yet. */
  compositeEntityIds?: (dir: string) => Promise<number[]>
  sceneSettings?: (dir: string) => Promise<SceneSettings>
  // validate + merge-write the settings into scene.json (unknown fields kept).
  // Resolves an error message on invalid input, null on success.
  // With `loaded`, the settings as sceneSettings gave them, only what differs from it is written: the rest
  // stays as the file has it now, which the assistant may have changed since.
  saveSceneSettings?: (dir: string, settings: SceneSettings, loaded?: SceneSettings) => Promise<string | null>
  // native image picker; copies the chosen file into the project and resolves
  // its project-relative path + preview data URL (null if cancelled)
  pickSceneThumbnail?: (dir: string) => Promise<{ path: string; dataUrl: string } | null>
  // ---- Mobile preview ----
  phonePreview?: (mode?: 'embedded' | 'minimized' | 'tab') => Promise<OpenPreview>
  phonePreviewState?: () => PhonePreviewState
  // a link the phone app opens to play the scene as it is now, following each build
  phoneLink?: () => Promise<PhoneLink>
  onPhonePreviewState?: (listener: () => void) => () => void
  closePhonePreview?: () => void
  capturePhonePreview?: (signal: PreviewCaptureSignal) => Promise<PhonePreviewCapture>
  touchPhonePreview?: (request: PreviewTouchRequest, signal: PreviewCaptureSignal) => Promise<PreviewTouchResult>
  // AI assistant: enumerate backends, run a turn (resolves with its turnId),
  // interrupt the running turn, drop the conversation, subscribe to stream events
  aiProviders?: () => Promise<AiProviderInfo[]>
  // false while nobody here can use the assistant (signed out, no service, an account not let in),
  // which hides it; absent means it is always offered
  aiOffered?: () => boolean
  // false until the shell has asked whether the assistant is offered: aiOffered is false meanwhile,
  // which says nothing yet; absent means the answer is known from the start
  aiAnswered?: () => boolean
  aiSend?: (params: AiSendParams) => Promise<{ turnId: string }>
  aiStop?: () => Promise<void>
  aiReset?: () => Promise<void>
  // a new chat: also drops what the assistant remembers of this project's conversation
  aiForget?: () => Promise<void>
  // true while the conversation a limit paused is still held, so a continue prompt reaches it
  aiCanResume?: () => boolean
  // the signed-in wallet's kept chat for the open project; null when there is no one to keep it for
  aiTranscript?: () => AiTranscript | null
  onAiEvent?: (cb: (e: AiEvent) => void) => void | (() => void)
  // ---- Prefab library ----
  // every builtin + user-library prefab, newest tree read on each call
  prefabLibraryList?: () => Promise<PrefabLibraryEntry[]>
  // copy a library entry into the project's custom/ (or report the copy it already has)
  prefabLibraryCopyIn?: (ref: string, projectDir: string) => Promise<PrefabCopyResult | null>
  // overwrite the project's existing copy (matched by prefab id) with the library
  // master's files; returns the folder updated, or null when there is none
  prefabLibraryUpdateCopy?: (ref: string, projectDir: string) => Promise<string | null>
  // copy a project prefab folder out into the user library
  prefabLibraryCopyOut?: (projectDir: string, folder: string) => Promise<PrefabLibraryEntry>
  // whether the user library can be written now: 'guest' while nobody is signed in
  // (web); undefined reads as 'on' wherever prefabLibraryCopyOut exists
  prefabUserLibrary?: () => 'on' | 'guest' | 'unavailable'
  // remove a user-library entry (builtins are read-only and refuse)
  prefabLibraryDelete?: (ref: string) => Promise<boolean>
}
