// The phone tunnel (contract/src/phone-tunnel.ts): an editor tab opens a socket here and gets a
// realm URL; a phone fetches that realm and each request is answered by the tab. Nothing is
// stored: the tunnel lives as long as the tab's socket. A tab opens one only with a ticket from
// ticket(), which the storage handler mints for a signed request (handler.ts), as for the assistant.
import type { IHttpServerComponent } from '@dcl/core-commons'
import { upgradeWebSocketResponse } from '@dcl/http-server/dist/ws.js'
import { STOP_COMPONENT } from '@well-known-components/interfaces'
import type { IBaseComponent, ILoggerComponent } from '@well-known-components/interfaces'
import { randomBytes, randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'
import type { RawData } from 'ws'
import {
  PHONE_TUNNEL_MAX_REQUEST_BYTES, PHONE_TUNNEL_MAX_RESPONSE_BYTES, PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_REALM_PREFIX,
  PHONE_TUNNEL_SOCKET_PATH, PHONE_TUNNEL_TICKET_PREFIX, phoneTunnelContentType, phoneTunnelResource
} from '../../../contract/src/phone-tunnel.ts'
import type { PhoneTunnelServerMessage } from '../../../contract/src/phone-tunnel.ts'

export interface TunnelLimits {
  tunnels: number
  tunnelsPerAddress: number
  tunnelsPerWallet: number
  phonesPerTunnel: number
  requestsAtOnce: number
  requestMs: number
  // bytes buffered for answers in flight, per tunnel and across all of them
  bufferedBytes: number
  totalBufferedBytes: number
  // immutable content kept to answer again without the tab, across all tunnels
  cacheBytes: number
}

export const DEFAULT_TUNNEL_LIMITS: TunnelLimits = {
  tunnels: 64,
  tunnelsPerAddress: 4,
  tunnelsPerWallet: 2,
  phonesPerTunnel: 8,
  requestsAtOnce: 64,
  requestMs: 30_000,
  bufferedBytes: 128 * 1024 * 1024,
  totalBufferedBytes: 512 * 1024 * 1024,
  cacheBytes: 256 * 1024 * 1024
}

const KEEPALIVE_MS = 30_000
const TICKET_MS = 30_000
const MAX_TICKETS = 100

interface Answer {
  status: number
  body: Buffer
}

interface Pending {
  path: string
  status: number
  cache: boolean
  size: number
  chunks: Buffer[]
  received: number
  headed: boolean
  timer: ReturnType<typeof setTimeout>
  resolve(answer: Answer): void
  reject(error: Error): void
}

interface Tunnel {
  editor: WebSocket
  address?: string
  wallet: string
  phones: Set<WebSocket>
  pending: Map<number, Pending>
  next: number
  buffered: number
  cache: Map<string, Answer>
}

export interface TunnelComponent extends IBaseComponent {
  // for a signed request: a single-use ticket the tab offers when it opens its socket
  ticket(wallet: string, origin: string, client?: string): { status: number; body: Record<string, unknown> }
  upgradeEditor(request: Request, client?: string): IHttpServerComponent.IResponse
  // the realm root: the app opens its hot-reload socket here
  upgradePhone(request: Request, token: string): IHttpServerComponent.IResponse
  handle(request: Request, token: string, path: string): Promise<Response>
}

// The tab says what the bytes are, so they are never a document of this origin (handler.ts fileOf):
// the app parses them and minds neither the attachment nor the sandbox.
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Disposition': 'attachment',
  'Content-Security-Policy': "default-src 'none'; sandbox"
}

function plain(status: number, text: string): Response {
  return new Response(text, { status, headers: { ...HEADERS, 'Content-Type': 'text/plain' } })
}

function rawBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data
  if (Array.isArray(data)) return Buffer.concat(data)
  return Buffer.from(data)
}

export function createTunnelComponent(
  { logs }: { logs: ILoggerComponent },
  options: { allowedOrigins: readonly string[]; basePath?: string; publicUrl?: string; limits?: Partial<TunnelLimits> }
): TunnelComponent {
  const logger = logs.getLogger('phone-tunnel')
  const limits = { ...DEFAULT_TUNNEL_LIMITS, ...options.limits }
  const base = options.basePath ?? ''
  const tunnels = new Map<string, Tunnel>()
  const tickets = new Map<string, { wallet: string; origin: string; client?: string; expires: number }>()
  let cached = 0
  let buffered = 0
  let stopped = false

  function forget(answer: Answer): void {
    cached -= answer.body.byteLength
  }

  function remember(tunnel: Tunnel, path: string, answer: Answer): void {
    const size = answer.body.byteLength
    if (size > limits.cacheBytes / 4 || tunnel.cache.has(path)) return
    // oldest first, this tunnel's own entries: one creator's scene cannot evict another's
    for (const [key, entry] of tunnel.cache) {
      if (cached + size <= limits.cacheBytes) break
      tunnel.cache.delete(key)
      forget(entry)
    }
    if (cached + size > limits.cacheBytes) return
    tunnel.cache.set(path, answer)
    cached += size
  }

  function close(token: string): void {
    const tunnel = tunnels.get(token)
    if (tunnel === undefined) return
    tunnels.delete(token)
    // through fail(): the bytes an answer announced are given back to the shared ceiling too
    for (const id of [...tunnel.pending.keys()]) fail(tunnel, id, 'The editor closed the tunnel')
    for (const entry of tunnel.cache.values()) forget(entry)
    tunnel.cache.clear()
    for (const phone of tunnel.phones) phone.close(1001, 'The editor closed the preview')
    tunnel.phones.clear()
  }

  function finish(tunnel: Tunnel, id: number, pending: Pending): void {
    clearTimeout(pending.timer)
    tunnel.pending.delete(id)
    tunnel.buffered -= pending.size
    buffered -= pending.size
    const answer = { status: pending.status, body: Buffer.concat(pending.chunks, pending.received) }
    if (pending.cache && pending.status === 200) remember(tunnel, pending.path, answer)
    pending.resolve(answer)
  }

  function fail(tunnel: Tunnel, id: number, message: string): void {
    const pending = tunnel.pending.get(id)
    if (pending === undefined) return
    clearTimeout(pending.timer)
    tunnel.pending.delete(id)
    if (pending.headed) { tunnel.buffered -= pending.size; buffered -= pending.size }
    pending.reject(new Error(message))
  }

  function onEditorText(token: string, tunnel: Tunnel, text: string): void {
    let message: unknown
    try { message = JSON.parse(text) } catch { tunnel.editor.close(1008, 'Invalid message'); return }
    if (typeof message !== 'object' || message === null || !('kind' in message)) return
    const value = message as Record<string, unknown>
    if (value.kind === 'updated' && typeof value.entityId === 'string' && value.entityId.length <= 512) {
      // the entity keeps its id across builds, so its cached copy is the one thing that goes stale
      const stale = `/content/contents/${value.entityId}`
      const entry = tunnel.cache.get(stale)
      if (entry !== undefined) { tunnel.cache.delete(stale); forget(entry) }
      const frame = JSON.stringify({ type: 'SCENE_UPDATE', payload: { sceneId: value.entityId, sceneType: 'scene' } })
      for (const phone of tunnel.phones) if (phone.readyState === WebSocket.OPEN) phone.send(frame)
      logger.debug(`tunnel ${token.slice(0, 6)}: scene updated, ${tunnel.phones.size} phone(s) told`)
      return
    }
    if (typeof value.id !== 'number') return
    const pending = tunnel.pending.get(value.id)
    if (pending === undefined) return
    if (value.kind === 'error') { fail(tunnel, value.id, typeof value.message === 'string' ? value.message.slice(0, 500) : 'The editor could not answer'); return }
    if (value.kind !== 'response' || pending.headed) return
    const size = value.size
    if (typeof value.status !== 'number' || typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 ||
      size > PHONE_TUNNEL_MAX_RESPONSE_BYTES) {
      fail(tunnel, value.id, 'The editor sent an invalid answer')
      return
    }
    if (tunnel.buffered + size > limits.bufferedBytes || buffered + size > limits.totalBufferedBytes) {
      fail(tunnel, value.id, 'The preview is busy; try again')
      return
    }
    pending.headed = true
    pending.status = value.status
    pending.cache = value.cache === true
    pending.size = size
    tunnel.buffered += size
    buffered += size
    if (size === 0) finish(tunnel, value.id, pending)
  }

  function onEditorBinary(tunnel: Tunnel, data: Buffer): void {
    if (data.byteLength < 4) return
    const id = data.readUInt32BE(0)
    const pending = tunnel.pending.get(id)
    if (pending === undefined || !pending.headed) return
    const chunk = data.subarray(4)
    if (pending.received + chunk.byteLength > pending.size) { fail(tunnel, id, 'The editor sent more than it announced'); return }
    pending.chunks.push(chunk)
    pending.received += chunk.byteLength
    if (pending.received === pending.size) finish(tunnel, id, pending)
  }

  function connectEditor(socket: WebSocket, address: string | undefined, wallet: string, realmBase: string): void {
    if (stopped) { socket.terminate(); return }
    let token = randomBytes(24).toString('hex')
    while (tunnels.has(token)) token = randomBytes(24).toString('hex')
    const tunnel: Tunnel = { editor: socket, address, wallet, phones: new Set(), pending: new Map(), next: 1, buffered: 0, cache: new Map() }
    tunnels.set(token, tunnel)
    let answered = true
    socket.on('pong', () => { answered = true })
    const keepalive = setInterval(() => {
      if (!answered) { socket.terminate(); return }
      answered = false
      socket.ping()
    }, KEEPALIVE_MS)
    socket.on('message', (raw, binary) => {
      if (binary) onEditorBinary(tunnel, rawBuffer(raw))
      else onEditorText(token, tunnel, rawBuffer(raw).toString())
    })
    socket.on('error', () => socket.close())
    socket.on('close', () => {
      clearInterval(keepalive)
      close(token)
    })
    const opened: PhoneTunnelServerMessage = { kind: 'opened', realm: `${realmBase}${PHONE_TUNNEL_REALM_PREFIX}${token}` }
    socket.send(JSON.stringify(opened))
    logger.info(`tunnel ${token.slice(0, 6)} opened (${tunnels.size} open)`)
  }

  async function ask(tunnel: Tunnel, method: 'GET' | 'HEAD' | 'POST', path: string, body: Buffer | undefined, signal: AbortSignal): Promise<Answer> {
    if (tunnel.pending.size >= limits.requestsAtOnce) throw new Error('Too many preview requests at once')
    const id = tunnel.next++
    if (tunnel.next > 0xffffffff) tunnel.next = 1
    return new Promise<Answer>((resolve, reject) => {
      const abort = () => fail(tunnel, id, 'The phone cancelled the request')
      const pending: Pending = {
        path, status: 0, cache: false, size: 0, chunks: [], received: 0, headed: false,
        timer: setTimeout(() => fail(tunnel, id, 'The editor did not answer in time'), limits.requestMs),
        resolve: (answer) => { signal.removeEventListener('abort', abort); resolve(answer) },
        reject: (error) => { signal.removeEventListener('abort', abort); reject(error) }
      }
      tunnel.pending.set(id, pending)
      signal.addEventListener('abort', abort, { once: true })
      const message: PhoneTunnelServerMessage = { kind: 'request', id, method, path, body: body?.toString('base64') }
      tunnel.editor.send(JSON.stringify(message))
    })
  }

  function respond(method: string, path: string, answer: Answer): Response {
    const headers = { ...HEADERS, 'Content-Type': phoneTunnelContentType(path), 'Content-Length': String(answer.body.byteLength) }
    const empty = method === 'HEAD' || [204, 205, 304].includes(answer.status)
    return new Response(empty ? null : new Uint8Array(answer.body), { status: answer.status, headers })
  }

  function liveTickets(): number {
    const now = Date.now()
    for (const [token, ticket] of tickets) if (ticket.expires <= now) tickets.delete(token)
    return tickets.size
  }

  function full(wallet: string, address: string | undefined): boolean {
    const held = [...tunnels.values()]
    return held.length >= limits.tunnels || held.filter((t) => t.wallet === wallet).length >= limits.tunnelsPerWallet ||
      (address !== undefined && held.filter((t) => t.address === address).length >= limits.tunnelsPerAddress)
  }

  return {
    ticket(wallet, origin, client) {
      if (stopped) return { status: 503, body: { error: 'tunnel-unavailable' } }
      if (!options.allowedOrigins.includes(origin)) return { status: 403, body: { error: 'origin-not-allowed' } }
      if (liveTickets() >= MAX_TICKETS || full(wallet, client)) return { status: 429, body: { error: 'too-many-tunnels' } }
      const token = randomUUID()
      tickets.set(token, { wallet, origin, client, expires: Date.now() + TICKET_MS })
      return { status: 200, body: { token } }
    },
    upgradeEditor(request, client) {
      if (stopped) return { status: 503 }
      const url = new URL(request.url)
      const origin = request.headers.get('origin') ?? ''
      if (url.pathname !== base + PHONE_TUNNEL_SOCKET_PATH || !options.allowedOrigins.includes(origin)) return { status: 403 }
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return { status: 426 }
      const protocols = (request.headers.get('sec-websocket-protocol') ?? '').split(',').map((value) => value.trim())
      if (protocols.length !== 2 || protocols[0] !== PHONE_TUNNEL_PROTOCOL || !protocols[1].startsWith(PHONE_TUNNEL_TICKET_PREFIX)) return { status: 403 }
      const token = protocols[1].slice(PHONE_TUNNEL_TICKET_PREFIX.length)
      const ticket = tickets.get(token)
      if (ticket === undefined || ticket.expires <= Date.now() || ticket.origin !== origin) return { status: 403 }
      // the ticket's address: a proxy that hides this one must not let the socket escape the count
      const address = client ?? ticket.client
      if (full(ticket.wallet, address)) return { status: 429 }
      tickets.delete(token)
      const realmBase = (options.publicUrl ?? url.origin + base).replace(/\/$/, '')
      return upgradeWebSocketResponse((socket: WebSocket) => connectEditor(socket, address, ticket.wallet, realmBase))
    },
    upgradePhone(request, token) {
      const tunnel = tunnels.get(token)
      if (tunnel === undefined) return { status: 404 }
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return { status: 404 }
      if (tunnel.phones.size >= limits.phonesPerTunnel) return { status: 429 }
      return upgradeWebSocketResponse((socket: WebSocket) => {
        if (tunnels.get(token) !== tunnel) { socket.close(1001, 'The editor closed the preview'); return }
        tunnel.phones.add(socket)
        // the app only listens; anything it sends is dropped
        socket.on('error', () => socket.close())
        socket.on('close', () => tunnel.phones.delete(socket))
        logger.info(`tunnel ${token.slice(0, 6)}: a phone is listening for reloads`)
      })
    },
    async handle(request, token, path) {
      const tunnel = tunnels.get(token)
      if (tunnel === undefined) return plain(404, 'This preview link has closed. Open a new one from the editor.')
      const method = request.method
      if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...HEADERS, 'Access-Control-Allow-Methods': 'GET, HEAD, POST', 'Access-Control-Allow-Headers': 'Content-Type' } })
      if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return plain(405, 'Method not allowed')
      if (!phoneTunnelResource(path, method)) return plain(404, 'Not found')
      const hit = method === 'POST' ? undefined : tunnel.cache.get(path)
      if (hit !== undefined) {
        // refresh its place: the oldest entries are the ones evicted
        tunnel.cache.delete(path)
        tunnel.cache.set(path, hit)
        return respond(method, path, hit)
      }
      let body: Buffer | undefined
      if (method === 'POST') {
        const bytes = Buffer.from(await request.arrayBuffer())
        if (bytes.byteLength > PHONE_TUNNEL_MAX_REQUEST_BYTES) return plain(413, 'Request too large')
        body = bytes
      }
      try {
        return respond(method, path, await ask(tunnel, method, path, body, request.signal))
      } catch (error) {
        return plain(502, error instanceof Error ? error.message : 'The editor could not answer')
      }
    },
    async [STOP_COMPONENT]() {
      stopped = true
      tickets.clear()
      for (const token of [...tunnels.keys()]) {
        const tunnel = tunnels.get(token)
        tunnel?.editor.close(1001, 'The service is restarting')
        close(token)
      }
    }
  }
}
