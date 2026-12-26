// The sound model's WAV made ready for a scene: its silence cut, its loop closed, level with the library's sounds, as mp3.
import { createMp3Encoder } from 'wasm-media-encoders'
import type { GeneratedSoundKind } from './sounds.ts'

export interface Pcm {
  sampleRate: number
  /** Left and right, or one channel; -1 to 1. */
  channels: Float32Array[]
}

// the library's own targets (packages/ui/scripts/pack-sounds.mjs), so a made sound sits with the bundled ones
const KINDS = {
  effect: { channels: 1, kbps: 96, targetDb: -18, maxGainDb: 24, crossfade: 0 },
  voice: { channels: 1, kbps: 96, targetDb: -18, maxGainDb: 12, crossfade: 0 },
  ambience: { channels: 1, kbps: 80, targetDb: -24, maxGainDb: 30, crossfade: 1 },
  music: { channels: 2, kbps: 128, targetDb: -22, maxGainDb: 18, crossfade: 0.25 }
} as const
const CEILING = 0.89
// against the peak: where a sound starts, and where its tail has died away
const ATTACK = 0.02
const TAIL = 0.002

/** A minute of music is most of a second of work: between its steps the service's other sockets get in. */
const breathe = () => new Promise((resolve) => setImmediate(resolve))

export function readWav(bytes: Uint8Array, maxSeconds = Infinity): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number): string => at + 4 <= bytes.length ? String.fromCharCode(...bytes.subarray(at, at + 4)) : ''
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('The sound model sent something other than a WAV.')
  let format: { channels: number; sampleRate: number } | null = null
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true)
    if (tag(at) === 'fmt ' && at + 24 <= bytes.length) {
      if (view.getUint16(at + 22, true) !== 16) throw new Error('The sound model sent a WAV that is not 16-bit.')
      format = { channels: view.getUint16(at + 10, true), sampleRate: view.getUint32(at + 12, true) }
    }
    if (tag(at) === 'data' && format !== null && format.channels > 0) {
      const frames = Math.min(Math.floor(Math.min(size, bytes.length - at - 8) / 2 / format.channels), Math.round(maxSeconds * format.sampleRate))
      const channels = Array.from({ length: format.channels }, () => new Float32Array(frames))
      for (let frame = 0; frame < frames; frame++) {
        for (let c = 0; c < channels.length; c++) channels[c][frame] = view.getInt16(at + 8 + (frame * channels.length + c) * 2, true) / 32768
      }
      return { sampleRate: format.sampleRate, channels }
    }
    at += 8 + size + size % 2
  }
  throw new Error('The sound model sent a WAV without sound.')
}

/** Where a loop's body ends: a track that fades out would dip at every wrap. */
function bodyEnd(channels: Float32Array[], sampleRate: number): number {
  const hop = Math.round(0.05 * sampleRate)
  const levels: number[] = []
  for (let at = 0; at + hop <= channels[0].length; at += hop) {
    let sum = 0
    for (const channel of channels) for (let i = at; i < at + hop; i++) sum += channel[i] * channel[i]
    levels.push(Math.sqrt(sum / hop / channels.length))
  }
  const typical = [...levels].sort((a, b) => a - b)[Math.floor(levels.length / 2)] ?? 0
  let last = levels.length
  while (last > 0 && levels[last - 1] <= typical / 4) last--
  return last === 0 ? channels[0].length : last * hop
}

const loudest = (channels: Float32Array[], frame: number): number => channels.reduce((top, channel) => Math.max(top, Math.abs(channel[frame])), 0)

/** Trims, closes the loop and levels; null for a clip that is silent. */
export async function finishSound(audio: Pcm, kind: GeneratedSoundKind): Promise<Pcm | null> {
  const spec = KINDS[kind]
  const { sampleRate } = audio
  const frames = audio.channels[0]?.length ?? 0
  let peak = 0
  await breathe()
  for (let i = 0; i < frames; i++) peak = Math.max(peak, loudest(audio.channels, i))
  if (peak < 0.001) return null
  await breathe()
  let start = 0
  let end = spec.crossfade > 0 ? bodyEnd(audio.channels, sampleRate) : frames
  // Trimming a timed line can cut quiet consonants and shift it relative to its subtitle.
  if (kind !== 'voice') {
    while (loudest(audio.channels, start) < peak * ATTACK) start++
    while (end > start + 1 && loudest(audio.channels, end - 1) < peak * TAIL) end--
    start = Math.max(0, start - Math.round(0.005 * sampleRate))
    if (kind === 'effect') end = Math.min(frames, end + Math.round(0.05 * sampleRate))
  }
  await breathe()
  let channels = audio.channels.map((channel) => channel.slice(start, end))
  if (spec.channels === 1 && channels.length > 1) {
    channels = [channels[0].map((_, i) => channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length)]
  }
  const length = channels[0].length
  const fade = Math.min(Math.round(spec.crossfade * sampleRate), Math.floor(length / 4))
  if (fade > 0) {
    // the last moments play under the first ones, so the wrap has no seam
    channels = channels.map((channel) => {
      const loop = channel.slice(0, length - fade)
      for (let i = 0; i < fade; i++) {
        const along = i / fade * Math.PI / 2
        loop[i] = channel[i] * Math.sin(along) + channel[length - fade + i] * Math.cos(along)
      }
      return loop
    })
  } else if (kind === 'effect') {
    const out = Math.min(Math.round(0.02 * sampleRate), length)
    for (const channel of channels) for (let i = 0; i < out; i++) channel[length - 1 - i] *= i / out
  }
  await breathe()
  let sum = 0
  peak = 0
  for (const channel of channels) for (const sample of channel) { sum += sample * sample; peak = Math.max(peak, Math.abs(sample)) }
  if (peak === 0) return null
  await breathe()
  const rms = Math.sqrt(sum / (channels.length * channels[0].length))
  const gain = Math.min(10 ** (spec.targetDb / 20) / rms, 10 ** (spec.maxGainDb / 20), CEILING / peak)
  for (const channel of channels) for (let i = 0; i < channel.length; i++) channel[i] *= gain
  return { sampleRate, channels }
}

export async function encodeMp3(audio: Pcm, kind: GeneratedSoundKind): Promise<Uint8Array> {
  const encoder = await createMp3Encoder()
  const [left, right] = audio.channels
  encoder.configure({ sampleRate: audio.sampleRate, outputSampleRate: 44100, channels: right === undefined ? 1 : 2, bitrate: KINDS[kind].kbps })
  const parts: Buffer[] = []
  for (let at = 0; at < left.length; at += audio.sampleRate) {
    const slice = (channel: Float32Array) => channel.subarray(at, at + audio.sampleRate)
    // the encoder answers with a view of its own memory
    parts.push(Buffer.from(encoder.encode(right === undefined ? [slice(left)] : [slice(left), slice(right)])))
    await breathe()
  }
  parts.push(Buffer.from(encoder.finalize()))
  return Buffer.concat(parts)
}
