import { object } from '../../../contract/src/assistant.ts'
import type { Speech } from './sound-cast.ts'
import type { CastVoice } from './sound-voices.ts'
import type { VoiceDesign } from './sounds.ts'
import type { BrowserCall } from './types.ts'

export type CastLine = Omit<Speech, 'profile'> & { profile: CastVoice }

export async function prepareVoices(lines: CastLine[], call: BrowserCall, signal: AbortSignal,
  save?: (key: string, design: VoiceDesign) => Promise<void>) {
  const proposals = lines.flatMap(({ speaker, custom, profile }) => custom ? [{
    profile, speaker, description: custom.description, scriptHint: custom.scriptHint,
    reason: `Closest stock voice is ${custom.closest}. ${custom.reason}`
  }] : [])
  const failed = new Map<CastVoice, string>()
  if (!proposals.length) return failed
  const unavailable = (reason: string) => {
    for (const proposal of proposals) failed.set(proposal.profile, reason)
    return failed
  }
  if (!save) return unavailable('Custom voice storage is unavailable.')
  const voices = proposals.map(({ speaker, description, scriptHint, reason }) => ({ speaker, description, scriptHint, reason }))
  try {
    const answer: unknown = JSON.parse(await call('scene_request', {
      request: { type: 'confirmVoices', voices }, label: 'Review new voices'
    }, signal))
    if (!object(answer) || answer.approved !== true) return unavailable('The voice save was not approved.')
  } catch {
    signal.throwIfAborted()
    return unavailable('No approval received for saving voices.')
  }
  signal.throwIfAborted()
  await Promise.all(proposals.map(async ({ profile, description, scriptHint }) => {
    try {
      await save(profile.slice('custom:'.length), { description, scriptHint })
    } catch (error) {
      failed.set(profile, error instanceof Error && error.message === "Sound's content policy prevented saving this voice."
        ? error.message : 'A new voice could not be confirmed. Do not submit it again.')
    }
  }))
  signal.throwIfAborted()
  return failed
}
