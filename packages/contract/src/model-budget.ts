export const MODEL_BUDGET = { triangles: 8000, materials: 6, textures: 4, largestTexture: 1024 }
export const REPEATED_TRIANGLES = 24_000
export function repeatedModelBudget(instances: number) {
  if (instances < 2) return
  return {
    instances,
    target: Math.min(MODEL_BUDGET.triangles, Math.floor(REPEATED_TRIANGLES / instances)),
    limit: Math.floor(72_000 / instances)
  }
}

// Authoring safeguards, separate from the scene's performance recommendations.
export const MODEL_LIMITS = { materials: 16, textures: 16, largestTexture: 1024 }
export const MODEL_LIMIT_ERROR = 'The model exceeds the authoring limits'
export const HIGH_DETAIL_CANVAS_SIZE = 4096
export const HIGH_DETAIL_LIMITS = { materials: 32, textures: 24, largestTexture: MODEL_LIMITS.largestTexture }
export const MODEL_GLB_BYTES = 20 * 1024 * 1024
export const HIGH_DETAIL_GLB_BYTES = 50_000_000
export const modelBuildTimeout = (high: boolean) => high ? 45_000 : 20_000
