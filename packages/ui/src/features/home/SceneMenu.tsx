import type { EditorShell, ProjectInfo, ProjectSync } from '@dcl-editor/contract'
import { canPublish } from '../publish/publish-preflight'

// A scene's menu, from its ⋯ button or a right-click.
export function SceneMenu(props: {
  p: ProjectInfo
  shell: EditorShell
  onOpen: () => void
  onRename: () => void
  onSettings: () => void
  // where the list can show the share dialog
  onShare?: () => void
  onPublish: () => void
  after: (op?: Promise<unknown>) => void
  // a scene put in the shell's own trash, which can be undone
  onTrashed?: () => void
  sync?: ProjectSync
}): JSX.Element {
  const { p, shell, after } = props
  const here = p.missing !== true && p.remoteOnly !== true
  return (
    <div className="eui-ctx eui-scene-menu" onClick={(e) => e.stopPropagation()}>
      {p.remoteOnly === true && (
        <button className="eui-menu-item" onClick={props.onOpen}>Download and open<span className="hint">↵</span></button>
      )}
      {here && (
        <>
          <button className="eui-menu-item" onClick={props.onOpen}>Open<span className="hint">↵</span></button>
          <button className="eui-menu-item" onClick={props.onRename}>Rename</button>
          <button className="eui-menu-item" onClick={() => after(shell.duplicateProject?.(p.path))}>Duplicate</button>
          {shell.exportProject !== undefined && (
            <button className="eui-menu-item" onClick={() => after(shell.exportProject?.(p.path))}>Export as .zip</button>
          )}
          {props.onShare !== undefined && shell.setProjectShared !== undefined && props.sync?.otherAccount !== true && (
            <button className="eui-menu-item" onClick={props.onShare}>Share a copy…</button>
          )}
          {shell.sceneSettings !== undefined && (
            <button className="eui-menu-item" onClick={props.onSettings}>Scene settings…</button>
          )}
          <div className="eui-menu-sep" />
          {canPublish(shell) && (
            <>
              <button className="eui-menu-item" onClick={props.onPublish}>
                {p.world !== null ? `Publish to ${p.world}…` : 'Publish to a world…'}
              </button>
              <div className="eui-menu-sep" />
            </>
          )}
        </>
      )}
      {here && (
        <button
          className="eui-menu-item danger"
          onClick={() =>
            after(
              shell.deleteProject?.(p.path).then((done) => {
                if (done && shell.restoreProject !== undefined) props.onTrashed?.()
              })
            )
          }
        >
          {props.sync?.otherAccount === true ? 'Remove from this device' : 'Move to trash'}
        </button>
      )}
    </div>
  )
}
