import { useState, type ReactNode } from 'react'
import type { OpenPreview } from '@dcl-editor/contract'
import { MenuItem } from '../../ds'

export const PhoneIcon = (): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <rect x="4.5" y="1.5" width="7" height="13" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
    <path d="M7 12.5h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

const ChevronDownIcon = (): JSX.Element => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
    <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// The two ways to see the scene on a phone, the same in both modes so they cannot drift: the
// simulator in this tab, and the QR that opens it in the Decentraland app when the shell can
// tunnel it there. Only the trigger's face differs.
export function PreviewMenu(props: { trigger: ReactNode; tip?: string; onPhoneLink: () => void }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [fail, setFail] = useState<Extract<OpenPreview, { ok: false }>['reason'] | null>(null)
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
        <ChevronDownIcon />
      </button>
      {open && (
        <>
          <div className="eui-topbar-scrim" onClick={() => setOpen(false)} />
          <div className="eui-ctx eui-topbar-menu">
            <MenuItem icon={<PhoneIcon />} onClick={asPhone}>
              As a phone
            </MenuItem>
            {shell?.phoneLink !== undefined && (
              <MenuItem icon={<PhoneIcon />} onClick={() => { setOpen(false); props.onPhoneLink() }}>
                On your phone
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
