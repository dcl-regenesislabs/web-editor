export const MODEL_COLLISION_MODES = ['none', 'model'] as const
export type ModelCollisionMode = (typeof MODEL_COLLISION_MODES)[number]

export const MODEL_TARGET_HAS_ATTACHMENTS = 'This scaled primitive has attached entities.'
