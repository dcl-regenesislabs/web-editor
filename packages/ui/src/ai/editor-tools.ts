import { readOptionalProjectFile } from '../engine/read-project-file'
// The editor tools as the desktop assistant reaches them: the editor's MCP server in the main
// process forwards each call here. The web assistant runs the same modules through its browser
// tools (packages/web/src/ai/tools.ts), with the browser project as the files.
import type { EditorToolCall, EditorToolName } from '@dcl-editor/contract'
import { modelBuildsArg, runFreshBuild, saveBeforeBuild } from '../actions/verify-build'
import { dataLayerListFiles, dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import { awaitFreshBundle, currentSceneHealth } from '../features/editor/scene-health'
import { log } from '../log'
import { ensureScriptRuntime } from '../prefabs/generate'
import { createAssetRequests } from './assets'
import { refreshWrittenScript } from './attach'
import { createFileTools, isFileTool, sameBytes, type ProjectFiles } from './file-tools'
import { setLibraryBytes } from './library-bytes'
import { browserSceneRequest } from './scene'
import { materialFile } from '../three/materials'
import { soundFile } from '../sounds'
import { avatarAnimations, animationPath } from '../avatar-animations'
import { leavePhone, playtest, stopPlay } from './playtest'
import { uiLayout } from './ui-layout'
import type { SceneSdk } from './ui-measure'
import { launchParam } from '../boot/launch-params'
import { captureView, viewRequest } from './view'

// The project on disk, through the scene's data layer: a write lands like a save and starts a rebuild.
const disk: ProjectFiles = {
  paths: () => dataLayerListFiles(),
  read: readOptionalProjectFile,
  write: async (path, bytes, expected) => {
    if (!sameBytes(await readOptionalProjectFile(path), expected)) throw new Error('This file changed since you read it: read it again.')
    await dataLayerSaveFileBytes(path, bytes)
  },
  written: refreshWrittenScript
}
// kept across turns: a write still has to name the revision its own conversation read
const fileTools = createFileTools(disk)

async function diskSources(): Promise<ReadonlyMap<string, Uint8Array>> {
  const paths = (await dataLayerListFiles()).filter((path) => /\.tsx?$/.test(path))
  const read = await Promise.all(paths.map(async (path) => [path, await readOptionalProjectFile(path)] as const))
  return new Map(read.filter((entry): entry is readonly [string, Uint8Array] => entry[1] !== undefined))
}

// A desktop scene builds with the SDK in its own node_modules, which may predate elementId.
async function sceneSdk(): Promise<SceneSdk | null> {
  const probe = window.editorShell?.sdkCapability
  const dir = launchParam('project')
  if (probe === undefined || dir === null) return null
  try {
    const cap = await probe(dir)
    return cap.installed && cap.uiElementId !== undefined ? { elementId: cap.uiElementId, ...(cap.version === undefined ? {} : { version: cap.version }) } : null
  } catch (e) {
    log.warn('sdk capability probe failed', e)
    return null
  }
}

// the dev server notices a saved file within this and starts rebuilding
const BUILD_NOTICE_MS = 1500

// Desktop builds on save: wait for the rebuild the assistant's last edits started, then run the new
// bundle once the way the web build does.
async function desktopBuild(signal: AbortSignal, args: Record<string, unknown>): Promise<unknown> {
  await saveBeforeBuild()
  // the runtime modules a script imports are otherwise only copied in when the turn ends or the composite changes.
  // Before the wait: these writes start the rebuild awaitFreshBundle waits for.
  await ensureScriptRuntime()
  await new Promise((resolve) => setTimeout(resolve, BUILD_NOTICE_MS))
  await awaitFreshBundle()
  signal.throwIfAborted()
  const health = currentSceneHealth()
  if (health?.kind === 'build') return { ok: false, diagnostics: health.lines }
  const run = await runFreshBuild(stopPlay, modelBuildsArg(args))
  signal.throwIfAborted()
  return { ok: true, diagnostics: [], run }
}

// The files asset_request reads, from disk for this call: prefab data and guides, and the model asked about.
async function assetFiles(args: Record<string, unknown>): Promise<Map<string, Uint8Array>> {
  const animation = avatarAnimations.find(entry => entry.ref === args.ref)
  const animationFile = animation === undefined ? null : animationPath(animation)
  const wanted = (await dataLayerListFiles()).filter((path) =>
    /^custom\/[^/]+\/(data\.json|ai\.md)$/.test(path) || path === args.path || path === animationFile)
  return new Map(await Promise.all(wanted.map(async (path) => [path, await dataLayerReadFileBytes(path)] as const)))
}

function sceneRequest(value: unknown): unknown {
  if (typeof value !== 'string') return value
  // some models send the request object as JSON text
  try {
    return JSON.parse(value)
  } catch {
    throw new Error('Invalid scene request.')
  }
}

export async function runEditorTool(name: EditorToolName, args: Record<string, unknown>, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted()
  if (name === 'view') return JSON.stringify(await captureView(viewRequest(args), signal))
  if (name === 'playtest') return JSON.stringify(await playtest(args, signal))
  if (name === 'ui_layout') return JSON.stringify(await uiLayout(args, signal, undefined, sceneSdk))
  if (name === 'mobile_check') return JSON.stringify(await uiLayout({ check: true }, signal, diskSources, sceneSdk))
  if (isFileTool(name)) return fileTools(name, args, signal)
  if (name === 'build') return JSON.stringify(await desktopBuild(signal, args))
  // scene.json (parcels, permissions, the thumbnail) is the web host's to edit; here it answers so
  if (name === 'scene_request') return JSON.stringify(await browserSceneRequest(sceneRequest(args.request), signal))
  const files = await assetFiles(args)
  return JSON.stringify(await createAssetRequests({ files: () => files, write: async (path, bytes, expected, signal) => {
    signal.throwIfAborted()
    await disk.write(path, bytes, expected, signal)
  } })(args, signal))
}

function library(bytes: Uint8Array | undefined): Uint8Array<ArrayBuffer> {
  if (bytes === undefined) throw new Error('The shared library is not available here.')
  return new Uint8Array(bytes)
}

// Desktop: answer the main process's forwarded calls, and leave the phone when a turn ends.
export function installEditorToolBridge(): void {
  const shell = window.editorShell
  if (shell?.onEditorToolCall === undefined || shell.editorToolResult === undefined) return
  const answer = shell.editorToolResult
  setLibraryBytes({
    material: async (name, map) => library(await shell.libraryFile?.(materialFile(name, map))),
    sound: async (name) => library(await shell.libraryFile?.(soundFile(name))),
    iconIndex: async () => library(await shell.libraryFile?.('icons/icons.index.json')),
    iconBlock: async (offset, length) => library(await shell.libraryFileRange?.('icons/icons.pack', offset, length))
  })
  const running = new Map<string, AbortController>()
  shell.onEditorToolCall((call: EditorToolCall) => {
    if ('cancel' in call) {
      running.get(call.id)?.abort()
      return
    }
    const controller = new AbortController()
    running.set(call.id, controller)
    runEditorTool(call.name, call.args, controller.signal)
      .then((text) => answer(call.id, { ok: true, text }))
      .catch((e: unknown) => answer(call.id, { ok: false, message: e instanceof Error ? e.message : String(e) }))
      .catch((e: unknown) => log.warn('engine tool answer failed', e))
      .finally(() => running.delete(call.id))
  })
  shell.onAiEvent?.((e) => {
    if (e.kind === 'done') leavePhone().catch((err: unknown) => log.warn('leaving the phone canvas failed', err))
  })
}
