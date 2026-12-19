import { object } from '@dcl-editor/contract'
import { entityName } from '@scene/custom-components'
import { state } from '@scene/state'
import { uiResyncScene } from '../actions/assets'
import { ensureContentMapped } from '../assets'
import { dataLayerPathTick, dataLayerReadFileBytes, dataLayerRealm, dataLayerSaveFileBytes } from '../engine/datalayer'
import { readOptionalProjectFile } from '../engine/read-project-file'
import { announceBuiltModel } from '../features/ai/built-models'
import { log } from '../log'
import { preservesMotion } from '../clip-motion'
import { inspectModel } from '../model-info'
import { sha256Hex } from '../prefabs/hashes'
import { LIBRARY, MATERIAL_MAPS, materialFile } from '../three/materials'
import { optimizeCodeModel } from './code-model'
import { HIGH_DETAIL_GLB_BYTES, modelByteLimit, MODEL_LIMITS } from '../three/protocol'
import { sameBytes } from './file-tools'
import { generatedModelPath } from './generated-model-path'
import { previewCodeModel } from './model-preview'

interface Placement {
  entity(ref: unknown): string
  needEditMode(signal: AbortSignal): Promise<void>
  setComponent(id: string, name: string, value: unknown, expected: null, patch: boolean, beforeWrite?: () => void): Promise<void>
}

export const modelStats = (info: ReturnType<typeof inspectModel>) => ({
  triangles: info.triangles, materials: info.materials.length, textures: info.textures - info.sharedImages.length, largestTexture: info.largestImage
})

export async function optimizePlacedModel(request: Record<string, unknown>, signal: AbortSignal, { entity, needEditMode, setComponent }: Placement) {
  const { source, triangles } = request
  const master = typeof source === 'string' ? generatedModelPath(source) : null
  if (!master || master.optimized) throw new Error('optimizeModel needs the original generated master GLB path returned by buildModel.')
  if (typeof triangles !== 'number' || !Number.isSafeInteger(triangles) || triangles < 1) throw new Error('triangles must be a positive integer.')
  const sourcePath = master.source
  const id = entity(request.into)
  const realm = dataLayerRealm()
  const tick = dataLayerPathTick(sourcePath)
  function assertCurrent(): void {
    signal.throwIfAborted()
    if (realm !== dataLayerRealm() || !state.frozen) throw new Error('The project or edit mode changed during optimization.')
    const gltf = state.snapshot[id]?.GltfContainer
    if (!object(gltf) || gltf.src !== sourcePath || dataLayerPathTick(sourcePath) !== tick) {
      throw new Error('The target or source model changed. Inspect the entity before retrying.')
    }
  }
  assertCurrent()
  const bytes = await dataLayerReadFileBytes(sourcePath)
  if (bytes.length > HIGH_DETAIL_GLB_BYTES || bytes.length < 20 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) !== 0x46546c67) {
    throw new Error(`The source must be a generated GLB of up to ${HIGH_DETAIL_GLB_BYTES / 1_000_000} MB.`)
  }
  if (!(await sha256Hex(bytes)).startsWith(master.hash)) throw new Error('The saved source contents changed after buildModel.')
  const original = inspectModel(bytes)
  const allowed = new Set(LIBRARY.flatMap((material) => MATERIAL_MAPS.map((map) => materialFile(material, map))))
  if (original.externalResources.some((uri) => !allowed.has(uri) || !original.sharedImages.includes(uri))) {
    throw new Error('The model refers to files outside the shared materials.')
  }
  const sourceStats = modelStats(original)
  const sourceKb = Math.round(bytes.length / 1024)
  const result = { id, sourceModel: sourcePath, sourceStats, sourceKb }
  const unchanged = (reason: string, optimizeMs: number) => ({
    ...result, model: sourcePath, stats: sourceStats, kb: sourceKb, clips: original.animations, clipDetails: original.clipDetails, unchanged: true, reason, optimizeMs, previewMs: 0
  })
  assertCurrent()
  const resize = sourceStats.largestTexture > MODEL_LIMITS.largestTexture
  const reduce = sourceStats.triangles > triangles
  if (!resize && !reduce) return unchanged('The source already meets the triangle target.', 0)
  const start = performance.now()
  const high = resize || bytes.byteLength > modelByteLimit() || sourceStats.triangles > MODEL_LIMITS.triangles
  const reduced = await optimizeCodeModel(bytes, reduce ? triangles / sourceStats.triangles : 1, signal, high ? 'high' : undefined)
  const optimizeMs = Math.round(performance.now() - start)
  assertCurrent()
  const info = inspectModel(reduced, 'generated')
  if (info.textureProblems.length) throw Error(`Invalid optimized textures: ${info.textureProblems.join(', ')}.`)
  const moving = original.clipDetails.filter(clip => clip.changing).map(clip => clip.name)
  const retained = new Set(info.animations)
  if (!preservesMotion(moving, info.clipDetails) || original.animations.some(name => !retained.has(name))) {
    return unchanged('Kept the source to preserve its animations.', optimizeMs)
  }
  const stats = modelStats(info)
  if (!resize && stats.triangles >= sourceStats.triangles) return unchanged('The optimizer could not remove triangles within its fidelity limits.', optimizeMs)
  if (stats.triangles === 0 || stats.triangles > sourceStats.triangles || info.externalResources.some((uri) => !original.externalResources.includes(uri))) throw new Error('Invalid optimized model.')
  const model = sourcePath.replace(/\.glb$/, `-optimized-${await sha256Hex(reduced)}.glb`)
  const warnings: string[] = []
  if (stats.triangles > triangles) warnings.push(`Retained ${stats.triangles} triangles to preserve detail (target ${triangles}).`)
  let preview
  assertCurrent()
  const previewStarted = performance.now()
  try {
    preview = await previewCodeModel(reduced, info.sharedImages, signal)
  } catch (error) {
    assertCurrent()
    log.warn('optimized model preview failed', error)
    warnings.push('The studio preview failed.')
  }
  const previewMs = Math.round(performance.now() - previewStarted)
  assertCurrent()
  const existing = await readOptionalProjectFile(model)
  assertCurrent()
  if (!existing) await dataLayerSaveFileBytes(model, reduced, assertCurrent)
  else if (!sameBytes(existing, reduced)) throw new Error('The saved optimized file has different contents.')
  assertCurrent()
  const saved = dataLayerPathTick(model)
  if (!await ensureContentMapped(model)) warnings.push('The saved file will appear after the next scene build.')
  await needEditMode(signal)
  assertCurrent()
  await setComponent(id, 'GltfContainer', { src: model }, null, true, () => {
    assertCurrent()
    if (dataLayerPathTick(model) !== saved) throw new Error('The optimized file changed before placement.')
  })
  // the model's also targets show the master too: they take the lighter file with it
  const moved: string[] = []
  for (const copy of Array.isArray(request.also) ? request.also : []) {
    const gltf = typeof copy === 'string' && copy !== id ? state.snapshot[copy]?.GltfContainer : undefined
    if (typeof copy !== 'string' || !object(gltf) || gltf.src !== sourcePath) continue
    await setComponent(copy, 'GltfContainer', { src: model }, null, true)
    moved.push(copy)
  }
  if (dataLayerRealm() === realm) {
    void uiResyncScene()
    announceBuiltModel({ name: `${entityName(state.snapshot, id) ?? master.slug} (optimized)`, path: model, triangles: stats.triangles })
  }
  return { ...result, ...(moved.length > 0 ? { also: moved } : {}), model, stats, kb: Math.round(reduced.length / 1024), clips: info.animations, clipDetails: info.clipDetails, optimizeMs, previewMs, preview, ...(warnings.length ? { warnings } : {}) }
}
