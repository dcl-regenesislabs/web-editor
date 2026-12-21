import { MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_UNSUPPORTED } from '@dcl-editor/contract'
import type { EditorShell, PhonePreviewCapture, PhonePreviewState } from '@dcl-editor/contract'

// The runtime signals readiness before fading out its overlay. A cold capture at two seconds still shows it at 100%.
const LOADING_FADE_MS = 4_000

export async function captureMobileView(openIfClosed: boolean, signal: AbortSignal): Promise<PhonePreviewCapture> {
  signal.throwIfAborted()
  const shell = window.editorShell
  if (shell?.capturePhonePreview === undefined) throw new Error(MOBILE_VIEW_UNSUPPORTED)
  if (shell.phonePreviewState?.().mode === 'closed' && openIfClosed) {
    const opened = await shell.phonePreview?.('embedded')
    signal.throwIfAborted()
    if (!opened?.ok) throw new Error(MOBILE_VIEW_CANNOT_OPEN)
  }
  const initial = shell.phonePreviewState?.()
  if (!initial || initial.mode === 'closed') throw new Error('Open Preview → As a phone before taking a mobile picture.')
  if (!initial.ready || (initial.mode !== 'minimized' && fadeRemaining(initial) > 0)) await waitForPreview(shell, initial, signal)
  signal.throwIfAborted()
  return shell.capturePhonePreview(signal)
}

function fadeRemaining(preview: PhonePreviewState): number {
  return preview.readyAt === undefined ? 0 : Math.max(0, preview.readyAt + LOADING_FADE_MS - performance.now())
}

function waitForPreview(shell: EditorShell, initial: PhonePreviewState, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let unsubscribe = (): void => {}
    let fading = false
    const finish = (error?: Error): void => {
      clearTimeout(timer)
      unsubscribe()
      signal.removeEventListener('abort', abort)
      if (error === undefined) resolve()
      else reject(error)
    }
    const check = (): void => {
      const preview = shell.phonePreviewState?.()
      if (!preview || preview.url !== initial.url || preview.mode === 'closed' || preview.mode === 'minimized') {
        finish(new Error(MOBILE_VIEW_INTERRUPTED))
      } else if (preview.ready && !fading) {
        fading = true
        clearTimeout(timer)
        timer = setTimeout(finish, preview.readyAt === undefined ? LOADING_FADE_MS : fadeRemaining(preview))
      }
    }
    const abort = (): void => finish(signal.reason instanceof Error ? signal.reason : new Error('Mobile capture cancelled.'))
    let timer = setTimeout(() => finish(new Error('The mobile preview is still loading. Retry when it is ready.')), 60_000)
    unsubscribe = shell.onPhonePreviewState?.(check) ?? unsubscribe
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    else check()
  })
}
