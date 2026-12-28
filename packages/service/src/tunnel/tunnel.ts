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
  PHONE_TUNNEL_CHUNK_BYTES, PHONE_TUNNEL_MAX_REQUEST_BYTES, PHONE_TUNNEL_MAX_RESPONSE_BYTES, PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_REALM_PREFIX,
  PHONE_TUNNEL_SOCKET_PATH, PHONE_TUNNEL_TICKET_PREFIX, phoneTunnelContentType, phoneTunnelResource
} from '../../../contract/src/phone-tunnel.ts'
import type { PhoneTunnelServerMessage } from '../../../contract/src/phone-tunnel.ts'
import { readUpTo } from '../body.ts'
import { sendWithin } from '../sockets.ts'

export interface TunnelLimits {
  tunnels: number
  tunnelsPerAddress: number
  tunnelsPerWallet: number
  phonesPerTunnel: number
  phones: number
  requestsAtOnce: number
  requestMs: number
  // an announced answer that sends nothing for this long gives its bytes back
  stallMs: number
  // answers being sent to the phones of one tunnel at once
  sendingAtOnce: number
  // bytes buffered for answers in flight, per wallet or address and across all of them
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
  phones: 256,
  requestsAtOnce: 64,
  requestMs: 30_000,
  stallMs: 5000,
  sendingAtOnce: 128,
  bufferedBytes: 128 * 1024 * 1024,
  totalBufferedBytes: 512 * 1024 * 1024,
  cacheBytes: 256 * 1024 * 1024
}

const KEEPALIVE_MS = 30_000
const TICKET_MS = 30_000
const MAX_TICKETS = 100
const MAX_QUEUED_TO_EDITOR = 4 * 1024 * 1024
const MAX_QUEUED_TO_PHONE = 64 * 1024
// what an answer holds beside its body: a cache entry, or the frames it came in
const ENTRY_BYTES = 1024
const SEND_SLICE = 256 * 1024
// a phone that never finishes reading an answer stops counting against the others
const SENDING_MS = 5 * 60_000

interface Answer {
  status: number
  body: Buffer
  // gives back the bytes counted for it, once the phone has them; a cached answer is counted as cache
  sent?: () => void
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
  stall?: ReturnType<typeof setTimeout>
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
  sending: number
  // aborted when the tab goes away, with the answers still being sent
  closed: AbortController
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

  const cost = (path: string, answer: Answer): number => answer.body.byteLength + path.length * 2 + ENTRY_BYTES

  function forget(path: string, answer: Answer): void {
    cached -= cost(path, answer)
  }

  function release(tunnel: Tunnel, size: number): void {
    tunnel.buffered -= size
    buffered -= size
  }

  // a second tab, or a second wallet behind one address, gets no second share
  function heldBeside(tunnel: Tunnel): number {
    let held = 0
    for (const other of tunnels.values()) {
      if (other.wallet === tunnel.wallet || (other.address !== undefined && other.address === tunnel.address)) held += other.buffered
    }
    return held
  }

  function remember(tunnel: Tunnel, path: string, answer: Answer): void {
    const size = cost(path, answer)
    if (size > limits.cacheBytes / 4 || tunnel.cache.has(path)) return
    // oldest first, this tunnel's own entries: one creator's scene cannot evict another's
    let own = [...tunnel.cache].reduce((sum, [key, entry]) => sum + cost(key, entry), 0)
    for (const [key, entry] of tunnel.cache) {
      if (cached + size <= limits.cacheBytes && own + size <= limits.cacheBytes / 2) break
      tunnel.cache.delete(key)
      forget(key, entry)
      own -= cost(key, entry)
    }
    if (cached + size > limits.cacheBytes) return
    tunnel.cache.set(path, answer)
    cached += size
  }

  function close(token: string): void {
    const tunnel = tunnels.get(token)
    if (tunnel === undefined) return
    tunnels.delete(token)
    tunnel.closed.abort()
    // through fail(): the bytes an answer announced are given back to the shared ceiling too
    for (const id of [...tunnel.pending.keys()]) fail(tunnel, id, 'The editor closed the tunnel')
    for (const [path, entry] of tunnel.cache) forget(path, entry)
    tunnel.cache.clear()
    for (const phone of tunnel.phones) phone.close(1001, 'The editor closed the preview')
    tunnel.phones.clear()
  }

  function finish(tunnel: Tunnel, id: number, pending: Pending): void {
    clearTimeout(pending.timer)
    clearTimeout(pending.stall)
    tunnel.pending.delete(id)
    const answer = { status: pending.status, body: Buffer.concat(pending.chunks, pending.received) }
    if (pending.cache && pending.status === 200) remember(tunnel, pending.path, answer)
    pending.resolve({ ...answer, sent: () => release(tunnel, pending.size) })
  }

  function fail(tunnel: Tunnel, id: number, message: string): void {
    const pending = tunnel.pending.get(id)
    if (pending === undefined) return
    clearTimeout(pending.timer)
    clearTimeout(pending.stall)
    tunnel.pending.delete(id)
    if (pending.headed) release(tunnel, pending.size)
    pending.reject(new Error(message))
  }

  function awaitChunk(tunnel: Tunnel, id: number, pending: Pending): void {
    clearTimeout(pending.stall)
    pending.stall = setTimeout(() => fail(tunnel, id, 'The editor stopped answering'), limits.stallMs)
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
      if (entry !== undefined) { tunnel.cache.delete(stale); forget(stale, entry) }
      const frame = JSON.stringify({ type: 'SCENE_UPDATE', payload: { sceneId: value.entityId, sceneType: 'scene' } })
      for (const phone of tunnel.phones) if (phone.readyState === WebSocket.OPEN) sendWithin(phone, frame, MAX_QUEUED_TO_PHONE)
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
    if (heldBeside(tunnel) + size > limits.bufferedBytes || buffered + size > limits.totalBufferedBytes) {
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
    else awaitChunk(tunnel, value.id, pending)
  }

  function onEditorBinary(tunnel: Tunnel, data: Buffer): void {
    if (data.byteLength < 4) return
    const id = data.readUInt32BE(0)
    const pending = tunnel.pending.get(id)
    if (pending === undefined || !pending.headed) return
    const chunk = data.subarray(4)
    if (pending.received + chunk.byteLength > pending.size) { fail(tunnel, id, 'The editor sent more than it announced'); return }
    // a tab sends whole chunks; many small ones would cost far more memory than the bytes counted for them
    if (chunk.byteLength === 0 || pending.chunks.length >= Math.ceil(pending.size / PHONE_TUNNEL_CHUNK_BYTES) + 16) {
      fail(tunnel, id, 'The editor sent an invalid answer')
      return
    }
    pending.chunks.push(chunk)
    pending.received += chunk.byteLength
    if (pending.received === pending.size) finish(tunnel, id, pending)
    else awaitChunk(tunnel, id, pending)
  }

  function connectEditor(socket: WebSocket, address: string | undefined, wallet: string, realmBase: string): void {
    if (stopped) { socket.terminate(); return }
    let token = randomBytes(24).toString('hex')
    while (tunnels.has(token)) token = randomBytes(24).toString('hex')
    const tunnel: Tunnel = { editor: socket, address, wallet, phones: new Set(), pending: new Map(), next: 1, buffered: 0, sending: 0, closed: new AbortController(), cache: new Map() }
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
      if (!sendWithin(tunnel.editor, JSON.stringify(message), MAX_QUEUED_TO_EDITOR)) fail(tunnel, id, 'The editor stopped answering')
    })
  }

  function respond(tunnel: Tunnel, method: string, path: string, answer: Answer, signal: AbortSignal): Response {
    const headers = { ...HEADERS, 'Content-Type': phoneTunnelContentType(path), 'Content-Length': String(answer.body.byteLength) }
    const empty = method === 'HEAD' || [204, 205, 304].includes(answer.status)
    if (empty || tunnel.sending >= limits.sendingAtOnce) {
      answer.sent?.()
      return empty ? new Response(null, { status: answer.status, headers }) : plain(503, 'The preview is busy; try again')
    }
    return new Response(streamed(tunnel, answer, signal), { status: answer.status, headers })
  }

  // sent in slices of the one buffer: a body handed to Response whole is copied for every request
  function streamed(tunnel: Tunnel, { body, sent }: Answer, request: AbortSignal): ReadableStream<Uint8Array> {
    const signal = AbortSignal.any([request, tunnel.closed.signal])
    let offset = 0
    let ended = false
    const end = () => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      signal.removeEventListener('abort', end)
      tunnel.sending--
      sent?.()
    }
    const timer = setTimeout(end, SENDING_MS)
    timer.unref()
    tunnel.sending++
    signal.addEventListener('abort', end, { once: true })
    return new ReadableStream<Uint8Array>({
      start(controller) {
        signal.addEventListener('abort', () => { if (offset < body.byteLength) controller.error(new Error('The preview closed')) }, { once: true })
      },
      pull(controller) {
        if (offset < body.byteLength) controller.enqueue(new Uint8Array(body.subarray(offset, offset += SEND_SLICE)))
        if (offset >= body.byteLength) { end(); controller.close() }
      },
      cancel: end
    }, { highWaterMark: 0 })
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
      const waiting = liveTickets()
      const unused = (own: (ticket: { wallet: string; client?: string }) => boolean) => [...tickets.values()].filter(own).length
      if (waiting >= MAX_TICKETS || full(wallet, client) || unused((ticket) => ticket.wallet === wallet) >= 4 ||
        (client !== undefined && unused((ticket) => ticket.client === client) >= 8)) return { status: 429, body: { error: 'too-many-tunnels' } }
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
      let phones = 0
      for (const other of tunnels.values()) phones += other.phones.size
      if (tunnel.phones.size >= limits.phonesPerTunnel || phones >= limits.phones) return { status: 429 }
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
        return respond(tunnel, method, path, hit, request.signal)
      }
      let body: Buffer | undefined
      if (method === 'POST') {
        if (Number(request.headers.get('content-length') ?? 0) > PHONE_TUNNEL_MAX_REQUEST_BYTES) return plain(413, 'Request too large')
        const bytes = await readUpTo(request, PHONE_TUNNEL_MAX_REQUEST_BYTES, limits.requestMs)
        if (bytes === 'timeout') return plain(408, 'The request took too long')
        if (bytes === null) return plain(413, 'Request too large')
        body = Buffer.from(bytes)
      }
      try {
        return respond(tunnel, method, path, await ask(tunnel, method, path, body, request.signal), request.signal)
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
