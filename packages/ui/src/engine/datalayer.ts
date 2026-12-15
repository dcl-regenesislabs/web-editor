// The project store the editor reads and writes the scene's files through: the
// data-layer methods the official inspector uses (saveFile, getFile, ...), handed
// in by the hosting page. Paths are relative to the scene project root.
type SaveFileRequest = { path: string; content: Uint8Array }
type GetFileRequest = { path: string }
type GetFileResponse = { content: Uint8Array }
type RemoveFilesRequest = { filePaths: string[] }
type RemoveFilesResponse = { success: string[]; failed: string[] }
type GetFilesSizesRequest = { path: string; ignore: string[] }
type GetFilesSizesResponse = { files: Array<{ path: string }> }

export type DataLayerClient = {
  readonly realm?: string | null
  saveFile: (req: SaveFileRequest) => Promise<unknown>
  getFile: (req: GetFileRequest) => Promise<GetFileResponse>
  removeFiles: (req: RemoveFilesRequest) => Promise<RemoveFilesResponse>
  getFilesSizes: (req: GetFilesSizesRequest) => Promise<GetFilesSizesResponse>
}

let availableFlag: boolean | null = null // null = not probed yet

let provided: DataLayerClient | null = null
export function setDataLayerClient(client: DataLayerClient | null): void {
  provided = client
  availableFlag = null
}

// Hosted projects switch stores without navigating the page.
export function dataLayerRealm(): string | null {
  return provided?.realm ?? new URLSearchParams(window.location.search).get('realm')
}

function getClient(): Promise<DataLayerClient> {
  if (provided !== null) return Promise.resolve(provided)
  return Promise.reject(new Error('no project store'))
}

// Probe once at boot so the UI can show whether auto-save is possible.
export async function probeDataLayer(): Promise<boolean> {
  try {
    await getClient()
    availableFlag = true
  } catch {
    availableFlag = false
  }
  return availableFlag
}

export function dataLayerAvailable(): boolean | null {
  return availableFlag
}

export async function dataLayerSaveFile(path: string, content: string): Promise<void> {
  await dataLayerSaveFileBytes(path, new TextEncoder().encode(content))
}

// Monotonic write counter. Anything that caches a read of the project keys on
// this so a write to a file it already listed invalidates the cache — a file
// LIST is unchanged when only a file's CONTENT changed, which is exactly how a
// fixed blocker kept reporting itself for the rest of a TTL.
let writeTick = 0

export function dataLayerWriteTick(): number {
  return writeTick
}

// the tick of the last write or removal of one path, so a cache can drop just that file
const pathTicks = new Map<string, number>()
export function dataLayerPathTick(path: string): number {
  return pathTicks.get(path) ?? 0
}
const writeListeners = new Set<(paths: string[]) => void>()
export function onDataLayerWrite(listener: (paths: string[]) => void): () => void {
  writeListeners.add(listener)
  return () => writeListeners.delete(listener)
}
function touched(paths: string[]): void {
  writeTick += 1
  for (const path of paths) pathTicks.set(path, writeTick)
  for (const listener of writeListeners) listener(paths)
}

export async function dataLayerSaveFileBytes(path: string, content: Uint8Array, beforeWrite?: () => void): Promise<void> {
  const client = await getClient()
  // a rejected write (bad path, locked file) does not mark the store unavailable:
  // that latched false for the session, silently disabling autosave and the script UI
  beforeWrite?.()
  await client.saveFile({ path, content })
  touched([path])
  availableFlag = true
}

// Read a project file (path relative to the scene project root). Rejects if the
// data-layer is unreachable or the file doesn't exist.
export async function dataLayerReadFile(path: string): Promise<string> {
  return new TextDecoder().decode(await dataLayerReadFileBytes(path))
}

// Raw bytes — for anything that isn't text (images), where decoding as UTF-8
// would corrupt the content.
export async function dataLayerReadFileBytes(path: string): Promise<Uint8Array> {
  const client = await getClient()
  const { content } = await client.getFile({ path })
  return content
}

// List every file in the scene project, recursively, as project-root-relative
// paths — the same space saveFile/getFile use. The server already skips .git and
// node_modules; `ignore` adds to that. Rejects when the data layer is unreachable
// (the caller shows a retry, rather than the whole script UI going dark).
// Separators are normalized to '/': a Windows data-layer server may list with
// backslashes, and these paths flow verbatim into GltfContainer.src and the
// prefab-folder discovery, both of which assume posix.
export async function dataLayerListFiles(ignore: string[] = []): Promise<string[]> {
  const client = await getClient()
  const { files } = await client.getFilesSizes({ path: '', ignore })
  return files.map((f) => f.path.replace(/\\/g, '/')).filter((p) => p !== '')
}

// Delete a project file. Resolves false if the server reports the delete failed.
export async function dataLayerRemoveFile(path: string): Promise<boolean> {
  const client = await getClient()
  const { failed } = await client.removeFiles({ filePaths: [path] })
  touched([path])
  return !failed.includes(path)
}

// Delete several files in one round trip; resolves the paths the server refused.
export async function dataLayerRemoveFiles(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return []
  const client = await getClient()
  const { failed } = await client.removeFiles({ filePaths: paths })
  touched(paths)
  return failed
}
