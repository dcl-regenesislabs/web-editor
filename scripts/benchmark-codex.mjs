import { zstdDecompressSync } from 'node:zlib'
import { InMemoryCredentialStore } from '@earendil-works/pi-ai'
import { openaiCodexProvider } from '@earendil-works/pi-ai/providers/openai-codex'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { codexModel, relayDescriptor } from './benchmark-input.mjs'

export async function codexRuntime(model, relay, send = fetch) {
  codexModel(model)
  const codex = openaiCodexProvider()
  const { endpoint, ticket } = relayDescriptor(relay)
  const credentials = new InMemoryCredentialStore()
  // Pi needs an account ID to build a Codex request. All of its headers stay local.
  const claim = btoa(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'benchmark' } }))
  await credentials.modify(codex.id, async () => ({
    type: 'oauth', access: `local.${claim}.unused`, refresh: '', expires: Number.MAX_SAFE_INTEGER
  }))
  const runtime = await ModelRuntime.create({ credentials, modelsPath: null, refreshOnCreate: false })
  async function forward(_url, request) {
    const encoding = new Headers(request.headers).get('content-encoding')
    const body = encoding === 'zstd' ? zstdDecompressSync(request.body, { maxOutputLength: 16 * 1024 * 1024 }).toString() : request.body
    if (request.method !== 'POST' || typeof body !== 'string' || JSON.parse(body).model !== model) {
      throw new Error('Unexpected benchmark request')
    }
    return send(endpoint, {
      method: 'POST', body, signal: request.signal, redirect: 'error', credentials: 'omit',
      headers: { authorization: `Bearer ${ticket}`, 'content-type': 'application/json', accept: 'text/event-stream' }
    })
  }
  const transport = { transport: 'sse', fetch: forward, maxRetries: 0 }
  async function denied() { throw new Error('The benchmark worker cannot sign in or refresh Codex') }
  runtime.registerNativeProvider({
    ...codex,
    auth: { oauth: { ...codex.auth.oauth, login: denied, refresh: denied } },
    stream: (target, context, options) => codex.stream(target, context, { ...options, ...transport }),
    streamSimple: (target, context, options) => codex.streamSimple(target, context, { ...options, ...transport })
  })
  return runtime
}
