import { publishedFiles } from './published-files'
import { contentKey } from './published-paths'

// What a publish would upload: the bytes once per content, as publishing stores identical files once, and every
// path as a file, as the deployment's content list and its file limit count them.
export async function publishedSize(files: Map<string, Uint8Array>): Promise<{ bytes: number; files: number }> {
  const kept = await publishedFiles(files)
  const unique = new Map<string, number>()
  for (const bytes of kept.values()) unique.set(await contentKey(bytes), bytes.byteLength)
  return { bytes: [...unique.values()].reduce((total, size) => total + size, 0), files: kept.size }
}
