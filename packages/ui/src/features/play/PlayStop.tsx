import type { ReactNode } from 'react'
import { state } from '@scene/state'
import { playback, uiStop } from '../../actions/playback'
import { uiSetPlayInspect } from '../../actions/viewport'
import { useStore } from '../../core/store'
import { cx } from '../../ds/cx'
import { labelTip } from '../../ds'
import { IconStopPlay } from '../../icons'
import { aiStore } from '../../panels/ai-store'
import { advancedOffered, entryMode } from '../editor/entry-mode'

// The editor chrome left while playing: the game's state beside a way out. The scene's
// own UI owns the rest of the screen. `stop` is false where the top bar holds the way
// back to editing (SceneTopbar.tsx). Simple mode has no logs to offer: what they say is the assistant's.
export function PlayStop(props: { onLogs: () => void; overLogs?: boolean; stop: boolean; children?: ReactNode }): JSX.Element {
  const inspecting = useStore(() => state.playInspect)
  const simple = useStore(entryMode)
  const interrupted = useStore(() => aiStore.turnRunning && playback.by === 'creator') && simple
  return (
    <div className={cx('eui-play-bar', props.overLogs === true && 'over-logs', simple && 'simple')}>
      {props.children}
      <span className="eui-play-note">
        {interrupted
          ? 'The assistant is still working: things may be half-made, and it takes you back to Edit when it needs the scene'
          : 'Playing — changes won’t be saved'}
      </span>
      {/* inspecting is the whole editor over the game */}
      {advancedOffered() && (
        <button
          className="eui-play-btn"
          aria-pressed={inspecting}
          {...labelTip(inspecting ? 'Back to the full-screen game' : 'Show the editor over the running game. Changes revert on Stop')}
          onClick={() => uiSetPlayInspect(!inspecting)}
        >
          Inspect
        </button>
      )}
      {!simple && (
        <button className="eui-play-btn" {...labelTip('Scene and server logs')} onClick={props.onLogs}>
          Logs
        </button>
      )}
      {props.stop && (
        <button
          className="eui-play-btn stop"
          {...labelTip(simple ? 'Back to editing. The scene starts over (F5)' : 'Playing — changes won’t be saved. Stop to go back to editing (F5)')}
          onClick={() => void uiStop()}
        >
          <IconStopPlay />
          {simple ? 'Edit' : 'Stop'}
          <kbd className="eui-kbd">F5</kbd>
        </button>
      )}
    </div>
  )
}
