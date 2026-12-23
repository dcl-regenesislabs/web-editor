// What a deployment weighs file by file, and which of those files the published scene does without: what the
// assistant reads to make a scene fit where it is published, and the only files it may delete.
import { flushPendingSave } from './core/autosave'
import { log } from './log'
import { deleteProjectFile, olderBuilds, unplacedMasters, unusedModelFiles } from './project-file-use'
import { measurePublished } from './scene-budget'

// `master`: the full-detail source of an optimized copy the scene places instead of it
export type SpareUse = 'unused' | 'older build' | 'master'

const MB = 1024 * 1024
const MAX_LISTED = 40
const MAX_DELETED = 200

const megabytes = (bytes: number): number => Math.round((bytes / MB) * 10) / 10

// Read while editing only: a running scene removes entities of its own, and their models would read as unplaced.
async function spareFiles(): Promise<Map<string, SpareUse>> {
  const [unused, older, masters] = await Promise.all([unusedModelFiles(), olderBuilds(), unplacedMasters()])
  return new Map<string, SpareUse>([
    ...unused.map((path) => [path, 'unused'] as const),
    ...older.map((path) => [path, 'older build'] as const),
    ...masters.map((path) => [path, 'master'] as const)
  ])
}

async function published(): Promise<{ bytes: number; files: number; sizes: ReadonlyMap<string, number>; contents: ReadonlyMap<string, string> }> {
  // The host measures the saved scene, as a publish does, and which versions of a model it leaves out is read off
  // the saved composite: one that waits in the save's debounce would count the models of a moment ago.
  if (!(await flushPendingSave()).ok) throw new Error('The scene could not be saved, so what a publish uploads cannot be measured. Try again.')
  const measured = await measurePublished()
  if (measured?.sizes === undefined) throw new Error('This editor cannot measure what a publish uploads.')
  return { bytes: measured.bytes, files: measured.files, sizes: measured.sizes, contents: measured.contents ?? new Map() }
}

// A publish uploads identical files once, so deleting the spare ones frees only the contents no kept file holds.
function freed(sizes: ReadonlyMap<string, number>, contents: ReadonlyMap<string, string>, spare: ReadonlyMap<string, SpareUse>): number {
  const content = (path: string): string => contents.get(path) ?? path
  const kept = new Set([...sizes.keys()].filter((path) => !spare.has(path)).map(content))
  const gone = new Map<string, number>()
  for (const [path, size] of sizes) if (spare.has(path) && !kept.has(content(path))) gone.set(content(path), size)
  return [...gone.values()].reduce((total, size) => total + size, 0)
}

export async function deploySize() {
  const { bytes, files, sizes, contents } = await published()
  const spare = await spareFiles()
  const rows = [...sizes].sort(([, a], [, b]) => b - a).map(([path, size]) => ({ path, kb: Math.ceil(size / 1024), use: spare.get(path) }))
  const deletable = rows.filter((row) => row.use !== undefined)
  const inUse = rows.filter((row) => row.use === undefined)
  return {
    megabytes: megabytes(bytes),
    files,
    deletable: {
      megabytes: megabytes(freed(sizes, contents, spare)),
      files: deletable.slice(0, MAX_LISTED).map(({ path, kb, use }) => ({ path, kb, use })),
      ...(deletable.length > MAX_LISTED ? { more: deletable.length - MAX_LISTED } : {})
    },
    largest: inUse.slice(0, MAX_LISTED).map(({ path, kb }) => ({ path, kb })),
    note: 'Every file a publish uploads, before the scene build adds its code; megabytes count identical files once, as a publish does. ' +
      'deletable is what a publish uploads and the published scene does without, so what deleting frees: ' +
      'unused (nothing placed or named by a script uses it), older build (an earlier build of a model the scene still places) and master ' +
      '(the full-detail source of an optimized copy; without it that model changes only by building it again from its script). ' +
      'A publish leaves older builds and masters out by itself where it can tell nothing names them: they are listed only where it cannot, ' +
      'and deleting one that is not listed frees nothing. largest is in use.'
  }
}

export async function deleteSpareFiles(
  paths: unknown
): Promise<{ deleted: string[]; refused: { path: string; why: string }[]; megabytes?: number; files?: number; note?: string }> {
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_DELETED || paths.some((path) => typeof path !== 'string')) {
    throw new Error(`deleteFiles needs paths: 1–${MAX_DELETED} files, from the deletable ones deploySize lists.`)
  }
  const spare = await spareFiles()
  const deleted = new Set<string>()
  const refused: { path: string; why: string }[] = []
  for (const path of new Set(paths as string[])) {
    // a material image goes with the last model that used it
    if (deleted.has(path)) continue
    if (!spare.has(path)) {
      refused.push({ path, why: 'Not a file the scene does without: the scene uses it, or the editor cannot tell that it does not.' })
      continue
    }
    try {
      for (const gone of await deleteProjectFile(path)) deleted.add(gone)
    } catch (error) {
      refused.push({ path, why: error instanceof Error ? error.message : String(error) })
    }
  }
  // what went is answered whatever the measure does: there is no undo, and asking again would find those paths gone
  const left = await published().catch((error: unknown) => {
    log.warn('could not measure the deployment after deleting files', error)
    return null
  })
  return {
    deleted: [...deleted],
    refused,
    ...(left === null
      ? { note: 'The deleted files are gone, but what is left could not be measured: run deploySize.' }
      : { megabytes: megabytes(left.bytes), files: left.files })
  }
}
