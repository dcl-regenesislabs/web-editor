import { BACKGROUND_SKIPPED, BACKGROUND_TIMEOUT, MOBILE_VIEW_CANNOT_OPEN, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_SKIPPED,
  editorToolDeadlineMs, editorToolTimeoutMessage, type BrowserToolCall, type ValidationSample } from '@dcl-editor/contract'
import { childCounts } from '@ui/ai/child-batches'
import { withSceneTiming, withValidationClock } from '@ui/engine/validation-delay'
import { log } from '@ui/log'

function stuckCause(): string {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return BACKGROUND_TIMEOUT
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'the browser is offline'
  return 'the editor may have reloaded the scene, or the engine is busy'
}

type Execute = (call: BrowserToolCall, signal: AbortSignal) => Promise<string>

// A successful background call costs no retry budget. A stop still gets a chance to clean up after a stuck start.
export function turnTools() {
  const stalled = new Set<string>()
  let dismissed = false
  let opening: Promise<boolean> | undefined
  return async (execute: Execute, call: BrowserToolCall, signal: AbortSignal, report?: (sample: ValidationSample) => void): Promise<string> => {
    signal.throwIfAborted()
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    if (!hidden) stalled.clear()
    const key = call.tool === 'playtest' && call.args.action === 'stop' ? 'stop' : call.tool
    if (stalled.has(key)) throw new Error(BACKGROUND_SKIPPED)
    if (call.args.preparePhone === true && !dismissed && !hidden && !opening && typeof window !== 'undefined') {
      const shell = window.editorShell
      if (shell?.phonePreview && shell.capturePhonePreview && shell.phonePreviewState?.().mode === 'closed') {
        opening = shell.phonePreview('embedded', signal).then(result => result.ok, error => {
          log.warn('could not start the requested mobile preview', error)
          return false
        })
      }
    }
    if (opening && call.tool === 'view' && call.args.target === 'mobile') {
      const opened = await opening
      opening = undefined
      signal.throwIfAborted()
      if (!opened) throw new Error(MOBILE_VIEW_CANNOT_OPEN)
      const mode = window.editorShell?.phonePreviewState?.().mode
      dismissed = mode !== 'embedded' && mode !== 'tab'
    }
    if (dismissed && call.tool === 'view' && call.args.target === 'mobile') {
      const mode = typeof window === 'undefined' ? undefined : window.editorShell?.phonePreviewState?.().mode
      if (mode !== 'embedded' && mode !== 'tab') throw new Error(MOBILE_VIEW_SKIPPED)
      dismissed = false
    }
    try {
      const run = () => withDeadline(execute, call, signal)
      if (call.tool === 'scene_request' && report) {
        let active: AbortSignal | undefined
        const timed = () => withDeadline((request, inner) => {
          active = inner
          return execute(request, inner)
        }, call, signal)
        return await withSceneTiming(timed, sample => {
          const children = active && childCounts(active)
          report(children ? { ...sample, children: { ...children } } : sample)
        })
      }
      return await (call.tool === 'build' || call.tool === 'playtest' || call.tool === 'mobile_check' ? withValidationClock(run, report) : run())
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === MOBILE_VIEW_INTERRUPTED) dismissed = true
        if (error instanceof BackgroundTimeout && (call.tool === 'build' || call.tool === 'playtest')) stalled.add(key)
      }
      throw error
    }
  }
}

class BackgroundTimeout extends Error {}
const STOP_GRACE_MS = 1000

// A call stuck in the editor would hold the tool queue and the turn until the service gave up: past its deadline it
// ends with the likely cause, and the work it started is told to stop. A cancelled turn still waits for the work to
// wind down, so the next turn's tools never run beside it.
function withDeadline(execute: Execute, call: BrowserToolCall, signal: AbortSignal): Promise<string> {
  const ms = editorToolDeadlineMs(call.tool, call.args)
  if (ms === undefined) return execute(call, signal)
  const inner = new AbortController()
  const forward = (): void => inner.abort(signal.reason)
  signal.addEventListener('abort', forward, { once: true })
  if (signal.aborted) forward()
  let timer: ReturnType<typeof setTimeout> | undefined
  return new Promise<string>((resolve, reject) => {
    let timedOut: Error | null = null
    const running = execute(call, inner.signal)
    running.then(resolve, (error: unknown) => reject(timedOut ?? error))
    timer = setTimeout(() => {
      const cause = stuckCause()
      console.warn('[assistant] gave up on a tool call', call.tool, `after ${ms / 1000} s:`, cause)
      const message = editorToolTimeoutMessage(call.tool, ms, cause)
      timedOut = cause === BACKGROUND_TIMEOUT ? new BackgroundTimeout(message) : new Error(message)
      inner.abort(timedOut)
      // work that stops when told (a batch between requests) answers with what it did; stuck work does not
      const stuck = timedOut
      setTimeout(() => reject(stuck), STOP_GRACE_MS)
    }, ms)
  }).finally(() => {
    clearTimeout(timer)
    signal.removeEventListener('abort', forward)
  })
}
