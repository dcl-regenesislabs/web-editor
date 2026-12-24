import { Type } from 'typebox'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { encodeMp3, finishSound, readWav } from './sound-file.ts'
import { GENERATED_SOUND_KINDS, SOUND_SIGN_IN, type GeneratedSoundKind, type SoundProvider, type SoundRequest } from './sounds.ts'
import { ToolRefused, type BrowserCall } from './types.ts'
import type { WalletUsage } from './usage.ts'

/** Sounds a wallet gets a day: a game or two with sounds of their own, on top of the library's. */
export const DEFAULT_SOUNDS_PER_DAY = 30
const AT_ONCE = 6
/** Longest clip of each kind: what a scene needs, and what its deploy size can take. */
const MAX_SECONDS: Record<GeneratedSoundKind, number> = { effect: 10, ambience: 30, music: 60 }
const MIN_SECONDS = 0.5

/** The sound model as one wallet may use it. */
export interface WalletSounds {
  /** null when a sound can be made now, else what to tell the creator */
  refusal(): Promise<string | null>
  /** Counts one sound against the wallet's day, whether or not the model delivers it; SoundsSpent when the day has none left. */
  generate(request: SoundRequest & { kind: GeneratedSoundKind }, signal?: AbortSignal): Promise<Uint8Array>
}

/** The wallet's day is over: the message is the refusal. */
export class SoundsSpent extends Error {}

export interface SoundReport {
  ok: boolean
  kind: GeneratedSoundKind
  /** Of audio asked for: what the plan is spent on. */
  seconds: number
  durationMs: number
}

export function createWalletSounds(provider: SoundProvider, usage: WalletUsage, perDay: number, report: (made: SoundReport) => void, now = Date.now): WalletSounds {
  const refusal = async () => {
    if (!(await usage.exhausted())) return null
    return `This account has made today's ${perDay} sounds. More can be made after ${(await usage.balance()).dailyResetAt}.`
  }
  // one at a time: sounds asked for together must not all pass on the day's last one
  let counting: Promise<unknown> = Promise.resolve()
  const count = () => {
    const counted = counting.then(async () => {
      const refused = await refusal()
      if (refused !== null) throw new SoundsSpent(refused)
      await usage.record(1)
    })
    counting = counted.catch(() => {})
    return counted
  }
  return {
    refusal,
    async generate({ kind, ...request }, signal) {
      await count()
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

function briefsOf(args: unknown): SoundBrief[] {
  const list = object(args) && Array.isArray(args.sounds) ? args.sounds : []
  if (list.length === 0) throw new Error('make_sounds needs at least one sound.')
  const briefs = list.map(briefOf)
  if (new Set(briefs.map((brief) => brief.name)).size !== briefs.length) throw new Error('Each sound needs a name of its own.')
  return briefs
}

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

const FALLBACK = 'Play the closest library sound (findSounds) in place of each sound that was not made, and tell the creator why.'
/** Beside MODEL_BUILDS_RULE in the prompt of a turn that has the tool. GPT models look for a "Sound plugin" and, unless told
 *  this tool is it, ask the creator to add one. */
export const MAKE_SOUNDS_RULE = `Use make_sounds for effects, ambience loops and instrumental music of the scene's own. It is the Sound plugin, already added and signed in: call it, never ask the creator to add one.
Make a sound when the creator asks for one of their own or when the library has none that fits. Order independent sounds together.
In a new game decide them with the design and send them in sounds of the same plan_game call as models and modules: they start with the plan, and every module writer gets their paths. After it, make_sounds is for a sound the plan missed.
While they are made, continue wiring the scene with the paths in the answer.`
/** In its place when the service has no sound model. */
export const LIBRARY_SOUNDS_RULE = 'When no library sound fits, use the closest and say so.'

/** What must find the files in place: the build bundles them, and the checks run them. */
const NEEDS_FILES = new Set(['build', 'playtest', 'mobile_check'])

const SOUND_SCHEMA = Type.Object({
  name: Type.String({ pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 40, description: 'File name without extension, such as cannon-shot' }),
  kind: Type.Union(GENERATED_SOUND_KINDS.map((kind) => Type.Literal(kind)), { description: 'effect plays once; ambience and music loop' }),
  description: Type.String({ maxLength: 1000, description: 'What is heard, in concrete terms: the source and its material, what happens in order, how close, the room. For music: mood, tempo in BPM, ' +
    'instruments. Say what it must not sound like when it could be mistaken (a cannon: an explosive boom, no whoosh, no impact)' }),
  seconds: Type.Number({ description: `Length: effects 1 to 4 (at most ${MAX_SECONDS.effect}), ambience 15 to ${MAX_SECONDS.ambience}, music 30 to ${MAX_SECONDS.music}` })
})

/** The sounds of a game plan, started with its models and modules. */
export const PLANNED_SOUNDS = Type.Array(SOUND_SCHEMA, {
  minItems: 1,
  description: 'Start make_sounds alongside models and modules for the music, ambience and effects that give this game its character and that the library lacks. ' +
    'As many as the game needs, none as filler. Module writers get the exact paths.'
})

type Said = { content: Array<{ type: 'text'; text: string }>; details: Record<string, never> }
const said = (text: string): Said => ({ content: [{ type: 'text', text }], details: {} })

/** make_sounds and what it still has running. The tool answers with the paths at once, so the assistant writes the code
 *  that plays them meanwhile; what is ready or failed reaches it with a later tool's answer. Without a sound model
 *  there is no tool and nothing to wait for. */
export function backgroundSounds(call: BrowserCall, sounds: WalletSounds | undefined) {
  const promised = new Set<string>()
  const slots: Array<() => void> = []
  let running = 0
  let cancel = new AbortController()
  let pending: Promise<void> | undefined
  let ready: string[] = []
  let moved: string[] = []
  let failed: string[] = []

  async function slot(): Promise<void> {
    if (running < AT_ONCE) { running++; return }
    await new Promise<void>((resolve) => slots.push(resolve))
  }
  function release(): void {
    const next = slots.shift()
    if (next === undefined) running--
    else next()
  }

  // two calls of one message must not be promised the same path
  let naming: Promise<unknown> = Promise.resolve()
  function pathsFor(names: string[], signal: AbortSignal): Promise<string[]> {
    const named = naming.then(async () => {
      const answer: unknown = JSON.parse(await call('scene_request', { request: { type: 'soundPaths', names, taken: [...promised] }, label: 'Making sounds' }, signal))
      const paths = object(answer) && Array.isArray(answer.paths) ? answer.paths.filter((path) => typeof path === 'string') : []
      if (paths.length !== names.length) throw new Error('The browser did not name the sounds.')
      for (const path of paths) promised.add(path)
      return paths
    })
    naming = named.catch(() => {})
    return named
  }

  async function make(model: WalletSounds, brief: SoundBrief, path: string, group: { stopped: string | null }, signal: AbortSignal): Promise<void> {
    await slot()
    try {
      signal.throwIfAborted()
      if (group.stopped !== null) throw new Error(group.stopped)
      const wav = await model.generate({ kind: brief.kind, seconds: brief.seconds, description: `${HOW[brief.kind]} ${brief.description}` }, signal)
      // no longer than the kind may be, whatever the model answered
      const audio = await finishSound(readWav(wav, MAX_SECONDS[brief.kind]), brief.kind)
      if (audio === null) throw new Error('The model made silence.')
      const mp3 = await encodeMp3(audio, brief.kind)
      const saved: unknown = JSON.parse(await call('scene_request', {
        request: { type: 'saveSound', path, audio: Buffer.from(mp3).toString('base64') }, label: 'Saving the sound'
      }, signal))
      if (!object(saved) || typeof saved.path !== 'string') throw new Error('The browser did not save the sound.')
      if (saved.path === path) ready.push(`${path} (${Math.round(audio.channels[0].length / audio.sampleRate * 10) / 10} s)`)
      else moved.push(`${path} was taken meanwhile: play ${saved.path} instead`)
    } catch (error) {
      if (signal.aborted) return
      const reason = error instanceof Error ? error.message : String(error)
      // once the day, the plan or the sign-in refuses one, the rest would be refused too
      if (error instanceof SoundsSpent || reason === SOUND_SIGN_IN || reason.includes('usage limit')) group.stopped = reason
      failed.push(`${path}: ${reason}`)
    } finally {
      promised.delete(path)
      release()
    }
  }

  /** From the tool's first moment, before its paths are known: a build in the same message runs beside it and must wait too. */
  function track(work: Promise<unknown>): void {
    const all: Promise<void> = Promise.all([pending, work]).then(() => { if (pending === all) pending = undefined })
    pending = all
  }

  async function start(model: WalletSounds, args: unknown, signal: AbortSignal | undefined): Promise<{ answer: Said; made?: Promise<unknown>; playable?: string }> {
    const briefs = briefsOf(args)
    const combined = signal === undefined ? cancel.signal : AbortSignal.any([signal, cancel.signal])
    combined.throwIfAborted()
    const refused = await model.refusal()
    if (refused !== null) return { answer: said(`No sound was made. ${refused} ${FALLBACK}`) }
    const paths = await pathsFor(briefs.map((brief) => brief.name), combined)
    const group = { stopped: null }
    const made = Promise.all(briefs.map((brief, i) => make(model, brief, paths[i], group, combined)))
    const answer = said([
      `Making ${briefs.length === 1 ? 'the sound' : `${briefs.length} sounds`} in the background. Write the code that plays these paths now and go on with other work; build waits for the files.`,
      ...briefs.map((brief, i) => `${paths[i]} (${brief.kind}${brief.kind === 'effect' ? '' : ', loops'})`),
      'One that cannot be made is reported later. You cannot hear them: wire them as game-sounds/SKILL.md says, and ask the creator to listen in Play.'
    ].join('\n'))
    const playable = '\nSOUNDS made for this game. Play these exact paths with AudioSource, a music or ambience one with loop:true:\n' +
      briefs.map((brief, i) => `- ${paths[i]} (${brief.kind}): ${brief.description}`).join('\n')
    return { answer, made, playable }
  }

  function order(model: WalletSounds, args: unknown, signal: AbortSignal | undefined) {
    const started = start(model, args, signal)
    track(started.then(({ made }) => made, () => {}))
    return started
  }

  return {
    tool: sounds === undefined ? undefined : makeSoundsTool(async (args, signal) => (await order(sounds, args, signal)).answer),
    /** Throws on sounds that cannot be ordered, before a plan starts any of its work. */
    check(planned: unknown): void { briefsOf({ sounds: planned }) },
    /** A game plan's sounds: what the assistant is told, and the paths as its module writers read them (empty when there are none to play). */
    async plan(planned: unknown, signal: AbortSignal | undefined): Promise<{ text: string; playable: string }> {
      if (sounds === undefined) throw new Error('This service has no sound model.')
      try {
        const { answer, playable = '' } = await order(sounds, { sounds: planned }, signal)
        return { text: answer.content[0].text, playable }
      } catch (error) {
        // the plan goes on without them, as it does without its models
        if (signal?.aborted || error instanceof ToolRefused) throw error
        return { text: `No sound was ordered. ${error instanceof Error ? error.message : ''} ${FALLBACK}`, playable: '' }
      }
    },
    before: (name: string) => NEEDS_FILES.has(name) ? pending : undefined,
    settled: () => pending,
    abort(): void {
      cancel.abort()
      cancel = new AbortController()
    },
    /** What finished since the last report. `ended`: the assistant has stopped, and is sent back only for what it must change. */
    takeReport(ended = false): string | undefined {
      const parts = [
        ...(ready.length === 0 || (ended && moved.length + failed.length === 0) ? [] : [`Sounds saved: ${ready.join(', ')}.`]),
        ...(moved.length === 0 ? [] : [`${moved.join('. ')}.`]),
        ...(failed.length === 0 ? [] : [`Sounds NOT made:\n${failed.join('\n')}\n${FALLBACK}`])
      ]
      ready = []
      moved = []
      failed = []
      return parts.length === 0 ? undefined : parts.join('\n')
    }
  }
}

function makeSoundsTool(start: (args: unknown, signal: AbortSignal | undefined) => Promise<Said>): ToolDefinition {
  return {
    name: 'make_sounds', label: 'Make sounds',
    description: 'The Sound plugin, already added. Make new sounds with a sound model: effects, ambience loops and instrumental background music, saved as mp3 in assets/audio/generated/. Answers with their paths at once, ' +
      'while they are made in the background (10 to 60 seconds): ask early and in one call, for as many as the scene needs and none as filler, before you write the code that plays them. ' +
      'The library comes first: its sounds are instant and free, so call this only when findSounds has nothing that fits, or the creator ' +
      'asks for a sound or music of their own. Not for speech, singing, an existing song or an artist\'s style. A name that is taken gets a new number: ' +
      'use the path in the answer. To change a sound, make it again with a better description, and only when the creator asks.',
    parameters: Type.Object({
      sounds: Type.Array(SOUND_SCHEMA, { minItems: 1 }),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => start(args, signal)
  }
}
