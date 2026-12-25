import { Type, type Static } from 'typebox'
import { isVoiceProfile, VOICE_IDS, type VoiceProfile, type CastVoice } from './sound-voices.ts'

const profiles = Object.keys(VOICE_IDS) as VoiceProfile[]
const profilePattern = `^(?:${profiles.join('|')}|vc-[a-f0-9]{12})$`
const customVoice = Type.Object({
  closest: Type.String({ pattern: profilePattern, description: 'Closest match from find_voices for this speaker.' }),
  reason: Type.String({ minLength: 10, maxLength: 450, pattern: '\\S', description: 'Why the closest stock voice and delivery directions cannot cover this role.' }),
  description: Type.String({ minLength: 15, maxLength: 1000, pattern: '\\S', description: 'Original fictional voice, language, accent, timbre and performance. No imitation.' }),
  scriptHint: Type.String({ minLength: 10, maxLength: 500, pattern: '\\S', description: 'A different complete sentence in the target language, 8–12 seconds. Only spoken words.' })
}, { additionalProperties: false, description: 'Only if no stock voice fits or the creator requires a new identity. Supply once per new speaker, instead of profile. Requires approval.' })

export const speech = Type.Object({
  speaker: Type.String({ pattern: '\\S', maxLength: 60, description: 'Stable character name for the subtitle.' }),
  profile: Type.Optional(Type.String({
    pattern: profilePattern, description: 'Use a profile returned by find_voices. Omit to reuse this speaker or pick an unused match.'
  })),
  custom: Type.Optional(customVoice),
  recast: Type.Optional(Type.Boolean({ description: 'Only when the creator asks to change this character’s voice. Applies to new recordings.' })),
  transcript: Type.String({ minLength: 1, maxLength: 500, description: 'Exact words to speak and display. Put delivery directions in description.' })
}, { additionalProperties: false, description: 'Required only for requested speech. One speaker and one short line per recording.' })

export type Speech = Static<typeof speech>
export const speakerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export function castVoices(lines: Speech[], previous: ReadonlyMap<string, CastVoice>,
  pool: readonly VoiceProfile[] = profiles, matches?: ReadonlyMap<string, readonly VoiceProfile[]>) {
  const requests = new Map<string, Omit<Speech, 'transcript'>>()
  let fresh = 0
  for (const { speaker, profile, recast, custom } of lines) {
    const key = speakerKey(speaker)
    const prior = requests.get(key)
    if (custom && prior?.custom) throw Error(`Give the custom design for ${speaker} once, then use only the speaker name.`)
    if ((custom || prior?.custom) && (profile || prior?.profile)) throw Error('Choose a stock profile or propose a custom voice, never both.')
    if (custom && ++fresh > 10) throw Error('Propose at most ten new voices together.')
    if (custom && (!isVoiceProfile(custom.closest) || !pool.includes(custom.closest) ||
      (matches && !matches.get(key)?.includes(custom.closest)))) {
      throw Error(`Search find_voices for ${speaker} first. Use the closest returned profile before proposing a new voice.`)
    }
    if (custom && (/[[\]]/.test(custom.scriptHint) || lines.some(line => speakerKey(line.transcript) === speakerKey(custom.scriptHint)))) {
      throw Error('Use a separate spoken sample sentence without directions for scriptHint.')
    }
    if (prior?.profile && profile && prior.profile !== profile) {
      throw Error(`Keep the ${prior.profile} profile for ${speaker} throughout this order.`)
    }
    requests.set(key, { speaker, profile: profile ?? prior?.profile, recast: recast || prior?.recast, custom: custom ?? prior?.custom })
  }

  const cast = new Map(previous)
  const taken = new Set<CastVoice>()
  for (const [key, { recast, speaker, custom }] of requests) {
    const current = cast.get(key)
    if (recast) {
      if (!current) throw Error(`${speaker} has no previous voice. Omit recast.`)
      // A declined or failed custom recast leaves the previous voice in use.
      if (custom) taken.add(current)
      cast.delete(key)
      continue
    }
    if (isVoiceProfile(current) && !pool.includes(current)) {
      throw Error(`The voice for ${speaker} is unavailable. Keep subtitles unless the creator requests a recast.`)
    }
  }
  for (const profile of cast.values()) taken.add(profile)
  // Reserve explicit choices before filling uncast roles, regardless of line order.
  for (const [key, { speaker, profile, recast, custom }] of requests) {
    if (!profile && !custom) continue
    const current = cast.get(key)
    if (current && current === profile) continue
    if (current) throw Error(`Keep the ${isVoiceProfile(current) ? current : 'saved'} profile for ${speaker}. Only recast if the creator asks.`)
    if (!profile) {
      cast.set(key, `custom:${crypto.randomUUID().replaceAll('-', '')}`)
      continue
    }
    if (!isVoiceProfile(profile) || !pool.includes(profile)) throw Error(`Choose a profile from find_voices for ${speaker}.`)
    if (recast && previous.get(key) === profile) throw Error(`Choose a different voice for ${speaker}.`)
    if (taken.has(profile)) throw Error(`${profile} already voices another character. Omit profile for ${speaker} or choose an unused one.`)
    taken.add(profile)
    cast.set(key, profile)
  }
  const available = pool.filter(profile => !taken.has(profile))
  const open = [...requests].filter(([key]) => !cast.has(key))
  for (const [i, [key, { speaker }]] of open.entries()) {
    if (!available[i]) throw Error(`No distinct voice left for ${speaker}. Propose a custom voice or keep subtitles.`)
    const pick = matches?.get(key)?.find(profile => profile !== previous.get(key) && available.includes(profile, i))
    if (pick) {
      const j = available.indexOf(pick, i)
      available[j] = available[i]
      available[i] = pick
    }
    if (available[i] !== previous.get(key)) continue
    // A full cast may have to swap voices to avoid giving someone their old one.
    const j = available.findIndex((profile, index) => profile !== available[i] &&
      (!open[index] || previous.get(open[index][0]) !== available[i]))
    if (j < 0) throw Error(`No alternate voice is free for ${speaker}.`)
    const old = available[i]
    available[i] = available[j]
    available[j] = old
  }
  open.forEach(([key], i) => cast.set(key, available[i]))
  return cast
}
