import { useState, type ReactNode } from 'react'
import type { OpenPreview } from '@dcl-editor/contract'
import { MenuItem } from '../../ds'
import { DclChevronDown, DclPhone } from '../../dcl-icons'
import { IconQr } from '../../icons'
import { PHONE_MENU } from '../preview/phone-menu'

// The two ways to see the scene on a phone, the same in both modes so they cannot drift: the
// simulator in this tab, and the QR that opens it in the Decentraland app when the shell can
// tunnel it there. Only the words and the trigger's face differ.
export function PreviewMenu(props: { trigger: ReactNode; tip?: string; simple?: boolean; onPhoneLink: () => void }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [fail, setFail] = useState<Extract<OpenPreview, { ok: false }>['reason'] | null>(null)
  const menu = props.simple === true ? PHONE_MENU.simple : PHONE_MENU.whole
  const shell = window.editorShell
  const phone = shell?.phonePreview
  if (phone === undefined) return null
  const asPhone = (): void => {
    void phone('embedded').then((r) => {
      if (r.ok) setOpen(false)
      else setFail(r.reason)
    })
  }
  return (
    <div className="eui-topbar-menu-wrap">
      <button
        className={`eui-topbar-btn wide ${open ? 'on' : ''}`}
        data-tip={props.tip}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setFail(null) // a stale failure note must not survive a re-open
          setOpen((v) => !v)
        }}
      >
        {props.trigger}
        <DclChevronDown size="sm" />
      </button>
      {open && (
        <>
          <div className="eui-topbar-scrim" onClick={() => setOpen(false)} />
          <div className="eui-ctx roomy eui-topbar-menu">
            <MenuItem icon={<DclPhone />} sub={menu.hereSub} onClick={asPhone}>
              {menu.here}
            </MenuItem>
            {shell?.phoneLink !== undefined && (
              <MenuItem icon={props.simple === true ? <IconQr /> : <DclPhone />} sub={menu.appSub} onClick={() => { setOpen(false); props.onPhoneLink() }}>
                {menu.app}
              </MenuItem>
            )}
            {fail === 'no-scene' && (
              <span className="eui-menu-note eui-topbar-note">The scene is still starting. Try again in a moment.</span>
            )}
            {fail === 'unavailable' && (
              <span className="eui-menu-note eui-topbar-note">The phone preview couldn’t open on this page.</span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
