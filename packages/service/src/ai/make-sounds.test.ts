import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import { createWalletSounds, makeSounds, type SoundReport, type WalletSounds } from './make-sounds.ts'
import { finishSound, readWav, type Pcm } from './sound-file.ts'
import { SOUND_SIGN_IN } from './sounds.ts'
import type { BrowserCall } from './types.ts'

const RATE = 48000

/** A stereo 16-bit WAV of `level(t)`, with a chunk before the data as real files have. */
function wav(seconds: number, level: (t: number) => number): Uint8Array {
  const frames = Math.round(seconds * RATE)
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) {
    const sample = Math.round(level(i / RATE) * 32767)
    data.writeInt16LE(sample, i * 4)
    data.writeInt16LE(sample, i * 4 + 2)
  }
  const header = Buffer.alloc(20 + 16 + 8 + 4 + 8)
  header.write('RIFF', 0); header.writeUInt32LE(header.length - 8 + data.length, 4); header.write('WAVE', 8)
  header.write('fmt ', 12); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(RATE, 24)
  header.writeUInt32LE(RATE * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34)
  header.write('LIST', 36); header.writeUInt32LE(4, 40)
  header.write('data', 48); header.writeUInt32LE(data.length, 52)
  return new Uint8Array(Buffer.concat([header, data]))
}
const tone = (t: number, hz = 440) => 0.3 * Math.sin(2 * Math.PI * hz * t)
const seconds = (audio: Pcm | null) => (audio?.channels[0].length ?? 0) / RATE

describe('finishSound', () => {
  it('starts an effect at its attack, keeps its tail, and makes it mono', () => {
    const audio = finishSound(readWav(wav(3, (t) => t < 0.9 || t > 2 ? 0 : tone(t) * Math.exp(-(t - 0.9) * 4))), 'effect')
    expect(audio?.channels).toHaveLength(1)
    expect(seconds(audio)).toBeGreaterThan(1.1)
    expect(seconds(audio)).toBeLessThan(1.2)
  })

  it('closes a loop without a jump, and leaves out the silence a track ends with', () => {
    const audio = finishSound(readWav(wav(10, (t) => t > 8 ? 0 : tone(t, 97.3))), 'music')
    expect(audio?.channels).toHaveLength(2)
    expect(seconds(audio)).toBeCloseTo(7.75, 1)
    const [left] = audio?.channels ?? [new Float32Array(1)]
    const step = left.reduce((top, sample, i) => i === 0 ? top : Math.max(top, Math.abs(sample - left[i - 1])), 0)
    expect(Math.abs(left[0] - left[left.length - 1])).toBeLessThanOrEqual(step * 1.5)
  })

  it('levels a quiet sound without clipping, and refuses silence', () => {
    const peak = (audio: Pcm | null) => (audio?.channels[0] ?? new Float32Array(1)).reduce((top, sample) => Math.max(top, Math.abs(sample)), 0)
    expect(peak(finishSound(readWav(wav(1, (t) => tone(t) / 20)), 'effect'))).toBeGreaterThan(0.1)
    expect(peak(finishSound(readWav(wav(1, (t) => t > 0.5 && t < 0.501 ? 1 : tone(t) / 100)), 'effect'))).toBeLessThanOrEqual(0.9)
    expect(finishSound(readWav(wav(1, () => 0)), 'effect')).toBeNull()
  })

  it('refuses what is not a WAV', () => {
    expect(() => readWav(new Uint8Array(100))).toThrow('other than a WAV')
  })
})

const brief = (name: string, kind = 'effect') => ({ name, kind, description: `the sound of ${name}`, seconds: 1 })

function setup(refusals: Array<string | null> = []) {
  const saved: Array<{ name: unknown; audio: Buffer }> = []
  const call: BrowserCall = async (_tool, input) => {
    const request = object(input.request) ? input.request : {}
    saved.push({ name: request.name, audio: Buffer.from(String(request.audio), 'base64') })
    return JSON.stringify({ path: `assets/audio/generated/${String(request.name)}.mp3` })
  }
  const generate = vi.fn<WalletSounds['generate']>(async () => wav(1, tone))
  return { call, saved, generate, sounds: { generate, refusal: async () => refusals.shift() ?? null } }
}

describe('make_sounds', () => {
  it('saves each sound as an mp3 and answers with paths, not audio', async () => {
    const { call, saved, generate, sounds } = setup()
    const { content } = await makeSounds({ sounds: [brief('cannon'), brief('sea', 'ambience')] }, call, sounds)
    expect(saved.map(({ name }) => name).sort()).toEqual(['cannon', 'sea'])
    for (const { audio } of saved) expect(audio[0] === 0xff || audio.subarray(0, 3).toString() === 'ID3').toBe(true)
    expect(generate.mock.calls[0][0]).toMatchObject({ kind: 'effect', seconds: 1, description: expect.stringContaining('the sound of cannon') })
    expect(content[0].text).toContain('cannon: assets/audio/generated/cannon.mp3 (effect, ')
    expect(content[0].text).toContain('cannot hear')
    expect(content[0].text.length).toBeLessThan(500)
  })

  it('makes three at a time and keeps each kind to its longest length', async () => {
    const { call, generate, sounds } = setup()
    let running = 0
    let most = 0
    generate.mockImplementation(async () => {
      most = Math.max(most, ++running)
      await new Promise((resolve) => setTimeout(resolve, 5))
      running--
      return wav(1, tone)
    })
    await makeSounds({ sounds: ['a', 'b', 'c', 'd', 'e'].map((name) => ({ ...brief(name, 'music'), seconds: 900 })) }, call, sounds)
    expect(most).toBe(3)
    expect(generate.mock.calls.every(([request]) => request.seconds === 60)).toBe(true)
  })

  it('says which sound was not made and why, and stops asking a model that refuses the sign-in', async () => {
    const one = setup()
    one.generate.mockRejectedValueOnce(new Error('The sound model did not make it: blocked'))
    const mixed = (await makeSounds({ sounds: [brief('a'), brief('b')] }, one.call, one.sounds)).content[0].text
    expect(mixed).toContain('a: not made. The sound model did not make it: blocked')
    expect(mixed).toContain('b: assets/audio/generated/b.mp3')
    expect(mixed).toContain('findSounds')

    const refused = setup()
    refused.generate.mockRejectedValue(new Error(SOUND_SIGN_IN))
    await makeSounds({ sounds: ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => brief(name)) }, refused.call, refused.sounds)
    expect(refused.generate.mock.calls.length).toBeLessThanOrEqual(3)
  })

  it('makes nothing once the day is spent, and leaves a stopped turn stopped', async () => {
    const spent = setup(['No more today.'])
    expect((await makeSounds({ sounds: [brief('a')] }, spent.call, spent.sounds)).content[0].text).toContain('a: not made. No more today.')
    expect(spent.generate).not.toHaveBeenCalled()
    const stopped = setup()
    stopped.generate.mockRejectedValue(new Error('aborted'))
    await expect(makeSounds({ sounds: [brief('a')] }, stopped.call, stopped.sounds, AbortSignal.abort())).rejects.toThrow('aborted')
  })

  it('refuses malformed requests before spending anything', async () => {
    const { call, generate, sounds } = setup()
    for (const bad of [{}, { sounds: [] }, { sounds: [brief('../up')] }, { sounds: [brief('a', 'speech')] }, { sounds: [brief('a'), brief('a')] },
      { sounds: Array.from({ length: 7 }, (_, i) => brief(`s${i}`)) }]) await expect(makeSounds(bad, call, sounds)).rejects.toThrow()
    expect(generate).not.toHaveBeenCalled()
  })
})

describe('createWalletSounds', () => {
  it('counts every try against the day and reports it with its kind, length and time', async () => {
    const reports: SoundReport[] = []
    const record = vi.fn(async () => ({ dailyPercent: 0, dailyResetAt: '', weeklyPercent: 0, weeklyResetAt: '' }))
    const generate = vi.fn(async () => new Uint8Array(1))
    let clock = 0
    const sounds = createWalletSounds({ generate }, { record, balance: record, exhausted: async () => false }, 30, (made) => reports.push(made), () => clock += 100)
    await sounds.generate({ kind: 'music', seconds: 45, description: 'x' })
    generate.mockRejectedValue(new Error('no'))
    await expect(sounds.generate({ kind: 'effect', seconds: 2, description: 'x' })).rejects.toThrow('no')
    expect(record).toHaveBeenCalledTimes(2)
    expect(reports).toEqual([{ ok: true, kind: 'music', seconds: 45, durationMs: 100 }, { ok: false, kind: 'effect', seconds: 2, durationMs: 100 }])
  })
})
