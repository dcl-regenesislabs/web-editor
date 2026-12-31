import { isReservedEntity, object, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { repeatedModelBudget } from '../../../contract/src/model-budget'
import { isRuntimeEntity, isUiEntity, provenanceBaseline, state } from '@scene/state'
import { asAssistant } from '../core/autosave'
import { inspectModel } from '../model-info'
import { needEditMode } from './edit-mode'
import { generatedModelPath } from './generated-model-path'
import { changedModels } from './model-design'

function* placedModels() {
  const baseline = provenanceBaseline()
  for (const [id, { GltfContainer: gltf }] of Object.entries(state.snapshot)) {
    if (!object(gltf) || typeof gltf.src !== 'string' || isReservedEntity(id) ||
        isUiEntity(state.snapshot, id) || isRuntimeEntity(id, baseline)) continue
    yield { id, src: gltf.src, gltf }
  }
}

export function earlierCopies(into: string | undefined, slug: string, rel?: string, collisions?: unknown) {
  const previous = into === undefined ? undefined : state.snapshot[into]?.GltfContainer
  if (!object(previous) || typeof previous.src !== 'string' || generatedModelPath(previous.src)?.slug !== slug) return []
  const masks = (gltf: Record<string, unknown>) => `${gltf.visibleMeshesCollisionMask}/${gltf.invisibleMeshesCollisionMask}`
  const copies = []
  for (const { id, src, gltf } of placedModels()) {
    if (id === into || src !== previous.src) continue
    const sameCollisions = masks(gltf) === masks(previous)
    if (src !== rel || (sameCollisions && collisions !== undefined)) copies.push({ id, sameCollisions })
  }
  return copies
}

export function placementBudget(request: Record<string, unknown>, held: ReadonlySet<string>, target: string | undefined, slug: string) {
  if (request.detail === 'high' || (typeof request.triangles === 'number' && Number.isSafeInteger(request.triangles) && request.triangles >= 50)) return
  const placements = new Set(held)
  for (const copy of earlierCopies(target, slug)) placements.add(copy.id)
  return repeatedModelBudget(placements.size + (target === undefined ? 1 : 0))
}

export async function refreshDesignModels(files: ReadonlyMap<string, Uint8Array>, signal: AbortSignal, designEdited: boolean,
  build: (request: Record<string, unknown>) => Promise<Record<string, unknown>>) {
  if (!files.has(SCENE_DESIGN_PATH)) return []
  await needEditMode(signal)
  const targets = new Map<string, string>()
  for (const { id, src } of placedModels()) {
    if (!targets.has(src)) targets.set(src, id)
  }
  const changes = await changedModels(files, targets, designEdited)
  const rebuilt: string[] = []
  for (const { model, bytes, sourceHash, ...request } of changes) {
    signal.throwIfAborted()
    const info = inspectModel(bytes, 'generated')
    const moving = info.clipDetails?.filter(clip => clip.changing).map(clip => clip.name)
    const reviewOf = { model, sourceHash, clips: info.animations, moving }
    const result = await asAssistant(() => build({ ...request, reviewOf, autoplay: false }))
    if (Array.isArray(result.also) && result.also.some(copy => object(copy) && copy.refused))
      throw Error('Some copies of ' + model + ' changed while rebuilding. Inspect them and build again.')
    rebuilt.push(request.script)
  }
  return rebuilt
}
