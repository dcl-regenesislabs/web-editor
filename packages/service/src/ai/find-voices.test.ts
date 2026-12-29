import { describe, expect, it, vi } from 'vitest'
import { voiceDirectory } from './find-voices.ts'
import { backgroundSounds, createWalletSounds } from './make-sounds.ts'
import { VOICE_IDS, type CastVoice, type VoiceProfile } from './sound-voices.ts'
import { parseVoiceCatalog, voiceKey } from './voice-catalog.ts'
import type { BrowserCall } from './types.ts'
import { wav, tone } from '../testing/wav.ts'

const radio = { voice_id: 'voice_vc_1234_abcd', description: 'A midnight radio host, low velvety Southern English from Atlanta.' }
const voices = [
  ...Object.values(VOICE_IDS).map(voice_id => ({ voice_id, description: 'Original shortcut.' })),
  ...Array.from({ length: 216 }, (_, i) => ({ voice_id: 'voice_vc_1234_test' + i, description: 'Calm, thoughtful and warm.' })),
  radio
]
const source = { source: 'voicecaster', total: voices.length, voices }
const catalog = parseVoiceCatalog(source)
const stock = voiceKey(radio.voice_id)
const line = (speaker: string, profile?: VoiceProfile) => ({ speaker, transcript: 'We are on the air.', ...(profile && { profile }) })

describe('VoiceCaster search', () => {
  it('rejects private, incomplete and duplicate entries, even when totals look right', () => {
    for (const bad of [
      { source: 'personal' }, { total: 226 }, { next_after: 'more' }, { voices: [radio, radio], total: 2 },
      { voices: [{ ...radio, voice_id: 'voice_personal' }], total: 1 }, { voices: [{ ...radio, description: '' }], total: 1 }
    ]) expect(() => parseVoiceCatalog({ ...source, ...bad })).toThrow()
  })

  it('makes all 227 public voices reachable without duplicating shortcuts or exposing IDs', async () => {
    const directory = voiceDirectory(async () => catalog, new Map())
    const found = new Set<string>()
    let offset: number | null = 0
    while (offset !== null) {
      const result = await directory.find!.execute('read', {
        roles: [{ speaker: 'Nora', query: 'Atlanta radio host' }], offset
      }, undefined, undefined, {} as never)
      const part = result.content[0]
      if (part.type !== 'text') throw Error('Expected a search result')
      expect(part.text).not.toContain('voice_vc_')
      const page: { roles: { matches: { profile: string }[]; nextOffset: number | null }[] } = JSON.parse(part.text)
      const role = page.roles[0]
      expect(role.matches.length).toBeLessThanOrEqual(5)
      if (!offset) expect(role.matches[0].profile).toBe(stock)
      for (const match of role.matches) found.add(match.profile)
      if (role.nextOffset !== null) expect(role.nextOffset).toBeGreaterThan(offset)
      offset = role.nextOffset
    }
    expect(found).toEqual(new Set(catalog.keys()))
    expect(found.size).toBe(227)
    expect(found.has('captain')).toBe(true)
    const all = Array.from(found, (_, i) => line('Speaker ' + i))
    expect(new Set((await directory.choose(all)).values())).toEqual(found)
    await expect(directory.choose([...all, line('Extra')])).rejects.toThrow('No distinct voice')
  })

  it('keeps keys independent of catalog order, excludes taken profiles and remembers the best unused match', async () => {
    const reversed = parseVoiceCatalog({ ...source, voices: [...voices].reverse() })
    expect(reversed.get(stock)?.id).toBe(radio.voice_id)
    const cast = new Map<string, CastVoice>([['guard', 'captain']])
    const directory = voiceDirectory(async () => reversed, cast)
    const roles = [{ speaker: 'Nora', query: 'Atlanta radio host' }, { speaker: 'Gus', query: 'captain' }]
    const result = await directory.find!.execute('read', { roles }, undefined, undefined, {} as never)
    expect(JSON.stringify(result)).not.toContain('captain')
    expect((await directory.choose([line('nora'), line('Gus')])).get('nora')).toBe(stock)
    cast.set('nora', stock)
    expect((await directory.choose([line('Nora')])).get('nora')).toBe(stock)
    await expect(directory.choose([line('Extra', stock)])).rejects.toThrow('another character')
    const changed = parseVoiceCatalog({ ...source, voices: voices.slice(0, -1), total: 226 })
    const restored = voiceDirectory(async () => changed, cast)
    await expect(restored.choose([line('Nora')])).rejects.toThrow('unavailable')
    expect((await restored.choose([{ ...line('Nora'), recast: true }])).get('nora')).not.toBe(stock)
  })

  it('validates dynamic selections and requires a search for that speaker before asking to save', async () => {
    const call = vi.fn<BrowserCall>(async (_, { request }) => {
      if (JSON.stringify(request).includes('confirmVoices')) return '{"approved":false}'
      return '{"paths":["host.mp3"],"path":"host.mp3"}'
    })
    const generate = vi.fn(async () => wav(1, tone))
    const createVoice = vi.fn(async () => 'unused')
    const balance = async () => ({ dailyPercent: 0, dailyResetAt: '', weeklyPercent: 0, weeklyResetAt: '' })
    const usage = { balance, exhausted: async () => false, record: balance, reserve: vi.fn(async () => true) }
    const sounds = createWalletSounds({ listVoices: async () => catalog, generate, createVoice }, usage, 30, () => {})
    const jobs = backgroundSounds(call, sounds, [], { save: vi.fn(), read: vi.fn() })
    const clip = { name: 'host', kind: 'voice', description: 'Close mic.', seconds: 2, voice: line('Nora', stock) }
    const custom = {
      closest: stock, reason: 'This role needs a unique language and tone.', description: 'A bilingual fictional narrator.',
      scriptHint: 'The lantern will show the way across the bridge, provided we make it there before sunset.'
    }
    const proposal = { ...clip, voice: { ...line('Spirit'), custom } }
    await expect(jobs.check([{ ...clip, voice: line('Fake', 'vc-ffffffffffff') }])).rejects.toThrow('find_voices')
    const search = (speaker: string) => jobs.find!.execute('read', {
      roles: [{ speaker, query: 'Atlanta radio host' }]
    }, undefined, undefined, {} as never)
    await search('Nora')
    await expect(jobs.plan([proposal], undefined)).rejects.toThrow('find_voices')
    expect(call).not.toHaveBeenCalled()
    await search('Spirit')
    const declined = await jobs.plan([proposal], undefined)
    expect(declined.text).toContain('not approved')
    expect(createVoice).not.toHaveBeenCalled()
    expect(usage.reserve).not.toHaveBeenCalled()
    const result = await jobs.plan([clip], undefined)
    await jobs.settled()
    expect(result.clips[0].voice?.profile).toBe(stock)
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ voice: { profile: stock, transcript: clip.voice.transcript } }), expect.any(AbortSignal), undefined)
    expect(usage.reserve).toHaveBeenCalledOnce()
  })
})
