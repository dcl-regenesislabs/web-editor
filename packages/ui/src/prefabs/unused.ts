// Which project prefab copies nothing in the scene uses any more.
//
// Placing a built-in copies its whole folder into `custom/<slug>/` — data,
// composite AND resources — so the scene owns what it renders. Deleting the last
// instance leaves that copy behind, and it is dead weight the creator never asked
// for. Only BUILT-IN copies are offered for removal: the editor still ships the
// original, so the copy can always come back. A prefab made here, imported or
// pulled from GitHub is the only copy there is and is never offered.
//
// Pure (no data-layer, no browser globals) so the panel and the tests share it.
import { prefabAssetId } from './provenance'
import { importSpecifiers, normalize } from './vendoring'
import type { PrefabEntry } from '../panels/prefab-store'

const PREFAB_DIR = 'custom'

/**
 * The project prefab folders another folder's scripts import from — a built-in
 * calling another built-in's API lands as a relative path into that copy. Such a
 * copy is in use whether or not the scene places it: deleting it stops the
 * importer's build.
 */
export function importedPrefabFolders(scripts: ReadonlyArray<{ path: string; text: string }>): Set<string> {
  const imported = new Set<string>()
  for (const { path, text } of scripts) {
    const [root, own] = path.split('/')
    const dir = path.split('/').slice(0, -1).join('/')
    for (const spec of importSpecifiers(text)) {
      if (!spec.startsWith('.')) continue
      const [specRoot, name] = normalize(`${dir}/${spec}`).split('/')
      if (specRoot === PREFAB_DIR && name !== undefined && !(root === PREFAB_DIR && name === own)) imported.add(`${PREFAB_DIR}/${name}`)
    }
  }
  return imported
}

/** Authored instances per prefab id, from the scene snapshot. */
export function instanceCounts(snapshot: Record<string, Record<string, unknown>>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const components of Object.values(snapshot)) {
    const assetId = prefabAssetId(components)
    if (assetId !== null) counts.set(assetId, (counts.get(assetId) ?? 0) + 1)
  }
  return counts
}

/**
 * Project copies of built-in prefabs with no instance left in the scene.
 *
 * Counts AUTHORED entities only — a script that places one at runtime by slug
 * leaves no trace in the snapshot, which is why removal stays a deliberate act
 * the creator confirms, never something a delete does on its own.
 */
export function unusedBuiltinCopies(
  items: PrefabEntry[],
  snapshot: Record<string, Record<string, unknown>>,
  imported: ReadonlySet<string> = new Set()
): PrefabEntry[] {
  const counts = instanceCounts(snapshot)
  return items.filter(
    (item) => item.data.origin?.source === 'builtin' && !imported.has(item.folder) && (counts.get(item.data.id) ?? 0) === 0
  )
}
