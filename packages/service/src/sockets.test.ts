import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { ServiceSockets } from './sockets.ts'

const cleanup: Array<() => void> = []
afterEach(() => { for (const close of cleanup.splice(0)) close() })

it.each([
  ['/t/0123', 2 * 1024, 1009],
  ['/tunnel/socket', 2 * 1024 * 1024, 1009],
  ['/tunnel/socket', 1024 * 1024 + 4, 1000],
  ['/assistant/socket', 2 * 1024 * 1024, 1000]
])('%s given %i bytes closes with %i', async (path, size, code) => {
  const sockets = new ServiceSockets()
  const server = createServer()
  server.on('upgrade', (request, socket, head) => sockets.handleUpgrade(request, socket, head, (client) => {
    client.on('error', () => {})
    client.on('message', () => client.close(1000))
  }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(() => { sockets.terminateAll(); server.close() })
  const ws = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)
  await once(ws, 'open')
  ws.send(Buffer.alloc(size))
  expect((await once(ws, 'close'))[0]).toBe(code)
})
