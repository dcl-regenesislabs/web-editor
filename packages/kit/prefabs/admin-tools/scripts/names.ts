import { engine, AvatarBase, PlayerIdentityData } from '@dcl/sdk/ecs'

const MAX_NAME_CHARS = 32

/** A name another person chose, as one short line without the text tags a label would run. */
export function cleanName(name: string): string {
  const line = name.slice(0, 500).replace(/[<>]/g, '').replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim()
  return [...line].slice(0, MAX_NAME_CHARS).join('').trim()
}

/** The display name of a player in the scene, or null. */
export function playerName(address: string): string | null {
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address.toLowerCase() === address.toLowerCase()) return cleanName(AvatarBase.getOrNull(entity)?.name ?? '') || null
  }
  return null
}
