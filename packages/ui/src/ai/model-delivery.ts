import { ensureContentMapped } from '../assets'
import { dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import { inspectModel } from '../model-info'
import { sha256Hex } from '../prefabs/hashes'
import { unpack } from '../three/glb-parts'
import { modelByteLimit, modelLimits, MODEL_LIMITS, type ModelDetail } from '../three/protocol'
import { texturePlan } from '../three/texture-delivery'
import type { LibraryName, MaterialMap } from '../three/materials'
import { optimizeCodeModel, overBudget } from './code-model'
import { modelStats } from './optimize-model'
import { materialBytes } from './library-bytes'

export async function prepareModelExport(bytes: Uint8Array<ArrayBuffer>, detail: ModelDetail | undefined, signal: AbortSignal) {
  const info = inspectModel(bytes, 'generated')
  if (!detail && info.triangles > MODEL_LIMITS.triangles && info.triangles <= modelLimits('high').triangles && info.primitives < MODEL_LIMITS.triangles &&
      !info.animations.length && overBudget(modelStats(info), info.textureProblems).length === 1) {
    // The simplifier rounds up per primitive and keeps collision geometry intact.
    const target = MODEL_LIMITS.triangles - info.primitives
    try {
      const reduced = await optimizeCodeModel(bytes, target / info.triangles, signal)
      const candidate = inspectModel(reduced, 'generated')
      if (reduced.byteLength <= modelByteLimit() && candidate.triangles > 0 && candidate.triangles <= MODEL_LIMITS.triangles &&
          candidate.primitives === info.primitives && candidate.externalResources.every(uri => info.externalResources.includes(uri))) {
        return { bytes: reduced, info: candidate, sourceTextures: [], reducedFrom: info.triangles }
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  if (detail !== 'high' || info.largestImage <= MODEL_LIMITS.largestTexture) return { bytes, info, sourceTextures: [] }
  const sourceTextures = texturePlan(unpack(bytes)).map(texture => texture.bytes)
  const resized = await optimizeCodeModel(bytes, 1, signal, detail)
  return { bytes: resized, info: inspectModel(resized, 'generated'), sourceTextures }
}

interface ModelFiles {
  sourceTextures: Uint8Array[]
  rel: string
  bytes: Uint8Array
  scriptPath: string
  source?: Uint8Array
  images: readonly string[]
  allowed: ReadonlyMap<string, { name: LibraryName; map: MaterialMap }>
}

export async function saveModelFiles({ rel, bytes, scriptPath, source, sourceTextures, images, allowed }: ModelFiles) {
  const started = performance.now()
  if (source) await dataLayerSaveFileBytes(scriptPath, source)
  for (const image of sourceTextures) {
    const path = `models/src/${await sha256Hex(image)}.${image[0] === 0x89 ? 'png' : 'jpg'}`
    await dataLayerSaveFileBytes(path, image)
  }
  const dependencies = []
  for (const uri of images) {
    const { name, map } = allowed.get(uri)!
    const file = `models/${uri}`
    dependencies.push(file)
    if (!(await dataLayerReadFileBytes(file).then(() => true, () => false))) await dataLayerSaveFileBytes(file, await materialBytes(name, map))
  }
  await dataLayerSaveFileBytes(rel, bytes)
  const saved = performance.now()
  const mapped = await ensureContentMapped(rel, dependencies)
  const placeStarted = performance.now()
  return { saveMs: Math.round(saved - started), mapMs: Math.round(placeStarted - saved), placeStarted, mapped }
}
