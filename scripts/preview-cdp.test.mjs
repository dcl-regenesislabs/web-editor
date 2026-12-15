import { afterEach, expect, it, vi } from 'vitest'
import { connectPreview } from '../packages/web/validate/preview-cdp.mjs'

class PreviewSocket extends EventTarget {
  static OPEN = 1
  readyState = 1

  constructor() {
    super()
    queueMicrotask(() => this.dispatchEvent(new Event('open')))
  }

  send(message) {
    const { id, method } = JSON.parse(message)
    if (method === 'Runtime.evaluate') return
    const result = { targetInfos: [{ type: 'page', targetId: '1', url: 'http://localhost/app.html' }], sessionId: 'editor' }
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id, result }) }))
  }

  close() {
    this.readyState = 3
    this.dispatchEvent(new Event('close'))
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('keeps a long editor operation pending but rejects it and retries as soon as Chrome disconnects', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ webSocketDebuggerUrl: 'ws://localhost' }) }))
  vi.stubGlobal('WebSocket', PreviewSocket)
  const frame = await connectPreview('http://localhost', '/app.html')
  const pending = frame.evaluate(() => 1, {}, 60000)
  vi.advanceTimersByTime(21000)
  frame.close()
  await expect(pending).rejects.toThrow('Preview connection closed')
  await expect(frame.evaluate(() => 2)).rejects.toThrow('Preview connection closed')
  expect(vi.getTimerCount()).toBe(0)
})
