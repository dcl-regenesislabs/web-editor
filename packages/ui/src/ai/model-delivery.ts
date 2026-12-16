import { ensureContentMapped } from '../assets'
import { dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import type { LibraryName, MaterialMap } from '../three/materials'
import { materialBytes } from './library-bytes'

interface ModelFiles {
  rel: string
  bytes: Uint8Array
  scriptPath: string
  source?: Uint8Array
  images: readonly string[]
  allowed: ReadonlyMap<string, { name: LibraryName; map: MaterialMap }>
}

export async function saveModelFiles({ rel, bytes, scriptPath, source, images, allowed }: ModelFiles) {
  const started = performance.now()
  if (source) await dataLayerSaveFileBytes(scriptPath, source)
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
