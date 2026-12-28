import { publishedFiles } from './published-files'
import { contentKey } from './published-paths'

// Count each deployed path, but only pay for each distinct payload once.
export async function publishedSize(
  files: Map<string, Uint8Array>
): Promise<{ bytes: number; files: number; sizes: Map<string, number>; contents: Map<string, string> }> {
  const kept = await publishedFiles(files)
  const unique = new Map<string, number>()
  const sizes = new Map<string, number>()
  const contents = new Map<string, string>()
  for (const [path, bytes] of kept) {
    const key = await contentKey(bytes)
    unique.set(key, bytes.byteLength)
    sizes.set(path, bytes.byteLength)
    contents.set(path, key)
  }
  return { bytes: [...unique.values()].reduce((total, size) => total + size, 0), files: sizes.size, sizes, contents }
}
