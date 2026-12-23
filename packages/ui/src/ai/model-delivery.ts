import { ensureContentMapped } from '../assets'
import { dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import { checkReviewedClips } from '../clip-motion'
import { inspectModel } from '../model-info'
import { sha256Hex } from '../prefabs/hashes'
import { unpack } from '../three/glb-parts'
import { modelByteLimit, modelLimits, type ModelDetail } from '../three/protocol'
import { texturePlan } from '../three/texture-delivery'
import type { LibraryName, MaterialMap } from '../three/materials'
import { optimizeCodeModel } from './code-model'
import { modelStats } from './optimize-model'
import { materialBytes } from './library-bytes'

export async function prepareModelExport(bytes: Uint8Array<ArrayBuffer>, detail: ModelDetail | undefined, signal: AbortSignal) {
  const info = inspectModel(bytes, 'generated')
  const limits = modelLimits(detail)
  const resize = info.largestImage > limits.largestTexture
  const reduce = !detail && info.triangles > limits.triangles
  const original = { bytes, info, sourceTextures: [], reducedFrom: undefined }
  if (!resize && !reduce) return original
  const stats = modelStats(info)
  if (stats.materials > limits.materials || stats.textures > limits.textures || info.triangles > modelLimits('high').triangles ||
      (reduce && info.primitives >= limits.triangles) || (!resize && info.textureProblems.length)) return original
  try {
    const sourceTextures = resize ? texturePlan(unpack(bytes)).map(texture => texture.bytes) : []
    const ratio = reduce ? (limits.triangles - info.primitives) / info.triangles : 1
    const fitted = await optimizeCodeModel(bytes, ratio, signal, detail, !detail)
    const candidate = inspectModel(fitted, 'generated')
    if (fitted.byteLength > modelByteLimit(detail) || candidate.triangles <= 0 || candidate.triangles > limits.triangles ||
        candidate.primitives !== info.primitives || candidate.textureProblems.length ||
        candidate.externalResources.some(uri => !info.externalResources.includes(uri))) return original
    const moving = info.clipDetails.filter(clip => clip.changing).map(clip => clip.name)
    checkReviewedClips({ clips: info.animations, moving }, candidate.clipDetails)
    return { bytes: fitted, info: candidate, sourceTextures, reducedFrom: reduce ? info.triangles : undefined }
  } catch (error) {
    signal.throwIfAborted()
    if (detail) throw error
    return original
  }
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
