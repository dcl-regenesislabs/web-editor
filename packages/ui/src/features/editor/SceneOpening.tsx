import { useEffect, useState } from 'react'
import { state } from '@scene/state'
import { getBootPhase, isSettling, isViewportReady } from '../../boot/boot'
import { INSPECTOR_STALL_MS } from '../../config'
import { useStore } from '../../core/store'
import { Button, Spinner } from '../../ds'
import { cx } from '../../ds/cx'
import { BackButton } from './BackButton'
import { useSceneHealth } from './scene-health'

// the camera reaches the avatar about 0.2 s after the scene is paused
const CAMERA_MS = 350
// a scene that draws but is slow to attach is worth more on screen than this is
const LIVE_VIEW_MS = 3_000
// .eui-opening's transition (--dur-mid)
const FADE_MS = 300
const SLOW_MS = 10_000

export interface OpeningScene {
  title: string
  thumbnail: string | null
}

// Simple mode's one loading screen. It is mounted beside the editor rather than in it, so it holds still from the
// open to the scene: the build, the engine's attach and the camera's way to the avatar all happen behind it.
// `opened` is the editor being mounted under it. An error's own screen takes its place.
export function SceneOpening(props: { project: string; scene: OpeningScene | null; progress: string | null; opened: boolean }): JSX.Element | null {
  const { opened, scene } = props
  const attached = useStore(() => getBootPhase() === 'ready' && state.frozen && !isSettling()) && opened
  const live = useStore(isViewportReady) && opened
  const broken = useStore(() => state.status === 'error' || state.status === 'scene-broken')
  const health = useSceneHealth()
  const [stage, setStage] = useState<'up' | 'leaving' | 'gone'>('up')
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (stage !== 'up' || !opened) return
    const timer = setTimeout(() => setStage('leaving'), attached ? CAMERA_MS : live ? LIVE_VIEW_MS : INSPECTOR_STALL_MS)
    return () => clearTimeout(timer)
  }, [stage, opened, attached, live])
  useEffect(() => {
    if (stage !== 'leaving') return
    const timer = setTimeout(() => setStage('gone'), FADE_MS)
    return () => clearTimeout(timer)
  }, [stage])

  const failed = opened && !attached && !live && (broken || health !== null)
  if (stage === 'gone' || failed) return null
  return (
    <div className={cx('eui-opening', stage === 'leaving' && 'leaving')}>
      {/* the name and the picture arrive together, a moment after the screen: nothing is drawn to be moved by them */}
      {scene !== null && (
        <>
          {scene.thumbnail !== null && <img className="eui-opening-thumb" src={scene.thumbnail} alt="" />}
          <div className="eui-opening-title">{scene.title}</div>
          <div className="eui-opening-line" aria-live="polite">
            <Spinner size="sm" />
            {props.progress ?? (slow ? 'This is taking longer than usual' : 'Getting your scene ready')}
          </div>
          {slow && (
            <div className="eui-opening-actions">
              <BackButton />
              <Button variant="secondary" size="lg" onClick={() => void window.editorShell?.openProject(props.project)}>
                Try again
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
