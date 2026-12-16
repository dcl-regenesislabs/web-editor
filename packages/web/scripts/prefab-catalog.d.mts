export function sri(bytes: Uint8Array): string
export function writePrefabCatalog(src: string, out: string, recipes?: ReadonlyArray<{
  slug: string; id: string; name: string; description: string; tags: string[]; model: string; style: string
}>): { file: string; integrity: string }
