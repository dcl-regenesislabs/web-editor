import { isModelScriptPath, modelSlug, object, readSceneDesign, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { dataLayerListFiles, dataLayerRemoveFile } from '../engine/datalayer'
import { sha256Hex } from '../prefabs/hashes'
import { designKeys, designValues } from '../three/design-inputs'
import type { ModelDetail } from '../three/protocol'
import { generatedModelPath } from './generated-model-path'

type Files = ReadonlyMap<string, Uint8Array>
type Design = Record<string, unknown>
const decoder = new TextDecoder()
const encoder = new TextEncoder()
const fingerprint = (design: Design, keys: string[]) => sha256Hex(encoder.encode(designValues(design, keys)))

function bindingPath(model: string) {
  return 'models/src/' + model.slice('models/'.length, -4) + '.design.json'
}

export async function clearModelBinding(model: string) {
  const path = bindingPath(model)
  if ((await dataLayerListFiles()).includes(path) && !await dataLayerRemoveFile(path)) {
    throw Error('Could not remove the old design link for ' + model + '.')
  }
}

export async function modelBinding(model: string, name: string, script: string, sourceHash: string, detail: ModelDetail | undefined,
  design: Design, inputs?: string[]) {
  const keys = designKeys(inputs)
  const binding = { name, script: script.slice('models/src/'.length), sourceHash, detail, keys, values: await fingerprint(design, keys) }
  return { path: bindingPath(model), bytes: encoder.encode(JSON.stringify(binding)) }
}

export async function changedModels(files: Files, targets: ReadonlyMap<string, string>, designEdited: boolean) {
  const data = files.get(SCENE_DESIGN_PATH)
  if (!data) return []
  const changes = []
  let design: Design | undefined
  for (const [model, into] of targets) {
    const generated = generatedModelPath(model)
    if (!generated) continue
    const { source, slug, optimized } = generated
    const binding = files.get(bindingPath(source))
    let script = 'models/src/' + slug + '.js'
    let name = slug
    let detail: ModelDetail | undefined
    let expected: string | undefined
    if (binding) {
      let saved: unknown
      try { saved = JSON.parse(decoder.decode(binding)) } catch { saved = null }
      if (!object(saved) || typeof saved.name !== 'string' || modelSlug(saved.name) !== slug ||
          typeof saved.sourceHash !== 'string' || typeof saved.script !== 'string' || !isModelScriptPath('models/src/' + saved.script))
        throw Error('Invalid model binding for ' + source + '. Rebuild it with buildModel.')
      design ??= readSceneDesign(decoder.decode(data))
      if (saved.values === await fingerprint(design, designKeys(saved.keys))) continue
      name = saved.name
      script = 'models/src/' + saved.script
      detail = saved.detail === 'high' || saved.detail === 'compact' ? saved.detail : undefined
      expected = saved.sourceHash
    } else {
      // Older projects have no read history. Learn it on the first design edit.
      if (!designEdited || !decoder.decode(files.get(script)).includes('sceneDesign')) continue
    }
    const bytes = files.get(source)
    const code = files.get(script)
    const sourceHash = code && await sha256Hex(code)
    if (optimized || !bytes || !(await sha256Hex(bytes)).startsWith(generated.hash) ||
        !sourceHash || (expected !== undefined && expected !== sourceHash)) {
      throw Error('Check ' + model + ' and ' + script + ' before rebuilding with buildModel. The model was optimized, changed or lost its source.')
    }
    changes.push({ name, script, detail, into, model, sourceHash, bytes })
  }
  return changes
}
