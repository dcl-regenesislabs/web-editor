import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import { backgroundSounds, createWalletSounds, SoundsSpent, type SoundReport, type WalletSounds } from './make-sounds.ts'
import { finishSound, readWav, type Pcm } from './sound-file.ts'
import { SOUND_SIGN_IN } from './sounds.ts'
import type { BrowserCall } from './types.ts'
import { createUsageMeter } from './usage.ts'
import { RATE, tone, wav } from '../testing/wav.ts'

const seconds = (audio: Pcm | null) => (audio?.channels[0].length ?? 0) / RATE

describe('finishSound', () => {
  it('starts an effect at its attack, keeps its tail, and makes it mono', async () => {
    const audio = await finishSound(readWav(wav(3, (t) => t < 0.9 || t > 2 ? 0 : tone(t) * Math.exp(-(t - 0.9) * 4))), 'effect')
    expect(audio?.channels).toHaveLength(1)
    expect(seconds(audio)).toBeGreaterThan(1.1)
    expect(seconds(audio)).toBeLessThan(1.2)
  })

  it('closes a loop without a jump, and leaves out the silence a track ends with', async () => {
    const audio = await finishSound(readWav(wav(10, (t) => t > 8 ? 0 : tone(t, 97.3))), 'music')
    expect(audio?.channels).toHaveLength(2)
    expect(seconds(audio)).toBeCloseTo(7.75, 1)
    const [left] = audio?.channels ?? [new Float32Array(1)]
    const step = left.reduce((top, sample, i) => i === 0 ? top : Math.max(top, Math.abs(sample - left[i - 1])), 0)
    expect(Math.abs(left[0] - left[left.length - 1])).toBeLessThanOrEqual(step * 1.5)
  })

  it('levels a quiet sound without clipping, and refuses silence', async () => {
    const peak = (audio: Pcm | null) => (audio?.channels[0] ?? new Float32Array(1)).reduce((top, sample) => Math.max(top, Math.abs(sample)), 0)
    expect(peak(await finishSound(readWav(wav(1, (t) => tone(t) / 20)), 'effect'))).toBeGreaterThan(0.1)
    expect(peak(await finishSound(readWav(wav(1, (t) => t > 0.5 && t < 0.501 ? 1 : tone(t) / 100)), 'effect'))).toBeLessThanOrEqual(0.9)
    expect(await finishSound(readWav(wav(1, () => 0)), 'effect')).toBeNull()
  })

  it('refuses what is not a WAV', async () => {
    expect(() => readWav(new Uint8Array(100))).toThrow('other than a WAV')
  })
})

const brief = (name: string, kind = 'effect') => ({ name, kind, description: `the sound of ${name}`, seconds: 1 })
const names = (count: number) => Array.from({ length: count }, (_, i) => brief(`s${i}`))
const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

/** A browser with these files, and a sound model that waits for `open()` when `held`. */
function setup({ held = false, files = [] as string[] } = {}) {
  const saved = new Map<string, Buffer>()
  const call = vi.fn<BrowserCall>(async (_tool, input) => {
    const request = object(input.request) ? input.request : {}
    if (request.type === 'soundPaths') {
      const taken = new Set([...files, ...(Array.isArray(request.taken) ? request.taken : [])])
      const path = (name: string) => `assets/audio/generated/${name}.mp3`
      return JSON.stringify({ paths: (Array.isArray(request.names) ? request.names : []).map((name) => taken.has(path(name)) ? path(`${name}-2`) : path(name)) })
    }
    const path = files.includes(String(request.path)) ? String(request.path).replace('.mp3', '-9.mp3') : String(request.path)
    saved.set(path, Buffer.from(String(request.audio), 'base64'))
    return JSON.stringify({ path })
  })
  let open = () => {}
  const gate = held ? new Promise<void>((resolve) => { open = resolve }) : Promise.resolve()
  const generate = vi.fn<WalletSounds['generate']>(async (_request, signal) => {
    await gate
    signal?.throwIfAborted()
    return wav(1, tone)
  })
  const refusal = vi.fn<WalletSounds['refusal']>(async () => null)
  const jobs = backgroundSounds(call, { generate, refusal })
  const start = async (sounds: unknown) => {
    const { content } = await jobs.tool!.execute('test', { sounds }, undefined, undefined, {} as never)
    return content.map((part) => part.type === 'text' ? part.text : '').join('')
  }
  return { call, saved, generate, refusal, jobs, start, open: () => open(), files }
}

describe('make_sounds', () => {
  it('answers with the paths while the sounds are made, and only what runs the scene waits for them', async () => {
    const { saved, generate, jobs, start, open } = setup({ held: true })
    const answer = await start([brief('cannon'), brief('sea', 'ambience')])
    expect(answer).toContain('assets/audio/generated/cannon.mp3 (effect)')
    expect(answer).toContain('assets/audio/generated/sea.mp3 (ambience, loops)')
    expect(answer).toContain('cannot hear')
    expect(saved.size).toBe(0)
    expect(jobs.before('write_file')).toBeUndefined()
    expect(jobs.before('scene_request')).toBeUndefined()
    const waiting = [jobs.before('build'), jobs.before('playtest'), jobs.before('mobile_check')]
    expect(waiting.every((wait) => wait !== undefined && wait === jobs.settled())).toBe(true)
    expect(jobs.takeReport()).toBeUndefined()
    open()
    await jobs.before('build')
    expect([...saved.keys()].sort()).toEqual(['assets/audio/generated/cannon.mp3', 'assets/audio/generated/sea.mp3'])
    for (const audio of saved.values()) expect(audio[0] === 0xff || audio.subarray(0, 3).toString() === 'ID3').toBe(true)
    expect(generate.mock.calls[0][0]).toMatchObject({ kind: 'effect', seconds: 1, description: expect.stringContaining('the sound of cannon') })
    expect(jobs.settled()).toBeUndefined()
    expect(jobs.takeReport()).toContain('Sounds saved: assets/audio/generated/')
    expect(jobs.takeReport()).toBeUndefined()
  })

  it('cuts a sound the model made longer than its kind may be, instead of losing it', async () => {
    const { generate, jobs, start } = setup()
    generate.mockResolvedValue(wav(12, tone))
    await start([brief('cannon')])
    await jobs.settled()
    expect(jobs.takeReport()).toContain('assets/audio/generated/cannon.mp3 (10 s)')
  })

  it('does not send a finished assistant back for sounds that are where it expects them', async () => {
    const { jobs, start } = setup()
    await start([brief('cannon')])
    await jobs.settled()
    expect(jobs.takeReport(true)).toBeUndefined()
    expect(jobs.takeReport()).toBeUndefined()
  })

  it('takes as many as are asked for, makes six at a time across calls, and keeps each kind to its longest length', async () => {
    const { generate, jobs, start } = setup()
    let running = 0
    let most = 0
    generate.mockImplementation(async () => {
      most = Math.max(most, ++running)
      await tick()
      running--
      return wav(1, tone)
    })
    await start(names(19).map((sound) => ({ ...sound, kind: 'music', seconds: 900 })))
    await start([brief('late')])
    await jobs.settled()
    expect(generate).toHaveBeenCalledTimes(20)
    expect(most).toBe(6)
    expect(generate.mock.calls.slice(0, 19).every(([request]) => request.seconds === 60)).toBe(true)
  })

  it('never promises one path twice, and says when a file took it meanwhile', async () => {
    const { files, jobs, start, open } = setup({ held: true })
    const [first, second] = await Promise.all([start([brief('cannon')]), start([brief('cannon')])])
    expect(first).toContain('generated/cannon.mp3')
    expect(second).toContain('generated/cannon-2.mp3')
    files.push('assets/audio/generated/cannon.mp3')
    open()
    await jobs.settled()
    expect(jobs.takeReport(true)).toContain('cannon.mp3 was taken meanwhile: play assets/audio/generated/cannon-9.mp3 instead')
  })

  it('says which sound was not made and why, and stops asking a model that refuses the sign-in', async () => {
    const one = setup()
    one.generate.mockRejectedValueOnce(new Error('The sound model did not make it: blocked'))
    await one.start([brief('a'), brief('b')])
    await one.jobs.settled()
    const mixed = one.jobs.takeReport(true)
    expect(mixed).toContain('assets/audio/generated/a.mp3: The sound model did not make it: blocked')
    expect(mixed).toContain('Sounds saved: assets/audio/generated/b.mp3')
    expect(mixed).toContain('findSounds')

    const refused = setup()
    refused.generate.mockRejectedValue(new Error(SOUND_SIGN_IN))
    await refused.start(names(12))
    await refused.jobs.settled()
    expect(refused.generate.mock.calls.length).toBeLessThanOrEqual(6)
    expect(refused.jobs.takeReport()?.match(/sign-in was refused/g)).toHaveLength(12)
  })

  it('starts nothing once the day is spent', async () => {
    const { generate, refusal, jobs, start } = setup()
    refusal.mockResolvedValue('No more today.')
    expect(await start([brief('a')])).toContain('No sound was made. No more today.')
    expect(generate).not.toHaveBeenCalled()
    expect(jobs.settled()).toBeUndefined()
  })

  it('drops the sounds of a stopped turn, and can make others in the next', async () => {
    const { saved, generate, jobs, start, open } = setup({ held: true })
    await start(names(8))
    await tick()
    jobs.abort()
    open()
    await jobs.settled()
    expect(generate).toHaveBeenCalledTimes(6)
    expect(saved.size).toBe(0)
    expect(jobs.takeReport()).toBeUndefined()
    await start([brief('next')])
    await jobs.settled()
    expect([...saved.keys()]).toEqual(['assets/audio/generated/next.mp3'])
  })

  it('refuses malformed requests before spending anything, and is no tool without a model', async () => {
    const { generate, jobs, start } = setup()
    for (const bad of [undefined, [], [brief('../up')], [brief('a', 'speech')], [brief('a'), brief('a')]]) await expect(start(bad)).rejects.toThrow()
    expect(generate).not.toHaveBeenCalled()
    expect(jobs.settled()).toBeUndefined()
    const none = backgroundSounds(vi.fn(), undefined)
    expect(none.tool).toBeUndefined()
    expect(none.before('build')).toBeUndefined()
  })
})

describe('createWalletSounds', () => {
  const balance = async () => ({ dailyPercent: 0, dailyResetAt: 'tomorrow', weeklyPercent: 0, weeklyResetAt: '' })

  it('counts every try against the day and reports it with its kind, length and time', async () => {
    const reports: SoundReport[] = []
    const reserve = vi.fn(async () => true)
    const generate = vi.fn(async () => new Uint8Array(1))
    let clock = 0
    const sounds = createWalletSounds({ generate }, { reserve, record: balance, balance, exhausted: async () => false }, 30, (made) => reports.push(made), () => clock += 100)
    await sounds.generate({ kind: 'music', seconds: 45, description: 'x' })
    generate.mockRejectedValue(new Error('no'))
    await expect(sounds.generate({ kind: 'effect', seconds: 2, description: 'x' })).rejects.toThrow('no')
    expect(reserve).toHaveBeenCalledTimes(2)
    expect(reports).toEqual([{ ok: true, kind: 'music', seconds: 45, durationMs: 100 }, { ok: false, kind: 'effect', seconds: 2, durationMs: 100 }])
  })

  it('stops at the day\'s last sound when several are asked for together, also from two tabs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sounds-usage-'))
    try {
      const store = createUsageMeter(dir, { daily: 2, weekly: 100 })
      const generate = vi.fn(async () => new Uint8Array(1))
      const tabs = [0, 1].map(() => createWalletSounds({ generate }, store.forWallet('0x' + '1'.repeat(40)), 2, () => {}))
      const results = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => tabs[i % 2].generate({ kind: 'effect', seconds: 1, description: 'x' })))
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(2)
      expect(results.at(-1)).toMatchObject({ reason: expect.any(SoundsSpent) })
      expect(generate).toHaveBeenCalledTimes(2)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})
