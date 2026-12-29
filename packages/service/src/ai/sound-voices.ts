// Read-only VoiceCaster profiles. A game can name a role, never a private voice ID.
export const VOICE_IDS = {
  announcer: 'voice_vc_e73ffe29789c_1991c593580b4498bd48c787eb8fb68c',
  guide: 'voice_vc_e73ffe29789c_a0bef9d1e30c43f694f45af398591da5',
  shadow: 'voice_vc_e73ffe29789c_d1216ee0a762422cbe6b2b1986d463cb',
  android: 'voice_vc_e73ffe29789c_482231ac34ed4f7c90fc8294c80c6ef3',
  elder: 'voice_vc_e73ffe29789c_cf9eec4e23c3463b9564b1883260dc0b',
  captain: 'voice_vc_e73ffe29789c_6b6210d1f3e849fe88f10077ea11df6b',
  spark: 'voice_vc_e73ffe29789c_5754fcb667d24ef883ee41e10a227d30',
  mentor: 'voice_vc_e73ffe29789c_0bfc58975c1045b89ed6b5ac0b1298fb',
  queen: 'voice_vc_e73ffe29789c_0f0adacf63f2472cac3215a7b74b9dd3',
  goblin: 'voice_vc_e73ffe29789c_c9dbf755d4d545659ddb8c61c8e22b41'
} as const

export type VoicePreset = keyof typeof VOICE_IDS
export type VoiceProfile = VoicePreset | `vc-${string}`
export type CastVoice = VoiceProfile | `custom:${string}`

export function isCastVoice(value: unknown): value is CastVoice {
  return isVoiceProfile(value) || (typeof value === 'string' && /^custom:[a-f0-9]{32}$/.test(value))
}

export const VOICE_TRAITS: Record<VoicePreset, string> = {
  announcer: 'rounds and sports commentary, clear American tenor',
  guide: 'stories and quiet clues, older woman, resonant',
  shadow: 'villains and haunted warnings, low British growl',
  android: 'machines and AI terminals, smooth even male robot',
  elder: 'veterans and weary witnesses, gravelly northern English bass',
  captain: 'orders and emergency alerts, firm clear woman',
  spark: 'upbeat companions and comic relief, bright playful young woman',
  mentor: 'teaching and reassurance, warm male New Zealand lilt',
  queen: 'rulers and grand speeches, theatrical imperious older woman',
  goblin: 'mischievous creatures, twitchy growl'
}

export function isVoicePreset(value: unknown): value is VoicePreset {
  return typeof value === 'string' && Object.hasOwn(VOICE_IDS, value)
}

export function isVoiceProfile(value: unknown): value is VoiceProfile {
  return isVoicePreset(value) || (typeof value === 'string' && /^vc-[a-f0-9]{12}$/.test(value))
}

export function isVoiceTranscript(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 500 && value.trim().length > 0 && !/[\[\]]/.test(value)
}
