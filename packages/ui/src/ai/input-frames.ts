import { captureView, viewRequest, type ViewCapture } from './view'

interface Frame { requestedAtMs: number; receivedAtMs: number; view?: ViewCapture; error?: string }

export async function captureKeyHold(press: () => Promise<void>, durationMs: number, signal: AbortSignal, observe: (hold: () => Promise<void>) => Promise<void>) {
  const controller = new AbortController()
  const abort = (): void => controller.abort(signal.reason)
  signal.throwIfAborted()
  signal.addEventListener('abort', abort, { once: true })
  const delay = (ms: number) => new Promise<void>((resolve, reject) => {
    controller.signal.throwIfAborted()
    const finish = (): void => { controller.signal.removeEventListener('abort', cancel); resolve() }
    const timer = setTimeout(finish, ms)
    const cancel = (): void => { clearTimeout(timer); reject(controller.signal.reason) }
    controller.signal.addEventListener('abort', cancel, { once: true })
  })
  const capture = async (offset: number): Promise<Frame> => {
    let requestedAtMs = Date.now()
    try {
      await delay(offset)
      requestedAtMs = Date.now()
      const view = await captureView(viewRequest({ target: 'editor' }), controller.signal)
      return { requestedAtMs, receivedAtMs: Date.now(), view }
    } catch (error) {
      return { requestedAtMs, receivedAtMs: Date.now(), error: error instanceof Error ? error.message : String(error) }
    }
  }
  let startedAtMs = 0, endedAtMs = 0
  let pending: Array<Promise<Frame>> = []
  try {
    await observe(async () => {
      startedAtMs = Date.now()
      pending = durationMs >= 500
        ? [Math.min(150, durationMs * 0.17), Math.min(730, durationMs * 0.43), durationMs * 0.733].map(capture)
        : []
      try { await press() } finally { endedAtMs = Date.now() }
      pending.push(capture(300))
    })
    const frames = await Promise.all(pending)
    signal.throwIfAborted()
    return {
      inputInterval: { startedAtMs, endedAtMs },
      frames: frames.map(frame => ({ ...frame, duringInput: frame.view !== undefined && frame.requestedAtMs >= startedAtMs && frame.receivedAtMs <= endedAtMs })),
      note: 'Keyboard input was dispatched to the desktop runtime. A held key can outlast the action: inspect visible work and its outcome. Capture intervals do not prove animation quality or successful gameplay.'
    }
  } finally {
    controller.abort(new Error('Input observation finished'))
    await Promise.all(pending)
    signal.removeEventListener('abort', abort)
  }
}
