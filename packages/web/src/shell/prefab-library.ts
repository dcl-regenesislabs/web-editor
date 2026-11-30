// The cross-scene prefab library in the browser: the built-ins shipped next to
// editor.js and, signed in, the wallet's own library on the project service.
// Placing copies a library folder into the open project's custom/<slug>/, with
// the desktop app's rules (packages/desktop/src/prefab-library.ts): one copy per
// prefab id, `~runtime/` and `~prefab/` resolved on the way in, and an update that keeps what
// the creator added but drops what the last master shipped and this one does not.
import type { PrefabCopyResult, PrefabLibraryEntry, PrefabLibraryScope } from '@dcl-editor/contract'
import { compareVersions, slugify } from '@ui/prefabs/format'
import { ORIGIN_HASHES_FILE, parseOriginHashes } from '@ui/prefabs/versioning'

export interface LibraryFolder {
  name: string
  // data.json, verbatim
  data: string
  // path relative to the folder -> size
  files: Readonly<Record<string, number>>
}

export interface LibraryTree {
  folders(): Promise<LibraryFolder[]>
  read(folder: LibraryFolder, rel: string): Promise<Uint8Array>
}

// The open project, as the copy sees and changes it.
export interface ProjectFiles {
  files(): ReadonlyMap<string, Uint8Array>
  write(path: string, bytes: Uint8Array): Promise<void>
  remove(path: string): Promise<void>
}

const PROJECT_PREFAB_DIR = 'custom'
const PROJECT_RUNTIME_DIR = 'src/scripts/runtime'
const SCRIPT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/i
const MAX_THUMBNAIL_BYTES = 300 * 1024

export function prefabSlug(name: string): string {
  return slugify(name) || 'prefab'
}

export function parseRef(ref: string): { scope: PrefabLibraryScope; name: string } | null {
  const i = ref.indexOf(':')
  const scope = ref.slice(0, i)
  const name = ref.slice(i + 1)
  if (i < 0 || (scope !== 'user' && scope !== 'builtin')) return null
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes('..') ? { scope, name } : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseData(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function prefabName(data: Record<string, unknown> | null, fallback: string): string {
  return typeof data?.name === 'string' && data.name.trim() !== '' ? data.name : fallback
}

// a pinned `slug` keeps the folder that scripts and guides quote, whatever the card is called
function installSlug(data: Record<string, unknown> | null, name: string): string {
  const pinned = typeof data?.slug === 'string' ? prefabSlug(data.slug) : ''
  return pinned !== '' && pinned !== 'prefab' ? pinned : prefabSlug(name)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function projectFolders(files: ReadonlyMap<string, Uint8Array>): Set<string> {
  const folders = new Set<string>()
  for (const path of files.keys()) {
    const [root, name, rest] = path.split('/', 3)
    if (root === PROJECT_PREFAB_DIR && name !== undefined && rest !== undefined) folders.add(name)
  }
  return folders
}

function projectFolderForId(files: ReadonlyMap<string, Uint8Array>, id: unknown): string | null {
  if (typeof id !== 'string' || id === '') return null
  for (const name of projectFolders(files)) {
    const bytes = files.get(`${PROJECT_PREFAB_DIR}/${name}/data.json`)
    if (bytes !== undefined && parseData(new TextDecoder().decode(bytes))?.id === id) return `${PROJECT_PREFAB_DIR}/${name}`
  }
  return null
}

function freeFolder(files: ReadonlyMap<string, Uint8Array>, base: string, claimed: Iterable<string> = []): string {
  const taken = projectFolders(files)
  for (const folder of claimed) taken.add(folder.slice(PROJECT_PREFAB_DIR.length + 1))
  let name = base
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`
  return `${PROJECT_PREFAB_DIR}/${name}`
}

function decodeScript(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

// `~prefab/<builtin folder>/<path>`: another built-in's documented API, named by
// its library folder (packages/desktop/src/prefab-library.ts says why).
function prefabAliasPattern(): RegExp {
  return /\b(from|import)\s*(['"])~prefab\/([^/'"\n]+)\/([^'"\n]+)\2/g
}

export function prefabAliasTargets(text: string): string[] {
  const names: string[] = []
  for (const m of text.matchAll(prefabAliasPattern())) if (!names.includes(m[3])) names.push(m[3])
  return names
}

// The same rewrite as the desktop app's, so a copy lands byte-identical there and here.
function resolveAliases(bytes: Uint8Array, folder: string, rel: string, copies: ReadonlyMap<string, string>): Uint8Array {
  const text = decodeScript(bytes)
  if (text === null) return bytes
  const depth = `${folder}/${rel}`.split('/').slice(0, -1).filter((seg) => seg !== '').length
  const climb = '../'.repeat(depth)
  const prefix = `${climb}${PROJECT_RUNTIME_DIR}/`
  const resolved = text.replace(/\b(from|import)\s*(['"])~runtime\/([^'"\n]+)\2/g, (_m, keyword: string, quote: string, rest: string) =>
    `${keyword} ${quote}${prefix}${rest}${quote}`
  ).replace(prefabAliasPattern(), (match, keyword: string, quote: string, name: string, rest: string) => {
    const copy = copies.get(name)
    return copy === undefined ? match : `${keyword} ${quote}${climb}${copy}/${rest}${quote}`
  })
  return resolved === text ? bytes : new TextEncoder().encode(resolved)
}

function normalizePath(path: string): string {
  const out: string[] = []
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

/** Relative imports from `fileRel` (project-relative) into a built-in's copy, as `~prefab/` again. */
export function restorePrefabAlias(text: string, fileRel: string, copies: ReadonlyMap<string, string>): string {
  const dir = fileRel.split('/').slice(0, -1).join('/')
  const own = fileRel.split('/').slice(0, 2).join('/')
  return text.replace(/\b(from|import)\s*(['"])(\.[^'"\n]*)\2/g, (match, keyword: string, quote: string, spec: string) => {
    const [root, slug, ...rest] = normalizePath(`${dir}/${spec}`).split('/')
    const folder = `${root}/${slug}`
    const builtin = copies.get(folder)
    if (builtin === undefined || folder === own || rest.length === 0) return match
    return `${keyword} ${quote}~prefab/${builtin}/${rest.join('/')}${quote}`
  })
}

export function createPrefabLibrary(trees: { builtin: LibraryTree; user: () => LibraryTree | null }) {
  const treeOf = (scope: PrefabLibraryScope): LibraryTree | null => (scope === 'builtin' ? trees.builtin : trees.user())

  async function find(ref: string): Promise<{ tree: LibraryTree; folder: LibraryFolder } | null> {
    const parsed = parseRef(ref)
    const tree = parsed === null ? null : treeOf(parsed.scope)
    if (parsed === null || tree === null) return null
    const folder = (await tree.folders()).find((candidate) => candidate.name === parsed.name)
    return folder === undefined ? null : { tree, folder }
  }

  async function thumbnail(tree: LibraryTree, folder: LibraryFolder): Promise<string | undefined> {
    const size = folder.files['thumbnail.png']
    if (size === undefined || size > MAX_THUMBNAIL_BYTES) return undefined
    try {
      return `data:image/png;base64,${toBase64(await tree.read(folder, 'thumbnail.png'))}`
    } catch {
      return undefined
    }
  }

  async function entries(scope: PrefabLibraryScope, tree: LibraryTree): Promise<PrefabLibraryEntry[]> {
    const listed = (await tree.folders()).filter((folder) => parseData(folder.data) !== null)
    // a builtin being reworked ships hidden: scenes that placed it keep it, the library stops offering it
    const shown = scope === 'builtin' ? listed.filter((folder) => parseData(folder.data)?.hidden !== true) : listed
    return Promise.all(
      shown.map(async (folder) => {
        const image = await thumbnail(tree, folder)
        return { ref: `${scope}:${folder.name}`, scope, data: folder.data, ...(image === undefined ? {} : { thumbnail: image }) }
      })
    )
  }

  // Every master file first, then the writes: a fetch that fails leaves the project as it was.
  async function land(tree: LibraryTree, src: LibraryFolder, dest: string, project: ProjectFiles, placing: Map<string, string>): Promise<void> {
    const masters = new Map<string, Uint8Array>()
    for (const rel of Object.keys(src.files)) masters.set(rel, await tree.read(src, rel))
    const copies = await ensurePrefabCopies(masters, project, placing, prefabName(parseData(src.data), src.name))
    const incoming = new Map<string, Uint8Array>()
    for (const [rel, bytes] of masters) incoming.set(rel, SCRIPT_EXT.test(rel) ? resolveAliases(bytes, dest, rel, copies) : bytes)
    const prefix = `${dest}/`
    const files = project.files()
    const manifest = files.get(`${prefix}${ORIGIN_HASHES_FILE}`)
    const shipped = manifest === undefined ? null : parseOriginHashes(new TextDecoder().decode(manifest))
    // with no manifest nothing proves a file was the master's, so it stays
    const dropped = [...files.keys()]
      .filter((path) => path.startsWith(prefix))
      .map((path) => path.slice(prefix.length))
      .filter((rel) => !incoming.has(rel) && shipped !== null && rel in shipped)
    for (const [rel, bytes] of incoming) await project.write(`${prefix}${rel}`, bytes)
    for (const rel of dropped) await project.remove(`${prefix}${rel}`)
  }

  // `placing` maps each built-in already on the way in to the folder it is taking,
  // so two built-ins naming each other resolve to each other instead of recursing.
  async function copyIn(ref: string, project: ProjectFiles, placing: Map<string, string>): Promise<PrefabCopyResult | null> {
    const found = await find(ref)
    if (found === null || !project.files().has('scene.json')) return null
    const data = parseData(found.folder.data)
    const name = prefabName(data, found.folder.name)
    const existing = projectFolderForId(project.files(), data?.id)
    if (existing !== null) return { folder: existing, name, reused: true }
    const folder = freeFolder(project.files(), installSlug(data, name), placing.values())
    // every ref claims its folder, a built-in under the name `~prefab/` uses for it
    placing.set(parseRef(ref)?.scope === 'builtin' ? found.folder.name : ref, folder)
    await land(found.tree, found.folder, folder, project, placing)
    return { folder, name, reused: false }
  }

  // Every built-in a folder's scripts name through `~prefab/`, mapped to its copy
  // in the project. A missing copy is placed first, folder only: its own entities
  // are the creator's to drop, and a script it ships runs only from a placed entity.
  async function ensurePrefabCopies(
    masters: ReadonlyMap<string, Uint8Array>, project: ProjectFiles, placing: Map<string, string>, importer: string
  ): Promise<Map<string, string>> {
    const names = new Set<string>()
    for (const [rel, bytes] of masters) {
      const text = SCRIPT_EXT.test(rel) ? decodeScript(bytes) : null
      if (text !== null) for (const name of prefabAliasTargets(text)) names.add(name)
    }
    const copies = new Map<string, string>()
    for (const name of names) {
      const underway = placing.get(name)
      if (underway !== undefined) {
        copies.set(name, underway)
        continue
      }
      if (parseRef(`builtin:${name}`) === null) continue
      const result = await copyIn(`builtin:${name}`, project, placing)
      if (result === null) continue
      if (result.reused) await requireCurrentCopy(name, result.folder, project, importer)
      copies.set(name, result.folder)
    }
    return copies
  }

  // A built-in is written against the built-ins it imports as they ship beside it,
  // so an older project copy may lack what it imports and the scene would stop
  // building. Placement refuses, naming the copy to update; it never overwrites it unasked.
  async function requireCurrentCopy(name: string, folder: string, project: ProjectFiles, importer: string): Promise<void> {
    const found = await find(`builtin:${name}`)
    const master = found === null ? null : parseData(found.folder.data)
    const bytes = project.files().get(`${folder}/data.json`)
    const copy = bytes === undefined ? null : parseData(new TextDecoder().decode(bytes))
    const want = typeof master?.version === 'string' ? master.version : undefined
    const have = typeof copy?.version === 'string' ? copy.version : undefined
    if (compareVersions(have, want) >= 0) return
    const label = prefabName(master, name)
    throw new Error(`${importer} needs ${label} ${String(want)}; this scene's copy in ${folder} is ${have ?? 'older'}. Update ${label} first.`)
  }

  // Which project folders are copies of which built-ins, by data.json id.
  async function builtinCopies(project: ProjectFiles): Promise<Map<string, string>> {
    const byId = new Map<unknown, string>()
    for (const folder of await trees.builtin.folders()) byId.set(parseData(folder.data)?.id, folder.name)
    const copies = new Map<string, string>()
    const files = project.files()
    for (const name of projectFolders(files)) {
      const bytes = files.get(`${PROJECT_PREFAB_DIR}/${name}/data.json`)
      const builtin = bytes === undefined ? undefined : byId.get(parseData(new TextDecoder().decode(bytes))?.id)
      if (builtin !== undefined) copies.set(`${PROJECT_PREFAB_DIR}/${name}`, builtin)
    }
    return copies
  }

  return {
    builtinCopies,

    async list(): Promise<PrefabLibraryEntry[]> {
      const builtins = await entries('builtin', trees.builtin)
      const user = trees.user()
      if (user === null) return builtins
      try {
        return [...builtins, ...(await entries('user', user))]
      } catch (error) {
        console.warn('[editor] your prefab library could not be read', error)
        return builtins
      }
    },

    copyIn: (ref: string, project: ProjectFiles) => copyIn(ref, project, new Map()),

    async updateCopy(ref: string, project: ProjectFiles): Promise<string | null> {
      const found = await find(ref)
      if (found === null) return null
      const existing = projectFolderForId(project.files(), parseData(found.folder.data)?.id)
      if (existing === null) return null
      await land(found.tree, found.folder, existing, project, new Map([[found.folder.name, existing]]))
      return existing
    }
  }
}
