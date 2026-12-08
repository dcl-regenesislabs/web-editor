// The phone tunnel: the editor tab serves its preview realm to a phone through the service.
// A phone app opens `decentraland://open?preview=<realm>` and fetches the realm over HTTPS; the
// service forwards each request over the tab's socket and streams the answer back.
//
// The tab opens the socket with a single-use ticket from a signed POST to PHONE_TUNNEL_CONNECT_PATH,
// offered as the subprotocols [PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_TICKET_PREFIX + token].
//
// Over the socket, text frames are JSON messages below. A response's body follows its
// `response` message as binary frames, each prefixed with the request id (u32, big-endian),
// until `size` bytes have arrived.

export const PHONE_TUNNEL_CONNECT_PATH = '/tunnel/connect'
export const PHONE_TUNNEL_SOCKET_PATH = '/tunnel/socket'
export const PHONE_TUNNEL_PROTOCOL = 'dcl-phone-tunnel-v1'
export const PHONE_TUNNEL_TICKET_PREFIX = 'dcl-ticket.'
// the realm's path under the service: lowercase, because the app lowercases the URL it opens a
// socket to (godot-explorer preview_websocket.gd)
export const PHONE_TUNNEL_REALM_PREFIX = '/t/'
export const PHONE_TUNNEL_CHUNK_BYTES = 1024 * 1024
export const PHONE_TUNNEL_MAX_REQUEST_BYTES = 1024 * 1024
export const PHONE_TUNNEL_MAX_RESPONSE_BYTES = 64 * 1024 * 1024

export type PhoneTunnelServerMessage =
  | { kind: 'opened'; realm: string }
  | { kind: 'request'; id: number; method: 'GET' | 'HEAD' | 'POST'; path: string; body?: string }

export type PhoneTunnelEditorMessage =
  // `cache`: the bytes never change under this path, so the service may answer it again itself.
  // No content type: the service sets it from the route, never from what the tab says.
  | { kind: 'response'; id: number; status: number; size: number; cache: boolean }
  | { kind: 'error'; id: number; message: string }
  // a build replaced the scene: the service tells the phones to reload it
  | { kind: 'updated'; entityId: string }

export type PhoneLink =
  | { ok: true; realm: string; link: string }
  | { ok: false; reason: 'no-scene' | 'unavailable'; message?: string }

// What the realm serves: the same routes the phone preview relays (see phone-preview-transport).
export function phoneTunnelResource(path: string, method: string): boolean {
  if (path.length > 8192) return false
  if (method === 'POST') return path === '/content/entities/active'
  if (method !== 'GET' && method !== 'HEAD') return false
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return false
  }
  return path === '/about' || path === '/scene.json' ||
    /^\/content\/contents\/(?:b64-[A-Za-z0-9+/=]+|[A-Za-z0-9]+)$/.test(decoded)
}

// The type a realm route is served with: JSON for the realm's own documents, bytes for content.
export function phoneTunnelContentType(path: string): string {
  return path.startsWith('/content/contents/') ? 'application/octet-stream' : 'application/json'
}
