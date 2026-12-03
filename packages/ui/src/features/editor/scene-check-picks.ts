// Two things to pick up side by side. Picking takes the nearest Pickup Item in reach, measured across the floor,
// so a player walking up to one is handed the other when they stand too close together. Counted in recorded play:
// 2 of 3 picks went wrong below 1.6 m, none of 30 between 1.6 and 2 m. Two whose reaches never meet cannot be confused.
import { carryTargets } from './scene-check-carry'
import { sceneSpace } from './scene-check-space'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const PICKS_CHECK_ID = 'pick-sources-too-close'

const MIN_GAP = 1.6
// interactPick ignores what is this far above or below the player
const SAME_FLOOR = 2.5

export const pickSourcesTooClose: SceneCheck = ({ snapshot }) => {
  const space = sceneSpace(snapshot)
  const sources = carryTargets(snapshot)
    .filter((target) => target.role === 'source')
    .map((target) => ({ ...target, at: space.position(target.id) }))
  const out: SceneFinding[] = []
  for (let i = 0; i < sources.length; i++) {
    for (let j = i + 1; j < sources.length; j++) {
      const [a, b] = [sources[i], sources[j]]
      if (a.kind.toLowerCase() === b.kind.toLowerCase() || Math.abs(a.at.y - b.at.y) > SAME_FLOOR) continue
      const gap = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)
      if (gap >= MIN_GAP || gap >= a.range + b.range) continue
      out.push({
        id: PICKS_CHECK_ID,
        level: 'warning',
        title: `"${a.name}" and "${b.name}" are ${gap.toFixed(2)} m apart`,
        detail: `Pickup Items "${a.name}" (${a.kind}) and "${b.name}" (${b.kind}) stand ${gap.toFixed(2)} m apart across the floor. ` +
          `A pick takes the nearest item in reach, so a player reaching for one is often handed the other. Move them at least ${MIN_GAP} m apart.`,
        entityId: a.id
      })
    }
  }
  return out
}
