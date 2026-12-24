import { Type } from 'typebox'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { encodeMp3, finishSound, readWav } from './sound-file.ts'
import { GENERATED_SOUND_KINDS, SOUND_SIGN_IN, type GeneratedSoundKind, type SoundProvider, type SoundRequest } from './sounds.ts'
import type { BrowserCall } from './types.ts'
import type { WalletUsage } from './usage.ts'

/** Sounds a wallet gets a day: a game or two with sounds of their own, on top of the library's. */
export const DEFAULT_SOUNDS_PER_DAY = 30
const MAX_SOUNDS = 6
const AT_ONCE = 3
/** Longest clip of each kind: what a scene needs, and what its deploy size can take. */
const MAX_SECONDS: Record<GeneratedSoundKind, number> = { effect: 10, ambience: 30, music: 60 }
const MIN_SECONDS = 0.5

/** The sound model as one wallet may use it. */
export interface WalletSounds {
  /** null when a sound can be made now, else what to tell the creator */
  refusal(): Promise<string | null>
  /** Counts one sound against the wallet's day, whether or not the model delivers it. */
  generate(request: SoundRequest & { kind: GeneratedSoundKind }, signal?: AbortSignal): Promise<Uint8Array>
}

export interface SoundReport {
  ok: boolean
  kind: GeneratedSoundKind
  /** Of audio asked for: what the plan is spent on. */
  seconds: number
  durationMs: number
}

export function createWalletSounds(provider: SoundProvider, usage: WalletUsage, perDay: number, report: (made: SoundReport) => void, now = Date.now): WalletSounds {
  return {
    async refusal() {
      if (!(await usage.exhausted())) return null
      return `This account has made today's ${perDay} sounds. More can be made after ${(await usage.balance()).dailyResetAt}.`
    },
    async generate({ kind, ...request }, signal) {
      await usage.record(1)
      const started = now()
      const done = (ok: boolean) => report({ ok, kind, seconds: request.seconds, durationMs: now() - started })
      try {
        const wav = await provider.generate(request, signal)
        done(true)
        return wav
      } catch (error) {
        done(false)
        throw error
      }
    }
  }
}

interface SoundBrief { name: string; kind: GeneratedSoundKind; description: string; seconds: number }

function briefOf(value: unknown): SoundBrief {
  const kind = object(value) ? GENERATED_SOUND_KINDS.find((known) => known === value.kind) : undefined
  if (!object(value) || kind === undefined || typeof value.name !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.name) || value.name.length > 40 ||
    typeof value.description !== 'string' || value.description.trim() === '' || value.description.length > 1000 ||
    typeof value.seconds !== 'number' || !Number.isFinite(value.seconds)) {
    throw new Error('make_sounds needs sounds of {name (lowercase-with-dashes), kind (effect, ambience or music), description, seconds}.')
  }
  // the model takes tenths of a second
  const seconds = Math.round(Math.min(MAX_SECONDS[kind], Math.max(MIN_SECONDS, value.seconds)) * 10) / 10
  return { name: value.name, kind, description: value.description.trim(), seconds }
}

const HOW: Record<GeneratedSoundKind, string> = {
  effect: 'A single sound effect for a game. It starts at once, is heard close and dry, and has no music and no voice.',
  ambience: 'A background ambience for a game that plays in a loop: the same level from start to end, nothing that stands out, no music, no intelligible words.',
  music: 'Original instrumental background music for a game that plays in a loop: a steady level, no intro, no fade-out, no vocals.'
}

const FALLBACK = 'Use the closest library sound (findSounds) instead, and tell the creator why the sound was not made.'

type Said = { content: Array<{ type: 'text'; text: string }>; details: Record<string, never> }
const said = (text: string): Said => ({ content: [{ type: 'text', text }], details: {} })

export async function makeSounds(args: unknown, call: BrowserCall, sounds: WalletSounds, signal?: AbortSignal): Promise<Said> {
  const list = object(args) && Array.isArray(args.sounds) ? args.sounds : []
  if (list.length === 0 || list.length > MAX_SOUNDS) throw new Error(`make_sounds takes 1 to ${MAX_SOUNDS} sounds.`)
  const briefs = list.map(briefOf)
  if (new Set(briefs.map((brief) => brief.name)).size !== briefs.length) throw new Error('Each sound needs a name of its own.')
  const lines: string[] = new Array(briefs.length)
  // once the plan or the sign-in refuses one, the rest would be refused too
  let stopped: string | null = null
  let made = 0

  async function one(at: number): Promise<void> {
    const brief = briefs[at]
    const refused = stopped ?? await sounds.refusal()
    if (refused !== null) { lines[at] = `${brief.name}: not made. ${refused}`; return }
    try {
      const wav = await sounds.generate({ kind: brief.kind, seconds: brief.seconds, description: `${HOW[brief.kind]} ${brief.description}` }, signal)
      const audio = finishSound(readWav(wav), brief.kind)
      if (audio === null) { lines[at] = `${brief.name}: not saved, the model made silence.`; return }
      const mp3 = await encodeMp3(audio, brief.kind)
      const saved: unknown = JSON.parse(await call('scene_request', {
        request: { type: 'saveSound', name: brief.name, audio: Buffer.from(mp3).toString('base64') }, label: 'Saving the sound'
      }, signal))
      if (!object(saved) || typeof saved.path !== 'string') throw new Error('The browser did not save the sound.')
      made++
      const seconds = Math.round(audio.channels[0].length / audio.sampleRate * 100) / 100
      lines[at] = `${brief.name}: ${saved.path} (${brief.kind}, ${seconds} s, ${Math.ceil(mp3.length / 1024)} KB${brief.kind === 'effect' ? '' : ', loops'})` +
        (typeof saved.note === 'string' ? `. ${saved.note}` : '')
    } catch (error) {
      if (signal?.aborted === true) throw error
      const reason = error instanceof Error ? error.message : String(error)
      if (reason === SOUND_SIGN_IN || reason.includes('usage limit')) stopped = reason
      lines[at] = `${brief.name}: not made. ${reason}`
    }
  }

  let next = 0
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, briefs.length) }, async () => {
    while (next < briefs.length) await one(next++)
  }))
  return said([
    ...lines,
    ...(made === 0 ? [] : ['You cannot hear them: wire them as game-sounds/SKILL.md says, and ask the creator to listen in Play.']),
    ...(made === briefs.length ? [] : [FALLBACK])
  ].join('\n'))
}

export function makeSoundsTool(call: BrowserCall, sounds: WalletSounds): ToolDefinition {
  return {
    name: 'make_sounds', label: 'Make sounds',
    description: `Make new sounds with a sound model: effects, ambience loops and instrumental background music, saved as mp3 in assets/audio/generated/. Takes 10 to 40 seconds for up to ${MAX_SOUNDS}, ` +
      'made together: ask for all you need in one call. The library comes first: its sounds are instant and free, so call this only when findSounds has nothing that fits, or the creator ' +
      'asks for a sound or music of their own. Not for speech, singing, an existing song or an artist\'s style. A name that is taken is saved beside the old file under a new number: ' +
      'point the code at the path in the answer. To change a sound, make it again with a better description, and only when the creator asks.',
    parameters: Type.Object({
      sounds: Type.Array(Type.Object({
        name: Type.String({ pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 40, description: 'File name without extension, such as cannon-shot' }),
        kind: Type.Union(GENERATED_SOUND_KINDS.map((kind) => Type.Literal(kind)), { description: 'effect plays once; ambience and music loop' }),
        description: Type.String({ maxLength: 1000, description: 'What is heard, in concrete terms: the source and its material, what happens in order, how close, the room. For music: mood, tempo in BPM, ' +
          'instruments. Say what it must not sound like when it could be mistaken (a cannon: an explosive boom, no whoosh, no impact)' }),
        seconds: Type.Number({ description: `Length: effects 1 to 4 (at most ${MAX_SECONDS.effect}), ambience 15 to ${MAX_SECONDS.ambience}, music 30 to ${MAX_SECONDS.music}` })
      }), { minItems: 1, maxItems: MAX_SOUNDS }),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => makeSounds(args, call, sounds, signal)
  }
}
