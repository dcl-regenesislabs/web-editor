// The `~prefab/<built-in library folder>/<path>` alias a built-in's script uses
// to call another built-in's documented API (docs/PREFABS.md, "Calling another
// built-in"): finding it, resolving it into a project, and restoring it on the
// way back out. prefab-library.ts does the placing.
import fs from 'node:fs'
import path from 'node:path'
import type { LibraryDirs } from './prefab-library'
import { PROJECT_PREFAB_DIR, SCRIPT_EXT, readJson, safeSegment, walk } from './prefab-fs'

// A prefab's scripts name another built-in's documented API the same way, by
// that built-in's library folder: `import { damage } from
// '~prefab/health-respawn/scripts/health'`. Placement points it at the project's
// copy of that built-in, copying the folder in first when the project has none,
// so the scene builds whether or not the other piece is placed.
export const PREFAB_ALIAS = '~prefab/'
function prefabAliasPattern(): RegExp {
  return new RegExp(`\\b(from|import)\\s*(['"])${PREFAB_ALIAS}([^/'"\\n]+)/([^'"\\n]+)\\2`, 'g')
}

/** The built-in folders a script names through `~prefab/<folder>/…`. */
export function prefabAliasTargets(text: string): string[] {
  const names: string[] = []
  for (const m of text.matchAll(prefabAliasPattern())) if (!names.includes(m[3])) names.push(m[3])
  return names
}

// `~prefab/<folder>/<rest>` becomes a climb to the project root and down into the
// project copy of that built-in. A folder with no copy is left as written, so the
// build names the specifier the creator can see.
export function rewritePrefabAlias(text: string, climb: string, copies: ReadonlyMap<string, string>): string {
  return text.replace(prefabAliasPattern(), (match, keyword: string, quote: string, name: string, rest: string) => {
    const copy = copies.get(name)
    return copy === undefined ? match : `${keyword} ${quote}${climb}${copy}/${rest}${quote}`
  })
}

// Numeric x.y.z order; a missing or unreadable version sorts first.
export function compareVersions(a: unknown, b: unknown): number {
  const parts = (v: unknown): number[] => (typeof v === 'string' ? v.split('.').map((n) => Number.parseInt(n, 10) || 0) : [])
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < Math.max(x.length, y.length, 3); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Relative imports from `fileRel` (project-relative) into a built-in's copy, as `~prefab/` again. */
export function restorePrefabAlias(text: string, fileRel: string, copies: ReadonlyMap<string, string>): string {
  const dir = path.posix.dirname(fileRel)
  const own = fileRel.split('/').slice(0, 2).join('/')
  return text.replace(/\b(from|import)\s*(['"])(\.[^'"\n]*)\2/g, (match, keyword: string, quote: string, spec: string) => {
    const target = path.posix.normalize(path.posix.join(dir, spec))
    const [root, slug, ...rest] = target.split('/')
    const folder = `${root}/${slug}`
    const builtin = copies.get(folder)
    if (builtin === undefined || folder === own || rest.length === 0) return match
    return `${keyword} ${quote}${PREFAB_ALIAS}${builtin}/${rest.join('/')}${quote}`
  })
}

// Which project folders are copies of which built-ins, by data.json id.
export function builtinCopies(dirs: LibraryDirs, projectDir: string): Map<string, string> {
  const byId = new Map<string, string>()
  for (const name of safeDirNames(dirs.builtin)) {
    const id = readJson(path.join(dirs.builtin, name, 'data.json'))?.id
    if (typeof id === 'string') byId.set(id, name)
  }
  const copies = new Map<string, string>()
  for (const name of safeDirNames(path.join(projectDir, PROJECT_PREFAB_DIR))) {
    const id = readJson(path.join(projectDir, PROJECT_PREFAB_DIR, name, 'data.json'))?.id
    const builtin = typeof id === 'string' ? byId.get(id) : undefined
    if (builtin !== undefined) copies.set(`${PROJECT_PREFAB_DIR}/${name}`, builtin)
  }
  return copies
}

function safeDirNames(dir: string): string[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && safeSegment(e.name)).map((e) => e.name)
  } catch {
    return []
  }
}

// The way back out of a project: an import placement resolved into another
// built-in's copy becomes `~prefab/<that built-in>/…` again, so the library
// prefab brings that built-in along wherever it is placed next.
export function restoreStagedPrefabAlias(dest: string, folderRel: string, copies: ReadonlyMap<string, string>): void {
  for (const rel of walk(dest)) {
    if (!SCRIPT_EXT.test(rel)) continue
    const at = path.join(dest, rel)
    let text: string
    try {
      text = fs.readFileSync(at, 'utf8')
    } catch {
      continue
    }
    const restored = restorePrefabAlias(text, `${folderRel}/${rel}`, copies)
    if (restored !== text) fs.writeFileSync(at, restored)
  }
}
