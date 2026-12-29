import { createHash } from 'node:crypto'
import { object } from '../../../contract/src/assistant.ts'
import { VOICE_IDS, type VoicePreset, type VoiceProfile } from './sound-voices.ts'

export type VoiceCatalog = ReadonlyMap<VoiceProfile, { id: string; description: string }>

const shortcuts = new Map<string, VoicePreset>(Object.entries(VOICE_IDS).map(([name, id]) => [id, name as VoicePreset]))

export function voiceKey(id: string): VoiceProfile {
  return shortcuts.get(id) ?? `vc-${createHash('sha256').update(id).digest('hex').slice(0, 12)}`
}

export function parseVoiceCatalog(data: unknown): VoiceCatalog {
  const invalid = () => Error('The public VoiceCaster catalog is incomplete or invalid.')
  if (!object(data) || data.source !== 'voicecaster' || data.next_after != null ||
    !Array.isArray(data.voices) || !data.voices.length || data.total !== data.voices.length) throw invalid()
  const catalog = new Map<VoiceProfile, { id: string; description: string }>()
  for (const entry of data.voices) {
    if (!object(entry) || typeof entry.voice_id !== 'string' || !/^voice_vc_[A-Za-z0-9]+_[A-Za-z0-9]+$/.test(entry.voice_id) ||
      typeof entry.description !== 'string' || !entry.description.trim()) throw invalid()
    const key = voiceKey(entry.voice_id)
    if (catalog.has(key)) throw invalid()
    catalog.set(key, { id: entry.voice_id, description: entry.description.replace(/\s+/g, ' ').trim() })
  }
  return catalog
}
