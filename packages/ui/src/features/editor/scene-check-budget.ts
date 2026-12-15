import type { BudgetKey } from '../../scene-budget'
import type { SceneCheck, SceneCheckBudget } from './scene-checks'

export const BUDGET_CHECK_ID = 'scene-over-budget'

const REMEDY: Record<BudgetKey, string> = {
  triangles: 'Use Scene insights to find costly repeated models. Reduce geometry in details players cannot see from the gameplay camera.',
  entities: 'Merge static decoration into fewer entities or remove unused entities.',
  bodies: 'Merge static parts that share a material into fewer meshes.',
  materials: 'Reuse existing model files for repeated props or reduce material slots within each model. Matching colors in separate files still count separately.',
  textures: 'Share textures across props and omit relief maps on details seen only from afar.',
  files: 'Remove unused project files in Assets or choose a larger LAND layout you own for a Genesis City deployment.'
}

// The parcel budget as a finding, so the card, the insights dock and the assistant's check all report
// it the same way. A warning, not a blocker: an over-budget scene still plays.
export const sceneBudgetCheck: SceneCheck = ({ budget }) => {
  if (budget === undefined) return []
  const { parcels, used, limits } = budget
  return budget.over.map((key) => ({
    id: BUDGET_CHECK_ID,
    level: 'warning',
    title: key === 'files'
      ? `Genesis City file limit exceeded (${used.files} of ${limits.files})`
      : `${used[key]} ${key} (${limits[key]} recommended)`,
    detail: key === 'files'
      ? `Genesis City refuses the deployment above its ${parcels}-parcel file limit. A World accepts up to 10,000 files. ${REMEDY.files}`
      : `Check performance on target devices before acting on the ${parcels}-parcel recommendation. ${REMEDY[key]}`
  }))
}

// Report material growth above the recommendation.
export function materialsGrowthWarning(before: SceneCheckBudget, after: SceneCheckBudget): string | null {
  if (!after.over.includes('materials') || after.used.materials <= before.used.materials) return null
  return `The scene now has ${after.used.materials} of its ${after.limits.materials} materials. ${REMEDY.materials}`
}
