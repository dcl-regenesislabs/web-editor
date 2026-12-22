import { MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_UNSUPPORTED } from '@dcl-editor/contract'
import type { EditorShell, PhonePreviewCapture } from '@dcl-editor/contract'
import { phoneHerePath } from '../features/preview/phone-menu'

// The runtime reports ready when loading ends, then fades its loading screen out over the game for a second: wait two.
const LOADING_FADE_MS = 2_000

export async function captureMobileView(openIfClosed: boolean, signal: AbortSignal): Promise<PhonePreviewCapture> {
  signal.throwIfAborted()
  const shell = window.editorShell
  if (shell?.capturePhonePreview === undefined) throw new Error(MOBILE_VIEW_UNSUPPORTED)
  if (shell.phonePreviewState?.().mode === 'closed' && openIfClosed) {
    const opened = await shell.phonePreview?.('embedded')
    signal.throwIfAborted()
    if (!opened?.ok) throw new Error(`${MOBILE_VIEW_CANNOT_OPEN} Check ${phoneHerePath()}.`)
  }
  const loading = shell.phonePreviewState?.().ready !== true
  await waitForPreview(shell, signal)
  if (loading) await loadingFade(signal)
  return shell.capturePhonePreview(signal)
}

function loadingFade(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, LOADING_FADE_MS)
    const abort = (): void => { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function waitForPreview(shell: EditorShell, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let unsubscribe = (): void => {}
    const finish = (error?: Error): void => {
      clearTimeout(timeout)
      unsubscribe()
      signal.removeEventListener('abort', abort)
      if (error === undefined) resolve()
      else reject(error)
    }
    const check = (): void => {
      const preview = shell.phonePreviewState?.()
      if (preview === undefined || preview.mode === 'closed') finish(new Error(`Open ${phoneHerePath()} before taking a mobile picture.`))
      else if (preview.ready) finish()
    }
    const abort = (): void => finish(signal.reason instanceof Error ? signal.reason : new Error('Mobile capture cancelled.'))
    const timeout = setTimeout(() => finish(new Error('The mobile preview is still loading. Retry when it is ready.')), 60_000)
    unsubscribe = shell.onPhonePreviewState?.(check) ?? unsubscribe
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    else check()
  })
}
