// The service's one WebSocket server is shared by the assistant, the tab that serves a phone
// preview and the phones. Each kind gets the message size it needs and no more: what a peer has
// sent of an unfinished message sits in memory outside every other budget.
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'
import { ASSISTANT_MAX_MESSAGE_BYTES, ASSISTANT_PROTOCOL } from '../../contract/src/assistant.ts'
import { PHONE_TUNNEL_CHUNK_BYTES, PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_SOCKET_PATH } from '../../contract/src/phone-tunnel.ts'

const PHONE_MAX_MESSAGE_BYTES = 1024
const TUNNEL_MAX_MESSAGE_BYTES = PHONE_TUNNEL_CHUNK_BYTES + 1024

const OPTIONS = {
  noServer: true, perMessageDeflate: false, maxFragments: 4096, maxBufferedChunks: 16384, closeTimeout: 5000,
  handleProtocols: (protocols: Set<string>) =>
    protocols.has(ASSISTANT_PROTOCOL) ? ASSISTANT_PROTOCOL : protocols.has(PHONE_TUNNEL_PROTOCOL) ? PHONE_TUNNEL_PROTOCOL : false
}

/** Sends unless the peer has stopped reading: then the socket ends, and what was queued goes with it. */
export function sendWithin(socket: WebSocket, data: string, maxQueued: number): boolean {
  if (socket.bufferedAmount > maxQueued) { socket.terminate(); return false }
  socket.send(data)
  return true
}

export class ServiceSockets extends WebSocketServer {
  private readonly tunnel = new WebSocketServer({ ...OPTIONS, maxPayload: TUNNEL_MAX_MESSAGE_BYTES })
  private readonly phone = new WebSocketServer({ ...OPTIONS, maxPayload: PHONE_MAX_MESSAGE_BYTES })

  constructor() {
    super({ ...OPTIONS, maxPayload: ASSISTANT_MAX_MESSAGE_BYTES })
  }

  override handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, done: (client: WebSocket, request: IncomingMessage) => void): void {
    const path = (request.url ?? '').split('?', 1)[0]
    if (path.endsWith('/assistant/socket')) super.handleUpgrade(request, socket, head, done)
    else (path.endsWith(PHONE_TUNNEL_SOCKET_PATH) ? this.tunnel : this.phone).handleUpgrade(request, socket, head, done)
  }

  terminateAll(): void {
    for (const server of [this, this.tunnel, this.phone]) for (const client of server.clients) client.terminate()
  }
}
