import { previewTouchRequest, type PhonePreviewState, type PreviewCaptureSignal, type PreviewTouchRequest, type PreviewTouchResult } from '@dcl-editor/contract'

export function createPreviewTouch(state: () => PhonePreviewState, send: (message: Record<string, unknown>) => void) {
  let pending: { id: string; resolve(value: PreviewTouchResult): void; reject(error: Error): void } | null = null
  const cancel = (reason: string): void => {
    if (pending === null) return
    send({ type: 'touch-cancel', requestId: pending.id })
    pending.reject(new Error(reason))
  }
  return {
    cancel,
    receive(message: Record<string, unknown>): void {
      if (pending === null || message.type !== 'touch-result' || message.requestId !== pending.id) return
      if (typeof message.error === 'string') { pending.reject(new Error(message.error)); return }
      const { startedAtMs, endedAtMs, touches } = message
      if (typeof startedAtMs !== 'number' || !Number.isFinite(startedAtMs) || typeof endedAtMs !== 'number' || !Number.isFinite(endedAtMs) ||
        endedAtMs < startedAtMs || touches !== 1 && touches !== 2) pending.reject(new Error('The mobile preview sent an invalid touch result.'))
      else pending.resolve({ startedAtMs, endedAtMs, touches })
    },
    touch(request: PreviewTouchRequest, signal: PreviewCaptureSignal): Promise<PreviewTouchResult> {
      signal.throwIfAborted()
      const gesture = previewTouchRequest({ ...request })
      const preview = state()
      if (!preview.ready || preview.mode === 'closed' || preview.mode === 'minimized') throw new Error('Open or restore the mobile preview and inspect it before sending touches.')
      if (pending !== null) throw new Error('Another mobile touch is still running.')
      return new Promise((resolve, reject) => {
        const id = crypto.randomUUID()
        const finish = (): void => {
          clearTimeout(timer)
          signal.removeEventListener('abort', abort)
          pending = null
        }
        const abort = (): void => cancel('Mobile touch cancelled; release requested.')
        const timer = setTimeout(() => cancel('The mobile preview did not confirm release. Inspect it before repeating the action.'), gesture.durationMs + 5000)
        pending = {
          id,
          resolve(value) { finish(); resolve(value) },
          reject(error) { finish(); reject(error) }
        }
        signal.addEventListener('abort', abort, { once: true })
        try { signal.throwIfAborted(); send({ type: 'touch', requestId: id, ...gesture }) }
        catch (error) { finish(); reject(error) }
      })
    }
  }
}
