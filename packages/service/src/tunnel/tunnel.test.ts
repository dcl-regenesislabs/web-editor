import { EventEmitter } from 'node:events'
import { STOP_COMPONENT } from '@well-known-components/interfaces'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import { createTunnelComponent } from './tunnel.ts'
import type { TunnelLimits } from './tunnel.ts'

// http-server keeps an upgrade's callback under a private symbol, and exports no typed getter
function getWebSocketCallback(response: object): ((socket: WebSocket) => void) | null {
  for (const key of Object.getOwnPropertySymbols(response)) {
    const value: unknown = (response as Record<symbol, unknown>)[key]
    if (typeof value === 'function') return value as (socket: WebSocket) => void
  }
  return null
}

const ORIGIN = 'http://localhost:5173'
const SERVICE = 'http://192.168.0.10:5230'

const logs = {
  getLogger: () => ({ log: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })
}

class FakeSocket extends EventEmitter {
  readyState = 1
  sent: Array<string | Buffer> = []
  closed: number | null = null
  send(data: string | Buffer) { this.sent.push(data) }
  ping() {}
  terminate() { this.close(1006) }
  close(code = 1000) {
    if (this.closed !== null) return
    this.closed = code
    this.readyState = 3
    this.emit('close')
  }
  // what the editor would answer, as the tab's socket sends it
  text(value: unknown) { this.emit('message', Buffer.from(JSON.stringify(value)), false) }
  binary(id: number, bytes: Uint8Array) {
    const frame = Buffer.alloc(4 + bytes.byteLength)
    frame.writeUInt32BE(id, 0)
    frame.set(bytes, 4)
    this.emit('message', frame, true)
  }
  json(): Array<Record<string, unknown>> {
    return this.sent.filter((frame): frame is string => typeof frame === 'string').map((frame) => JSON.parse(frame))
  }
}

const tunnels: Array<ReturnType<typeof createTunnelComponent>> = []
afterEach(async () => {
  for (const tunnel of tunnels.splice(0)) await tunnel[STOP_COMPONENT]?.()
})

function setup(limits: Partial<TunnelLimits> = {}) {
  const tunnel = createTunnelComponent({ logs: logs as never }, { allowedOrigins: [ORIGIN], publicUrl: SERVICE, limits })
  tunnels.push(tunnel)
  const open = (origin = ORIGIN, client = '10.0.0.1') => {
    const response = tunnel.upgradeEditor(new Request(`${SERVICE}/tunnel/socket`, { headers: { origin, upgrade: 'websocket' } }), client)
    const connect = getWebSocketCallback(response)
    if (connect === null) return { status: response.status }
    const editor = new FakeSocket()
    connect(editor as unknown as WebSocket)
    const realm = String(editor.json()[0].realm)
    return { status: response.status, editor, realm, token: realm.slice(`${SERVICE}/t/`.length) }
  }
  const get = (token: string, path: string, init?: RequestInit) => tunnel.handle(new Request(`${SERVICE}/t/${token}${path}`, init), token, path)
  return { tunnel, open, get }
}

// the editor's side of one request: wait for it, then answer with these bytes
async function answer(editor: FakeSocket, body: string, contentType = 'application/octet-stream', cache = false) {
  await vi.waitFor(() => expect(editor.json().some((m) => m.kind === 'request')).toBe(true))
  const request = editor.json().filter((m) => m.kind === 'request').at(-1)!
  const bytes = new TextEncoder().encode(body)
  editor.text({ kind: 'response', id: request.id, status: 200, contentType, size: bytes.byteLength, cache })
  // in two chunks, as a large file arrives
  editor.binary(Number(request.id), bytes.subarray(0, 3))
  editor.binary(Number(request.id), bytes.subarray(3))
  return request
}

describe('phone tunnel', () => {
  it('gives the editor a lowercase realm under the public url, and only to an allowed origin', () => {
    const { open } = setup()
    expect(open('https://evil.example').status).toBe(403)
    const { status, realm } = open()
    expect(status).toBe(101)
    expect(realm).toMatch(/^http:\/\/192\.168\.0\.10:5230\/t\/[0-9a-f]{48}$/)
  })

  it('forwards a phone request to the editor and streams its answer back', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/about')
    const request = await answer(editor!, '{"healthy":true}', 'application/json')
    expect(request).toMatchObject({ kind: 'request', method: 'GET', path: '/about' })
    const response = await pending
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(await response.json()).toEqual({ healthy: true })
  })

  it('passes a POST body to the editor', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/content/entities/active', { method: 'POST', body: '{"pointers":["0,0"]}' })
    const request = await answer(editor!, '[]', 'application/json')
    expect(Buffer.from(String(request.body), 'base64').toString()).toBe('{"pointers":["0,0"]}')
    expect((await pending).status).toBe(200)
  })

  it('refuses anything outside the realm routes without asking the editor', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    expect((await get(token!, '/values/secret')).status).toBe(404)
    expect((await get(token!, '/__manifest')).status).toBe(404)
    expect((await get(token!, '/about', { method: 'PUT', body: 'x' })).status).toBe(405)
    expect((await get('0'.repeat(48), '/about')).status).toBe(404)
    expect(editor!.json().filter((m) => m.kind === 'request')).toEqual([])
  })

  it('answers immutable content again without the editor, but not the entity it replaces', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const first = get(token!, '/content/contents/b64-abc', { method: 'GET' })
    await answer(editor!, 'model bytes', 'application/octet-stream', true)
    expect(await (await first).text()).toBe('model bytes')
    expect(await (await get(token!, '/content/contents/b64-abc')).text()).toBe('model bytes')
    expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(1)

    const entity = get(token!, '/content/contents/b64-entity')
    await answer(editor!, 'entity v1', 'application/octet-stream', true)
    expect(await (await entity).text()).toBe('entity v1')
    editor!.text({ kind: 'updated', entityId: 'b64-entity' })
    const again = get(token!, '/content/contents/b64-entity')
    await vi.waitFor(() => expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(3))
    await answer(editor!, 'entity v2', 'application/octet-stream', true)
    expect(await (await again).text()).toBe('entity v2')
  })

  it('tells the phones listening at the realm root to reload the scene', () => {
    const { tunnel, open } = setup()
    const { editor, token } = open()
    const response = tunnel.upgradePhone(new Request(`${SERVICE}/t/${token}`, { headers: { upgrade: 'websocket' } }), token!)
    const phone = new FakeSocket()
    getWebSocketCallback(response)!(phone as unknown as WebSocket)
    editor!.text({ kind: 'updated', entityId: 'b64-scene' })
    expect(phone.json()).toEqual([{ type: 'SCENE_UPDATE', payload: { sceneId: 'b64-scene', sceneType: 'scene' } }])
  })

  it('fails the phone request when the editor errors, is silent or goes away', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      const { open, get } = setup({ requestMs: 1000 })
      const { editor, token } = open()
      const errored = get(token!, '/about')
      await vi.waitFor(() => expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(1))
      editor!.text({ kind: 'error', id: 1, message: 'Invalid preview resource' })
      expect((await errored).status).toBe(502)

      const silent = get(token!, '/about')
      await vi.waitFor(() => expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(2))
      vi.advanceTimersByTime(1000)
      expect(await (await silent).text()).toBe('The editor did not answer in time')

      const orphan = get(token!, '/about')
      await vi.waitFor(() => expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(3))
      editor!.close()
      expect((await orphan).status).toBe(502)
      expect((await get(token!, '/about')).status).toBe(404)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects an answer larger than it announced', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/about')
    await vi.waitFor(() => expect(editor!.json().some((m) => m.kind === 'request')).toBe(true))
    editor!.text({ kind: 'response', id: 1, status: 200, contentType: 'application/json', size: 2, cache: false })
    editor!.binary(1, new Uint8Array(3))
    expect((await pending).status).toBe(502)
  })

  it('limits tunnels per address', () => {
    const { open } = setup({ tunnelsPerAddress: 1 })
    expect(open().status).toBe(101)
    expect(open().status).toBe(429)
    expect(open(ORIGIN, '10.0.0.2').status).toBe(101)
  })
})
