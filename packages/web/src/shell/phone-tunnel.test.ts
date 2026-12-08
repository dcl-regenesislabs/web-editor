import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPhoneTunnel, tunnelSocketUrl } from './phone-tunnel'

const realm = 'http://localhost:5173/preview/scene'
const relay = 'https://editor.example/t/abc123'

class FakeSocket extends EventTarget {
  readyState = 0
  binaryType = 'blob'
  sent: Array<string | Uint8Array> = []
  bufferedAmount = 0
  constructor(readonly url: string, readonly protocols: string[]) { super() }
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

const signedFetch = vi.fn(async (_url: string, _init: unknown) => Response.json({ token: 'ticket-1' }))

function setup(environment: string | null = null) {
  return createPhoneTunnel({
    service: 'https://editor.example/', entityIdOf: async () => 'b64-entity', environment, signedFetch,
    connect: (url, protocols) => {
      const socket = new FakeSocket(url, protocols)
      sockets.push(socket)
      return socket as unknown as WebSocket
    }
  })
}

// the socket opens once the signed request has answered its ticket
async function socketAt(index: number): Promise<FakeSocket> {
  await vi.waitFor(() => expect(sockets.length).toBeGreaterThan(index))
  return sockets[index]
}

it('connects to the service socket over ws or wss', () => {
  expect(tunnelSocketUrl('https://editor.example/base/')).toBe('wss://editor.example/base/tunnel/socket')
  expect(tunnelSocketUrl('http://192.168.0.10:5230')).toBe('ws://192.168.0.10:5230/tunnel/socket')
})

it('answers with the app link once the service opens the realm, and keeps it for the same realm', async () => {
  const tunnel = setup('zone')
  const link = tunnel.open(realm + '/', '4,-2', 'project')
  const socket = await socketAt(0)
  expect(signedFetch).toHaveBeenCalledWith('https://editor.example/tunnel/connect', expect.objectContaining({ method: 'POST', signal: expect.any(AbortSignal) }))
  expect(socket.protocols).toEqual(['dcl-phone-tunnel-v1', 'dcl-ticket.ticket-1'])
  socket.receive({ kind: 'opened', realm: relay })
  const opened = await link
  expect(opened).toEqual({ ok: true, realm: relay, link: `decentraland://open?preview=${encodeURIComponent(relay)}&position=4%2C-2&pulse=true&dclenv=zone` })
  expect(await tunnel.open(realm, '4,-2', 'project')).toBe(opened)
  expect(sockets).toHaveLength(1)
})

it('answers a request from the local realm, with its URLs rewritten to the public realm', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = await socketAt(0)
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.receive({ kind: 'request', id: 7, method: 'GET', path: '/about' })
  await vi.waitFor(() => expect(socket.binaries()).toHaveLength(1))
  expect(fetch).toHaveBeenCalledWith(new URL(realm + '/about'), expect.objectContaining({ credentials: 'omit' }))
  const [header] = socket.json().filter((m) => m.kind === 'response')
  expect(header).toEqual({ kind: 'response', id: 7, status: 200, size: expect.any(Number), cache: false })
  const frame = socket.binaries()[0]
  expect(new DataView(frame.buffer).getUint32(0)).toBe(7)
  expect(JSON.parse(new TextDecoder().decode(frame.subarray(4)))).toEqual({ content: { publicUrl: relay + '/content' } })
})

it('sends a large file in chunks and marks versioned content cacheable, but not the entity', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = await socketAt(0)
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
  const socket = await socketAt(0)
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.receive({ kind: 'request', id: 3, method: 'GET', path: '/values/secret' })
  await vi.waitFor(() => expect(socket.json().find((m) => m.id === 3)).toEqual({ kind: 'error', id: 3, message: 'Invalid preview resource' }))
  expect(fetch).not.toHaveBeenCalled()
})

it('tells the service after a build of the open project, and stops when closed', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = await socketAt(0)
  socket.receive({ kind: 'opened', realm: relay })
  await link
  await tunnel.built('other')
  await tunnel.built('project')
  expect(socket.json().filter((m) => m.kind === 'updated')).toEqual([{ kind: 'updated', entityId: 'b64-entity' }])
  tunnel.close()
  expect(socket.readyState).toBe(3)
  expect(tunnel.isOpen()).toBe(false)
})

it('reports the link unavailable without a service, without a ticket, or when the service closes', async () => {
  const none = createPhoneTunnel({ service: null, entityIdOf: async () => '', environment: null, signedFetch })
  expect(await none.open(realm, '0,0', 'project')).toMatchObject({ ok: false, reason: 'unavailable' })
  signedFetch.mockResolvedValueOnce(Response.json({ error: 'unsigned' }, { status: 401 }))
  expect(await setup().open(realm, '0,0', 'project')).toEqual({ ok: false, reason: 'unavailable', message: 'Sign in to preview on your phone.' })
  signedFetch.mockResolvedValueOnce(Response.json({ error: 'tunnel-unavailable' }, { status: 503 }))
  expect(await setup().open(realm, '0,0', 'project')).toMatchObject({ message: 'The editor service is not answering; try again in a moment.' })
  signedFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  expect(await setup().open(realm, '0,0', 'project')).toMatchObject({ message: 'The editor service is not answering; try again in a moment.' })
  expect(sockets).toHaveLength(0)
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  ;(await socketAt(0)).close()
  expect(await link).toMatchObject({ ok: false, reason: 'unavailable' })
})

it('waits for the socket to drain before sending more of a large answer', async () => {
  const tunnel = setup()
  const link = tunnel.open(realm, '0,0', 'project')
  const socket = await socketAt(0)
  socket.receive({ kind: 'opened', realm: relay })
  await link
  socket.bufferedAmount = 64 * 1024 * 1024
  socket.receive({ kind: 'request', id: 4, method: 'GET', path: '/content/contents/b64-model' })
  await vi.waitFor(() => expect(socket.json().some((m) => m.id === 4)).toBe(true))
  await new Promise((resolve) => setTimeout(resolve, 60))
  expect(socket.binaries()).toHaveLength(0)
  socket.bufferedAmount = 0
  await vi.waitFor(() => expect(socket.binaries()).toHaveLength(4))
})
