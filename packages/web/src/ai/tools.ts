import { createFileTools, isFileTool, sameBytes, type FileReads } from '@ui/ai/file-tools'
import ts from 'typescript'
import { ASSISTANT_MAX_FILE_BYTES, object, type BrowserToolCall } from '@dcl-editor/contract'
import { sceneInspection } from './scene-inspection'
import { motionEvidence } from './motion-evidence'
import { runtimeMaster, runtimeMasterPath } from '@ui/prefabs/runtime-masters'
import { viewRequest, type ViewRequest } from '@ui/ai/view-request'

export interface BrowserProject {
  files(): ReadonlyMap<string, Uint8Array>
  write(path: string, bytes: Uint8Array, expected: Uint8Array | null, signal: AbortSignal): Promise<void>
  scene(request: unknown, signal: AbortSignal): Promise<unknown>
  build(signal: AbortSignal, args: Record<string, unknown>): Promise<unknown>
  playtest?(request: Record<string, unknown>, signal: AbortSignal): Promise<unknown>
  // the screen UI as laid out on the desktop canvas or a phone's, with a picture; with check, every
  // screen state measured on a phone and checked against the layout and touch rules
  uiLayout?(request: Record<string, unknown>, signal: AbortSignal, sources?: () => Promise<ReadonlyMap<string, Uint8Array>>): Promise<unknown>
  assets?(request: Record<string, unknown>, signal: AbortSignal): Promise<unknown>
  // a picture of the viewport: from the free camera placed at `from`, or framed on an entity, or as is
  view(request: ViewRequest, signal: AbortSignal): Promise<unknown>
  // when a turn ends, however it ended
  turnEnded?(): Promise<void>
  // after a successful write
  written?(path: string, content: string): Promise<void>
}

export { sameBytes }

function parseRequest(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('Invalid scene request.')
  }
}

function needsJsxFactory(source: ts.SourceFile, config?: Uint8Array): boolean {
  if (!source.fileName.endsWith('.tsx') || /@jsx(?:Runtime|ImportSource)?\s/.test(source.text)) return false
  if (config) {
    const options = ts.parseConfigFileTextToJson('tsconfig.json', new TextDecoder().decode(config)).config?.compilerOptions
    if (options?.jsx && options.jsx !== 'react') return false
    if (options?.jsxFactory && options.jsxFactory !== 'ReactEcs.createElement') return false
  }
  let jsx = false
  function mentionsFactory(node: ts.Node): boolean {
    if (ts.isIdentifier(node) && node.text === 'ReactEcs') return true
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) jsx = true
    return ts.forEachChild(node, mentionsFactory) === true
  }
  return !mentionsFactory(source) && jsx
}

function newScriptImports(path: string, content: string, existing: ReadonlyMap<string, Uint8Array>): string {
  if (!/^src\/scripts\/[\w-]+\.tsx?$/.test(path) || content.length > ASSISTANT_MAX_FILE_BYTES) return content
  if (!content.includes('../runtime/') && !path.endsWith('.tsx')) return content
  const source = ts.createSourceFile(path, content, ts.ScriptTarget.Latest)
  let result = content
  for (const statement of [...source.statements].reverse()) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue
    const spec = statement.moduleSpecifier
    if (!spec || !ts.isStringLiteral(spec)) continue
    const match = /^\.\.\/runtime\/((?:pure\/)?[\w-]+)$/.exec(spec.text)
    if (!match || runtimeMaster(runtimeMasterPath(match[1] + '.ts')) === null) continue
    const custom = 'src/runtime/' + match[1]
    if (['.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js', '/index.jsx'].some(ext => existing.has(custom + ext))) continue
    const start = spec.getStart(source) + 1
    if (content.startsWith('../runtime/', start)) result = result.slice(0, start) + result.slice(start + 1)
  }
  return needsJsxFactory(source, existing.get('tsconfig.json')) ? "import ReactEcs from '@dcl/sdk/react-ecs'\n" + result : result
}

export function createBrowserTools(project: BrowserProject, reads?: FileReads) {
  const prefix = 'src/scripts/runtime/'
  const files = createFileTools({
    paths: async () => [...project.files().keys()],
    read: async (path) => {
      const file = project.files().get(path)
      if (file !== undefined || !path.startsWith(prefix)) return file
      // A new project vendors a runtime module only after the first script imports it.
      const source = runtimeMaster(path.slice(prefix.length))
      return source === null ? undefined : new TextEncoder().encode(source)
    },
    write: (path, bytes, expected, signal) => project.write(path, bytes, expected, signal),
    ...(project.written === undefined ? {} : { written: project.written })
  }, reads)
  return async (call: BrowserToolCall, signal: AbortSignal): Promise<string> => {
    signal.throwIfAborted()
    const { tool, args } = call
    if (tool === 'playtest') {
      if (project.playtest === undefined) throw new Error('Playtesting requires an updated editor.')
      return JSON.stringify(await project.playtest(args, signal))
    }
    if (tool === 'ui_layout') {
      if (project.uiLayout === undefined) throw new Error('Measuring the UI requires an updated editor.')
      return JSON.stringify(await project.uiLayout(args, signal))
    }
    if (tool === 'mobile_check') {
      if (project.uiLayout === undefined) throw new Error('The mobile check requires an updated editor.')
      return JSON.stringify(await project.uiLayout({ check: true }, signal, async () => project.files()))
    }
    if (tool === 'asset_request') {
      if (project.assets === undefined) throw new Error('Asset tools require an updated editor.')
      return JSON.stringify(await project.assets(args, signal))
    }
    if (tool === 'build') {
      const result = await project.build(signal, args)
      if ((args.reviewMotion === true || args.reviewArt === true) && object(result) && result.ok === true) {
        const snapshot = project.files()
        return JSON.stringify({
          ...result,
          ...(args.reviewMotion === true ? { avatarMotion: motionEvidence(snapshot) } : {}),
          ...(args.reviewArt === true ? { art: sceneInspection(snapshot, args.opening) } : {})
        })
      }
      return JSON.stringify(result)
    }
    if (tool === 'view') {
      return JSON.stringify(await project.view(viewRequest(args), signal))
    }
    if (tool === 'scene_request') {
      // some models send the request object as JSON text
      return JSON.stringify(await project.scene(typeof args.request === 'string' ? parseRequest(args.request) : args.request, signal))
    }
    if (!isFileTool(tool)) throw new Error('Unknown browser tool.')
    if (tool === 'read_file' && typeof args.path === 'string' && args.path.startsWith(prefix) && !project.files().has(args.path)) {
      const rel = args.path.slice(prefix.length)
      const path = prefix + runtimeMasterPath(rel.includes('.') ? rel : `${rel}.ts`)
      return files(tool, { ...args, path }, signal)
    }
    if (tool === 'write_file' && args.revision === null && typeof args.path === 'string' && typeof args.content === 'string') {
      const content = newScriptImports(args.path, args.content, project.files())
      return files(tool, { ...args, content }, signal)
    }
    return files(tool, args, signal)
  }
}
