// Who still needs a project file, so deleting one can say what it would break.
import { isReservedEntity, object } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { entityName } from '@scene/custom-components'
import { dataLayerListFiles, dataLayerReadFile, dataLayerRemoveFiles } from './engine/datalayer'
import { IGNORED_DIRS } from './script/project-files'
import { materialTextureFiles, modelImageFiles } from './scene-budget'
import { generatedModelPath } from './ai/generated-model-path'

const SCRIPT = /^src\/.*\.(ts|tsx|js)$/

const fileFields: [component: string, field: string][] = [['GltfContainer', 'src'], ['AudioSource', 'audioClipUrl'], ['AudioStream', 'url']]

export async function fileUsers(path: string): Promise<{ entities: string[]; scripts: string[] }> {
  const entities = Object.entries(state.snapshot)
    .filter(([id, c]) => !isReservedEntity(id) && fileFields.some(([component, field]) => {
      const value = c[component]
      return object(value) && value[field] === path
    }))
    .map(([id]) => entityName(state.snapshot, id) ?? `#${id}`)
  const files = await dataLayerListFiles(IGNORED_DIRS)
  const scripts: string[] = []
  for (const file of files.filter((f) => SCRIPT.test(f))) {
    if ((await dataLayerReadFile(file).catch(() => '')).includes(path)) scripts.push(file)
  }
  return { entities, scripts }
}

const MODEL = /\.(glb|gltf)$/i
const MATERIAL_IMAGE = /^models\/materials\//

function placedModels(): Set<string> {
  return new Set(Object.values(state.snapshot).flatMap((c) => (object(c.GltfContainer) && typeof c.GltfContainer.src === 'string' ? [c.GltfContainer.src] : [])))
}

function materialImagesInUse(): Set<string> {
  return new Set(Object.values(state.snapshot).flatMap((c) => materialTextureFiles(c.Material)))
}

// Shared material images no model on disk points at, older builds and unplaced models included, and no
// Material draws with. A model that cannot be read might point at any of them, so then none is.
async function unreferencedImages(files: string[], without?: string): Promise<string[]> {
  const inUse = materialImagesInUse()
  const candidates = files.filter((f) => MATERIAL_IMAGE.test(f) && !inUse.has(f))
  if (candidates.length === 0) return []
  for (const model of files.filter((f) => MODEL.test(f) && f !== without)) {
    const images = await modelImageFiles(model)
    if (images === null) return []
    for (const image of images) inUse.add(image)
  }
  return candidates.filter((f) => !inUse.has(f))
}

async function notInScripts(files: string[], candidates: string[]): Promise<string[]> {
  if (candidates.length === 0) return []
  const scripts = await Promise.all(files.filter((f) => SCRIPT.test(f)).map((f) => dataLayerReadFile(f).catch(() => '')))
  return candidates.filter((f) => !scripts.some((text) => text.includes(f)))
}

function unplacedBuilds(files: string[]) {
  const placed = placedModels()
  const families = new Set([...placed].map((path) => generatedModelPath(path)?.slug).filter((slug) => slug !== undefined))
  // Keep the exact source of every optimized file, including copies used only from a script.
  const sources = new Set(files.flatMap((file) => {
    const model = generatedModelPath(file)
    return model?.optimized ? [model.source] : []
  }))
  const older: string[] = [], unused: string[] = [], masters: string[] = []
  for (const file of files) {
    if (!MODEL.test(file) || placed.has(file)) continue
    const family = generatedModelPath(file)?.slug
    if (sources.has(file)) masters.push(file)
    else if (family !== undefined && families.has(family)) older.push(file)
    else unused.push(file)
  }
  return { older, unused, masters }
}

export async function unusedModelFiles(): Promise<string[]> {
  const files = await dataLayerListFiles(IGNORED_DIRS)
  return notInScripts(files, [...unplacedBuilds(files).unused, ...(await unreferencedImages(files))])
}

// Earlier builds of a model the scene still places: kept for undo, safe to delete once the build is right.
export async function olderBuilds(): Promise<string[]> {
  const files = await dataLayerListFiles(IGNORED_DIRS)
  return notInScripts(files, unplacedBuilds(files).older)
}

// The full-detail source of an optimized copy, when nothing draws the source itself: the editor keeps it to
// optimize again, and a deployment carries it though the published scene never loads it.
export async function unplacedMasters(): Promise<string[]> {
  const files = await dataLayerListFiles(IGNORED_DIRS)
  return notInScripts(files, unplacedBuilds(files).masters)
}

// only writes the scan reads count, so an autosave of the scene does not rescan every model
let filesTick = 0
export function noteFileWrite(paths: string[]): void {
  if (paths.some((p) => MODEL.test(p) || MATERIAL_IMAGE.test(p) || SCRIPT.test(p))) filesTick++
}

// what the unused-files scan depends on: a model, material image or script written, or a different set of placed models or Material images
export function unusedModelsKey(): string {
  return `${filesTick}|${[...placedModels()].sort().join(',')}|${[...materialImagesInUse()].sort().join(',')}`
}

// A built model's script goes with its last build, and a model's shared material images with the last model using them.
export async function filesDeletedWith(path: string): Promise<string[]> {
  if (!MODEL.test(path)) return []
  const files = await dataLayerListFiles(IGNORED_DIRS)
  const own = new Set(await modelImageFiles(path) ?? [])
  const images = own.size === 0 ? [] : await notInScripts(files, (await unreferencedImages(files, path)).filter((f) => own.has(f)))
  const built = generatedModelPath(path)
  if (built === null) return images
  const others = files.filter((f) => f !== path && generatedModelPath(f)?.slug === built.slug)
  const script = `models/src/${built.slug}.js`
  return [...(others.length === 0 && files.includes(script) ? [script] : []), ...images]
}

// Resolves every file that went: the one asked and what goes with it.
export async function deleteProjectFile(path: string): Promise<string[]> {
  const all = [path, ...(await filesDeletedWith(path))]
  const failed = await dataLayerRemoveFiles(all)
  if (failed.includes(path)) throw new Error(`${path} could not be deleted`)
  return all.filter((file) => !failed.includes(file))
}
