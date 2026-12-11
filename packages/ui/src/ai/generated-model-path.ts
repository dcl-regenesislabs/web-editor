const GENERATED = /^models\/([a-z0-9]+(?:-[a-z0-9]+)*)-([0-9a-f]{8})(?:-optimized-([0-9a-f]{64}))?\.glb$/

export function generatedModelPath(path: string) {
  const match = GENERATED.exec(path)
  if (!match || match[1].length > 60) return null
  const [, slug, hash, optimized] = match
  return { slug, hash, source: `models/${slug}-${hash}.glb`, optimized: optimized !== undefined }
}
