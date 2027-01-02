// Authoring safeguards, separate from the scene's performance recommendations.
export const MODEL_LIMITS = { largestTexture: 1024 }
export const MODEL_LIMIT_ERROR = 'The model exceeds the authoring limits'
export const HIGH_DETAIL_CANVAS_SIZE = 4096
export const MODEL_GLB_BYTES = 50_000_000
export const modelBuildTimeout = (high: boolean) => high ? 45_000 : 20_000
