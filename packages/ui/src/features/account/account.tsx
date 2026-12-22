// Account presence in the topbar, built on the shared auth store (auth.ts).
// All DS-reuse: .eui-ctx/.eui-menu-item, useOutsideClose.
import { useRef, useState } from 'react'
import { labelTip, useOutsideClose } from '../../ds'
import { useAuth, type AuthState } from './auth'

export const shortWallet = (w: string): string => `${w.slice(0, 6)}…${w.slice(-4)}`

const PersonIcon = (): JSX.Element => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="5" r="2.6" stroke="currentColor" strokeWidth="1.4" />
    <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

function Avatar(props: { face: string | null; size: number }): JSX.Element {
  const style = { width: props.size, height: props.size }
  return props.face !== null ? (
    <img className="eui-avatar" src={props.face} crossOrigin="anonymous" alt="" style={style} />
  ) : (
    <span className="eui-avatar fallback" style={style}>
      ◆
    </span>
  )
}

function AccountMenu(props: { auth: AuthState; onAccount?: () => void; onClose: () => void }): JSX.Element {
  const { auth } = props
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    if (auth.wallet === null) return
    void navigator.clipboard?.writeText(auth.wallet).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    })
  }
  return (
    <div className="eui-ctx eui-account-menu" onClick={(e) => e.stopPropagation()}>
      <div className="eui-account-menu-id">
        <Avatar face={auth.profile?.face256 ?? null} size={36} />
        <div className="meta">
          <span className="nm">{auth.profile?.name !== undefined && auth.profile.name !== '' ? auth.profile.name : 'Decentraland account'}</span>
          <span className="wa">{auth.wallet !== null ? shortWallet(auth.wallet) : ''}</span>
        </div>
      </div>
      <div className="eui-menu-sep" />
      <button className="eui-menu-item" onClick={copy}>{copied ? 'Copied ✓' : 'Copy wallet address'}</button>
      {props.onAccount !== undefined && (
        <button
          className="eui-menu-item"
          onClick={() => {
            props.onClose()
            props.onAccount?.()
          }}
        >
          Account
        </button>
      )}
    </div>
  )
}

// The persistent badge — the top-right corner of every screen (the round avatar
// with its menu when signed in, a signed-out chip when not). `sm` is the
// in-scene topbar, whose row of 38px controls it has to sit inside; `lg` is a
// screen corner with no row to match, where the avatar is the account.
const AVATAR_FACE = { sm: 34, lg: 42 }
export function AccountBadge(props: { size?: 'sm' | 'lg'; onAccount?: () => void }): JSX.Element {
  const auth = useAuth()
  const size = props.size ?? 'sm'
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useOutsideClose(open, ref, () => setOpen(false))

  if (auth.wallet !== null) {
    const menu = open && <AccountMenu auth={auth} onAccount={props.onAccount} onClose={() => setOpen(false)} />
    return (
      <div className="eui-topbar-menu-wrap" ref={ref}>
        <button
          className={`eui-topbar-avatar ${size} ${open ? 'on' : ''}`}
          {...labelTip(auth.profile?.name !== undefined && auth.profile.name !== '' ? auth.profile.name : shortWallet(auth.wallet))}
          onClick={() => setOpen((v) => !v)}
        >
          <Avatar face={auth.profile?.face256 ?? null} size={AVATAR_FACE[size]} />
        </button>
        {menu}
      </div>
    )
  }

  return (
    <span className={`eui-topbar-signin ${size}`} data-tip="Not signed in. Sign in to Decentraland to publish.">
      <PersonIcon />
      <span>Signed out</span>
    </span>
  )
}
