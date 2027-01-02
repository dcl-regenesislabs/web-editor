import { parse, tokTypes } from '@babel/parser'
import { isModelScriptPath, readSceneDesign, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { dataLayerReadFileBytes, dataLayerSaveFile } from '../engine/datalayer'
import { readOptionalProjectFile } from '../engine/read-project-file'
import { modelScriptExclusion } from './model-scripts'

function draftNumbers(source: string): string {
  const normalized = source.replace(/[０-９]/g, digit => digit.normalize('NFKC'))
  if (normalized === source) return source
  try {
    // Offsets stay valid because each full-width digit occupies one UTF-16 code unit.
    const { tokens } = parse(normalized, { tokens: true, allowReturnOutsideFunction: true })
    const result = source.split('')
    for (const { type, start, end } of tokens ?? []) {
      if (type !== tokTypes.num) continue
      for (let i = start; i < end; i++) result[i] = normalized[i]
    }
    return result.join('')
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return source
  }
}

export async function modelSource({ code, script }: Record<string, unknown>) {
  if (script !== undefined) {
    if (code !== undefined) throw new Error('Give code or script, not both.')
    if (!isModelScriptPath(script)) throw new Error('script must be a saved model script: models/src/<name>.js.')
    code = new TextDecoder('utf-8', { fatal: true }).decode(await dataLayerReadFileBytes(script))
  }
  if (typeof code !== 'string' || code.length > 60_000) throw new Error('buildModel needs code or a saved script under 60,000 characters.')
  const data = code.includes('sceneDesign') ? await readOptionalProjectFile(SCENE_DESIGN_PATH) : undefined
  const sceneDesign = data ? readSceneDesign(new TextDecoder().decode(data)) : undefined
  return { code: script === undefined ? draftNumbers(code) : code, script, sceneDesign }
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
