import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import { tone, wav } from '../testing/wav.ts'
import { backgroundSounds, createWalletSounds } from './make-sounds.ts'
import type { SoundProvider } from './sounds.ts'
import type { BrowserCall } from './types.ts'
import type { ProjectVoices } from './voice-store.ts'

const id = 'voice_0123456789abcdef0123456789abcdef'
const custom = {
  closest: 'shadow', reason: 'The role needs native Spanish with a very high register.',
  description: 'An airy fictional spirit speaking Spanish with a glassy soprano tone.',
  scriptHint: 'Cuando el reloj del pasillo se detenga, vuelve a la última habitación y espera junto a la puerta hasta que amanezca.'
}
const line = (name: string, speaker: string, extra = {}) => ({
  name, kind: 'voice', seconds: 2, description: 'Quietly, then pause.',
  voice: { speaker, transcript: '¿Quién eres?', ...extra }
})
const spirit = line('spirit', 'Iris', { custom })
const guard = line('guard', 'Officer', { profile: 'captain' })

function setup() {
  const confirm = vi.fn(async () => '{"approved":true}')
  const call = vi.fn<BrowserCall>(async (_, { request }) => {
    if (!object(request)) throw Error('Expected a scene request')
    if (request.type === 'confirmVoices') return confirm()
    if (request.type === 'soundPaths' && Array.isArray(request.names)) {
      return JSON.stringify({ paths: request.names.map(name => name + '.mp3') })
    }
    if (request.type === 'saveSound') return JSON.stringify({ path: request.path })
    throw Error('Unexpected request')
  })
  const createVoice = vi.fn<NonNullable<SoundProvider['createVoice']>>(async () => id)
  const generate = vi.fn<SoundProvider['generate']>(async () => wav(1, tone))
  const saved = new Map<string, string>()
  const store: ProjectVoices = {
    async save(key, value) { saved.set(key, value) },
    async read(key) {
      const value = saved.get(key)
      if (!value) throw Error('Saved voice unavailable.')
      return value
    }
  }
  const balance = async () => ({ dailyPercent: 0, weeklyPercent: 0, dailyResetAt: '', weeklyResetAt: '' })
  const usage = { balance, exhausted: vi.fn(async () => false), record: balance, reserve: vi.fn(async () => true) }
  const report = vi.fn()
  const sounds = createWalletSounds({ createVoice, generate }, usage, 30, report)
  const jobs = backgroundSounds(call, sounds, [], store)
  return { jobs, confirm, createVoice, generate, usage, call, sounds, report, saved }
}

describe('custom casting', () => {
  it('uses stock voices without an approval or a save', async () => {
    const { jobs, confirm, createVoice, generate } = setup()
    await jobs.plan([guard, line('hint', 'Nurse')], undefined)
    await jobs.settled()
    expect(confirm).not.toHaveBeenCalled()
    expect(createVoice).not.toHaveBeenCalled()
    expect(generate.mock.calls[0][0].voice?.profile).toBe('captain')
  })

  it('keeps a speaker’s stock voice reserved in case a custom recast is declined', async () => {
    const { jobs, confirm } = setup()
    const first = await jobs.plan([line('first', 'Iris')], undefined)
    const profile = first.clips[0].voice!.profile
    const recast = line('spirit', 'Iris', { custom, recast: true })
    confirm.mockResolvedValueOnce('{"approved":false}')
    await jobs.plan([recast, line('hint', 'Nurse')], undefined)
    const next = await jobs.plan([line('again', 'Iris'), line('help', 'Nurse')], undefined)
    await jobs.settled()
    expect(next.clips[0].voice?.profile).toBe(profile)
    expect(next.clips[1].voice?.profile).not.toBe(profile)
    await expect(jobs.check([line('guest', 'Guest', { profile }), recast])).rejects.toThrow('already voices')
  })

  it('approves once, creates once per speaker and reuses each result across concurrent orders', async () => {
    const { jobs, confirm, createVoice, generate, usage, report, call } = setup()
    const otherId = id + 'b'
    createVoice.mockResolvedValueOnce(id).mockResolvedValueOnce(otherId)
    const second = line('mermaid', 'Mermaid', { custom: { ...custom, description: 'Another fictional speaker, low contralto in Spanish.' } })
    const [first, next] = await Promise.all([
      jobs.plan([spirit, second, line('again', 'Iris')], undefined),
      jobs.plan([line('last', ' iris ')], undefined)
    ])
    await jobs.settled()
    expect(confirm).toHaveBeenCalledOnce()
    expect(call.mock.calls[0][1].request).toMatchObject({ type: 'confirmVoices', voices: [
      { speaker: 'Iris', reason: expect.stringContaining(custom.closest) }, { speaker: 'Mermaid' }
    ] })
    expect(createVoice).toHaveBeenCalledTimes(2)
    expect(createVoice.mock.calls[0][0]).toEqual({ description: custom.description, scriptHint: custom.scriptHint })
    expect(generate.mock.calls.map(([, , savedId]) => savedId)).toEqual([id, otherId, id, id])
    expect(usage.reserve).toHaveBeenCalledTimes(6)
    expect(JSON.stringify([first, next, report.mock.calls, call.mock.calls])).not.toContain(id)
    expect(first.playable).not.toContain('custom:')
    expect(next.playable).toContain('¿Quién eres?')
  })

  it.each(['{"approved":false}', '{"approved":"true"}', 'invalid'])('requires a positive decision and preserves other jobs on %s', async reply => {
    const { jobs, confirm, createVoice, generate, usage } = setup()
    confirm.mockResolvedValueOnce(reply)
    const plan = await jobs.plan([spirit, guard], undefined)
    const saved = await plan.saved
    expect(createVoice).not.toHaveBeenCalled()
    expect(generate).toHaveBeenCalledOnce()
    expect(usage.reserve).toHaveBeenCalledOnce()
    expect(saved).toContain('guard.mp3')
    expect(saved).toContain('¿Quién eres?')
    expect(saved).not.toContain('spirit.mp3')
    expect(plan.clips.find(clip => clip.name === 'spirit')?.voice).toBeUndefined()
  })

  it('stops before creating on cancellation and before asking when the day is spent', async () => {
    const { jobs, usage, confirm, createVoice } = setup()
    usage.exhausted.mockResolvedValueOnce(true)
    await jobs.plan([spirit], undefined)
    expect(confirm).not.toHaveBeenCalled()
    const controller = new AbortController()
    confirm.mockImplementationOnce(async () => { controller.abort(); return '{"approved":true}' })
    await expect(jobs.plan([spirit], controller.signal)).rejects.toThrow()
    expect(createVoice).not.toHaveBeenCalled()
    expect(usage.reserve).not.toHaveBeenCalled()
  })

  it('avoids retries, replacement voices and exposure of a failed save', async () => {
    const { jobs, createVoice, generate, saved } = setup()
    createVoice.mockRejectedValueOnce(Error('Unknown result ' + id))
    const plan = await jobs.plan([spirit, line('second', 'Iris')], undefined)
    expect(plan.text).toContain('Do not submit it again')
    expect(plan.text).not.toContain(id)
    expect(createVoice).toHaveBeenCalledOnce()
    expect(generate).not.toHaveBeenCalled()
    expect(saved.size).toBe(0)
  })

  it('rejects inconsistent designs and supplied references before approval', async () => {
    const { jobs, call } = setup()
    for (const extra of [
      { custom, profile: 'guide' }, { custom, voice_id: id }, { profile: 'custom:' + '0'.repeat(32) },
      { custom: { ...custom, closest: 'private' } }, { custom: { ...custom, reason: '' } },
      { custom: { ...custom, scriptHint: 'A second line [shout]' } }
    ]) await expect(jobs.check([line('bad', 'Guest', extra)])).rejects.toThrow()
    await expect(jobs.check([spirit, { ...spirit, name: 'same' }])).rejects.toThrow('once')
    expect(call).not.toHaveBeenCalled()
  })
})
