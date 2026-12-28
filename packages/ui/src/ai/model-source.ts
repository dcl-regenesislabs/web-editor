import { isModelScriptPath, readSceneDesign, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { dataLayerReadFileBytes, dataLayerSaveFile } from '../engine/datalayer'
import { readOptionalProjectFile } from '../engine/read-project-file'
import { modelScriptExclusion } from './model-scripts'

export async function modelSource({ code, script }: Record<string, unknown>) {
  if (script !== undefined) {
    if (code !== undefined) throw new Error('Give code or script, not both.')
    if (!isModelScriptPath(script)) throw new Error('script must be a saved model script: models/src/<name>.js.')
    code = new TextDecoder('utf-8', { fatal: true }).decode(await dataLayerReadFileBytes(script))
  }
  if (typeof code !== 'string' || code.length > 60_000) throw new Error('buildModel needs code or a saved script under 60,000 characters.')
  const data = code.includes('sceneDesign') ? await readOptionalProjectFile(SCENE_DESIGN_PATH) : undefined
  const sceneDesign = data ? readSceneDesign(new TextDecoder().decode(data)) : undefined
  return { code, script, sceneDesign }
}

// model scripts are for editing, not for players: keep them out of the published scene
// one at a time: two builds at once would each read the list without the line and both add it
let ignoring: Promise<void> = Promise.resolve()
export function ignoreModelScripts(): Promise<void> {
  ignoring = ignoring.then(addModelScriptsIgnore, addModelScriptsIgnore)
  return ignoring
}

async function addModelScriptsIgnore(): Promise<void> {
  const current = new TextDecoder('utf-8', { fatal: true }).decode(await readOptionalProjectFile('.dclignore'))
  const next = modelScriptExclusion(current)
  if (next !== current) await dataLayerSaveFile('.dclignore', next)
}
