import { Type } from 'typebox'
import { assetKind, object } from '../../../contract/src/assistant.ts'
import { isCastVoice, type CastVoice } from './sound-voices.ts'

const note = (description: string) => Type.String({ pattern: '\\S', description })

export const SOUND_CUES = Type.Union([
  Type.Literal('silent'),
  Type.Array(Type.Object({
    source: Type.Union([Type.Literal('library'), Type.Literal('existing'), Type.Literal('generated')]),
    clip: note('Library name, existing project path or exact name in the sounds order.'),
    owner: Type.String({ pattern: '^src/scripts/[A-Za-z][\\w-]*\\.tsx?$', description: 'Only this file starts the cue.' }),
    emitter: note('Source entity, including a moving one, or global for HUD and score.'),
    trigger: note('Action ID, change of state or proximity entry with distance in metres.'),
    volume: Type.Number({ minimum: 0, maximum: 1 }),
    playback: Type.Union([Type.Literal('once'), Type.Literal('loop')]),
    stop: note('When to stop a loop or rearm a one-shot.'),
    fallback: note('What to do without the clip. Retain subtitles for dialogue.')
  }, { additionalProperties: false }), { minItems: 1 })
], { description: 'Plan playback for each new game, including library sounds. Use silent for intentional silence.' })

export interface PlannedSound {
  name: string
  kind: string
  voice?: { speaker: string; profile: CastVoice }
}

export function plannedSounds(order: unknown): PlannedSound[] {
  if (!Array.isArray(order)) return []
  return order.flatMap(item => {
    if (!object(item) || typeof item.name !== 'string' || typeof item.kind !== 'string') return []
    const { name, kind, voice } = item
    if (kind === 'voice' && object(voice) && typeof voice.speaker === 'string' && isCastVoice(voice.profile)) {
      return [{ name, kind, voice: { speaker: voice.speaker.trim(), profile: voice.profile } }]
    }
    return [{ name, kind }]
  })
}

export function recordedVoices(message: Record<string, unknown>): PlannedSound[] {
  if (message.role !== 'toolResult' || message.isError || !object(message.details)) return []
  const { audio, clips, resolvedPlan } = message.details
  if (message.toolName === 'make_sounds') return plannedSounds(clips)
  // A design revision carries old playback paths, but must not undo a later recast.
  if (message.toolName !== 'plan_game' || !object(audio) || (object(resolvedPlan) && resolvedPlan.revise)) return []
  return plannedSounds(audio.clips)
}

export function checkSoundCues(plan: Record<string, unknown>, ordered: PlannedSound[], building: boolean) {
  const cues = plan.soundCues
  if (cues === 'silent' && plan.sounds) throw Error('Omit sounds when soundCues is silent.')
  if (!Array.isArray(cues)) return
  const files = object(plan.modules) && Array.isArray(plan.modules.files) ? plan.modules.files : undefined
  const clips = new Map(ordered.map(({ name, kind }) => [name, kind]))
  const unused = new Set(clips.keys())
  const assigned = new Set<string>()
  for (const cue of cues) {
    if (!object(cue) || typeof cue.clip !== 'string') throw Error('Each sound cue needs a clip.')
    const { clip, source, owner, playback } = cue
    if (files && !files.some(file => object(file) && file.path === owner)) {
      throw Error(`Use a modules.files path as the soundCues owner for ${clip}.`)
    }
    const key = JSON.stringify([source, clip, cue.emitter, cue.trigger])
    if (assigned.has(key)) throw Error(`Give ${clip} one owner per emitter and trigger.`)
    assigned.add(key)
    if (source === 'generated') {
      if ((building || plan.sounds || clips.size) && !clips.has(clip)) {
        throw Error(`Order ${clip} by name in sounds or reference an existing file or library clip in soundCues.`)
      }
      unused.delete(clip)
    }
    if (source === 'existing' && (assetKind(clip) !== 'sounds' || /[:\\]/.test(clip) || clip.split('/').some(part => !part || part.startsWith('.')))) {
      throw Error('Use an existing audio file from list_files for ' + clip + '.')
    }
    if (source === 'library' && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clip)) throw Error('Use the exact library name for ' + clip + '.')
    if (playback === 'loop' && ((source === 'generated' && clips.get(clip) === 'voice') || (source === 'library' && clip.startsWith('voice-')))) {
      throw Error('Set voice playback to once for ' + clip + '.')
    }
  }
  if (plan.sounds && unused.size) throw Error(`Assign a soundCues trigger for ${[...unused].join(', ')} or omit that recording.`)
}
