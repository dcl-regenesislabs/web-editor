import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withScopes } from '../../scripts/oauth-login.ts'
import { canMakeSounds, CODEX_APPS_URL, createCodexSoundProvider, SOUND_SIGN_IN } from './sounds.ts'
import { VOICE_IDS, type VoiceProfile } from './sound-voices.ts'
import { voiceKey } from './voice-catalog.ts'

const jwt = (claims: unknown) => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.synthetic-signature`
const token = jwt({ 'https://api.openai.com/auth': { chatgpt_account_id: 'acct-synthetic' } })
const WAV = new Uint8Array([1, 2, 3, 4])
const file = (url = 'https://sdmntsynthetic.oaiusercontent.com/files/raw?sig=x', size = WAV.length) =>
  ({ type: 'resource_link', mimeType: 'audio/wav', size, _meta: { 'openai/downloadUrl': url } })
const task = { type: 'text', text: 'Task ID: audiogen_0badc0de' }

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** The apps server, answering each tools/call with the next of `answers`. */
function apps(answers: Array<{ content: unknown[]; structuredContent?: unknown; isError?: boolean } | Response>, stream = false) {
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
  const profile = 'announcer'
  const transcript = 'Wait… did you hear that?'
  const music = { genre: 'industrial techno', pulse: 'driving, 131 BPM', instruments: ['metal drums', 'synth bass'] }
  const design = {
    description: 'A fictional talking snow globe, a thin crystalline alto.',
    scriptHint: 'As the sun climbs above our village, all the snow begins to shimmer and drift beyond the little windows of the railway station.'
  }
  const privateId = 'voice_0123456789abcdef0123456789abcdef'
  const custom = { description: 'Softly, with a pause.', seconds: 3, voice: { profile: 'custom', transcript } } as const
  const actor = { voice_id: 'voice_vc_0123456789ab_00000000000000000000000000000001', description: 'A soft measured contralto.' }
  const catalog = { source: 'voicecaster', voices: [actor], total: 1, next_after: null }
  const part = { ...custom, voice: { profile: voiceKey(actor.voice_id), transcript } }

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

  it('sends music direction as tags and keeps the pulse in the caption', async () => {
    const { calls, provider } = apps([{ content: [file()] }])
    await provider.generate({ description: 'A chase.', seconds: 30, music })
    expect(calls[2].params).toEqual({
      name: 'sound.generate_audio',
      arguments: {
        seconds: 30,
        caption: { description: 'industrial techno. driving, 131 BPM. A chase.', genres: [music.genre], instruments: music.instruments }
      }
    })
  })

  it('sends only the chosen stock voice, delivery direction and exact timed words for a line', async () => {
    const { calls, provider } = apps([{ content: [task] }, { content: [file()] }])
    const description = 'Soft and close.'
    expect(await provider.generate({ description, seconds: 2.7, voice: { profile, transcript } })).toEqual(WAV)
    expect(calls.slice(2).map(call => call.params)).toEqual([
      {
        name: 'sound.extend_audio',
        arguments: {
          voice_id: VOICE_IDS[profile], seconds: 2.7, caption: { description },
          transcript: [{ text: transcript, start: 0, end: 2.7 }]
        }
      },
      { name: 'sound.get_audio_result', arguments: { task_id: 'audiogen_0badc0de' } }
    ])
  })

  it('keeps the same casting when a speaker returns after another line', async () => {
    const cast = ['guide', 'shadow', 'guide'] as const
    const { calls, provider } = apps(cast.map(() => ({ content: [file()] })))
    for (const speaker of cast) {
      await provider.generate({ description: 'Close.', seconds: 2, voice: { profile: speaker, transcript } })
    }
    const ids = calls.filter(call => call.method === 'tools/call').map(call => call.params?.arguments.voice_id)
    expect(ids).toEqual([VOICE_IDS.guide, VOICE_IDS.shadow, VOICE_IDS.guide])
    expect(ids[0]).not.toBe(ids[1])
  })

  it('shares a public catalog lookup between speech and casting and resolves only listed keys', async () => {
    const { calls, provider } = apps([{ content: [], structuredContent: catalog }, { content: [file()] }], true)
    const [voices, wav] = await Promise.all([provider.listVoices!(), provider.generate(part)])
    expect(voices.get(part.voice.profile)?.id).toBe(actor.voice_id)
    expect(wav).toEqual(WAV)
    const unknown = voiceKey(actor.voice_id + '2')
    await expect(provider.generate({ ...part, voice: { profile: unknown, transcript } })).rejects.toThrow('stock voice')
    expect(calls.filter(call => call.method === 'tools/call').map(call => call.params)).toEqual([
      { name: 'sound.list_voices', arguments: { source: 'voicecaster' } },
      { name: 'sound.extend_audio', arguments: {
        voice_id: actor.voice_id, seconds: 3, caption: { description: part.description },
        transcript: [{ text: transcript, start: 0, end: 3 }]
      } }
    ])
  })

  it('reads JSON text when structured content is absent and cancels only the caller that left', async () => {
    const { calls, provider } = apps([{ content: [{ type: 'text', text: JSON.stringify(catalog) }] }])
    const controller = new AbortController()
    await expect(provider.listVoices!(AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls).toHaveLength(0)
    const first = provider.listVoices!(controller.signal)
    const next = provider.listVoices!(new AbortController().signal)
    controller.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect((await next).get(part.voice.profile)?.id).toBe(actor.voice_id)
    expect(calls.filter(call => call.method === 'tools/call')).toHaveLength(1)
  })

  it('refreshes the catalog after an hour and discards failed lookups without using stale entries', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0)
    const good = { content: [], structuredContent: catalog }
    const { calls, provider } = apps([
      good,
      { content: [{ type: 'text', text: 'Failure ' + privateId }], isError: true },
      { content: [{ type: 'text', text: JSON.stringify(catalog) }], structuredContent: { ...catalog, source: 'personal' } },
      { content: [], structuredContent: { ...catalog, total: 2 } },
      good
    ])
    expect((await provider.listVoices!()).size).toBe(1)
    clock.mockReturnValue(3599999)
    expect((await provider.listVoices!()).size).toBe(1)
    clock.mockReturnValue(3600000)
    for (let i = 0; i < 3; i++) {
      await expect(provider.generate(part)).rejects.toThrow(/^The VoiceCaster catalog is unavailable\.$/)
    }
    expect((await provider.listVoices!()).size).toBe(1)
    const lookups = calls.filter(call => call.method === 'tools/call')
    expect(lookups).toHaveLength(5)
    for (const call of lookups) expect(call.params).toEqual({ name: 'sound.list_voices', arguments: { source: 'voicecaster' } })
  })

  it('redacts a public profile reference when speech generation fails', async () => {
    const { provider } = apps([{ content: [], structuredContent: catalog }, { isError: true, content: [{ type: 'text', text: actor.voice_id }] }])
    await expect(provider.generate(part)).rejects.toThrow(/^Sound could not render this line with the selected voice\.$/)
  })

  it('saves a design once and renders the actual line with only its saved reference', async () => {
    const { calls, provider } = apps([
      { content: [], structuredContent: { voice_id: privateId } },
      { content: [task] }, { content: [file()] }
    ], true)
    const id = await provider.createVoice!(design)
    expect(id).toBe(privateId)
    expect(await provider.generate(custom, undefined, id)).toEqual(WAV)
    expect(calls.filter(call => call.method === 'tools/call').map(call => call.params)).toEqual([
      { name: 'sound.create_voice', arguments: { description: design.description, script_hint: design.scriptHint } },
      { name: 'sound.extend_audio', arguments: {
        voice_id: privateId, seconds: 3, caption: { description: custom.description },
        transcript: [{ text: transcript, start: 0, end: 3 }]
      } },
      { name: 'sound.get_audio_result', arguments: { task_id: 'audiogen_0badc0de' } }
    ])
  })

  it('reads JSON and labelled text receipts and never treats an echoed reference as confirmation', async () => {
    for (const text of [JSON.stringify({ voice_id: privateId }), 'Voice saved.\nVoice ID: ' + privateId, 'voice_id=' + privateId]) {
      const { provider } = apps([{ content: [{ type: 'text', text }] }])
      expect(await provider.createVoice!(design)).toBe(privateId)
    }
    for (const response of [
      { content: [{ type: 'text', text: 'No confirmation for ' + privateId }] },
      { content: [], structuredContent: { voice_id: VOICE_IDS.guide } },
      { content: [], structuredContent: { voice_id: privateId, status: 'pending' } },
      { content: [], structuredContent: { voice_id: 'voice_../invalid' } },
      { content: [{ type: 'text', text: 'voice_id=' + privateId }], structuredContent: { voice_id: privateId + '2' } },
      { content: [{ type: 'text', text: design.scriptHint }], structuredContent: { voice_id: privateId }, isError: true },
      new Response('', { status: 504 })
    ]) {
      const { calls, provider } = apps([response])
      await expect(provider.createVoice!(design)).rejects.toThrow(/^Sound did not confirm saving the voice\. Do not submit it again\.$/)
      expect(calls.filter(call => call.method === 'tools/call')).toHaveLength(1)
    }
  })

  it('never exposes provider diagnostics containing private voice information', async () => {
    const text = `Content policy: ${privateId} ${design.description}`
    const { calls, provider } = apps([{ isError: true, content: [{ type: 'text', text }] }])
    await expect(provider.createVoice!(design)).rejects.toThrow(/^Sound's content policy prevented saving this voice\.$/)
    expect(calls.filter(call => call.method === 'tools/call')).toHaveLength(1)
    for (const response of [
      { isError: true, content: [{ type: 'text', text }] },
      Response.json({ id: 2, error: { message: text } }),
      { content: [{ type: 'text', text: privateId }] }
    ]) {
      const saved = apps([response])
      await expect(saved.provider.generate(custom, undefined, privateId)).rejects.toThrow(/^Sound could not render this line with the saved voice\.$/)
      expect(saved.calls.filter(call => call.method === 'tools/call')).toHaveLength(1)
    }
  })

  it('only accepts saved references from the service for custom speech', async () => {
    const { calls, provider } = apps([])
    await expect(provider.createVoice!({ ...design, scriptHint: '  ' })).rejects.toThrow('sample sentence')
    await expect(provider.createVoice!(design, AbortSignal.abort())).rejects.toThrow()
    const untrusted = { ...custom, voice: { ...custom.voice, voice_id: privateId } }
    await expect(provider.generate(untrusted)).rejects.toThrow('saved custom voice')
    for (const id of [undefined, VOICE_IDS.shadow, '', 'other', 'voice_abc/defghi']) {
      await expect(provider.generate(custom, undefined, id)).rejects.toThrow('saved custom voice')
    }
    await expect(provider.generate({ ...custom, voice: { profile, transcript } }, undefined, privateId)).rejects.toThrow('Only a custom')
    await expect(provider.generate({ description: 'rain', seconds: 10 }, undefined, privateId)).rejects.toThrow('Only a custom')
    expect(calls).toHaveLength(0)
  })

  it('refuses private IDs, inherited keys and invalid dialogue before opening a session', async () => {
    const { calls, provider } = apps([])
    const request = { description: 'Whispered.', seconds: 4 }
    for (const invalid of ['voice_private', 'toString', '__proto__', actor.voice_id, 'vc-x']) {
      await expect(provider.generate({ ...request, voice: { profile: invalid as VoiceProfile, transcript } })).rejects.toThrow('stock voice')
    }
    for (const invalid of ['   ', '[shouting] Stop!', 'x'.repeat(501)]) {
      await expect(provider.generate({ ...request, voice: { profile, transcript: invalid } })).rejects.toThrow('transcript')
    }
    await expect(provider.generate({ ...request, voice: { profile, transcript }, music })).rejects.toThrow('without music')
    expect(calls).toHaveLength(0)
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
