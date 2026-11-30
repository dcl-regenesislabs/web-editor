// A Chrome DevTools Protocol client over the browser's own socket, with flattened sessions so one
// connection reaches every window and the explorer's app frame (an out-of-process iframe).

// an assistant tool call may wait for a build and a scene restart
const EVALUATE_MS = 300_000

export async function connect(port) {
  const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json())
  const ws = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', () => reject(new Error(`no DevTools socket on port ${port}`)), { once: true })
  })
  let next = 0
  const pending = new Map()
  const detachListeners = new Set()
  const settle = (id, waiting) => {
    clearTimeout(waiting.timer)
    pending.delete(id)
  }
  ws.addEventListener('message', (message) => {
    const data = JSON.parse(String(message.data))
    // a frame that reloads takes its session with it; nothing would answer a call left on it
    if (data.method === 'Target.detachedFromTarget') {
      for (const [id, waiting] of pending) {
        if (waiting.sessionId !== data.params.sessionId) continue
        settle(id, waiting)
        waiting.reject(new Error(`${waiting.method}: the page went away`))
      }
      for (const listener of detachListeners) listener(data.params.sessionId)
      return
    }
    const waiting = data.id === undefined ? undefined : pending.get(data.id)
    if (waiting === undefined) return
    settle(data.id, waiting)
    if (data.error) waiting.reject(new Error(`${waiting.method}: ${data.error.message}`))
    else waiting.resolve(data.result)
  })
  ws.addEventListener('close', () => {
    for (const [id, waiting] of pending) {
      settle(id, waiting)
      waiting.reject(new Error('the browser closed the DevTools socket'))
    }
  })
  // timeoutMs bounds a call the browser never answers, which would otherwise end the process quietly
  const send = (method, params = {}, sessionId, timeoutMs = 60_000) =>
    new Promise((resolve, reject) => {
      const id = ++next
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`${method}: no answer within ${timeoutMs / 1000} s`))
      }, timeoutMs)
      pending.set(id, { resolve, reject, method, sessionId, timer })
      ws.send(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) }))
    })

  // Runs fn(...args) in the session's page and answers its value (awaited, JSON-copied).
  async function evaluate(sessionId, fn, ...args) {
    const result = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true
    }, sessionId, EVALUATE_MS)
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text
      throw new Error(String(detail).split('\n')[0])
    }
    return result.result.value
  }

  // listener(sessionId) when a session ends: its page or frame closed or reloaded
  const onDetach = (listener) => detachListeners.add(listener)

  return { send, evaluate, onDetach, close: () => ws.close() }
}
