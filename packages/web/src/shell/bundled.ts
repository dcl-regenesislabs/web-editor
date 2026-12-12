// Files shipped inside the bundle: the Blank starter every new scene is made from (packages/kit's template, read
// at build time) and the SDK runtime's type declarations.

const BLANK_ROOT = '../../../kit/templates/blank/'
// its models are binary: they are published beside the bundle and fetched (template-models.ts)
const BLANK_SOURCES = import.meta.glob<string>(['../../../kit/templates/blank/**/*', '!**/*.glb'], {
  eager: true,
  query: '?raw',
  import: 'default'
})

export function blankFiles(): Map<string, Uint8Array> {
  const encoder = new TextEncoder()
  return new Map(Object.entries(BLANK_SOURCES).map(([path, text]) => [path.slice(BLANK_ROOT.length), encoder.encode(text)]))
}

// The code editor types console, fetch and the ~system modules from the
// project's node_modules/@dcl/js-runtime, and a project here has no node_modules.
const RUNTIME_ROOT = '../../../../node_modules/@dcl/js-runtime/'
const RUNTIME_TYPES = import.meta.glob<string>('../../../../node_modules/@dcl/js-runtime/*.d.ts', {
  eager: true,
  query: '?raw',
  import: 'default'
})

export function runtimeTypes(path: string): Uint8Array | undefined {
  const prefix = 'node_modules/@dcl/js-runtime/'
  const text = path.startsWith(prefix) ? RUNTIME_TYPES[RUNTIME_ROOT + path.slice(prefix.length)] : undefined
  return text === undefined ? undefined : new TextEncoder().encode(text)
}
