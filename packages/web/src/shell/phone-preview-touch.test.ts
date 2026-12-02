import { afterEach, expect, it, vi } from 'vitest'
import { createPreviewTouch } from './phone-preview-touch'

afterEach(() => vi.useRealTimers())
const gesture = { touches: [{ x: 0.5, y: 0.5 }], durationMs: 1000 }
function setup() {
  vi.useFakeTimers()
  const send = vi.fn()
  const state = { mode: 'embedded' as const, ready: true, url: 'https://preview.invalid/' }
  return { send, touch: createPreviewTouch(() => state, send) }
}
it('accepts only the current result and ignores late or unsolicited replies', async () => {
  const { touch, send } = setup()
  touch.receive({ type: 'touch-result' })
  const pending = touch.touch(gesture, new AbortController().signal)
  const request = send.mock.lastCall![0] as Record<string, unknown>
  touch.receive({ type: 'touch-result', requestId: 'wrong', error: 'stale' })
  touch.receive({ type: 'touch-result', requestId: request.requestId, startedAtMs: 10, endedAtMs: 1010, touches: 1 })
  expect(await pending).toEqual({ startedAtMs: 10, endedAtMs: 1010, touches: 1 })
  touch.receive({ type: 'touch-result', requestId: request.requestId, error: 'late' })
  expect(vi.getTimerCount()).toBe(0)
})
it.each(['abort', 'timeout', 'close'])('requests release on %s without replaying input', async mode => {
  const { touch, send } = setup()
  const controller = new AbortController()
  const pending = expect(touch.touch(gesture, controller.signal)).rejects.toThrow()
  if (mode === 'abort') controller.abort()
  else if (mode === 'close') touch.cancel('closed')
  else await vi.advanceTimersByTimeAsync(6000)
  await pending
  expect(send.mock.calls.map(c => c[0].type)).toEqual(['touch', 'touch-cancel'])
  expect(vi.getTimerCount()).toBe(0)
})
it('rejects hidden previews and malformed gestures before sending an input', () => {
  const send = vi.fn()
  const touch = createPreviewTouch(() => ({ mode: 'minimized', ready: true, url: null }), send)
  expect(() => touch.touch(gesture, new AbortController().signal)).toThrow('restore')
  const visible = createPreviewTouch(() => ({ mode: 'tab', ready: true, url: null }), send)
  expect(() => visible.touch({ touches: [{ x: Number.NaN, y: 0.2 }], durationMs: 100 }, new AbortController().signal)).toThrow('coordinates')
  expect(send).not.toHaveBeenCalled()
})
