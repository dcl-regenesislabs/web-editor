import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'

const script = readFileSync(new URL('./touch.js', import.meta.url), 'utf8')
afterEach(() => vi.useRealTimers())
function setup() {
  vi.useFakeTimers()
  const events: Record<string, unknown>[] = []
  const messages: Record<string, unknown>[] = []
  const listeners = new Map<string, () => void>()
  const canvas = { focus: vi.fn(), getBoundingClientRect: () => ({ left: 10, top: 20, width: 800, height: 360 }), dispatchEvent: (e: Record<string, unknown>) => events.push(e) }
  const doc = { hidden: false, getElementById: () => canvas, addEventListener: (name: string, fn: () => void) => listeners.set(name, fn) }
  const scope: { scrollX: number; scrollY: number; addEventListener: typeof doc.addEventListener; installMobilePreviewTouch?: (send: (message: Record<string, unknown>) => void) => (message: Record<string, unknown>) => boolean } = {
    scrollX: 0, scrollY: 0, addEventListener: doc.addEventListener
  }
  class Touch { constructor(fields: object) { Object.assign(this, fields) } }
  class TouchEvent { constructor(type: string, fields: object) { Object.assign(this, { type }, fields) } }
  vm.runInNewContext(script, { window: scope, document: doc, performance: { timeOrigin: 0, now: () => Date.now() }, Touch, TouchEvent, setTimeout, clearTimeout, Number })
  const receive = scope.installMobilePreviewTouch!(m => messages.push(m))
  return { receive, events, messages, listeners, doc }
}

it('moves and holds two canvas-relative contacts, then releases every finger', async () => {
  const { receive, events, messages } = setup()
  receive({ type: 'touch', requestId: 'a', durationMs: 1000, touches: [{ x: 0.1, y: 0.8, moveTo: { x: 0.2, y: 0.7 } }, { x: 0.9, y: 0.8 }] })
  expect(events[0]).toMatchObject({ type: 'touchstart', touches: [{ clientX: 90, clientY: 308 }, { clientX: 730, clientY: 308 }] })
  await vi.advanceTimersByTimeAsync(32)
  expect(events[1]).toMatchObject({ type: 'touchmove', touches: [{ clientX: 170, clientY: 272 }, { clientX: 730, clientY: 308 }] })
  expect(messages).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(968)
  expect(events[2]).toMatchObject({ type: 'touchend', touches: [], changedTouches: [{ clientX: 170 }, { clientX: 730 }] })
  expect(messages).toMatchObject([{ type: 'touch-result', requestId: 'a', touches: 2 }])
  expect(Number(messages[0].endedAtMs) - Number(messages[0].startedAtMs)).toBe(1000)
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['touch-cancel', 'visibility', 'scene-updated', 'stop', 'pagehide'])('releases a held finger when %s interrupts it', async type => {
  const { receive, events, messages, listeners } = setup()
  receive({ type: 'touch', requestId: 'a', durationMs: 5000, touches: [{ x: 0.8, y: 0.8 }] })
  if (type === 'pagehide') listeners.get(type)!()
  else receive({ type, requestId: 'a', visible: false })
  expect(events.at(-1)).toMatchObject({ type: 'touchcancel', touches: [] })
  expect(messages).toMatchObject([{ type: 'touch-result', requestId: 'a', error: expect.any(String) }])
  await vi.advanceTimersByTimeAsync(6000)
  expect(messages).toHaveLength(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('rejects invalid and overlapping gestures without releasing another request’s fingers', async () => {
  const { receive, events, messages } = setup()
  receive({ type: 'touch', requestId: 'bad', durationMs: 6000, touches: [{ x: 1.1, y: 0.5 }] })
  expect(events).toHaveLength(0)
  receive({ type: 'touch', requestId: 'a', durationMs: 1000, touches: [{ x: 0.5, y: 0.5 }] })
  receive({ type: 'touch', requestId: 'b', durationMs: 100, touches: [{ x: 0.5, y: 0.5 }] })
  receive({ type: 'touch-cancel', requestId: 'b' })
  expect(events).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(1000)
  expect(messages).toMatchObject([{ requestId: 'bad', error: expect.any(String) }, { requestId: 'b', error: expect.any(String) }, { requestId: 'a', touches: 1 }])
})
