import { publishableFiles } from '@dcl-editor/scene-compiler'
import { generatedModelPath } from '@ui/ai/generated-model-path'
import { repack, unpack, type Model } from '@ui/three/glb-parts'
import { embeddedTextures } from '@ui/three/texture-delivery'
import { contentKey, matchesGeneratedFile, publishedPaths } from './published-paths'

export const MAX_FILES = 10_000

interface Use {
  model: Model
  path: string
  index: number
}

async function repeatedImages(files: ReadonlyMap<string, Uint8Array>, paths: string[]) {
  const images = new Map<string, Use[]>()
  for (const path of paths) {
    const name = generatedModelPath(path)
    if (!name || !files.has('models/src/' + name.slug + '.js')) continue
    const bytes = files.get(path)!
    if (!await matchesGeneratedFile(path, bytes)) continue
    let model: Model, textures: ReturnType<typeof embeddedTextures>
    try {
      model = unpack(bytes)
      textures = embeddedTextures(model)
    } catch {
      continue
    }
    for (const { index, bytes, type } of textures) {
      // Small swatches cost less inline than another file and its references.
      if (bytes.length < 2048) continue
      const file = 'models/materials/' + await contentKey(bytes) + (type === 'image/png' ? '.png' : '.jpg')
      const uses = images.get(file) ?? []
      uses.push({ model, path, index })
      images.set(file, uses)
    }
  }
  for (const [file, uses] of images) {
    if (uses.every(u => u.path === uses[0].path)) images.delete(file)
  }
  return images
}

export async function publishedFiles(files: ReadonlyMap<string, Uint8Array>) {
  const paths = await publishedPaths(files)
  const out = new Map(paths.map(path => [path, files.get(path)!]))
  const images = await repeatedImages(files, paths)
  if (!images.size) return out
  const taken = new Set([...files.keys()].map(path => path.toLowerCase()))
  const ignore = new TextDecoder().decode(files.get('.dclignore'))
  const share = publishableFiles(images.keys(), ignore).filter(path => !taken.has(path))
  if (share.length + out.size > MAX_FILES) return out
  const changed = new Map<string, Model>()
  for (const file of share) {
    const uses = images.get(file)!
    const first = uses[0]
    out.set(file, first.model.parts[first.index].slice())
    for (const { model, index, path } of uses) {
      for (const image of model.json.images ?? []) {
        if (image.bufferView !== index) continue
        delete image.bufferView
        image.uri = file.slice('models/'.length)
      }
      // Keep view indices stable for the mesh and animation accessors.
      model.parts[index] = new Uint8Array(4)
      changed.set(path, model)
    }
  }
  for (const [path, model] of changed) out.set(path, repack(model))
  return out
}
