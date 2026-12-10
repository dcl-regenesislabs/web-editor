import { inertSubtree } from '@scene/inert'
import { INERT_COMPONENT, SCRIPT_COMPONENT } from '../../prefabs/format'
import { modesFromCalls, scanSpawnCalls, scriptLayouts } from '../../prefabs/guarantees'
import { effectiveSpawnable } from '../../prefabs/spawnable'
import { baseName } from '../../script/project-files'
import { childrenIndex, folderScriptRows, instancesOf, rowsFrom, sceneScriptRows, subtreeOf } from './scene-check-model'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const UNCAPTURED_SCRIPT_ID = 'uncaptured-spawn-script'

export const uncapturedSpawnScripts: SceneCheck = ctx => {
  const { snapshot, scripts } = ctx
  const instances = instancesOf(ctx)
  const sources = instances.filter(({ entityId }) => snapshot[entityId][INERT_COMPONENT] !== undefined)
  if (sources.length === 0) return []

  const roots = new Set(instances.map(instance => instance.entityId))
  const children = childrenIndex(snapshot)
  const candidates = sources.flatMap(({ entityId, prefab }) => {
    // Capture relocates scripts into the prefab. A matching filename may already be its bundled copy.
    const captured = new Set(folderScriptRows(prefab).map(row => baseName(row.path)))
    const missing = new Set<string>()
    for (const child of subtreeOf(children, entityId, roots)) {
      for (const row of rowsFrom(snapshot[child][SCRIPT_COMPONENT])) {
        if (!captured.has(baseName(row.path))) missing.add(row.path)
      }
    }
    return missing.size ? [{ entityId, prefab, missing }] : []
  })
  if (candidates.length === 0) return []

  const inert = inertSubtree(snapshot)
  const live = Object.fromEntries(Object.entries(snapshot).filter(([id, components]) => !inert.has(id) && components[SCRIPT_COMPONENT]))
  const layouts = scriptLayouts(live)
  const paths = new Set(sceneScriptRows(live).map(row => row.path))
  const calls = scanSpawnCalls(Object.fromEntries(Object.entries(scripts).filter(([path]) => paths.has(path))))
    .filter(call => call.ref.kind !== 'unknown')

  const findings: SceneFinding[] = []
  for (const { entityId, prefab, missing } of candidates) {
    if (effectiveSpawnable(prefab.data).instancing !== 'perPlayer' && modesFromCalls(prefab.data, calls, layouts).length === 0) continue
    findings.push({
      id: UNCAPTURED_SCRIPT_ID, level: 'blocker', entityId, folder: prefab.folder,
      title: `Spawned copies of ${prefab.data.name} are missing a script`,
      detail: `The source has ${[...missing].join(', ')} attached. Spawned copies load their scripts from the saved prefab, which lacks this behavior. Use Save over prefab on the source, or call createPrefab with {"from":"${entityId}","refresh":true}. Detach the script if it should only be an editing aid.`,
      fix: { label: 'Select entity', action: 'select-entity' }
    })
  }
  return findings
}
