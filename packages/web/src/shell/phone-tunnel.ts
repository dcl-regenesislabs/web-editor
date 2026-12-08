// The editor's end of the phone tunnel (contract/src/phone-tunnel.ts): a socket to the service,
// which hands out a public realm URL and forwards the phone's requests here, to be answered from
// the preview realm this page's service worker serves.
import {
  PHONE_TUNNEL_CHUNK_BYTES, PHONE_TUNNEL_CONNECT_PATH, PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_SOCKET_PATH, PHONE_TUNNEL_TICKET_PREFIX,
  object, type PhoneLink, type PhoneTunnelEditorMessage
} from '@dcl-editor/contract'
import type { HostFetchInit } from '@ui/engine/hosted'
import { log } from '@ui/log'
import { fetchPreviewResource } from './preview-resource'

const OPEN_TIMEOUT_MS = 10_000
const REQUEST_TIMEOUT_MS = 30_000
const MAX_REQUESTS = 64
const UNAVAILABLE = 'The editor service is not answering; try again in a moment.'
// frames queued in the socket before the next chunk waits for them to drain
const MAX_QUEUED_BYTES = 4 * PHONE_TUNNEL_CHUNK_BYTES

export function tunnelSocketUrl(service: string): string {
  const url = new URL(PHONE_TUNNEL_SOCKET_PATH.slice(1), service.replace(/\/$/, '') + '/')
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

// `dclenv`: the app must be on the editor's environment, or it asks another gatekeeper and Pulse
// for the scene's room and never meets the scene server
export function phoneDeepLink(realm: string, position: string, environment: string | null): string {
  const link = new URL('decentraland://open')
  link.searchParams.set('preview', realm)
  link.searchParams.set('position', position)
  // the app keeps Pulse off in a preview unless asked, and without it the phone and the editor never see each other's avatars
  link.searchParams.set('pulse', 'true')
  if (environment !== null) link.searchParams.set('dclenv', environment)
  return link.href
}

function decodeBody(value: unknown): ArrayBuffer | undefined {
  if (typeof value !== 'string') return undefined
  const text = atob(value)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes.buffer
}

interface Open {
  socket: WebSocket | null
  realm: string
  projectId: string
  link: Promise<PhoneLink>
  controller: AbortController
}

export interface PhoneTunnelOptions {
  service: string | null
  // the scene entity id the phone sees for a project
  entityIdOf(projectId: string): Promise<string>
  environment: string | null
  // a signed request to the service, which answers the socket's ticket
  signedFetch(url: string, init: HostFetchInit): Promise<Response>
  connect?(url: string, protocols: string[]): WebSocket
}

// until the socket can take another chunk, the tunnel is gone, or the request is past its deadline
async function drained(socket: WebSocket, live: () => boolean, signal: AbortSignal): Promise<void> {
  while (live() && !signal.aborted && socket.bufferedAmount > MAX_QUEUED_BYTES) await new Promise((resolve) => setTimeout(resolve, 20))
}

export function createPhoneTunnel({ service, entityIdOf, environment, signedFetch, connect = (url, protocols) => new WebSocket(url, protocols) }: PhoneTunnelOptions) {
  let current: Open | null = null
  const budget = { used: 0 }
  let requests = 0

  const live = (open: Open): boolean => current === open && open.socket?.readyState === WebSocket.OPEN
  const send = (open: Open, message: PhoneTunnelEditorMessage): void => {
    if (live(open)) open.socket?.send(JSON.stringify(message))
  }

  async function answer(open: Open, relayRealm: string, message: Record<string, unknown>): Promise<void> {
    const id = message.id
    if (typeof id !== 'number' || typeof message.path !== 'string') return
    if (requests >= MAX_REQUESTS) { send(open, { kind: 'error', id, message: 'Too many preview requests at once' }); return }
    const path = message.path
    const signal = AbortSignal.any([open.controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    let held = 0
    requests++
    try {
      const resource = await fetchPreviewResource({
        realm: open.realm, relayRealm, path, method: message.method, body: decodeBody(message.body),
        signal, budget
      })
      held = resource.held
      // the scene entity keeps its id across builds; every other content hash is versioned
      const entity = `/content/contents/${await entityIdOf(open.projectId)}`
      const cache = message.method === 'GET' && resource.status === 200 && path.startsWith('/content/contents/') && decodeURIComponent(path) !== entity
      const bytes = new Uint8Array(resource.body)
      send(open, { kind: 'response', id, status: resource.status, size: bytes.byteLength, cache })
      for (let offset = 0; offset < bytes.byteLength; offset += PHONE_TUNNEL_CHUNK_BYTES) {
        const socket = open.socket
        if (socket === null) break
        await drained(socket, () => live(open), signal)
        // gone mid-answer: the service fails the request when it drops the tunnel
        if (!live(open)) break
        // the service gave up on it at the same deadline
        if (signal.aborted) throw new Error('The phone took too long to receive this file')
        const chunk = bytes.subarray(offset, offset + PHONE_TUNNEL_CHUNK_BYTES)
        const frame = new Uint8Array(4 + chunk.byteLength)
        new DataView(frame.buffer).setUint32(0, id)
        frame.set(chunk, 4)
        socket.send(frame)
      }
    } catch (error) {
      if (!open.controller.signal.aborted) send(open, { kind: 'error', id, message: error instanceof Error ? error.message : String(error) })
    } finally {
      budget.used -= held
      requests--
    }
  }

  function close(): void {
    const open = current
    current = null
    if (open === null) return
    open.controller.abort()
    open.socket?.close()
  }

  async function ticket(base: string): Promise<string> {
    const response = await signedFetch(`${base}${PHONE_TUNNEL_CONNECT_PATH}`, { method: 'POST', signal: AbortSignal.timeout(OPEN_TIMEOUT_MS) })
      .catch((error: unknown) => {
        log.warn('phone tunnel ticket request failed', error)
        throw new Error(UNAVAILABLE)
      })
    const body: unknown = await response.json().catch(() => null)
    if (response.ok && object(body) && typeof body.token === 'string') return body.token
    if (response.status === 401 || response.status === 403) throw new Error('Sign in to preview on your phone.')
    if (response.status === 429) throw new Error('Too many phone previews are open; close one and try again.')
    throw new Error(UNAVAILABLE)
  }

  return {
    // a link the phone app opens; asking again for the same realm answers the same link
    open(realm: string, position: string, projectId: string): Promise<PhoneLink> {
      if (service === null) return Promise.resolve({ ok: false, reason: 'unavailable', message: 'This page has no editor service.' })
      const local = realm.replace(/\/$/, '')
      if (current !== null && current.realm === local && (current.socket?.readyState ?? WebSocket.CONNECTING) <= WebSocket.OPEN) return current.link
      close()
      const base = service.replace(/\/$/, '')
      const open: Open = { socket: null, realm: local, projectId, controller: new AbortController(), link: Promise.resolve({ ok: false, reason: 'unavailable' }) }
      current = open
      open.link = ticket(base).then((token) => new Promise<PhoneLink>((resolve) => {
        if (current !== open) { resolve({ ok: false, reason: 'unavailable', message: 'The phone preview was closed.' }); return }
        const socket = connect(tunnelSocketUrl(base), [PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_TICKET_PREFIX + token])
        socket.binaryType = 'arraybuffer'
        open.socket = socket
        const timer = setTimeout(() => { resolve({ ok: false, reason: 'unavailable', message: 'The editor service did not answer.' }); if (current === open) close() }, OPEN_TIMEOUT_MS)
        let relayRealm: string | null = null
        socket.addEventListener('message', (event: MessageEvent<unknown>) => {
          if (typeof event.data !== 'string') return
          let message: unknown
          try { message = JSON.parse(event.data) } catch { return }
          if (!object(message)) return
          if (message.kind === 'opened' && relayRealm === null && typeof message.realm === 'string') {
            relayRealm = message.realm
            clearTimeout(timer)
            resolve({ ok: true, realm: relayRealm, link: phoneDeepLink(relayRealm, position, environment) })
          } else if (message.kind === 'request' && relayRealm !== null) void answer(open, relayRealm, message)
        })
        socket.addEventListener('close', () => {
          clearTimeout(timer)
          resolve({ ok: false, reason: 'unavailable', message: 'The editor service closed the connection.' })
          if (current === open) { current = null; open.controller.abort() }
        })
      }), (error: unknown): PhoneLink => {
        if (current === open) current = null
        return { ok: false, reason: 'unavailable', message: error instanceof Error ? error.message : String(error) }
      })
      return open.link
    },
    // after a build: phones following the realm reload the scene
    async built(projectId: string): Promise<void> {
      const open = current
      if (open === null || open.projectId !== projectId) return
      send(open, { kind: 'updated', entityId: await entityIdOf(projectId) })
    },
    close,
    isOpen: (): boolean => current !== null
  }
}
