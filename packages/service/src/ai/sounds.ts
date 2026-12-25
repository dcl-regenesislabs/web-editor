import { readFile } from 'node:fs/promises'
import { object } from '../../../contract/src/assistant.ts'
import { codexAccountId } from './images.ts'

export const GENERATED_SOUND_KINDS = ['effect', 'ambience', 'music'] as const
export type GeneratedSoundKind = typeof GENERATED_SOUND_KINDS[number]

export interface SoundRequest {
  /** What listeners should hear. */
  description: string
  seconds: number
}

/** One sound model; another provider implements the same. */
export interface SoundProvider {
  /** A 16-bit PCM WAV of the length asked for. */
  generate(request: SoundRequest, signal?: AbortSignal): Promise<Uint8Array>
}

// ChatGPT's Sound tool is not in OpenAI's API: Codex reaches it, with the other ChatGPT apps, on this MCP server
// (codex-rs/codex-mcp/src/mcp/mod.rs). The session needs the api.connectors scopes image-login asks for.
export const CODEX_APPS_URL = 'https://chatgpt.com/backend-api/ps/mcp'
const MCP_PROTOCOL = '2025-06-18'
const TIMEOUT_MS = 5 * 60_000
const POLL_MS = 5000
/** 180 s of 48 kHz stereo is 34.6 MB; the tool makes nothing longer. */
const MAX_WAV_BYTES = 40 * 1024 * 1024

export const SOUND_SIGN_IN = 'The sound model sign-in was refused. The service owner must sign in again with image-login.'

/** Whether the session file at authPath may call ChatGPT apps: one made before image-login asked for it may not. */
export async function canMakeSounds(authPath: string): Promise<boolean> {
  try {
    const file: unknown = JSON.parse(await readFile(authPath, 'utf8'))
    const session = object(file) ? file['openai-codex'] : undefined
    const token = object(session) && typeof session.access === 'string' ? session.access : ''
    const claims: unknown = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'))
    return object(claims) && Array.isArray(claims.scp) && claims.scp.includes('api.connectors.invoke')
  } catch {
    return false
  }
}

type ToolContent = Record<string, unknown>
interface ToolAnswer { content: ToolContent[]; failed: boolean }

const textOf = (answer: ToolAnswer): string =>
  answer.content.map((part) => part.type === 'text' && typeof part.text === 'string' ? part.text : '').filter(Boolean).join(' ')

function wavLink(answer: ToolAnswer): { url: URL; size: number } | null {
  for (const part of answer.content) {
    if (part.type !== 'resource_link' || part.mimeType !== 'audio/wav' || !object(part._meta)) continue
    const link = part._meta['openai/downloadUrl']
    if (typeof link !== 'string' || !URL.canParse(link) || typeof part.size !== 'number') continue
    const url = new URL(link)
    // the link comes from a tool's answer: only OpenAI's file hosts are fetched
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.oaiusercontent.com')) throw new Error('The sound model answered with an unexpected download address.')
    if (part.size <= 0 || part.size > MAX_WAV_BYTES) throw new Error('The sound model answered with a file of an unexpected size.')
    return { url, size: part.size }
  }
  return null
}

/** The JSON-RPC answer to `id`, from a JSON body or an event stream that may carry notifications first. */
async function rpcAnswer(response: Response, id: number): Promise<Record<string, unknown>> {
  const matching = (value: unknown): Record<string, unknown> | null => object(value) && value.id === id ? value : null
  if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const answer = matching(await response.json().catch(() => null))
    if (answer === null) throw new Error('The sound model sent an unreadable answer.')
    return answer
  }
  if (response.body === null) throw new Error('The sound model sent an unreadable answer.')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer = (buffer + (value ?? '') + (done ? '\n\n' : '')).replaceAll('\r\n', '\n')
      for (let at = buffer.indexOf('\n\n'); at !== -1; at = buffer.indexOf('\n\n')) {
        const data = buffer.slice(0, at).split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n')
        buffer = buffer.slice(at + 2)
        if (data === '') continue
        let event: unknown
        try { event = JSON.parse(data) } catch { throw new Error('The sound model sent an unreadable answer.') }
        const answer = matching(event)
        if (answer !== null) return answer
      }
      if (done) throw new Error('The sound model stopped before answering.')
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function httpFailure(status: number): string {
  if (status === 401 || status === 403) return SOUND_SIGN_IN
  if (status === 429) return 'The sound model has reached its ChatGPT usage limit. Try again later.'
  return `The sound model failed (HTTP ${status})`
}

interface Session { call(tool: string, args: Record<string, unknown>): Promise<ToolAnswer> }

async function openSession(token: string, signal: AbortSignal): Promise<Session> {
  let sessionId: string | null = null
  let next = 1
  const post = async (message: Record<string, unknown>): Promise<Response> => {
    const response = await fetch(CODEX_APPS_URL, {
      method: 'POST', signal,
      headers: {
        authorization: `Bearer ${token}`,
        'chatgpt-account-id': codexAccountId(token),
        originator: 'pi',
        'x-openai-product-sku': 'codex',
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        'mcp-protocol-version': MCP_PROTOCOL,
        ...(sessionId === null ? {} : { 'mcp-session-id': sessionId })
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...message })
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(httpFailure(response.status))
    }
    sessionId = response.headers.get('mcp-session-id') ?? sessionId
    return response
  }
  const request = async (method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const id = next++
    const answer = await rpcAnswer(await post({ id, method, params }), id)
    if (object(answer.error)) {
      throw new Error(`The sound model failed: ${typeof answer.error.message === 'string' ? answer.error.message.slice(0, 300) : 'unknown error'}`)
    }
    return object(answer.result) ? answer.result : {}
  }
  await request('initialize', { protocolVersion: MCP_PROTOCOL, capabilities: {}, clientInfo: { name: 'dcl-editor-service', version: '1' } })
  await (await post({ method: 'notifications/initialized' })).body?.cancel()
  return {
    async call(tool, args) {
      const result = await request('tools/call', { name: tool, arguments: args })
      return { content: Array.isArray(result.content) ? result.content.filter(object) : [], failed: result.isError === true }
    }
  }
}

export function createCodexSoundProvider(options: { token(signal?: AbortSignal): Promise<string>; pollMs?: number }): SoundProvider {
  return {
    async generate(request, signal) {
      const deadline = AbortSignal.timeout(TIMEOUT_MS)
      const combined = signal === undefined ? deadline : AbortSignal.any([signal, deadline])
      const session = await openSession(await options.token(combined), combined)
      let answer = await session.call('sound.generate_audio', { seconds: request.seconds, caption: { description: request.description } })
      // the task's id comes with the first answer; one that is still pending has no file yet
      const task = /audiogen_[0-9a-f]+/.exec(textOf(answer))?.[0]
      for (;;) {
        // a blocked or failed clip is final: asking again would only spend the plan
        if (answer.failed) throw new Error(`The sound model did not make it: ${textOf(answer).slice(0, 300) || 'no reason given'}`)
        const link = wavLink(answer)
        if (link !== null) {
          const file = await fetch(link.url, { signal: combined, redirect: 'error' })
          if (!file.ok) throw new Error(`The sound could not be downloaded (HTTP ${file.status}).`)
          const bytes = new Uint8Array(await file.arrayBuffer())
          if (bytes.length !== link.size) throw new Error('The sound arrived incomplete.')
          return bytes
        }
        if (task === undefined) throw new Error(`The sound model answered without a sound: ${textOf(answer).slice(0, 300) || 'no reason given'}`)
        await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? POLL_MS))
        combined.throwIfAborted()
        answer = await session.call('sound.get_audio_result', { task_id: task })
      }
    }
  }
}
