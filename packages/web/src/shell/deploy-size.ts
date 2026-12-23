import { contentKey, publishedPaths } from './published-paths'

// What a publish would upload: the bytes once per content, as publishing stores identical files once, and every
// path as a file, as the deployment's content list and its file limit count them. `sizes` is each of those paths
// with its own bytes, so two paths holding the same content both show there; `contents` says which paths do.
export async function publishedSize(
  files: Map<string, Uint8Array>
): Promise<{ bytes: number; files: number; sizes: Map<string, number>; contents: Map<string, string> }> {
  const kept = await publishedPaths(files)
  const unique = new Map<string, number>()
  const sizes = new Map<string, number>()
  const contents = new Map<string, string>()
  for (const path of kept) {
    const bytes = files.get(path)
    if (bytes === undefined) continue
    const key = await contentKey(bytes)
    unique.set(key, bytes.byteLength)
    sizes.set(path, bytes.byteLength)
    contents.set(path, key)
  }
  return { bytes: [...unique.values()].reduce((total, size) => total + size, 0), files: sizes.size, sizes, contents }
}
