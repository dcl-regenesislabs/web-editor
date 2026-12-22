import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import type { PhoneLink } from '@dcl-editor/contract'
import { Button, LinkButton, Modal, Spinner, copyText } from '../../ds'
import { registerCss } from '../../ds/styles/registry'
import { log } from '../../log'
import { PHONE_MENU } from './phone-menu'
import css from './preview.css?inline'

registerCss('features/preview', 'features', css)

const QR_ALT = 'QR code to open the scene in the Decentraland app'

const problem = (link: Extract<PhoneLink, { ok: false }>): string =>
  link.reason === 'no-scene' ? 'The scene is still starting. Try again in a moment.' : link.message ?? 'The phone link couldn’t open on this page.'

// The scene as it is now, on the creator's phone: a QR of the app's preview link. The link
// lives as long as this tab keeps the scene open, and each build reloads it on the phone.
export function PhoneLinkModal(props: { simple?: boolean; onClose: () => void }): JSX.Element {
  const simple = props.simple === true
  const [link, setLink] = useState<PhoneLink | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    const ask = window.editorShell?.phoneLink
    setLink(null)
    if (ask === undefined) setLink({ ok: false, reason: 'unavailable' })
    else void ask().then((value) => live && setLink(value), (error: unknown) => {
      log.warn('could not open the phone link', error)
      if (live) setLink({ ok: false, reason: 'unavailable' })
    })
    return () => { live = false }
  }, [tries])
  useEffect(() => {
    if (link?.ok !== true) return
    let live = true
    // Simple mode's card is the white margin; the least error correction gives the fewest, largest dots
    QRCode.toDataURL(link.link, simple ? { scale: 12, margin: 0, errorCorrectionLevel: 'L' } : { width: 360, margin: 2 }).then(
      (src) => live && setQr(src),
      (error: unknown) => log.warn('could not draw the phone QR', error)
    )
    return () => { live = false }
  }, [link, simple])
  if (simple) {
    return (
      <Modal title={PHONE_MENU.simple.app} size="sm" onClose={props.onClose} closeX>
        <div className="eui-phone-link">
          {link?.ok === false ? (
            <>
              <p className="eui-phone-link-note">{problem(link)}</p>
              <Button variant="secondary" size="md" onClick={() => setTries((n) => n + 1)}>Try again</Button>
            </>
          ) : (
            <>
              <div className="eui-phone-link-qr">{link !== null && qr !== null ? <img src={qr} alt={QR_ALT} /> : <Spinner />}</div>
              <p className="eui-phone-link-lead">Scan it with your phone’s camera</p>
              <p className="eui-phone-link-note">It opens in the Decentraland app. Keep this tab open.</p>
              {link !== null && <LinkInstead link={link.link} />}
            </>
          )}
        </div>
      </Modal>
    )
  }
  return (
    <Modal title="Preview on your phone" size="sm" onClose={props.onClose} closeX>
      {link === null && <Spinner />}
      {link?.ok === false && <p>{problem(link)}</p>}
      {link?.ok === true && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          {qr !== null && <img src={qr} alt={QR_ALT} style={{ width: 220, height: 220, background: '#fff', borderRadius: 8 }} />}
          <p style={{ margin: 0, textAlign: 'center' }}>
            Scan it with the Decentraland app on your phone. It follows every change while this tab stays open.
          </p>
          <p style={{ margin: 0, fontSize: 'var(--fs-sm)', wordBreak: 'break-all', userSelect: 'text' }}>{link.link}</p>
        </div>
      )}
    </Modal>
  )
}

// The way in for a phone whose camera is no help. The link itself is long and says nothing, so it is never written out.
function LinkInstead(props: { link: string }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <div className="eui-phone-link-instead">
      {open ? (
        <Button variant="secondary" size="md" onClick={() => copyText(props.link, () => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</Button>
      ) : (
        <LinkButton onClick={() => setOpen(true)}>Can’t scan it?</LinkButton>
      )}
    </div>
  )
}
