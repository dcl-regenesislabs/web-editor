export const MODEL_COLLISION_MODES = ['none', 'pointer', 'model'] as const
export type ModelCollisionMode = (typeof MODEL_COLLISION_MODES)[number]

export const MODEL_TARGET_HAS_ATTACHMENTS = 'This scaled primitive has attached entities.'

/** One more target of a built model, by name or id, with its own collisions when they differ from the model's. */
export interface ModelCopy { into: string; collisions?: ModelCollisionMode }

export function isModelCollisionMode(value: unknown): value is ModelCollisionMode {
  return MODEL_COLLISION_MODES.some((mode) => mode === value)
}

// the most other targets one built model takes; the most a recorded build copied one model to was 11
export const MAX_MODEL_COPIES = 32

/** A model's `also`: each a target name or id, or {into, collisions}. Null when it is not that list. */
export function modelCopies(also: unknown): ModelCopy[] | null {
  if (also === undefined) return []
  if (!Array.isArray(also) || also.length > MAX_MODEL_COPIES) return null
  const items: unknown[] = also
  const copies: ModelCopy[] = []
  for (const item of items) {
    if (typeof item === 'string' && item.trim() !== '') copies.push({ into: item })
    else if (typeof item === 'object' && item !== null && 'into' in item && typeof item.into === 'string' && item.into.trim() !== '') {
      const collisions = 'collisions' in item ? item.collisions : undefined
      if (collisions === undefined) copies.push({ into: item.into })
      else if (isModelCollisionMode(collisions)) copies.push({ into: item.into, collisions })
      else return null
    }
    else return null
  }
  return copies
}
