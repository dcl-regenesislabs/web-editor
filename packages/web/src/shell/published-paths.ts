import { LOCK_FILE, publishableFiles } from '@dcl-editor/scene-compiler'
import { generatedModelPath } from '@ui/ai/generated-model-path'
import { COMPOSITE_CANDIDATES } from './scene-json'

// a file's content id, worked out once per version of the file
const contentKeys = new WeakMap<Uint8Array, Promise<string>>()
export function contentKey(bytes: Uint8Array): Promise<string> {
  let key = contentKeys.get(bytes)
  if (key === undefined) {
    key = crypto.subtle.digest('SHA-256', new Uint8Array(bytes)).then((d) => [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''))
    contentKeys.set(bytes, key)
  }
  return key
}

const decode = new TextDecoder()
type Files = ReadonlyMap<string, Uint8Array>

function liveFamilies(files: Files, used: Set<string>): Set<string> {
  const families = new Set<string>()
  for (const path of COMPOSITE_CANDIDATES) {
    const bytes = files.get(path)
    if (!bytes) continue
    try {
      const doc = JSON.parse(decode.decode(bytes)) as { components: { name: string; data: Record<string, { json?: { src?: unknown } }> }[] }
      for (const component of doc.components) {
        if (component.name !== 'core::GltfContainer') continue
        for (const entry of Object.values(component.data)) {
          const src = entry.json?.src
          if (typeof src !== 'string' || !files.has(src)) continue
          used.add(src.toLowerCase())
          const model = generatedModelPath(src)
          if (model && files.has('models/src/' + model.slug + '.js')) families.add(model.slug)
        }
      }
    } catch { return new Set() }
  }
  return families
}

export async function matchesGeneratedFile(path: string, bytes: Uint8Array) {
  const model = generatedModelPath(path)
  if (!model) return false
  const digest = await contentKey(bytes)
  return model.optimized ? path.endsWith('-' + digest + '.glb') : digest.startsWith(model.hash)
}

export async function publishedPaths(files: Files): Promise<string[]> {
  const ignore = decode.decode(files.get('.dclignore'))
  const paths = publishableFiles(files.keys(), ignore).filter(path => path !== LOCK_FILE)
  const used = new Set<string>()
  const families = liveFamilies(files, used)
  if (!families.size || /^!/m.test(ignore)) return paths
  for (const [path, bytes] of files) {
    if (!/\.(?:[cm]?[jt]sx?|json|composite|crdt|gltf|csv|txt)$/i.test(path)) continue
    const source = decode.decode(bytes)
    const rest = source.replace(/(?:models\/|\b)([a-z0-9][a-z0-9-]{0,145}\.glb)/gi, (_, name: string) => {
      used.add('models/' + name.toLowerCase())
      return ''
    })
    // A constructed filename can select any version at runtime.
    if (!/\.crdt$/i.test(path) && /models\/|\.glb\b/i.test(rest)) return paths
  }
  const kept: string[] = []
  for (const path of paths) {
    const model = generatedModelPath(path)
    if (model && families.has(model.slug) && !used.has(path)) {
      // An imported or replaced file may share a generated name.
      if (await matchesGeneratedFile(path, files.get(path)!)) continue
    }
    kept.push(path)
  }
  return kept
}
