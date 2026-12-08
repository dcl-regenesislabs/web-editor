import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPhoneTunnel, tunnelSocketUrl } from './phone-tunnel'

const realm = 'http://localhost:5173/preview/scene'
const relay = 'https://editor.example/t/abc123'

class FakeSocket extends EventTarget {
  readyState = 0
  binaryType = 'blob'
  sent: Array<string | Uint8Array> = []
  constructor(readonly url: string) { super() }
  send(data: string | Uint8Array) { this.sent.push(data) }
  close() {
    this.readyState = 3
    this.dispatchEvent(new Event('close'))
  }
  receive(value: unknown) {
    this.readyState = 1
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) }))
  }
  json(): Array<Record<string, unknown>> {
    return this.sent.filter((frame): frame is string => typeof frame === 'string').map((frame) => JSON.parse(frame))
  }
  binaries(): Uint8Array[] {
    return this.sent.filter((frame): frame is Uint8Array => typeof frame !== 'string')
  }
}

let sockets: FakeSocket[]
beforeEach(() => {
  sockets = []
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => url.pathname.endsWith('/about')
    ? new Response(JSON.stringify({ content: { publicUrl: realm + '/content' } }), { headers: { 'Content-Type': 'application/json' } })
    : new Response(new Uint8Array(3 * 1024 * 1024 + 5), { headers: { 'Content-Type': 'application/octet-stream' } })))
})
afterEach(() => vi.unstubAllGlobals())

function setup(environment: string | null = null) {
  const tunnel = createPhoneTunnel('https://editor.example/', async () => 'b64-entity', environment, (url) => {
    const socket = new FakeSocket(url)
    sockets.push(socket)
    return socket as unknown as WebSocket
  })
  return tunnel
}

it('connects to the service socket over ws or wss', () => {
  expect(tunnelSocketUrl('https://editor.example/base/')).toBe('wss://editor.example/base/tunnel/socket')
  expect(tunnelSocketUrl('http://192.168.0.10:5230')).toBe('ws://192.168.0.10:5230/tunnel/socket')
})

it('answers with the app link once the service opens the realm, and keeps it for the same realm', async () => {
  const tunnel = setup('zone')
  const link = tunnel.open(realm + '/', '4,-2', 'project')
  sockets[0].receive({ kind: 'opened', realm: relay })
  const opened = await link
  expect(opened).toEqual({ ok: true, realm: relay, link: `decentraland://open?preview=${encodeURIComponent(relay)}&position=4%2C-2&pulse=true&dclenv=zone` })
  expect(await tunnel.open(realm, '4,-2', 'project')).toBe(opened)
  expect(sockets).toHaveLength(1)
})

it('answers a request from the local realm, with its URLs rewritten to the public realm', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = sockets[0]
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.receive({ kind: 'request', id: 7, method: 'GET', path: '/about' })
  await vi.waitFor(() => expect(socket.binaries()).toHaveLength(1))
  expect(fetch).toHaveBeenCalledWith(new URL(realm + '/about'), expect.objectContaining({ credentials: 'omit' }))
  const [header] = socket.json().filter((m) => m.kind === 'response')
  expect(header).toMatchObject({ id: 7, status: 200, contentType: 'application/json', cache: false })
  const frame = socket.binaries()[0]
  expect(new DataView(frame.buffer).getUint32(0)).toBe(7)
  expect(JSON.parse(new TextDecoder().decode(frame.subarray(4)))).toEqual({ content: { publicUrl: relay + '/content' } })
})

it('sends a large file in chunks and marks versioned content cacheable, but not the entity', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = sockets[0]
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.receive({ kind: 'request', id: 1, method: 'GET', path: '/content/contents/b64-model' })
  await vi.waitFor(() => expect(socket.binaries()).toHaveLength(4))
  expect(socket.json().find((m) => m.id === 1)).toMatchObject({ size: 3 * 1024 * 1024 + 5, cache: true })
  expect(socket.binaries().reduce((sum, frame) => sum + frame.byteLength - 4, 0)).toBe(3 * 1024 * 1024 + 5)
  socket.receive({ kind: 'request', id: 2, method: 'GET', path: '/content/contents/b64-entity' })
  await vi.waitFor(() => expect(socket.json().find((m) => m.id === 2)).toMatchObject({ cache: false }))
})

it('refuses what is not a realm route', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = sockets[0]
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.receive({ kind: 'request', id: 3, method: 'GET', path: '/values/secret' })
  await vi.waitFor(() => expect(socket.json().find((m) => m.id === 3)).toEqual({ kind: 'error', id: 3, message: 'Invalid preview resource' }))
  expect(fetch).not.toHaveBeenCalled()
})

it('tells the service after a build of the open project, and stops when closed', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = sockets[0]
  socket.receive({ kind: 'opened', realm: relay })
  await link
  await tunnel.built('other')
  await tunnel.built('project')
  expect(socket.json().filter((m) => m.kind === 'updated')).toEqual([{ kind: 'updated', entityId: 'b64-entity' }])
  tunnel.close()
  expect(socket.readyState).toBe(3)
  expect(tunnel.isOpen()).toBe(false)
})

it('reports the link unavailable without a service or when the service refuses', async () => {
  const none = createPhoneTunnel(null, async () => '', null)
  expect(await none.open(realm, '0,0', 'project')).toMatchObject({ ok: false, reason: 'unavailable' })
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  sockets[0].close()
  expect(await link).toMatchObject({ ok: false, reason: 'unavailable' })
})
