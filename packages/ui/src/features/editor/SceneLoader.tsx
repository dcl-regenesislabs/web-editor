import { useEffect, useRef, useState } from 'react'
import { DOWNLOADING_SCENE, type ServersReady } from '@dcl-editor/contract'
import { Button, Spinner } from '../../ds'
import { DclAlert } from '../../dcl-icons'
import { useStore } from '../../core/store'
import { AiPanel } from '../../panels/AiPanel'
import { aiStore, openCodeAt } from '../../panels/ai-store'
import { BackButton } from './BackButton'
import { Editor } from './Editor'
import { entryMode } from './entry-mode'
import { errorLocation, stripAnsi, useSceneHealth } from './scene-health'
import { SceneOpening, type OpeningScene } from './SceneOpening'

// Scene-loading lifecycle: the page lands here (with ?project, no realm) while
// main starts the scene servers. Streams build logs; on servers-ready it mounts
// the editor (iframe in background, engine-init overlay until ready); on error
// it shows the failure + logs instead of a frozen screen. In Simple mode one screen covers
// both waits (SceneOpening).
export function SceneLoader(props: { project: string }): JSX.Element {
  const shell = window.editorShell
  const [ready, setReady] = useState<ServersReady | null>(null)
  // each push is a new preview of the project (a relaunch after its parcels changed), which the editor
  // puts the engine on; the pull only stands in for a push this page missed
  const [session, setSession] = useState(0)
  const applied = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  // the id is a slug the creator never typed: name the scene by its title
  const [scene, setScene] = useState<OpeningScene | null>(null)
  const entry = useStore(entryMode)
  const pre = useRef<HTMLPreElement>(null)
  // A code error in the scene stops the first build, so nothing rebuilds on its
  // own: this screen needs an explicit Try again, unlike the in-editor flow where
  // a rebuild lands on save.
  const health = useSceneHealth()
  const studio = useStore(() => aiStore.mode === 'studio')
  useEffect(() => {
    if (shell === undefined) return
    const apply = (info: ServersReady): void => {
      applied.current = true
      setSession((n) => n + 1)
      setReady(info)
    }
    void shell.getState().then((s) => {
      setLogs(s.logs.slice(-80))
      const project = s.projects.find((p) => p.path === props.project)
      setScene({ title: project?.title ?? 'Your scene', thumbnail: project?.thumbnail ?? null })
    })
    shell.onStackLog((line) => setLogs((prev) => [...prev.slice(-200), line]))
    shell.onServersReady?.(apply)
    shell.onServersError?.((msg) => setError(msg))
    // On a reload the servers are already up but the push won't re-fire — pull
    // the cached payload. Null on first load; the push above delivers it then.
    void shell.requestReady?.().then((info) => {
      if (info !== null && info !== undefined && !applied.current) apply(info)
    })
  }, [])
  useEffect(() => {
    if (pre.current !== null) pre.current.scrollTop = pre.current.scrollHeight
  }, [logs])

  // the last line only: an older download's is still in the log
  const last = logs[logs.length - 1]
  const opening = entry && (
    <SceneOpening
      project={props.project}
      scene={scene}
      progress={last?.startsWith(DOWNLOADING_SCENE) ? last : null}
      opened={ready !== null}
    />
  )
  if (ready !== null) {
    const p = new URLSearchParams()
    p.set('realm', ready.realm)
    p.set('systemScene', ready.systemScene)
    p.set('position', ready.position)
    if (ready.spawn !== '') p.set('spawn', ready.spawn)
    if (ready.spawnPoints !== '[]') p.set('spawnPoints', ready.spawnPoints)
    p.set('project', props.project)
    return (
      <>
        <Editor params={p} preview={session} />
        {opening}
      </>
    )
  }
  if (entry && error === null) return <>{null}{opening}</>
  // the creator's own code stopped the server — lead with their error, not ours
  const codeError = error !== null && health !== null
  // the project stays open after a failed first build, so its code can be fixed here
  const where = codeError ? errorLocation(health) : null
  if (studio && error !== null) {
    return (
      <div className="eui-loading-studio">
        <AiPanel shown fill height={360} failedBuild />
      </div>
    )
  }
  // a scene that is only on the account is fetched first: say how far along it is
  const downloading = [...logs].reverse().find((line) => line.startsWith('Downloading'))
  return (
    <div className="eui-loading">
      <div className="eui-loading-card">
        {error === null ? <Spinner size="xl" /> : <div className="eui-loading-x"><DclAlert size="xl" /></div>}
        <div className="eui-loading-title">
          {error === null
            ? `Starting ${scene?.title ?? 'your scene'}…`
            : codeError
              ? 'Your scene has a code error'
              : 'Failed to start the scene'}
        </div>
        <div className="eui-loading-sub">
          {error === null
            ? (downloading ?? 'Building the scene.')
            : codeError
              ? 'The scene can’t build until it’s fixed. Fix the file, then try again.'
              : error}
        </div>
        {codeError && <pre className="eui-loading-log err">{health.lines.join('\n')}</pre>}
        {error !== null && !codeError && (
          <pre ref={pre} className="eui-loading-log">
            {logs.length > 0 ? logs.map(stripAnsi).join('\n') : '…'}
          </pre>
        )}
        {where !== null && (
          <Button variant="primary" size="lg" onClick={() => openCodeAt(where.path, where.line)}>
            Open the code
          </Button>
        )}
        {error !== null && (
          <Button variant="secondary" size="lg" onClick={() => void shell?.openProject(props.project)}>
            Try again
          </Button>
        )}
        <BackButton />
      </div>
    </div>
  )
}
