// A script nothing runs. A file under src/scripts that the Script component can run (it exports start(), or a
// class built with (src, entity)) does nothing until an entity's Script component points at it. A game whose
// controller entity was lost compiles, runs and passes every other check, and never starts.
// Only a build is blocked, and only by a script the assistant wrote this turn or since its last clean build: a script the
// creator removed from its entity in the inspector keeps its file, and neither their Play nor a later turn should wait on it.
import { ambiguousAttachedExports } from '../../prefabs/codegen'
import { baseName } from '../../script/project-files'
import { allScriptRows } from './scene-check-model'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const SCRIPT_USE_CHECK_ID = 'script-runs-nowhere'
export const SCRIPT_EXPORT_CHECK_ID = 'ambiguous-attached-script'

const START_FUNCTION = /export\s+function\s+start\s*\(/
const MODIFIERS = '(?:(?:public|private|protected|readonly)\\s+)*'
const SCRIPT_CONSTRUCTOR = new RegExp(`constructor\\s*\\(\\s*${MODIFIERS}\\w+\\s*:\\s*string\\s*,\\s*${MODIFIERS}\\w+\\s*:\\s*Entity\\b`)
const EXPORTED_CLASS = /^export\s+(?:default\s+)?class\s+(\w+)/
const EXPORTED_FUNCTION = /^export\s+(?:async\s+)?function\s+(\w+)/
// matched part by part: one pattern spanning a whole import backtracks for seconds over a long run of spaces, and the
// editor runs this over every script on its main thread
const IMPORT_PART = /import\s|;|\sfrom\s+['"]([^'"]+)['"]/g
const SPECIFIER = /^\s*(type\s+)?(\w+)(?:\s+as\s+(\w+))?\s*$/
const NAMESPACE = /^\s*(?:\w+\s*,\s*)?\*\s*as\s+(\w+)\s*$/

function normalized(path: string): string {
  return path.replace(/^\.?\//, '')
}

const withoutExtension = (path: string): string => path.replace(/\.[jt]sx?$/, '')

// each top-level export with the text up to the next one: a class with its constructor, a function with its body
function exportsOf(text: string): string[] {
  return text.split(/(?=\bexport\s)/).filter((part) => part.startsWith('export'))
}

// the project file a relative import names, without its extension
function importedPath(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const parts = from.split('/').slice(0, -1)
  for (const seg of spec.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.' && seg !== '') parts.push(seg)
  }
  return withoutExtension(parts.join('/'))
}

// each import's clause with the path it names: an import runs to the first `from '<path>'` after it, unless a `;` ends it
function importsOf(text: string): Array<[clause: string, spec: string]> {
  const out: Array<[string, string]> = []
  let start = -1
  for (const part of text.matchAll(IMPORT_PART)) {
    const [token, spec] = part
    if (token === ';') {
      start = -1
    } else if (spec === undefined) {
      if (start < 0) start = part.index + token.length
    } else if (start >= 0) {
      out.push([text.slice(start, part.index), spec])
      start = -1
    }
  }
  return out
}

// read by index: a pattern for `{...}` is retried from every `{`, which is quadratic on a clause of them
function bracedNames(clause: string): string[] {
  const open = clause.indexOf('{')
  const close = open < 0 ? -1 : clause.indexOf('}', open)
  return close < 0 ? [] : clause.slice(open + 1, close).split(',')
}

const builds = (name: string): RegExp => new RegExp(`\\b(?:new|extends)\\s+${name}\\b`)
// passed as a value (`attach(Hud, entity)`), or a static of it called: what runs it then is out of sight
const handsOn = (name: string): RegExp => new RegExp(`[(\\[,=]\\s{0,40}${name}\\s{0,40}[,)\\];\\n]|\\b${name}\\.\\w+\\s*\\(`)

// Another script runs the file's entry when it builds or extends one of its classes, or imports its start() or a
// function that builds one, under any name or through a namespace import. Importing its state (a HUD reading the
// game's store) runs nothing. A script that hands the class or the module on where this cannot follow is returned.
function usedElsewhere(path: string, scripts: Record<string, string>): 'runs' | { by: string } | null {
  const parts = exportsOf(scripts[path])
  const classes = parts.flatMap((part) => EXPORTED_CLASS.exec(part)?.[1] ?? [])
  const entries = parts.flatMap((part) => {
    const name = EXPORTED_FUNCTION.exec(part)?.[1]
    if (name === undefined) return []
    return name === 'start' || classes.some((cls) => builds(cls).test(part)) ? [name] : []
  })
  const members = [...classes, ...entries].join('|')
  const self = withoutExtension(path)
  let by: string | undefined
  for (const [other, text] of Object.entries(scripts)) {
    if (other === path) continue
    if (classes.some((cls) => builds(`(?:\\w+\\.)?${cls}`).test(text))) return 'runs'
    for (const [clause, spec] of importsOf(text)) {
      if (importedPath(other, spec) !== self || /^\s*type\s/.test(clause)) continue
      const ns = NAMESPACE.exec(clause)?.[1]
      if (ns !== undefined && members !== '') {
        if (entries.length > 0 && new RegExp(`\\b${ns}\\.(?:${entries.join('|')})\\s*\\(`).test(text)) return 'runs'
        if (handsOn(ns).test(text) || new RegExp(`\\b${ns}\\.(?:${members})\\b`).test(text)) by ??= other
      }
      for (const name of bracedNames(clause)) {
        const [, type, imported, local = imported] = SPECIFIER.exec(name) ?? []
        if (type !== undefined || imported === undefined) continue
        if (entries.includes(imported) || (classes.includes(imported) && builds(local).test(text))) return 'runs'
        if (classes.includes(imported) && handsOn(local).test(text)) by ??= other
      }
    }
  }
  return by === undefined ? null : { by }
}

export const scriptRunsNowhere: SceneCheck = (ctx) => {
  const attached = new Set(allScriptRows(ctx).map((row) => normalized(row.path)))
  const written = new Set((ctx.written ?? []).map(normalized))
  const out: SceneFinding[] = []
  for (const [path, text] of Object.entries(ctx.scripts)) {
    if (!path.startsWith('src/scripts/') || path.includes('/runtime/') || attached.has(path)) continue
    const className = exportsOf(text).flatMap((part) => SCRIPT_CONSTRUCTOR.test(part) ? EXPORTED_CLASS.exec(part)?.[1] ?? [] : [])[0]
    if (!START_FUNCTION.test(text) && className === undefined) continue
    const use = usedElsewhere(path, ctx.scripts)
    if (use === 'runs') continue
    const shape = className === undefined ? 'exports start()' : `exports ${className}, built with (src, entity)`
    out.push(use === null ? {
      id: SCRIPT_USE_CHECK_ID,
      level: written.has(path) ? 'blocker' : 'warning',
      title: `${baseName(path)} runs on no entity`,
      detail: `${path} is a script (it ${shape}), and no entity's Script component points at it, so none of it runs: a game it ` +
        'drives never starts. Attach it to the entity that should run it.'
    } : {
      id: SCRIPT_USE_CHECK_ID,
      level: 'warning',
      title: `${baseName(path)} may run on no entity`,
      detail: `${path} is a script (it ${shape}) that no entity's Script component points at. ${use.by} hands it on where this ` +
        'check cannot follow: if nothing there builds or starts it, none of it runs, so attach it to the entity that should run it.'
    })
  }
  return out
}

export const attachedScriptExports: SceneCheck = ctx => {
  if (!ctx.written?.length) return []
  const attached = new Set(allScriptRows(ctx).map(row => normalized(row.path)))
  const findings: SceneFinding[] = []
  for (const path of new Set(ctx.written.map(normalized))) {
    if (!path.startsWith('src/scripts/') || !attached.has(path) || ctx.scripts[path] === undefined) continue
    const problem = ambiguousAttachedExports(path, ctx.scripts[path])
    if (problem !== undefined) findings.push({
      id: SCRIPT_EXPORT_CHECK_ID, level: 'blocker', title: `${baseName(path)} exports multiple entry points`, detail: problem
    })
  }
  return findings
}
