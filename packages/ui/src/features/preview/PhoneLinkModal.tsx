import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import type { PhoneLink } from '@dcl-editor/contract'
import { Button, Modal, Spinner, copyText } from '../../ds'
import { log } from '../../log'
import { PHONE_MENU } from './phone-menu'

// The scene as it is now, on the creator's phone: a QR of the app's preview link. The link
// lives as long as this tab keeps the scene open, and each build reloads it on the phone.
export function PhoneLinkModal(props: { simple?: boolean; onClose: () => void }): JSX.Element {
  const [link, setLink] = useState<PhoneLink | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let live = true
    const ask = window.editorShell?.phoneLink
    if (ask === undefined) setLink({ ok: false, reason: 'unavailable' })
    else void ask().then((value) => live && setLink(value), (error: unknown) => {
      log.warn('could not open the phone link', error)
      if (live) setLink({ ok: false, reason: 'unavailable' })
    })
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (link?.ok !== true) return
    let live = true
    QRCode.toDataURL(link.link, { width: 360, margin: 2 }).then(
      (src) => live && setQr(src),
      (error: unknown) => log.warn('could not draw the phone QR', error)
    )
    return () => { live = false }
  }, [link])
  return (
    <Modal title={props.simple === true ? PHONE_MENU.simple.app : 'Preview on your phone'} size="sm" onClose={props.onClose} closeX>
      {link === null && <Spinner />}
      {link?.ok === false && (
        <p>
          {link.reason === 'no-scene' ? 'The scene is still starting. Try again in a moment.' : link.message ?? 'The phone link couldn’t open on this page.'}
        </p>
      )}
      {link?.ok === true && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          {qr !== null && <img src={qr} alt="QR code to open the scene in the Decentraland app" style={{ width: 220, height: 220, background: '#fff', borderRadius: 8 }} />}
          <p style={{ margin: 0, textAlign: 'center' }}>
            {props.simple === true
              ? 'Scan it to open your scene in the Decentraland app. Your changes show up there while this tab stays open.'
              : 'Scan it with the Decentraland app on your phone. It follows every change while this tab stays open.'}
          </p>
          {props.simple === true ? (
            <Button variant="secondary" size="md" onClick={() => copyText(link.link, () => setCopied(true))}>{copied ? 'Copied' : 'Copy link'}</Button>
          ) : (
            <p style={{ margin: 0, fontSize: 'var(--fs-sm)', wordBreak: 'break-all', userSelect: 'text' }}>{link.link}</p>
          )}
        </div>
      )}
    </Modal>
  )
}
