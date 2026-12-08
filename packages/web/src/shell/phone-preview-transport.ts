import { object } from '@dcl-editor/contract'
import { fetchPreviewResource } from './preview-resource'

export function createPreviewTransport(entry: string | null, session: string, receive: (message: Record<string, unknown>) => void) {
  const origin = entry === null ? null : new URL(entry).origin
  let instance = ''
  let target: Window | null = null
  let realm = ''
  let relayRealm = ''
  let pending = new AbortController()
  let requests = 0
  const budget = { used: 0 }

  const send = (message: Record<string, unknown>, transfer: Transferable[] = []): void => {
    if (target !== null && origin !== null) target.postMessage({ ...message, session, instance }, origin, transfer)
  }
  const relay = async (message: Record<string, unknown>): Promise<void> => {
    if (typeof message.requestId !== 'string' || message.requestId.length > 128 || typeof message.path !== 'string') return
    const requestId = message.requestId
    if (requests >= 64) {
      send({ type: 'realm-response', requestId, error: 'Too many preview resource requests' })
      return
    }
    const controller = pending
    const source = target
    const request = new AbortController()
    const timeout = setTimeout(() => request.abort(new Error('Preview resource timed out')), 30_000)
    let held = 0
    requests++
    try {
      const resource = await fetchPreviewResource({
        realm, relayRealm, path: message.path, method: message.method, body: message.body,
        signal: AbortSignal.any([controller.signal, request.signal]), budget
      })
      held = resource.held
      const body = resource.body
      if (!controller.signal.aborted && source === target) send({ type: 'realm-response', requestId, status: resource.status, headers: { 'Content-Type': resource.contentType }, body }, [body])
    } catch (error) {
      if (!controller.signal.aborted && source === target) send({ type: 'realm-response', requestId, error: error instanceof Error ? error.message : String(error) })
    } finally {
      clearTimeout(timeout)
      request.abort()
      budget.used -= held
      requests--
    }
  }
  const onMessage = (event: MessageEvent<unknown>): void => {
    const message = event.data
    if (event.origin !== origin || !object(message) || message.session !== session || message.instance !== instance || instance === '') return
    if (message.type === 'connect' && target === null && event.source !== null && 'postMessage' in event.source) target = event.source as Window
    if (event.source !== target || target === null) return
    if (message.type === 'realm-request') void relay(message)
    else receive(message)
  }
  window.addEventListener('message', onMessage)
  return {
    send,
    reset: (nextInstance = '', nextRealm = '', nextRelayRealm = ''): void => {
      pending.abort()
      pending = new AbortController()
      target = null
      instance = nextInstance
      realm = nextRealm
      relayRealm = nextRelayRealm
    },
    dispose: (): void => { pending.abort(); window.removeEventListener('message', onMessage) }
  }
}
