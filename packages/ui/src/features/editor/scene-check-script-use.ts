// A script nothing runs. A file under src/scripts that the Script component can run (it exports start(), or a
// class built with (src, entity)) does nothing until an entity's Script component points at it. A game whose
// controller entity was lost compiles, runs and passes every other check, and never starts.
import { baseName } from '../../script/project-files'
import { allScriptRows } from './scene-check-model'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const SCRIPT_USE_CHECK_ID = 'script-runs-nowhere'

const START_FUNCTION = /export\s+function\s+start\s*\(/
const EXPORTED_CLASS = /export\s+(?:default\s+)?class\s+(\w+)/
const MODIFIERS = '(?:(?:public|private|protected|readonly)\\s+)*'
const SCRIPT_CONSTRUCTOR = new RegExp(`constructor\\s*\\(\\s*${MODIFIERS}\\w+\\s*:\\s*string\\s*,\\s*${MODIFIERS}\\w+\\s*:\\s*Entity\\b`)

function normalized(path: string): string {
  return path.replace(/^\.?\//, '')
}

// Another script building or extending the class runs it as a library. Importing its state (a HUD reading the
// game's store) runs nothing.
function builtElsewhere(className: string, path: string, scripts: Record<string, string>): boolean {
  const use = new RegExp(`\\b(?:new|extends)\\s+${className}\\b`)
  return Object.entries(scripts).some(([other, text]) => other !== path && use.test(text))
}

export const scriptRunsNowhere: SceneCheck = (ctx) => {
  const attached = new Set(allScriptRows(ctx).map((row) => normalized(row.path)))
  const out: SceneFinding[] = []
  for (const [path, text] of Object.entries(ctx.scripts)) {
    if (!path.startsWith('src/scripts/') || path.includes('/runtime/') || attached.has(path)) continue
    const exported = EXPORTED_CLASS.exec(text)
    const byClass = exported !== null && SCRIPT_CONSTRUCTOR.test(text)
    if (!START_FUNCTION.test(text) && !byClass) continue
    if (exported !== null && builtElsewhere(exported[1], path, ctx.scripts)) continue
    const shape = exported !== null && byClass ? `exports ${exported[1]}, built with (src, entity)` : 'exports start()'
    out.push({
      id: SCRIPT_USE_CHECK_ID,
      level: 'blocker',
      title: `${baseName(path)} runs on no entity`,
      detail: `${path} is a script (it ${shape}), and no entity's Script component points at it, so none of it runs: a game it ` +
        'drives never starts. Attach it to the entity that should run it, or delete the file if nothing needs it.'
    })
  }
  return out
}
