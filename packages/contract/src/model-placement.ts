export const MODEL_COLLISION_MODES = ['none', 'model'] as const
export type ModelCollisionMode = (typeof MODEL_COLLISION_MODES)[number]

export const MODEL_TARGET_HAS_ATTACHMENTS = 'This scaled primitive has attached entities.'

// In the editor's answer to placeModel or buildModel: the target kept its place, size and colliders and no model
// on it collides, so only its look changed. The assistant's game review keeps its behaviour checks on that.
export const MODEL_LOOK_ONLY = 'lookOnly'
