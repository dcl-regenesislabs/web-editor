import { previewTouchRequest } from '@dcl-editor/contract'
import { captureMobileView } from './mobile-view'

const now = (): number => performance.timeOrigin + performance.now()
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const finish = (): void => { signal.removeEventListener('abort', abort); resolve() }
    const timer = setTimeout(finish, ms)
    const abort = (): void => { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', abort, { once: true })
  })
}
export async function mobileTouch(args: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
  const request = previewTouchRequest(args)
  if (['platform', 'keys', 'steps', 'check', 'path'].some(key => args[key] !== undefined)) throw new Error('touch operates the actual mobile runtime. Use touches, durationMs and view; desktop steps and game-state checks are separate.')
  if (args.view !== undefined && typeof args.view !== 'boolean') throw new Error('view is true or false.')
  const shell = window.editorShell
  if (!shell?.touchPhonePreview) throw new Error('This editor does not support mobile touch testing.')
  signal.throwIfAborted()
  const controller = new AbortController()
  const abort = (): void => controller.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  type Frame = { requestedAtMs: number; receivedAtMs: number; view?: Awaited<ReturnType<typeof captureMobileView>>; error?: string }
  const capture = async (delay: number): Promise<Frame> => {
    let requestedAtMs = now()
    try {
      await wait(delay, controller.signal)
      requestedAtMs = now()
      const view = await captureMobileView(false, controller.signal)
      return { requestedAtMs, receivedAtMs: now(), view }
    } catch (error) {
      return { requestedAtMs, receivedAtMs: now(), error: error instanceof Error ? error.message : String(error) }
    }
  }
  try {
    const pending = shell.touchPhonePreview(request, controller.signal).then(
      value => ({ value }), (error: unknown) => { controller.abort(error); return { error } }
    )
    // Capture short actions early and stagger phases of repeating motion.
    const shots = args.view === true && request.durationMs >= 500
      ? [Math.min(150, request.durationMs * 0.17), Math.min(730, request.durationMs * 0.43), request.durationMs * 0.733].map(capture)
      : []
    const outcome = await pending
    const frames = await Promise.all(shots)
    if ('error' in outcome) throw outcome.error
    signal.throwIfAborted()
    if (args.view === true) frames.push(await capture(300))
    signal.throwIfAborted()
    const input = outcome.value
    return {
      ok: true, platform: 'mobile-runtime', input,
      frames: frames.map(frame => ({ ...frame, duringTouch: frame.view !== undefined && frame.requestedAtMs >= input.startedAtMs && frame.receivedAtMs <= input.endedAtMs })),
      note: 'Touches were dispatched through the actual mobile canvas. A held button can outlast the action: check visible work and its state, not only duringTouch. These captures do not prove a game outcome or physical-phone behavior.'
    }
  } finally { signal.removeEventListener('abort', abort) }
}
