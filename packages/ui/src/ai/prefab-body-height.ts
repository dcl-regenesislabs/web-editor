import { inspectModel } from '../model-info'
import { ASSET_PATH_TOKEN, isRecord, prefabLayout, substituteAssetPath, type PrefabComposite } from '../prefabs/format'
import { meshKind } from '../features/editor/scene-check-space'

export async function prefabBodyHeightWarning(
  folder: string, composite: PrefabComposite, read: (path: string) => Promise<Uint8Array>
): Promise<string | undefined> {
  const entries = (name: string) => Object.entries(composite.components.find(c => c.name === name)?.data ?? {})
  const models = entries('core::GltfContainer'), colliders = entries('core::MeshCollider')
  if (models.length !== 1 || colliders.length !== 1 || entries('core::MeshRenderer').length || entries('core::TriggerArea').length) return
  const [modelId, model] = models[0], [boxId, box] = colliders[0]
  if (modelId === boxId || meshKind(box.json) !== 'box' || !isRecord(model.json) || typeof model.json.src !== 'string') return
  if (isRecord(box.json) && box.json.collisionMask === 0) return
  if (!model.json.src.startsWith(ASSET_PATH_TOKEN + '/')) return
  const path = { src: model.json.src }
  substituteAssetPath(path, folder)
  if (!path.src.startsWith(folder + '/') || !path.src.toLowerCase().endsWith('.glb')) return

  const layout = prefabLayout(composite)
  if (layout.roots.length !== 1) return
  const heights = new Map<string, number>()
  const hidden = new Set(entries('core::VisibilityComponent').filter(([, v]) => isRecord(v.json) && v.json.visible === false).map(([id]) => id))
  for (const { localId, parent, transform } of layout.entities) {
    const rot = transform?.rotation
    // A tilted part needs bounds along multiple axes, and the GLB supplies only a local bounding box.
    if (hidden.has(localId) || (rot && (rot.x !== 0 || rot.z !== 0))) continue
    const inherited = parent === null ? 1 : heights.get(parent)
    if (inherited !== undefined) heights.set(localId, inherited * Math.abs(transform?.scale?.y ?? 1))
  }
  const bodyScale = heights.get(modelId), hitHeight = heights.get(boxId)
  if (!bodyScale || !hitHeight) return
  const info = inspectModel(await read(path.src))
  if (info.bounds === null || info.warnings.some(w => w.includes('Morph target'))) return
  const bodyHeight = bodyScale * info.bounds.size.y
  const ratio = Math.max(bodyHeight / hitHeight, hitHeight / bodyHeight)
  if (!Number.isFinite(ratio) || ratio < 10) return
  const metres = (n: number) => Number(n.toPrecision(3))
  return `The saved body is ${metres(bodyHeight)} m tall in its rest pose and its box collider is ${metres(hitHeight)} m tall (${Math.round(ratio)}× apart). If they should fit, adjust the model child's scale or the collider and refresh this prefab.`
}
