import { Type } from 'typebox'
import { Value } from 'typebox/value'
import type { ToolDefinition } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { encodeMp3, finishSound, readWav } from './sound-file.ts'
import { GENERATED_SOUND_KINDS, SOUND_SIGN_IN, type GeneratedSoundKind, type SoundProvider, type SoundRequest } from './sounds.ts'
import { isVoiceProfile, isVoiceTranscript, type CastVoice } from './sound-voices.ts'
import { prepareVoices, type CastLine } from './prepare-voices.ts'
import type { ProjectVoices } from './voice-store.ts'
import { speakerKey, speech, type Speech } from './sound-cast.ts'
import { voiceDirectory } from './find-voices.ts'
import { plannedSounds, playbackNotes, type PlannedSound } from './sound-plan.ts'
import { ToolRefused, type BrowserCall } from './types.ts'
import type { WalletUsage } from './usage.ts'

/** Sounds a wallet gets a day: a game or two with sounds of their own, on top of the library's. */
export const DEFAULT_SOUNDS_PER_DAY = 30
const AT_ONCE = 6
/** Longest clip of each kind: what a scene needs, and what its deploy size can take. */
const MAX_SECONDS: Record<GeneratedSoundKind, number> = { effect: 10, ambience: 30, music: 60, voice: 30 }
const MIN_SECONDS = 0.5

/** The sound model as one wallet may use it. */
export interface WalletSounds {
  listVoices?: SoundProvider['listVoices']
  createVoice?: SoundProvider['createVoice']
  /** null when a sound can be made now, else what to tell the creator */
  refusal(): Promise<string | null>
  /** Counts one sound against the wallet's day, whether or not the model delivers it; SoundsSpent when the day has none left. */
  generate(request: SoundRequest & { kind: GeneratedSoundKind }, signal?: AbortSignal, savedVoiceId?: string): Promise<Uint8Array>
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
  async function attempt<T>(kind: GeneratedSoundKind, seconds: number, signal: AbortSignal | undefined, work: () => Promise<T>) {
    signal?.throwIfAborted()
    await count()
    const started = now()
    let ok = false
    try {
      const result = await work()
      ok = true
      return result
    } finally {
      report({ ok, kind, seconds, durationMs: now() - started })
    }
  }
  return {
    refusal,
    listVoices: provider.listVoices,
    createVoice: provider.createVoice && ((design, signal) => attempt('voice', 0, signal, () => provider.createVoice!(design, signal))),
    generate: ({ kind, ...request }, signal, savedVoiceId) =>
      attempt(kind, request.seconds, signal, () => provider.generate(request, signal, savedVoiceId))
  }
}

const musicDirection = Type.Object({
  genre: Type.String({ pattern: '\\S', maxLength: 80, description: 'Style specific to the setting.' }),
  pulse: Type.String({ pattern: '\\S', maxLength: 160, description: 'Energy, groove and BPM or free time for this phase of play.' }),
  instruments: Type.Array(Type.String({ pattern: '\\S', maxLength: 80 }), { minItems: 1, maxItems: 5, uniqueItems: true })
}, { additionalProperties: false, description: 'Required only for music. Follow the requested mood, then the genre and pace of play.' })

interface SoundBrief extends Omit<SoundRequest, 'voice'> {
  name: string
  kind: GeneratedSoundKind
  voice?: CastLine
}

async function briefsOf(args: unknown, directory: ReturnType<typeof voiceDirectory>, signal?: AbortSignal): Promise<SoundBrief[]> {
  const list = object(args) && Array.isArray(args.sounds) ? args.sounds : []
  if (list.length === 0) throw new Error('make_sounds needs at least one sound.')
  const briefs = list.map(briefOf)
  if (new Set(briefs.map((brief) => brief.name)).size !== briefs.length) throw new Error('Each sound needs a name of its own.')
  const speakers = await directory.choose(briefs.flatMap(brief => brief.voice ? [brief.voice] : []), signal)
  return briefs.map(({ voice, ...brief }) => {
    if (!voice) return brief
    return { ...brief, voice: { ...voice, profile: speakers.get(speakerKey(voice.speaker))! } }
  })
}

function briefOf(value: unknown): Omit<SoundBrief, 'voice'> & { voice?: Speech } {
  const kind = object(value) ? GENERATED_SOUND_KINDS.find((known) => known === value.kind) : undefined
  if (!object(value) || kind === undefined || typeof value.name !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.name) || value.name.length > 40 ||
    typeof value.description !== 'string' || value.description.trim() === '' || value.description.length > 1000 ||
    typeof value.seconds !== 'number' || !Number.isFinite(value.seconds)) {
    throw new Error('make_sounds needs sounds of {name (lowercase-with-dashes), kind (effect, ambience, music or voice), description, seconds}.')
  }
  // the model takes tenths of a second
  const seconds = Math.round(Math.min(MAX_SECONDS[kind], Math.max(MIN_SECONDS, value.seconds)) * 10) / 10
  const brief = { name: value.name, kind, description: value.description.trim(), seconds }
  if (kind !== 'voice' && value.voice !== undefined) throw new Error('Only voice takes a speaker and transcript.')
  if (kind !== 'music' && value.music !== undefined) throw new Error('Only music takes musical direction.')
  if (kind === 'voice') {
    const voice = value.voice
    if (!Value.Check(speech, voice) || !isVoiceTranscript(voice.transcript)) {
      throw new Error('Supply voice with speaker and exact transcript without bracketed directions. Use only listed profiles.')
    }
    if (value.seconds > MAX_SECONDS.voice) throw new Error('Split dialogue into lines of at most 30 seconds.')
    return { ...brief, voice: { ...voice, speaker: voice.speaker.trim() } }
  }
  if (kind === 'music') {
    if (!Value.Check(musicDirection, value.music)) throw new Error('Supply music with genre, pulse and one to five instruments.')
    return { ...brief, music: value.music }
  }
  return brief
}

const HOW: Record<GeneratedSoundKind, string> = {
  effect: 'A single sound effect for a game. It starts at once, is heard close and dry, and has no music and no voice.',
  ambience: 'A background ambience for a game that plays in a loop: the same level from start to end, nothing that stands out, no music, no intelligible words.',
  music: 'Original instrumental background music for a game that plays in a loop: a steady level, no intro, no fade-out, no vocals.',
  voice: 'Clean, dry solo speech. No music or background sounds.'
}

const FALLBACK = 'Use the closest library sound (findSounds) for missing non-speech cues. Keep missing dialogue as subtitles only. Tell the creator what changed.'
/** Beside MODEL_BUILDS_RULE in the prompt of a turn that has the tool. GPT models look for a "Sound plugin" and, unless told
 *  this tool is it, ask the creator to add one. */
export const MAKE_SOUNDS_RULE = `Use make_sounds for effects, ambience loops, instrumental music and spoken dialogue. It is the Sound plugin, already added and signed in: call it, never ask the creator to add one.
Make a sound when the creator asks for one of their own or when the library has none that fits. Order independent sounds together.
Give music a genre, pulse and instruments that match the setting and action from the first seconds. A cyberpunk chase defaults to driving electronic music. Honor explicit mood and silence.
Cast speakers when the brief calls for speech, directly or by clear implication. Reuse each returning speaker by name alone. For new speakers, call find_voices once before plan_game or make_sounds. Search the full public catalog by accent, age, tone and role. Choose distinct returned profiles, using the exact speaker names. Delivery directions cover mood, volume and pace. Only recast when asked.
Only if no suitable voice fits or the creator requires a new identity, propose voice.custom on the first line for that speaker. Supply the closest profile from find_voices and explain the gap. Include a different 8–12 second sample sentence in the target language. Group designs in one order for approval. Never imitate real people. On lookup failure do not create a replacement. Keep subtitles if speech fails.
For a new build send sounds in the same plan_game call as models and modules. Every module writer gets their paths. After it, make_sounds is for a sound the plan missed.
For a design-only request include soundCues and leave out sounds. Give future recordings descriptive names in the cues without ordering them.
While they are made, continue wiring the scene with the paths in the answer.`
/** In its place when the service has no sound model. */
export const LIBRARY_SOUNDS_RULE = 'When no library sound fits, use the closest and say so. For custom dialogue show the exact text as subtitles.'

/** What must find the files in place: the build bundles them, and the checks run them. */
const NEEDS_FILES = new Set(['build', 'playtest', 'mobile_check'])

const SOUND_SCHEMA = Type.Object({
  name: Type.String({ pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 40, description: 'File name without extension, such as cannon-shot' }),
  kind: Type.Union(GENERATED_SOUND_KINDS.map((kind) => Type.Literal(kind)), { description: 'Effect and voice play once. Ambience and music loop.' }),
  description: Type.String({ maxLength: 1000, description: 'Source, timing, distance and room. For music, describe the mood, opening, variation and loop seam. For voice, only delivery, pacing and mic perspective.' }),
  seconds: Type.Number({ description: 'Effects 1 to 4 (at most 10), ambience 15 to 30, music 30 to 60. For voice allow natural pauses, at most 30 seconds.' }),
  voice: Type.Optional(speech),
  music: Type.Optional(musicDirection)
})

/** The sounds of a game plan, started with its models and modules. */
export const PLANNED_SOUNDS = Type.Array(SOUND_SCHEMA, {
  minItems: 1,
  description: 'Start make_sounds alongside models and modules for the music, ambience, effects and spoken dialogue that the library lacks. ' +
    'As many as the game needs, none as filler. Module writers get the exact paths.'
})

type Said = { content: Array<{ type: 'text'; text: string }>; details: { clips?: PlannedSound[] } }
const said = (text: string): Said => ({ content: [{ type: 'text', text }], details: {} })

function subtitle(brief: SoundBrief): string {
  if (!brief.voice) return ''
  const { speaker, profile, transcript } = brief.voice
  const identity = isVoiceProfile(profile) ? 'Stock voice ' + profile : 'Custom voice'
  return ` ${identity}. At the trigger show ${JSON.stringify(speaker)} saying ${JSON.stringify(transcript)}. Keep the subtitle without audio.`
}

function textOnly(brief: SoundBrief): PlannedSound {
  const note = brief.voice ? `\n- ${brief.name} (text only).${subtitle(brief)}` : undefined
  return { name: brief.name, kind: brief.kind, note }
}

/** make_sounds and what it still has running. The tool answers with the paths at once, so the assistant writes the code
 *  that plays them meanwhile; what is ready or failed reaches it with a later tool's answer. Without a sound model
 *  there is no tool and nothing to wait for. */
export function backgroundSounds(call: BrowserCall, sounds: WalletSounds | undefined, restored: PlannedSound[] = [], store?: ProjectVoices) {
  const promised = new Set<string>()
  const spokenClips = restored.filter(clip => clip.kind === 'voice')
  const cast = new Map<string, CastVoice>()
  for (const { voice } of restored) if (voice) cast.set(speakerKey(voice.speaker), voice.profile)
  const directory = voiceDirectory(sounds?.listVoices, cast)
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

  async function pathsFor(names: string[], signal: AbortSignal): Promise<string[]> {
    const answer: unknown = JSON.parse(await call('scene_request', { request: { type: 'soundPaths', names, taken: [...promised] }, label: 'Making sounds' }, signal))
    const paths = object(answer) && Array.isArray(answer.paths) ? answer.paths.filter((path) => typeof path === 'string') : []
    if (paths.length !== names.length) throw new Error('The browser did not name the sounds.')
    for (const path of paths) promised.add(path)
    return paths
  }

  async function make(model: WalletSounds, brief: SoundBrief, path: string, group: { stopped: string | null }, signal: AbortSignal): Promise<string | undefined> {
    await slot()
    try {
      signal.throwIfAborted()
      if (group.stopped !== null) throw new Error(group.stopped)
      const { kind, seconds, music, voice } = brief
      const profile = voice && isVoiceProfile(voice.profile) ? voice.profile : 'custom'
      const savedVoiceId = voice && profile === 'custom' ? await store?.read(voice.profile.slice('custom:'.length)) : undefined
      if (voice && profile === 'custom' && !savedVoiceId) throw Error('Saved voice unavailable.')
      const wav = await model.generate({
        kind, seconds, description: `${HOW[kind]} ${brief.description}`,
        ...(music && { music }),
        ...(voice && { voice: { profile, transcript: voice.transcript } })
      }, signal, savedVoiceId)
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
      return saved.path
    } catch (error) {
      if (signal.aborted) return
      const reason = error instanceof Error ? error.message : String(error)
      // once the day, the plan or the sign-in refuses one, the rest would be refused too
      if (error instanceof SoundsSpent || reason === SOUND_SIGN_IN || reason.includes('usage limit')) group.stopped = reason
      failed.push(`${path}: ${reason}${subtitle(brief)}`)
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

  async function start(model: WalletSounds, args: unknown, signal: AbortSignal, plan: boolean) {
    signal.throwIfAborted()
    const requested = await briefsOf(args, directory, signal)
    const none = (reason: string, clips: PlannedSound[] = requested.map(textOnly)) => {
      const playable = playbackNotes(clips)
      return { answer: said(`No sound was made. ${reason} ${FALLBACK}${playable}`), clips, playable, saved: undefined }
    }
    const refused = await model.refusal()
    if (refused !== null) return none(refused)
    const unavailable = await prepareVoices(requested.flatMap(brief => brief.voice ? [brief.voice] : []), call, signal,
      store && model.createVoice ? async (key, design) => {
        await slot()
        try {
          signal.throwIfAborted()
          const id = await model.createVoice!(design, signal)
          await store.save(key, id)
        } finally {
          release()
        }
      } : undefined)
    const briefs = requested.filter(({ voice }) => !voice || !unavailable.has(voice.profile))
    const skipped = requested.filter(({ voice }) => voice && unavailable.has(voice.profile)).map(textOnly)
    const notice = skipped.length ? [...new Set(unavailable.values()), 'Keep these lines as subtitles only. Do not retry.' + playbackNotes(skipped)].join('\n') : ''
    const clips = plannedSounds(briefs).concat(skipped)
    if (!briefs.length) return { answer: said(notice), clips, playable: playbackNotes(skipped), saved: undefined }
    for (const { voice } of briefs) if (voice) cast.set(speakerKey(voice.speaker), voice.profile)
    let paths: string[]
    try {
      paths = await pathsFor(briefs.map(brief => brief.name), signal)
    } catch (error) {
      if (signal.aborted || error instanceof ToolRefused || (!plan && !briefs.some(brief => brief.voice?.custom))) throw error
      briefs.forEach((brief, i) => { clips[i].note = textOnly(brief).note })
      return none('Could not name the files. Keep any approved voice assignments.', clips)
    }
    spokenClips.push(...clips.filter(clip => clip.voice))
    const group = { stopped: null }
    const playback = (files: (string | undefined)[]) => {
      briefs.forEach((brief, i) => {
        const path = files[i]
        clips[i].path = path
        clips[i].note = path
          ? `\n- ${brief.name} -> ${path} (${brief.kind}): ${brief.description}${subtitle(brief)}`
          : `\n- ${brief.name} unavailable. Use the planned fallback.${subtitle(brief)}`
      })
      return playbackNotes(clips)
    }
    const saved = Promise.all(briefs.map((brief, i) => make(model, brief, paths[i], group, signal))).then(playback)
    const answer = said([
      `Making ${briefs.length === 1 ? 'the sound' : `${briefs.length} sounds`} in the background. Write the code that plays these paths now and go on with other work; build waits for the files.`,
      ...briefs.map((brief, i) => `${paths[i]} (${brief.kind}${brief.kind === 'music' || brief.kind === 'ambience' ? ', loops' : ''})${subtitle(brief)}`),
      'One that cannot be made is reported later. You cannot hear them: wire them as game-sounds/SKILL.md says, and ask the creator to listen in Play.',
      notice
    ].filter(Boolean).join('\n'))
    return { answer, clips, saved, playable: playback(paths) }
  }

  // Resolve casting and reserve paths in order. Only the renders run concurrently.
  let preparing: Promise<unknown> = Promise.resolve()
  function order(model: WalletSounds, args: unknown, signal: AbortSignal | undefined, plan = false) {
    const combined = signal === undefined ? cancel.signal : AbortSignal.any([signal, cancel.signal])
    const started = preparing.then(() => start(model, args, combined, plan))
    preparing = started.catch(() => {})
    track(started.then(({ saved }) => saved, () => {}))
    return started
  }

  return {
    find: directory.find,
    isVoicePath: (path: string) => spokenClips.some(clip => clip.path === path),
    tool: sounds === undefined ? undefined : makeSoundsTool(async (args, signal) => {
      const { answer, clips } = await order(sounds, args, signal)
      const spoken = clips.filter(clip => clip.voice)
      if (spoken.length) answer.details.clips = spoken
      return answer
    }),
    /** Throws on sounds that cannot be ordered, before a plan starts any of its work. */
    async check(planned: unknown, signal?: AbortSignal): Promise<void> { await briefsOf({ sounds: planned }, directory, signal) },
    async plan(planned: unknown, signal: AbortSignal | undefined) {
      if (sounds === undefined) throw new Error('This service has no sound model.')
      const { answer, ...result } = await order(sounds, { sounds: planned }, signal, true)
      return { text: answer.content[0].text, ...result }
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
    description: 'The Sound plugin, already added. Make effects, ambience loops, instrumental background music and spoken dialogue, saved as mp3 in assets/audio/generated/. Answers with their paths at once, ' +
      'while they are made in the background (10 to 60 seconds): ask early and in one call, for as many as the scene needs and none as filler, before you write the code that plays them. ' +
      'The library comes first: its sounds are instant and free, so call this only when findSounds has nothing that fits, or the creator ' +
      'asks for a sound of their own. For dialogue use existing voices first. Custom saves need approval. No voice imitation, singing, existing songs or artist imitation. A name that is taken gets a new number: ' +
      'use the path in the answer. To change a sound, make it again with a better description, and only when the creator asks.',
    parameters: Type.Object({
      sounds: Type.Array(SOUND_SCHEMA, { minItems: 1 }),
      label: Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
    }),
    execute: (_id, args, signal) => start(args, signal)
  }
}
