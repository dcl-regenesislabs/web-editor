import { describe, expect, it } from 'vitest'
import { encodeMp3, finishSound } from './sound-file.ts'

describe('spoken clips', () => {
  it('keeps the full timed line and its quiet edges in mono without a loop or tail fade', async () => {
    const sampleRate = 48000
    const left = new Float32Array(sampleRate)
    left[0] = 0.002
    left[24000] = 0.5
    left[sampleRate - 1] = -0.0005
    const line = await finishSound({ sampleRate, channels: [left, new Float32Array(sampleRate)] }, 'voice')
    expect(line?.channels).toHaveLength(1)
    const mono = line!.channels[0]
    expect(mono).toHaveLength(sampleRate)
    expect(mono[0] / mono[24000]).toBeCloseTo(0.004, 6)
    expect(mono[sampleRate - 1] / mono[24000]).toBeCloseTo(-0.001, 6)
    expect(mono[24000]).toBeCloseTo(0.89)
    expect((await encodeMp3(line!, 'voice')).length).toBeGreaterThan(0)
  })

  it('rejects silence after the stereo channels cancel out', async () => {
    const channels = [Float32Array.of(0, 0.2, 0), Float32Array.of(0, -0.2, 0)]
    expect(await finishSound({ sampleRate: 48000, channels }, 'voice')).toBeNull()
  })
})
