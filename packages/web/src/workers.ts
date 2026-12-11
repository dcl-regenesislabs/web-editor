import { fetchVerified, type SceneBuilderOptions } from '@dcl-editor/scene-compiler'

// sha384 of every file the package fetches next to editor.js, written into this
// bundle at build time (scripts/build.mjs): editor.js's own integrity covers them
declare const __EDITOR_FILE_INTEGRITY__: Readonly<Record<string, string>>
// the build writes the hashes in at one place only
const INTEGRITY = __EDITOR_FILE_INTEGRITY__

export type SceneCompilerFiles = Pick<SceneBuilderOptions, 'workerUrl' | 'wasmUrl' | 'snapshotUrl' | 'integrity'>

export function fileIntegrity(file: string): string {
  const integrity = INTEGRITY[file]
  if (integrity === undefined) throw new Error(`${file} is not one of the editor's published files`)
  return integrity
}

/** The published files under a folder, such as a template's prebuilt models. */
export function publishedFiles(folder: string): string[] {
  return Object.keys(INTEGRITY).filter((file) => file.startsWith(folder))
}

export function sceneCompilerFiles(editorBase: string): SceneCompilerFiles {
  const at = (file: string): string => new URL(`scene-compiler/${file}`, editorBase).href
  return {
    workerUrl: at('worker.js'),
    wasmUrl: at('esbuild.wasm'),
    snapshotUrl: at('sdk-snapshot.json'),
    integrity: {
      worker: fileIntegrity('scene-compiler/worker.js'),
      wasm: fileIntegrity('scene-compiler/esbuild.wasm'),
      snapshot: fileIntegrity('scene-compiler/sdk-snapshot.json')
    }
  }
}

export function threeWorkerSource(editorBase: string, file = 'three/worker.js'): () => Promise<string> {
  let text: Promise<string> | null = null
  return async () => {
    text ??= fetchVerified(new URL(file, editorBase).href, fileIntegrity(file), file).then((response) => response.text())
    text.catch(() => { text = null })
    return await text
  }
}
