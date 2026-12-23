import { useEffect, useRef, useState } from 'react'
import { Button, Segmented, Spinner, labelTip } from '../../ds'
import { cx } from '../../ds/cx'
import { useAuth } from '../account/auth'
import { usePublish } from '../publish/publish-flow'
import { useStore } from '../../core/store'
import { state } from '@scene/state'
import { AccountBadge } from '../account/account'
import { PublishModal } from '../publish/PublishModal'
import { canPublish } from '../publish/publish-preflight'
import { SceneSettingsModal } from '../scene-settings/SceneSettingsModal'
import { PhoneLinkModal } from '../preview/PhoneLinkModal'
import { PHONE_MENU } from '../preview/phone-menu'
import { BACK_LABEL, backToProjects, reloadEditor, useLeaving } from './nav'
import { openCodeEditor } from '../../panels/ai-store'
import { IconCode, IconEdit } from '../../icons'
import { DclAssistant, DclBack, DclPhone, DclPlay, DclSettings } from '../../dcl-icons'
import { uiPlay, uiStop } from '../../actions/playback'
import { isRestarting } from '../../boot/boot'
import { SyncChip } from '../sync/SyncChip'
import { getHost } from '../../engine/hosted'
import { useRevealNearPointer } from './topbar-reveal'
import { chrome, setAdvanced, setAssistantOpen } from '../../core/chrome'
import { aiStore, askAssistant, canAskAssistant, prefillAssistant } from '../../panels/ai-store'
import { advancedOffered } from './entry-mode'
import { PreviewMenu } from './PreviewMenu'

const TerminalIcon = (): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <rect x="1" y="2.5" width="14" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
    <path d="M4 6l2.5 2L4 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 10.5h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

// Entry mode's way to hide the chat and bring it back, in one place whatever the scene or the assistant is doing.
function AssistantToggle(): JSX.Element {
  const open = useStore(() => chrome.assistantOpen)
  const working = useStore(() => aiStore.turnRunning) && !open
  return (
    <button
      className={cx('eui-topbar-btn eui-topbar-assistant', open && 'on')}
      aria-label={working ? 'Assistant, working' : 'Assistant'}
      aria-pressed={open}
      data-tip={open ? 'Hide the assistant' : working ? 'The assistant is working. Show it' : 'Show the assistant'}
      onClick={(e) => {
        // a mouse press would leave the focus here, and the next jump (Space) in the game would press it again
        if (e.detail > 0) e.currentTarget.blur()
        setAssistantOpen(!open)
      }}
    >
      {working ? <Spinner size="xs" /> : <DclAssistant />}
    </button>
  )
}

// Entry mode's way in and out of the game: both sides always in sight, the one the creator is in marked.
function EditPlaySwitch(props: { playing: boolean; canPlay: boolean }): JSX.Element {
  // back in Edit from the press on, though the scene takes a moment to start over
  const restarting = useStore(isRestarting)
  const playing = props.playing && !restarting
  return (
    // a mouse press would leave the focus here, and the game's keys with it
    <div className="eui-topbar-mode" onClick={(e) => { if (e.detail > 0 && e.target instanceof Element) e.target.closest('button')?.blur() }}>
      <Segmented
        size="md"
        aria-label="Edit or play the scene"
        value={playing ? 'play' : 'edit'}
        disabled={!playing && (!props.canPlay || restarting)}
        onChange={(to) => {
          if (to === 'play' && !playing) void uiPlay()
          if (to === 'edit' && playing) void uiStop()
        }}
        options={[
          { value: 'edit', label: <><IconEdit /> Edit</>, tip: playing ? 'Back to editing. The scene starts over (F5)' : undefined },
          {
            value: 'play',
            label: <><span className={cx('eui-topbar-live', playing && 'on')}><DclPlay size="sm" /></span> Play</>,
            tip: playing ? undefined : props.canPlay ? 'Play the scene as a player' : 'The scene is loading'
          }
        ]}
      />
    </div>
  )
}

// Slim top bar over the viewport: scene name on the left, settings + back-to-
// home on the right. Replaces the old floating ⌂ button. In entry mode it keeps only what a
// creator building by asking needs: back, Publish, the phone preview, the chat's toggle, the settings
// menu (the only way to rename there) and the way to the whole editor, always shown and with no band of
// its own over the world.
// While its scene plays full screen, entry mode's bar is the Edit | Play switch and the chat's toggle, together
// at the right edge.
export function SceneTopbar(props: {
  logsOpen: boolean
  onToggleLogs: () => void
  project?: string | null
  entry?: boolean
  playing?: boolean
  fullScreen?: boolean
}): JSX.Element {
  const entry = props.entry === true
  const scene = useStore(() => state.scene)
  const [menuOpen, setMenuOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [world, setWorld] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [phoneLinkOpen, setPhoneLinkOpen] = useState(false)
  const title = scene?.title ?? scene?.hash ?? 'Loading scene…'
  const home = backToProjects
  const leaving = useLeaving()
  const host = getHost()
  const project = props.project ?? null
  const auth = useAuth()
  const guest = auth.wallet === null
  const job = usePublish()
  const publishingNow = job.phase === 'building' || job.phase === 'uploading'
  // the scene's current target world (for pre-selecting in the publish modal)
  useEffect(() => {
    if (project === null || window.editorShell === undefined) return
    void window.editorShell.getState().then((s) => {
      setWorld(s.projects.find((p) => p.path === project)?.world ?? null)
    })
  }, [project, publishing])
  const barRef = useRef<HTMLDivElement>(null)
  useRevealNearPointer(barRef)
  const canPlay = useStore(() => state.status === 'ready' && state.frozen)
  const modeSwitch = canAskAssistant() && advancedOffered() && (
    <button
      className="eui-topbar-btn wide"
      data-tip={entry ? 'Show the whole editor: hierarchy, inspector, assets, logs' : 'Show only the assistant'}
      onClick={() => setAdvanced(entry)}
    >
      {entry ? 'Advanced' : 'Simple'}
    </button>
  )
  return (
    <div className={cx('eui-topbar', entry && 'entry', entry && props.fullScreen === true && 'in-play')} ref={barRef}>
      <button className="eui-topbar-home" {...labelTip(leaving ? 'Saving…' : BACK_LABEL)} onClick={home} disabled={leaving} aria-busy={leaving}>
        {leaving ? <Spinner size="xs" /> : <DclBack />}
      </button>
      <div className="eui-topbar-title">
        <span className="eui-title">{title}</span>
      </div>
      <span style={{ flex: 1 }} />
      {project !== null && <SyncChip project={project} />}
      {!entry && window.editorShell !== undefined && project !== null && (
        <button className="eui-topbar-btn wide" data-tip="Browse and edit your scene's code" onClick={openCodeEditor}>
          <IconCode /> Code
        </button>
      )}
      {entry && (
        <PreviewMenu
          simple
          trigger={<><DclPhone /> {PHONE_MENU.simple.trigger}</>}
          tip="See your scene as a player on a phone does"
          onPhoneLink={() => setPhoneLinkOpen(true)}
        />
      )}
      {entry && <EditPlaySwitch playing={props.playing === true} canPlay={canPlay} />}
      {entry ? modeSwitch : null}
      {canPublish(window.editorShell) && project !== null && (
        <Button
          variant={guest ? 'secondary' : 'primary'}
          size="md"
          className={`eui-topbar-publish${publishingNow ? ' busy' : ''}`}
          tip={guest ? 'Sign in to publish' : publishingNow ? `Publishing to ${job.world ?? 'your world'}…` : undefined}
          onClick={() => setPublishing(true)}
        >
          {publishingNow && <Spinner size="xs" />}
          Publish
        </Button>
      )}
      {!entry && modeSwitch}
      {!entry && <PreviewMenu trigger={PHONE_MENU.whole.trigger} onPhoneLink={() => setPhoneLinkOpen(true)} />}
      {!entry && <button
        className={`eui-topbar-btn ${props.logsOpen ? 'on' : ''}`}
        {...labelTip(props.logsOpen ? 'Hide logs' : 'Show build / server logs')}
        onClick={props.onToggleLogs}
      >
        <TerminalIcon />
      </button>}
      {entry && <AssistantToggle />}
      {window.editorShell !== undefined && (
        <div className="eui-topbar-menu-wrap">
          <button className="eui-topbar-btn" {...labelTip('Settings')} onClick={() => setMenuOpen((v) => !v)}>
            <DclSettings />
          </button>
          {menuOpen && (
            <>
              <div className="eui-topbar-scrim" onClick={() => setMenuOpen(false)} />
              <div className="eui-ctx roomy eui-topbar-menu">
                {project !== null && window.editorShell?.sceneSettings !== undefined && (
                  <button
                    className="eui-menu-item"
                    onClick={() => {
                      setMenuOpen(false)
                      setSettingsOpen(true)
                    }}
                  >
                    Scene settings…
                  </button>
                )}
                <button className="eui-menu-item" onClick={home}>{BACK_LABEL}</button>
                {host !== null && (
                  <button className="eui-menu-item" onClick={() => host.exit()}>Back to Decentraland</button>
                )}
                <button
                  className="eui-menu-item"
                  onClick={() => {
                    setMenuOpen(false)
                    reloadEditor()
                  }}
                >
                  Reload editor
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {window.editorShell !== undefined && <AccountBadge />}
      {phoneLinkOpen && <PhoneLinkModal simple={entry} onClose={() => setPhoneLinkOpen(false)} />}
      {settingsOpen && project !== null && (
        <SceneSettingsModal
          dir={project}
          onClose={() => setSettingsOpen(false)}
          // parcels/base/spawn feed the engine's launch params — relaunch the
          // scene so the preview actually reflects the new layout
          onSaved={(layoutChanged) => {
            const shell = window.editorShell
            if (layoutChanged) void (shell?.relaunchProject ?? shell?.openProject)?.(project)
          }}
        />
      )}
      {publishing && project !== null && (
        <PublishModal
          dir={project}
          sceneTitle={typeof title === 'string' ? title : 'this scene'}
          currentWorld={world}
          onClose={() => setPublishing(false)}
          onAskAssistant={canAskAssistant() ? prefillAssistant : undefined}
          onFixWithAssistant={canAskAssistant() ? askAssistant : undefined}
        />
      )}
    </div>
  )
}
