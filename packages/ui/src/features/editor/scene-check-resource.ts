// A Resource Node left as the gold-ore example. The prefab ships a gold rock, a gold lump for the hand, a pickaxe
// and mining sounds; a node that gives Wood or Berries and still shows that rock, or puts a gold lump in the hand,
// reads as a mistake to every player.
import { entityName, nameKey } from '@scene/custom-components'
import { isRecord } from '../../prefabs/format'
import { baseName } from '../../script/project-files'
import { carryTargets } from './scene-check-carry'
import { nodeFile } from './scene-check-held'
import { sceneScriptRows, type ScriptRow } from './scene-check-model'
import { builtEntities } from './scene-check-space'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const RESOURCE_EXAMPLE_ID = 'resource-node-still-example'

const NODE_SCRIPT = 'resource-node.ts'
const DEFAULT_KIND = 'Gold Ore'
const EXAMPLE_ROCK = 'models/rock.glb'
const EXAMPLE_LUMP = 'models/ore.glb'
// what the example rock fits: gold, any ore, in the languages scenes are built in
const FITS_EXAMPLE = /gold|\bore\b|\boro\b|\bouro\b|nugget|pepita/i

function param(row: ScriptRow, name: string): unknown {
  return row.params.find((p) => p.name === name)?.value
}

export const resourceNodeStillExample: SceneCheck = (ctx) => {
  const { snapshot } = ctx
  const built = new Set(builtEntities(snapshot))
  const building = new Set((ctx.modelBuilds?.building ?? []).map(nameKey))
  const looks = new Set(carryTargets(snapshot).filter((t) => t.role === 'look').map((t) => t.kind.toLowerCase()))
  const out: SceneFinding[] = []
  for (const row of sceneScriptRows(snapshot)) {
    const id = row.entityId
    if (id === undefined || !built.has(id) || baseName(row.path) !== NODE_SCRIPT) continue
    const kindParam = param(row, 'kind')
    const kind = typeof kindParam === 'string' && kindParam.trim() !== '' ? kindParam.trim() : DEFAULT_KIND
    if (FITS_EXAMPLE.test(kind)) continue
    const name = entityName(snapshot, id) ?? id
    if (building.has(id) || building.has(nameKey(name))) continue
    const model = snapshot[id]?.GltfContainer
    const src = isRecord(model) && typeof model.src === 'string' ? model.src : ''
    const held = param(row, 'heldModel')
    const still: string[] = []
    if (src === nodeFile(row.path, EXAMPLE_ROCK)) still.push('the gold-ore rock as its model')
    if (typeof held === 'string' && held.trim() === EXAMPLE_LUMP && !looks.has(kind.toLowerCase())) still.push('a gold lump as what lands in the hand (heldModel)')
    if (still.length === 0) continue
    out.push({
      id: RESOURCE_EXAMPLE_ID,
      level: 'warning',
      title: `Resource Node "${name}" still looks like the gold-ore example`,
      detail: `Resource Node "${name}" gives "${kind}" but keeps ${still.join(' and ')}. These are the prefab's example for gold ore. ` +
        `Find or build a model that is a "${kind}" source and one for "${kind}" in a hand, and set the tool, sounds, emotes and chipColor to fit it (${nodeFile(row.path, 'ai.md')}).`,
      entityId: id
    })
  }
  return out
}
