// The editor's end of the phone tunnel (contract/src/phone-tunnel.ts): a socket to the service,
// which hands out a public realm URL and forwards the phone's requests here, to be answered from
// the preview realm this page's service worker serves.
import {
  PHONE_TUNNEL_CHUNK_BYTES, PHONE_TUNNEL_SOCKET_PATH, object,
  type PhoneLink, type PhoneTunnelEditorMessage
} from '@dcl-editor/contract'
import { fetchPreviewResource } from './preview-resource'

const OPEN_TIMEOUT_MS = 10_000
const REQUEST_TIMEOUT_MS = 30_000
const MAX_REQUESTS = 64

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
  socket: WebSocket
  realm: string
  projectId: string
  link: Promise<PhoneLink>
  controller: AbortController
}

export function createPhoneTunnel(
  service: string | null,
  entityIdOf: (projectId: string) => Promise<string>,
  environment: string | null,
  connect: (url: string) => WebSocket = (url) => new WebSocket(url)
) {
  let current: Open | null = null
  const budget = { used: 0 }
  let requests = 0

  const send = (open: Open, message: PhoneTunnelEditorMessage): void => {
    if (current === open && open.socket.readyState === WebSocket.OPEN) open.socket.send(JSON.stringify(message))
  }

  async function answer(open: Open, relayRealm: string, message: Record<string, unknown>): Promise<void> {
    const id = message.id
    if (typeof id !== 'number' || typeof message.path !== 'string') return
    if (requests >= MAX_REQUESTS) { send(open, { kind: 'error', id, message: 'Too many preview requests at once' }); return }
    const path = message.path
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    let held = 0
    requests++
    try {
      const resource = await fetchPreviewResource({
        realm: open.realm, relayRealm, path, method: message.method, body: decodeBody(message.body),
        signal: AbortSignal.any([open.controller.signal, timeout]), budget
      })
      held = resource.held
      // the scene entity keeps its id across builds; every other content hash is versioned
      const entity = `/content/contents/${await entityIdOf(open.projectId)}`
      const cache = message.method === 'GET' && resource.status === 200 && path.startsWith('/content/contents/') && decodeURIComponent(path) !== entity
      const bytes = new Uint8Array(resource.body)
      send(open, { kind: 'response', id, status: resource.status, contentType: resource.contentType, size: bytes.byteLength, cache })
      for (let offset = 0; offset < bytes.byteLength; offset += PHONE_TUNNEL_CHUNK_BYTES) {
        if (current !== open || open.socket.readyState !== WebSocket.OPEN) break
        const chunk = bytes.subarray(offset, offset + PHONE_TUNNEL_CHUNK_BYTES)
        const frame = new Uint8Array(4 + chunk.byteLength)
        new DataView(frame.buffer).setUint32(0, id)
        frame.set(chunk, 4)
        open.socket.send(frame)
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
    open.socket.close()
  }

  return {
    // a link the phone app opens; asking again for the same realm answers the same link
    open(realm: string, position: string, projectId: string): Promise<PhoneLink> {
      if (service === null) return Promise.resolve({ ok: false, reason: 'unavailable', message: 'This page has no editor service.' })
      const local = realm.replace(/\/$/, '')
      if (current !== null && current.realm === local && current.socket.readyState <= WebSocket.OPEN) return current.link
      close()
      const socket = connect(tunnelSocketUrl(service))
      socket.binaryType = 'arraybuffer'
      const open: Open = { socket, realm: local, projectId, controller: new AbortController(), link: Promise.resolve({ ok: false, reason: 'unavailable' }) }
      current = open
      open.link = new Promise<PhoneLink>((resolve) => {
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
