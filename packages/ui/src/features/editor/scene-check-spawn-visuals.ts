import { INERT_COMPONENT, isRecord, type PrefabComposite, type PrefabSnapshot } from '../../prefabs/format'
import { prefabAssetId } from '../../prefabs/provenance'
import { childrenIndex, instancesOf, subtreeOf } from './scene-check-model'
import type { SceneCheck } from './scene-checks'

export const UNCAPTURED_VISUAL_ID = 'uncaptured-spawn-visual'

function hasModel(value: unknown) {
  return isRecord(value) && typeof value.src === 'string' && value.src.trim().length > 0
}

export function visualSources(snapshot: PrefabSnapshot) {
  const children = childrenIndex(snapshot)
  const roots = new Set(Object.keys(snapshot).filter(id => prefabAssetId(snapshot[id]) !== null))
  return (root: string) => subtreeOf(children, root, roots).some(id => {
    const { GltfContainer, MeshRenderer, VisibilityComponent } = snapshot[id]
    if (isRecord(VisibilityComponent) && VisibilityComponent.visible === false) return false
    return hasModel(GltfContainer) || isRecord(MeshRenderer)
  })
}

export function missingVisual(composite: PrefabComposite, entityId: string) {
  for (const { name, data } of composite.components) {
    if (name === 'core::GltfContainer' && Object.values(data).some(entry => hasModel(entry.json))) return
    if (name === 'core::MeshRenderer' && Object.values(data).some(entry => isRecord(entry.json))) return
  }
  return `The source has a visual but the saved prefab has no model or mesh. Spawned copies can still interact while invisible. Use Save over prefab on the source or call createPrefab with {"from":"${entityId}","refresh":true}.`
}

export const uncapturedSpawnVisuals: SceneCheck = ctx => {
  const sources = instancesOf(ctx).filter(({ entityId }) => ctx.snapshot[entityId][INERT_COMPONENT] !== undefined)
  if (!sources.length) return []
  const hasVisual = visualSources(ctx.snapshot)
  return sources.flatMap(({ entityId, prefab }) => {
    const detail = hasVisual(entityId) && missingVisual(prefab.composite, entityId)
    return detail ? [{
      id: UNCAPTURED_VISUAL_ID, level: 'blocker' as const, entityId, folder: prefab.folder,
      title: `Spawned copies of ${prefab.data.name} are missing their visual`, detail,
      fix: { label: 'Select entity', action: 'select-entity' as const }
    }] : []
  })
}
