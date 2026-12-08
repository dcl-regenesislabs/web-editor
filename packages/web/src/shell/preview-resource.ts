import { object, phoneTunnelResource } from '@dcl-editor/contract'

export const MAX_BUFFERED_BYTES = 64 * 1024 * 1024
const MAX_JSON_BYTES = 4 * 1024 * 1024

export interface PreviewResource {
  status: number
  contentType: string
  body: ArrayBuffer
  // bytes counted against the budget until the caller has passed the body on
  held: number
}

// One request a phone made of the preview realm, answered from the realm this page serves. The
// realm's URLs inside JSON answers are rewritten to `relayRealm`, the address the phone knows.
export async function fetchPreviewResource(input: {
  realm: string
  relayRealm: string
  path: string
  method: unknown
  body?: unknown
  signal: AbortSignal
  // bytes buffered across every request in flight
  budget: { used: number }
}): Promise<PreviewResource> {
  const { realm, relayRealm, path, method } = input
  let held = 0
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    const url = new URL(realm + path)
    // Scene workers must never borrow the editor window's access to realm storage.
    if (!url.href.startsWith(realm + '/') || !phoneTunnelResource(path, String(method))) throw new Error('Invalid preview resource')
    if (input.body !== undefined && (!(input.body instanceof ArrayBuffer) || input.body.byteLength > 1024 * 1024)) throw new Error('Invalid preview request body')
    const response = await fetch(url, {
      method: String(method), credentials: 'omit', redirect: 'error', signal: input.signal,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? input.body as ArrayBuffer | undefined : undefined
    })
    const contentType = response.headers.get('Content-Type') ?? 'application/octet-stream'
    const limit = contentType.includes('application/json') ? MAX_JSON_BYTES : MAX_BUFFERED_BYTES
    reader = response.body?.getReader()
    if (Number(response.headers.get('Content-Length')) > limit) throw new Error('Preview resource exceeds the memory limit')
    const chunks: Uint8Array[] = []
    if (reader !== undefined) {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        held += value.byteLength
        input.budget.used += value.byteLength
        if (held > limit || input.budget.used > MAX_BUFFERED_BYTES) throw new Error('Preview resource exceeds the memory limit')
        chunks.push(value)
      }
    }
    const bytes = new Uint8Array(held)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    chunks.length = 0
    let body = bytes.buffer
    if (method !== 'HEAD' && body.byteLength > 0 && contentType.includes('application/json')) {
      const json: unknown = JSON.parse(new TextDecoder().decode(body))
      const rewrite = (value: unknown): unknown => {
        if (typeof value === 'string') return value.startsWith(realm + '/') || value === realm ? relayRealm + value.slice(realm.length) : value
        if (Array.isArray(value)) return value.map(rewrite)
        if (object(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item)]))
        return value
      }
      body = new TextEncoder().encode(JSON.stringify(rewrite(json))).buffer
    }
    return { status: response.status, contentType, body, held }
  } catch (error) {
    input.budget.used -= held
    throw error
  } finally {
    if (reader !== undefined) void reader.cancel().catch((error: unknown) => {
      if (!(error instanceof Error && error.name === 'AbortError')) console.warn('Preview stream cleanup:', error)
    })
  }
}
