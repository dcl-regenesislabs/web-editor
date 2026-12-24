import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withScopes } from '../../scripts/oauth-login.ts'
import { canMakeSounds, CODEX_APPS_URL, createCodexSoundProvider, SOUND_SIGN_IN } from './sounds.ts'

const jwt = (claims: unknown) => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.synthetic-signature`
const token = jwt({ 'https://api.openai.com/auth': { chatgpt_account_id: 'acct-synthetic' } })
const WAV = new Uint8Array([1, 2, 3, 4])
const file = (url = 'https://sdmntsynthetic.oaiusercontent.com/files/raw?sig=x', size = WAV.length) =>
  ({ type: 'resource_link', mimeType: 'audio/wav', size, _meta: { 'openai/downloadUrl': url } })
const task = { type: 'text', text: 'Task ID: audiogen_0badc0de' }

afterEach(() => { vi.unstubAllGlobals() })

/** The apps server, answering each tools/call with the next of `answers`. */
function apps(answers: Array<{ content: unknown[]; isError?: boolean } | Response>, stream = false) {
  const calls: Array<{ method: string; headers: Headers; params?: { name: string; arguments: Record<string, unknown> } }> = []
  const downloads: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (String(url) !== CODEX_APPS_URL) {
      downloads.push(String(url))
      return new Response(WAV)
    }
    const message = JSON.parse(String(init?.body))
    calls.push({ method: message.method, headers: new Headers(init?.headers), params: message.params })
    if (message.id === undefined) return new Response(null, { status: 202 })
    const result = message.method === 'initialize' ? { protocolVersion: '2025-06-18' } : answers.shift()
    if (result instanceof Response) return result
    const answer = { jsonrpc: '2.0', id: message.id, result }
    if (!stream) return Response.json(answer, { headers: { 'mcp-session-id': 'session-1' } })
    const events = [{ jsonrpc: '2.0', method: 'notifications/progress', params: {} }, answer]
    return new Response(events.map((event) => `event: message\r\ndata: ${JSON.stringify(event)}\r\n\r\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
  }))
  return { calls, downloads, provider: createCodexSoundProvider({ token: async () => token, pollMs: 0 }) }
}

describe('the Codex sound provider', () => {
  it('asks ChatGPT\'s Sound tool for one clip and downloads its WAV', async () => {
    const { calls, downloads, provider } = apps([{ content: [file(), task] }])
    expect(await provider.generate({ description: 'a cannon', seconds: 3 })).toEqual(WAV)
    expect(calls.map((call) => call.method)).toEqual(['initialize', 'notifications/initialized', 'tools/call'])
    expect(calls[2].params).toEqual({ name: 'sound.generate_audio', arguments: { seconds: 3, caption: { description: 'a cannon' } } })
    expect(calls[2].headers.get('authorization')).toBe(`Bearer ${token}`)
    expect(calls[2].headers.get('chatgpt-account-id')).toBe('acct-synthetic')
    expect(calls[2].headers.get('mcp-session-id')).toBe('session-1')
    expect(downloads).toHaveLength(1)
  })

  it('reads an event stream, and waits for a pending clip without asking for another', async () => {
    const { calls, provider } = apps([{ content: [{ type: 'text', text: 'pending. Task ID: audiogen_0badc0de' }] }, { content: [task] }, { content: [file(), task] }], true)
    expect(await provider.generate({ description: 'rain', seconds: 20 })).toEqual(WAV)
    expect(calls.filter((call) => call.method === 'tools/call').map((call) => call.params)).toEqual([
      { name: 'sound.generate_audio', arguments: { seconds: 20, caption: { description: 'rain' } } },
      { name: 'sound.get_audio_result', arguments: { task_id: 'audiogen_0badc0de' } },
      { name: 'sound.get_audio_result', arguments: { task_id: 'audiogen_0badc0de' } }
    ])
  })

  it('does not ask again for a clip that was blocked', async () => {
    const { calls, provider } = apps([{ content: [{ type: 'text', text: 'blocked. Task ID: audiogen_0badc0de' }], isError: true }])
    await expect(provider.generate({ description: 'x', seconds: 1 })).rejects.toThrow('did not make it: blocked')
    expect(calls.filter((call) => call.method === 'tools/call')).toHaveLength(1)
  })

  it('names a refused sign-in and a spent plan, and downloads only from OpenAI\'s file hosts', async () => {
    await expect(apps([new Response('', { status: 403 })]).provider.generate({ description: 'x', seconds: 1 })).rejects.toThrow(SOUND_SIGN_IN)
    await expect(apps([new Response('', { status: 429 })]).provider.generate({ description: 'x', seconds: 1 })).rejects.toThrow('usage limit')
    for (const url of ['https://oaiusercontent.com.evil.example/a', 'http://a.oaiusercontent.com/a']) {
      const { downloads, provider } = apps([{ content: [file(url)] }])
      await expect(provider.generate({ description: 'x', seconds: 1 })).rejects.toThrow('unexpected download address')
      expect(downloads).toEqual([])
    }
    await expect(apps([{ content: [file(undefined, 9)] }]).provider.generate({ description: 'x', seconds: 1 })).rejects.toThrow('incomplete')
  })
})

describe('canMakeSounds', () => {
  it('needs the scopes image-login adds to the sign-in page', () => {
    const page = withScopes('https://auth.example/authorize?scope=openid+profile&state=s', ['openid', 'api.connectors.invoke'])
    expect(new URL(page).searchParams.get('scope')).toBe('openid profile api.connectors.invoke')
    expect(new URL(page).searchParams.get('state')).toBe('s')
  })

  it('is true only for a session signed in with the connector scopes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sounds-'))
    const path = join(dir, 'image-auth.json')
    const session = (scp: string[]) => writeFile(path, JSON.stringify({ 'openai-codex': { type: 'oauth', access: jwt({ scp }) } }))
    try {
      expect(await canMakeSounds(path)).toBe(false)
      await session(['openid', 'offline_access'])
      expect(await canMakeSounds(path)).toBe(false)
      await session(['openid', 'api.connectors.read', 'api.connectors.invoke'])
      expect(await canMakeSounds(path)).toBe(true)
    } finally {
      await rm(dir, { recursive: true })
    }
  })
})
