// The in-scene editor shell: engine iframe + host chrome (topbar, panels, AI,
// logs). All engine communication goes through the console-command RPC seam.
import { useEffect, useRef, useState } from 'react'
import { App } from '../../App'
import { boot, reattachScene, stopBoot, isSettling, isViewportReady } from '../../boot/boot'
import { clearLaunchParams, setLaunchParams } from '../../boot/launch-params'
import { useStore } from '../../core/store'
import { state } from '@scene/state'
import { pinTimeOfDay } from '@scene/inspector'
import { getHost, startEditorScene } from '../../engine/hosted'
import { installHostedInput } from '../../engine/hosted-input'
import { syncBackgroundRendering } from '../../engine/viewport-activity'
import { installViewportQuality } from '../../engine/viewport-quality'
import { cmd } from '../../engine/cmd'
import { log } from '../../log'
import { INSPECTOR_STALL_MS, SLOW_BOOT_HINT_MS } from '../../config'
import { Button, LinkButton, Spinner, labelTip } from '../../ds'
import { DclAlert, DclClose, DclWarning } from '../../dcl-icons'
import { isTyping } from '../../shortcuts'
import { reloadEditor } from './nav'
import { BackButton } from './BackButton'
import { SceneTopbar } from './SceneTopbar'
import { PublishOutcomeToast } from '../publish/PublishOutcomeToast'
import { SyncConflictGate } from '../sync/SyncChip'
import { PlayZones } from '../play/PlayZones'
import { PlayGame } from '../play/PlayGame'
import { SimulatedPlayers } from '../play/SimulatedPlayers'
import { PlayStop } from '../play/PlayStop'
import { LogsDrawer, type LogsTab } from './LogsDrawer'
import { stripAnsi, useSceneHealth, errorLocation, type SceneHealth } from './scene-health'
import { SceneChecksCard } from './SceneChecksCard'
import { SceneInsightsDock } from './SceneInsightsDock'
import { useEntryMode } from './use-entry-mode'
import { openCodeAt } from '../../panels/ai-store'
import { baseName } from '../../script/project-files'
import { chrome, toggleUiHidden } from '../../core/chrome'
import { uiSetPlayInspect } from '../../actions/viewport'
import { MOD, isPrimaryMod, keyCombo } from '../../lib/keys'

// the shell's realm is <pageDir>preview/<id>: a random id, not the project's
function previewRealmId(params: URLSearchParams): string {
  const realm = params.get('realm')
  const id = realm === null ? null : new URL(realm, location.href).pathname.split('/').filter(Boolean).pop()
  return id ?? params.get('project') ?? ''
}

export function Editor(props: { params: URLSearchParams; preview?: number }): JSX.Element {
  const status = useStore(() => state.status)
  const scene = useStore(() => state.scene)
  // The engine is the host page's and already running. Ask the host to
  // put it on the project's preview realm and to spawn the editor scene.
  const host = getHost()
  useEffect(() => {
    if (host === null) return
    let live = true
    setLaunchParams(props.params)
    const removeInput = installHostedInput()
    void (async () => {
      try {
        await host.openPreview(previewRealmId(props.params), props.params.get('position') ?? '0,0')
        await startEditorScene(cmd.reload)
      } catch (e) {
        log.error('the host could not open the project', e)
        state.error = e instanceof Error ? e.message : String(e)
        state.status = 'error'
        return
      }
      if (live) void boot()
    })()
    return () => {
      live = false
      // pausing stopped the clock; the world the creator goes back to gets it running
      pinTimeOfDay(true)
      removeInput()
      stopBoot()
      clearLaunchParams()
    }
  }, [])

  // A relaunched preview (new parcels) on the same realm: the same steps as opening the project,
  // without rebuilding the editor around them.
  const preview = useRef(props.preview)
  useEffect(() => {
    if (host === null || props.preview === preview.current) return
    preview.current = props.preview
    setLaunchParams(props.params)
    void (async () => {
      try {
        await host.openPreview(previewRealmId(props.params), props.params.get('position') ?? '0,0')
        await startEditorScene(cmd.reload)
      } catch (e) {
        log.error('the host could not relaunch the project', e)
        return
      }
      void boot()
    })()
  }, [props.preview])

  // The iframe mounts immediately but stays behind the engine-init overlay until
  // there is something worth looking at — never a half-rendered viewport.
  const ready = status === 'ready' && scene !== undefined
  const [logsOpen, setLogsOpen] = useState(false)
  // logs opened during Play show over the game; a drawer left open from editing stays out of it
  const [logsInPlay, setLogsInPlay] = useState(false)
  const playingRef = useRef(false)
  const [logsAsk, setLogsAsk] = useState<{ tab?: LogsTab; n: number }>({ n: 0 })
  const openLogs = (tab?: LogsTab): void => {
    setLogsInPlay(playingRef.current)
    setLogsAsk((ask) => ({ tab, n: ask.n + 1 }))
    setLogsOpen(true)
  }
  const closeLogs = (): void => setLogsOpen(false)
  const toggleLogs = (): void => {
    if (logsOpen) closeLogs()
    else openLogs()
  }
  // "Worth looking at" is NOT `ready`: the engine draws the scene the moment it
  // has it, seconds before the editor holds the CRDT — and never at all on a
  // scene whose own thread wedges. So the attach carries on behind the live view
  // and reports itself in the boot pill instead of holding the loading screen.
  const viewport = useStore(isViewportReady)
  // Last-resort fallback for when even the resolve never lands (no scene at the
  // player's parcel, a dead engine channel): reveal anyway rather than trap the
  // creator on a spinner, with a notice that the entity tools couldn't load.
  const [stalled, setStalled] = useState(false)
  useEffect(() => {
    if (ready) {
      setStalled(false)
      return
    }
    const t = setTimeout(() => setStalled(true), INSPECTOR_STALL_MS)
    return () => clearTimeout(t)
  }, [ready])
  // A known code error trumps every generic loading state: the spinner would
  // promise progress that can't happen, and the stall notice blames the wrong
  // thing ("engine channel") when the creator's own file is what's broken.
  const health = useSceneHealth()
  // Has the creator left the loading screen — the editor attached, or the stall
  // fallback revealed the live view? Once they have, NOTHING may cover the
  // editor again: a runtime crash (a typo that compiles but throws) flips
  // `ready` back to false, and a code error arriving mid-session used to drop a
  // working session into the full-screen error page — taking away the editor
  // the creator needs to fix the typo. Past this point every problem is a
  // dismissable banner over the editor they already have.
  const [everReady, setEverReady] = useState(false)
  useEffect(() => {
    if (ready) setEverReady(true)
  }, [ready])
  const revealed = everReady || viewport || stalled
  // The editor scene's attach sequence (login → resolve → snapshot) is one-shot
  // and its deadlines burn away while the creator's code is broken — once the
  // fix compiles, the scene comes back but the editor tools never re-attach. A
  // session that was already up re-attaches IN PLACE: reloading the page would
  // throw away everything the creator has open (the assistant's conversation,
  // its files, the camera, undo history) and drop them back on the loading
  // screen — which, once left, must never come back. Only a session that never
  // attached takes the full reload: there, a fresh boot is the path that always
  // works and there is nothing on screen to lose.
  const prevHealth = useRef<SceneHealth | null>(health)
  useEffect(() => {
    const wasBroken = prevHealth.current !== null
    prevHealth.current = health
    if (!wasBroken || health !== null || ready) return
    // let the rebuilt scene spin up first
    const t = setTimeout(() => {
      if (revealed) void reattachScene()
      else reloadEditor()
    }, 2000)
    return () => clearTimeout(t)
  }, [health, ready, revealed])
  const uiHidden = useStore(() => chrome.uiHidden)
  const entry = useEntryMode()
  const frozen = useStore(() => state.frozen)
  // Lives here, not in shortcuts.ts: that hook is inside <App/>, which unmounts
  // while the chrome is hidden — the key that brings it back has to outlive it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isPrimaryMod(e) || e.altKey || e.key.toLowerCase() !== 'u' || isTyping(e)) return
      e.preventDefault()
      toggleUiHidden()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [])
  // while the editor is pausing the scene itself the mode stays what it was: the
  // scene running for a moment on attach or Stop is not the creator playing
  const settling = useStore(isSettling)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (settling) return
    setPlaying(ready && !frozen)
    host?.setMode(ready && !frozen ? 'play' : 'edit')
  }, [host, ready, frozen, settling])
  playingRef.current = playing
  useEffect(syncBackgroundRendering, [])
  useEffect(() => installViewportQuality(), [])
  useEffect(() => {
    if (playing) return
    setLogsInPlay(false)
    uiSetPlayInspect(false)
  }, [playing])
  // Inspect shows the whole editor over the running game
  const inspecting = useStore(() => state.playInspect)
  const fullScreen = playing && !inspecting
  const booting = !ready && !revealed
  return (
    <>
      {booting && (health !== null ? (
        <SceneCodeErrorOverlay health={health} project={props.params.get('project')} />
      ) : (
        // Simple mode's loading screen is SceneOpening, over the editor: only a failure is said here
        (!entry || status === 'error' || status === 'scene-broken') && <EngineInitOverlay />
      ))}
      {!ready && !everReady && stalled && <InspectorStallNotice onLogs={() => openLogs()} />}
      {/* in Simple mode a broken build is the assistant's to fix: the next message carries it (view-note.ts) */}
      {revealed && health !== null && !entry && <SceneHealthBanner health={health} onLogs={() => openLogs()} />}
      {/* Simple mode has no panels to fix a finding in: the assistant gets them with each build (view-note.ts) */}
      {revealed && !uiHidden && !fullScreen && !entry && <SceneChecksCard />}
      {revealed && !uiHidden && !fullScreen && !entry && <SceneInsightsDock />}
      {props.params.get('project') !== null && <SyncConflictGate project={props.params.get('project') as string} />}
      {/* Play is the game as a player sees it: the chrome stays mounted (the
          chat keeps its turn, the panels their scroll) but takes no room. */}
      {!uiHidden && (
        <>
          <div className="eui-play-hide" hidden={fullScreen && !entry}>
            <SceneTopbar
              logsOpen={logsOpen}
              onToggleLogs={toggleLogs}
              project={props.params.get('project')}
              entry={entry}
              playing={playing}
              fullScreen={fullScreen}
            />
          </div>
          <PublishOutcomeToast />
          <App playing={fullScreen} />
          <div className="eui-play-hide" hidden={fullScreen && !logsInPlay}>
            <LogsDrawer open={logsOpen} initialTab={logsAsk.tab} openKey={logsAsk.n} onClose={closeLogs} />
          </div>
        </>
      )}
      {playing && (
        <PlayStop onLogs={() => openLogs('scene')} overLogs={logsOpen && logsInPlay} stop={!entry || uiHidden}>
          <PlayZones />
          <PlayGame onLogs={() => openLogs('scene')} logsLink={false} />
          <SimulatedPlayers />
        </PlayStop>
      )}
      {uiHidden && !playing && (
        <button className="eui-ui-restore" onClick={toggleUiHidden}>
          Press <kbd>{keyCombo(MOD, 'U')}</kbd> to show the editor
        </button>
      )}
    </>
  )
}

// Covers the viewport while the engine compiles/loads the scene. Shows live
// build/scene logs so a stall or error is visible, never a frozen screen.
function EngineInitOverlay(): JSX.Element {
  const status = useStore(() => state.status)
  const [logs, setLogs] = useState<string[]>([])
  const pre = useRef<HTMLPreElement>(null)
  useEffect(() => {
    const shell = window.editorShell
    let live = true
    if (shell !== undefined) {
      void shell.getState().then((s) => live && setLogs(s.logs.slice(-60)))
      shell.onStackLog((line) => setLogs((prev) => [...prev.slice(-60), line]))
    }
    // also surface the engine's own scene console as it boots
    const poll = setInterval(() => {
      cmd.sceneLogs(40)
        .then((r) => {
          if (live && r && !r.includes('no logs')) setLogs((prev) => [...prev.slice(-40), ...r.split('\n').slice(-6)])
        })
        .catch((e) => log.debug('sceneLogs poll failed', e))
    }, 2500)
    return () => {
      live = false
      clearInterval(poll)
    }
  }, [])
  useEffect(() => {
    if (pre.current !== null) pre.current.scrollTop = pre.current.scrollHeight
  }, [logs])
  // Logs are noise during a normal boot — show only the spinner + status. Reveal
  // them once the scene errors, and also after a few quiet seconds: a scene whose
  // code crashed looks exactly like a slow one until the inspector's 90s deadline,
  // and the logs are what say which it is.
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_BOOT_HINT_MS)
    return () => clearTimeout(t)
  }, [])
  const showLogs = status === 'error' || status === 'scene-broken' || slow
  return (
    <div className="eui-loading">
      <div className="eui-loading-card">
        <Spinner size="xl" />
        <div className="eui-loading-title">{statusLabel()}</div>
        {status === 'error' && state.error !== '' && (
          <div className="eui-loading-sub">{state.error}</div>
        )}
        {showLogs && (
          <pre ref={pre} className="eui-loading-log">
            {logs.length > 0 ? logs.map(stripAnsi).join('\n') : '…'}
          </pre>
        )}
        {/* This overlay covers the topbar, so without its own exit a scene that
            never finishes loading can only be escaped by quitting the app. */}
        <BackButton />
      </div>
    </div>
  )
}

// The creator's own code is broken (TS error or a crash at load) — the scene
// cannot load until they fix it, so say exactly that, with the compiler's own
// error lines. No spinner: nothing is in progress. The dev server rebuilds and
// the engine hot-reloads on save, so recovery is automatic — scene-health
// clears and the normal loading flow resumes on its own.
function SceneCodeErrorOverlay(props: { health: SceneHealth; project: string | null }): JSX.Element {
  return (
    <div className="eui-loading">
      <div className="eui-loading-card">
        <div className="eui-loading-x"><DclAlert size="xl" /></div>
        <div className="eui-loading-title">
          {props.health.kind === 'build' ? 'Your scene has a code error' : 'Your scene’s code crashed'}
        </div>
        <div className="eui-loading-sub">
          Fix the file and save — the scene rebuilds and loads again automatically.
        </div>
        <pre className="eui-loading-log err">{props.health.lines.join('\n')}</pre>
        {/* manual backstop for when the automatic path doesn't fire (older
            scene toolchains whose dev server died with the error) */}
        {props.project !== null && window.editorShell !== undefined && (
          <Button variant="secondary" size="lg" onClick={() => void window.editorShell?.openProject(props.project as string)}>
            Try again
          </Button>
        )}
        <BackButton />
      </div>
    </div>
  )
}

// The scene broke while the editor was open (a save introduced a TS error, or
// the reloaded bundle crashed). Editing still works — the editor operates on
// the frozen snapshot — so this is a banner, not an overlay: say what broke,
// link the logs, and let scene-health clear it when the fix compiles. The
// health object's identity is stable for identical errors, so a dismissal
// naturally holds until a different error appears.
function SceneHealthBanner(props: { health: SceneHealth; onLogs: () => void }): JSX.Element | null {
  const [dismissed, setDismissed] = useState<SceneHealth | null>(null)
  if (dismissed === props.health) return null
  const where = errorLocation(props.health)
  return (
    <div className="eui-stall-notice bottom">
      <span className="ic error"><DclAlert /></span>
      <div className="msg">
        <b>{props.health.kind === 'build' ? 'Your scene has a code error.' : 'Your scene’s code crashed.'}</b>
        <span>
          {props.health.lines[0]}
          {' — '}
          {props.health.kind === 'build'
            ? 'the running scene keeps the last working build until you fix it.'
            : 'fix the file and save — the scene reloads automatically.'}
        </span>
      </div>
      {where !== null && window.editorShell !== undefined && (
        <LinkButton className="act" onClick={() => openCodeAt(where.path, where.line)}>
          {baseName(where.path)}:{where.line}
        </LinkButton>
      )}
      <LinkButton className="act" onClick={props.onLogs}>View logs</LinkButton>
      <button className="eui-stall-x" onClick={() => setDismissed(props.health)} {...labelTip('Dismiss')}><DclClose size="sm" /></button>
    </div>
  )
}

// Non-blocking banner shown when the inspector stalled but the engine view was
// revealed anyway — explains the empty panels and links to the logs.
function InspectorStallNotice(props: { onLogs: () => void }): JSX.Element {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return <></>
  return (
    <div className="eui-stall-notice">
      <span className="ic"><DclWarning /></span>
      <div className="msg">
        <b>Editor tools couldn’t load for this scene.</b>
        <span>The live view is shown, but the hierarchy and inspector didn’t attach. Reloading the editor usually fixes this.</span>
      </div>
      <LinkButton className="act" onClick={reloadEditor}>Reload editor</LinkButton>
      <LinkButton className="act" onClick={props.onLogs}>View logs</LinkButton>
      <button className="eui-stall-x" onClick={() => setDismissed(true)} {...labelTip('Dismiss')}><DclClose size="sm" /></button>
    </div>
  )
}

function statusLabel(): string {
  switch (state.status) {
    case 'logging-in':
      return 'Connecting to scene…'
    case 'loading-snapshot':
      return 'Loading scene…'
    case 'error':
      return 'Scene error — see logs'
    case 'scene-broken':
      return 'This scene’s code crashed — see the logs below'
    default:
      return 'Starting engine…'
  }
}
