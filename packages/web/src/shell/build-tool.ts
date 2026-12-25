// The assistant's build tool: compile the open project's files and run the result once.
import type { BuildDiagnostic } from '@dcl-editor/scene-compiler'
import { SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import type { BuildRun } from '@ui/actions/verify-build'

export interface BuildToolDeps {
  refreshModels?(signal: AbortSignal, designEdited: boolean): Promise<string[]>
  // writes the edits still waiting in the autosave's debounce
  saveScene(): Promise<void>
  // resolves once every queued file write has landed in the project
  fileWrites(): Promise<unknown>
  // copies in the runtime modules the scripts import; after the writes, so it sees the script this build compiles
  vendorRuntime(): Promise<unknown>
  compile(): Promise<{ ok: boolean; diagnostics: BuildDiagnostic[] }>
  // resolves once the preview serves every write so far, false when its build failed. The compile publishes nothing,
  // and the scene reloads from the preview: a reload before this runs the files from before the build.
  publish(): Promise<boolean>
  // why the preview's last build failed, if one did
  publishFailure(): string | null
  // with the build call's arguments, where the assistant service names the models still being built
  run(args: Record<string, unknown>): Promise<BuildRun>
  mobilePreview(): unknown
}

export function createBuildTool(deps: BuildToolDeps): (signal: AbortSignal, args?: Record<string, unknown>) => Promise<unknown> {
  return async (signal, args = {}) => {
    signal.throwIfAborted()
    const rebuiltModels = await deps.refreshModels?.(signal, Array.isArray(args.written) && args.written.includes(SCENE_DESIGN_PATH))
    signal.throwIfAborted()
    // the save is itself a file write: it has to be queued before the queue is awaited
    await deps.saveScene()
    await deps.fileWrites()
    await deps.vendorRuntime()
    const result = await deps.compile()
    signal.throwIfAborted()
    if (!result.ok) return { ok: false, diagnostics: result.diagnostics, mobilePreview: deps.mobilePreview() }
    if (!(await deps.publish())) {
      const reason = deps.publishFailure()
      const message = 'The preview did not take this build, so the scene still runs the one before. ' +
        (reason === null ? 'Build again.' : `It failed with: ${reason}. If the cause is in the project's files, fix it; otherwise build again.`)
      return { ok: false, diagnostics: [...result.diagnostics, { severity: 'error', message }], mobilePreview: deps.mobilePreview() }
    }
    signal.throwIfAborted()
    // compiled is not working: run it once and report what it printed
    const run = await deps.run(args)
    signal.throwIfAborted()
    return { ok: true, diagnostics: result.diagnostics, run, mobilePreview: deps.mobilePreview(),
      ...(rebuiltModels?.length ? { rebuiltModels } : {}) }
  }
}
