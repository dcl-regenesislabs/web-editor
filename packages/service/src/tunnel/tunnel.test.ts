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
  // a ticket as the storage handler mints one for a signed request; `token: null` offers none
  const ticket = (wallet = '0xabc', client = '10.0.0.1') => {
    const answer = tunnel.ticket(wallet, ORIGIN, client)
    return answer.status === 200 ? String(answer.body.token) : null
  }
  const open = (origin = ORIGIN, client = '10.0.0.1', token: string | null = ticket('0xabc', client)) => {
    const headers: Record<string, string> = { origin, upgrade: 'websocket' }
    if (token !== null) headers['sec-websocket-protocol'] = `dcl-phone-tunnel-v1, dcl-ticket.${token}`
    const response = tunnel.upgradeEditor(new Request(`${SERVICE}/tunnel/socket`, { headers }), client)
    const connect = getWebSocketCallback(response)
    if (connect === null) return { status: response.status }
    const editor = new FakeSocket()
    connect(editor as unknown as WebSocket)
    const realm = String(editor.json()[0].realm)
    return { status: response.status, editor, realm, token: realm.slice(`${SERVICE}/t/`.length) }
  }
  const get = (token: string, path: string, init?: RequestInit) => tunnel.handle(new Request(`${SERVICE}/t/${token}${path}`, init), token, path)
  return { tunnel, open, get, ticket }
}

// the editor's side of one request: wait for it, then answer with these bytes
async function answer(editor: FakeSocket, body: string, cache = false) {
  await vi.waitFor(() => expect(editor.json().some((m) => m.kind === 'request')).toBe(true))
  const request = editor.json().filter((m) => m.kind === 'request').at(-1)!
  const bytes = new TextEncoder().encode(body)
  editor.text({ kind: 'response', id: request.id, status: 200, size: bytes.byteLength, cache })
  // in two chunks, as a large file arrives
  editor.binary(Number(request.id), bytes.subarray(0, 3))
  editor.binary(Number(request.id), bytes.subarray(3))
  return request
}

describe('phone tunnel', () => {
  it('gives the editor a lowercase realm under the public url, and only for an unspent ticket from an allowed origin', () => {
    const { tunnel, open, ticket } = setup()
    expect(tunnel.ticket('0xabc', 'https://evil.example').status).toBe(403)
    expect(open(ORIGIN, '10.0.0.1', null).status).toBe(403)
    expect(open(ORIGIN, '10.0.0.1', 'made-up').status).toBe(403)
    const token = ticket()
    expect(open('https://evil.example', '10.0.0.1', token).status).toBe(403)
    const { status, realm } = open(ORIGIN, '10.0.0.1', token)
    expect(status).toBe(101)
    expect(realm).toMatch(/^http:\/\/192\.168\.0\.10:5230\/t\/[0-9a-f]{48}$/)
    expect(open(ORIGIN, '10.0.0.1', token).status).toBe(403)
  })

  it('forwards a phone request to the editor and streams its answer back', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/about')
    const request = await answer(editor!, '{"healthy":true}')
    expect(request).toMatchObject({ kind: 'request', method: 'GET', path: '/about' })
    const response = await pending
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(await response.json()).toEqual({ healthy: true })
  })

  it('serves what the editor sends as inert bytes, whatever the editor says it is', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/scene.json')
    await vi.waitFor(() => expect(editor!.json().some((m) => m.kind === 'request')).toBe(true))
    editor!.text({ kind: 'response', id: 1, status: 200, contentType: 'text/html', size: 6, cache: false })
    editor!.binary(1, new TextEncoder().encode('<p>hi'))
    editor!.binary(1, new TextEncoder().encode('>'))
    const response = await pending
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('content-disposition')).toBe('attachment')
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox")
    const content = get(token!, '/content/contents/b64-abc')
    await answer(editor!, 'model bytes')
    expect((await content).headers.get('content-type')).toBe('application/octet-stream')
  })

  it('passes a POST body to the editor', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    const pending = get(token!, '/content/entities/active', { method: 'POST', body: '{"pointers":["0,0"]}' })
    const request = await answer(editor!, '[]')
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
    await answer(editor!, 'model bytes', true)
    expect(await (await first).text()).toBe('model bytes')
    expect(await (await get(token!, '/content/contents/b64-abc')).text()).toBe('model bytes')
    expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(1)

    const entity = get(token!, '/content/contents/b64-entity')
    await answer(editor!, 'entity v1', true)
    expect(await (await entity).text()).toBe('entity v1')
    editor!.text({ kind: 'updated', entityId: 'b64-entity' })
    const again = get(token!, '/content/contents/b64-entity')
    await vi.waitFor(() => expect(editor!.json().filter((m) => m.kind === 'request')).toHaveLength(3))
    await answer(editor!, 'entity v2', true)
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
    editor!.text({ kind: 'response', id: 1, status: 200, size: 2, cache: false })
    editor!.binary(1, new Uint8Array(3))
    expect((await pending).status).toBe(502)
  })

  it('refuses an answer sent in empty or tiny frames', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    for (const frames of [[''], Array.from({ length: 100 }, () => 'x')]) {
      const asked = editor!.json().length
      const response = get(token!, '/about')
      await vi.waitFor(() => expect(editor!.json().length).toBe(asked + 1))
      const { id } = editor!.json()[asked] as { id: number }
      editor!.text({ kind: 'response', id, status: 200, size: 1000, cache: false })
      for (const frame of frames) editor!.binary(id, Buffer.from(frame))
      expect((await response).status).toBe(502)
    }
  })

  it('gives back the bytes of an answer that was announced and never sent', async () => {
    const { open, get } = setup({ stallMs: 20, bufferedBytes: 100 })
    const { editor, token } = open()
    const stalled = get(token!, '/about')
    await vi.waitFor(() => expect(editor!.json().length).toBe(2))
    editor!.text({ kind: 'response', id: editor!.json()[1].id, status: 200, size: 100, cache: false })
    expect((await stalled).status).toBe(502)
    const next = get(token!, '/scene.json')
    await vi.waitFor(() => expect(editor!.json().length).toBe(3))
    const { id } = editor!.json()[2] as { id: number }
    editor!.text({ kind: 'response', id, status: 200, size: 100, cache: false })
    editor!.binary(id, Buffer.alloc(100))
    expect((await next).status).toBe(200)
  })

  it('gives two tabs of one wallet one share of the bytes in flight', async () => {
    const { open, get } = setup({ bufferedBytes: 100 })
    const announce = async (tab: ReturnType<typeof open>) => {
      const response = get(tab.token!, '/about')
      await vi.waitFor(() => expect(tab.editor!.json().length).toBe(2))
      tab.editor!.text({ kind: 'response', id: tab.editor!.json()[1].id, status: 200, size: 80, cache: false })
      return response
    }
    void announce(open())
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect((await announce(open())).status).toBe(502)
  })

  it('keeps no more empty answers than its cache has room for', async () => {
    const { open, get } = setup({ cacheBytes: 8 * 1024 })
    const { editor, token } = open()
    const fetchPath = async (path: string) => {
      const asked = editor!.json().length
      const response = get(token!, path)
      await new Promise((resolve) => setTimeout(resolve, 0))
      const sent = editor!.json()
      if (sent.length > asked) editor!.text({ kind: 'response', id: sent[asked].id, status: 200, size: 0, cache: true })
      await response
      return sent.length > asked
    }
    for (let i = 0; i < 50; i++) await fetchPath(`/content/contents/hash${i}`)
    expect(await fetchPath('/content/contents/hash0')).toBe(true)
  })

  it('stops reading a request body at its limit', async () => {
    const { open, tunnel } = setup()
    const { editor, token } = open()
    let pulled = 0
    const body = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(256 * 1024)); if (++pulled === 40) controller.close() } })
    const init = { method: 'POST', body, duplex: 'half' } as RequestInit
    const path = '/content/entities/active'
    const response = await tunnel.handle(new Request(`${SERVICE}/t/${token}${path}`, init), token!, path)
    expect(response.status).toBe(413)
    expect(pulled).toBeLessThan(10)
    expect(editor!.json()).toHaveLength(1)
  })

  it('drops a tab that stops reading what it is asked', async () => {
    const { open, get } = setup()
    const { editor, token } = open()
    Object.assign(editor!, { bufferedAmount: 5 * 1024 * 1024 })
    expect((await get(token!, '/about')).status).toBe(502)
    expect(editor!.closed).not.toBeNull()
  })

  it('limits tunnels per address and per wallet', () => {
    const { open, ticket } = setup({ tunnelsPerAddress: 1, tunnelsPerWallet: 2 })
    expect(open().status).toBe(101)
    expect(ticket('0xdef', '10.0.0.1')).toBeNull()
    expect(open(ORIGIN, '10.0.0.2').status).toBe(101)
    expect(ticket('0xabc', '10.0.0.3')).toBeNull()
  })

  it('refuses an answer once the bytes in flight across all tunnels reach their cap', async () => {
    const { open, get } = setup({ totalBufferedBytes: 10 })
    const first = open(ORIGIN, '10.0.0.1')
    const second = open(ORIGIN, '10.0.0.2')
    const held = get(first.token!, '/about')
    await vi.waitFor(() => expect(first.editor!.json().some((m) => m.kind === 'request')).toBe(true))
    // announced and not yet sent: these 6 bytes are held for the first tunnel
    first.editor!.text({ kind: 'response', id: 1, status: 200, size: 6, cache: false })
    const refused = get(second.token!, '/about')
    await vi.waitFor(() => expect(second.editor!.json().some((m) => m.kind === 'request')).toBe(true))
    second.editor!.text({ kind: 'response', id: 1, status: 200, size: 6, cache: false })
    expect(await (await refused).text()).toBe('The preview is busy; try again')
    first.editor!.binary(1, new TextEncoder().encode('{"a":1}').subarray(0, 6))
    expect((await held).status).toBe(200)
  })

  it('gives back the bytes of an unfinished answer when its tab goes away', async () => {
    const { open, get } = setup({ totalBufferedBytes: 10 })
    const first = open(ORIGIN, '10.0.0.1')
    const orphan = get(first.token!, '/about')
    await vi.waitFor(() => expect(first.editor!.json().some((m) => m.kind === 'request')).toBe(true))
    first.editor!.text({ kind: 'response', id: 1, status: 200, size: 6, cache: false })
    first.editor!.close()
    expect((await orphan).status).toBe(502)
    const second = open(ORIGIN, '10.0.0.2')
    const pending = get(second.token!, '/about')
    await answer(second.editor!, '{"a":1}')
    expect((await pending).status).toBe(200)
  })
})
