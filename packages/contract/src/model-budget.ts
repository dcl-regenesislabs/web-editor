export const MODEL_BUDGET = { triangles: 8000, materials: 6, textures: 4, largestTexture: 1024 }
// Authoring safeguards, separate from the scene's performance recommendations.
export const MODEL_LIMITS = { triangles: 100_000, materials: 16, textures: 16, largestTexture: 1024 }
export const MODEL_LIMIT_ERROR = 'The model exceeds the authoring limits'
/** The most addons.strew may merge into one dressing model. */
export const STREW_TRIANGLES = 60_000
export const HIGH_DETAIL_CANVAS_SIZE = 4096
export const HIGH_DETAIL_LIMITS = { triangles: 400_000, materials: 32, textures: 24, largestTexture: MODEL_LIMITS.largestTexture }
export const MODEL_GLB_BYTES = 20 * 1024 * 1024
export const HIGH_DETAIL_GLB_BYTES = 50_000_000
export const modelBuildTimeout = (high: boolean) => high ? 45_000 : 20_000
