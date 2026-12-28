import { describe, expect, it, vi } from 'vitest'
import { createBrowserTools } from '../ai/tools'
import { createBuildTool } from './build-tool'

const COMPOSITE = 'assets/scene/main.composite'
const run = { reloaded: true, errors: [], serverErrors: [], check: { blockers: [], warnings: [] } }

// The project as the web shell holds it: writes queue on one chain, and the build reads the files.
function project() {
  const files = new Map<string, string>([[COMPOSITE, 'before the edit']])
  let writes: Promise<unknown> = Promise.resolve()
  const write = (path: string, content: string): void => {
    writes = writes.then(() => new Promise((resolve) => setTimeout(resolve, 5))).then(() => files.set(path, content))
  }
  return { files, write, writes: () => writes }
}

describe('the assistant build tool', () => {
  it('refreshes geometry before saving and compiling the edited scene, reporting the specific scripts', async () => {
    const events: string[] = []
    const build = createBuildTool({
      refreshModels: async (_, edited) => {
        if (edited) events.push('geometry')
        return ['models/src/bridge.js']
      },
      saveScene: async () => { events.push('save') },
      fileWrites: async () => {},
      vendorRuntime: async () => {},
      compile: async () => { events.push('compile'); return { ok: true, diagnostics: [] } },
      publish: async () => true,
      publishFailure: () => null,
      run: async () => run,
      mobilePreview: () => 'closed'
    })
    expect(await build(new AbortController().signal, { written: ['src/scripts/sceneDesign.ts'] }))
      .toMatchObject({ ok: true, rebuiltModels: ['models/src/bridge.js'] })
    expect(events).toEqual(['geometry', 'save', 'compile'])
  })

  it('compiles the edit the autosave was still holding', async () => {
    const { files, write, writes } = project()
    let built = ''
    const build = createBuildTool({
      // the debounced save, flushed: it queues the composite write
      saveScene: async () => write(COMPOSITE, 'after the edit'),
      fileWrites: writes,
      vendorRuntime: async () => {},
      compile: async () => {
        built = files.get(COMPOSITE) ?? ''
        return { ok: true, diagnostics: [] }
      },
      publish: async () => true,
      publishFailure: () => null,
      run: async () => run,
      mobilePreview: () => 'closed'
    })
    await expect(build(new AbortController().signal)).resolves.toMatchObject({ ok: true, run })
    expect(built).toBe('after the edit')
  })

  it('does not compile when the scene could not be saved', async () => {
    const compile = vi.fn(async () => ({ ok: true, diagnostics: [] }))
    const build = createBuildTool({
      saveScene: async () => { throw new Error('The scene could not be saved') },
      fileWrites: async () => {},
      vendorRuntime: async () => {},
      compile,
      publish: async () => true,
      publishFailure: () => null,
      run: async () => run,
      mobilePreview: () => 'closed'
    })
    await expect(build(new AbortController().signal)).rejects.toThrow('could not be saved')
    expect(compile).not.toHaveBeenCalled()
  })

  it('hands the run the build call\'s arguments, where the service names the models still being built', async () => {
    const seen: unknown[] = []
    const build = createBuildTool({
      saveScene: async () => {},
      fileWrites: async () => {},
      vendorRuntime: async () => {},
      compile: async () => ({ ok: true, diagnostics: [] }),
      publish: async () => true,
      publishFailure: () => null,
      run: async (args) => { seen.push(args); return run },
      mobilePreview: () => 'closed'
    })
    const tools = createBrowserTools({ files: () => new Map(), write: async () => {}, scene: vi.fn(), view: vi.fn(), build })
    const modelBuilds = { started: true, building: ['Stove'] }
    await tools({ kind: 'call', turnId: 'turn', callId: 'call', tool: 'build', args: { modelBuilds } }, new AbortController().signal)
    expect(seen).toEqual([{ modelBuilds }])
  })

  it('copies in the runtime modules after the queued writes and before compiling', async () => {
    const { write, writes } = project()
    const order: string[] = []
    const build = createBuildTool({
      saveScene: async () => write(COMPOSITE, 'after the edit'),
      fileWrites: async () => { await writes(); order.push('writes') },
      vendorRuntime: async () => { order.push('runtime') },
      compile: async () => { order.push('compile'); return { ok: true, diagnostics: [] } },
      publish: async () => true,
      publishFailure: () => null,
      run: async () => run,
      mobilePreview: () => 'closed'
    })
    await build(new AbortController().signal)
    expect(order).toEqual(['writes', 'runtime', 'compile'])
  })

  it('reloads the scene only once the preview serves the edit it compiled', async () => {
    const { files, write, writes } = project()
    let served = 'before the edit'
    let reloadedOn = ''
    const build = createBuildTool({
      saveScene: async () => write(COMPOSITE, 'after the edit'),
      fileWrites: writes,
      vendorRuntime: async () => {},
      compile: async () => ({ ok: true, diagnostics: [] }),
      publish: () => new Promise((resolve) => setTimeout(() => { served = files.get(COMPOSITE) ?? ''; resolve(true) }, 20)),
      publishFailure: () => null,
      run: async () => { reloadedOn = served; return run },
      mobilePreview: () => 'closed'
    })
    await expect(build(new AbortController().signal)).resolves.toMatchObject({ ok: true })
    expect(reloadedOn).toBe('after the edit')
  })

  it('does not run a build the preview failed to publish, and passes on the preview\'s reason', async () => {
    const reload = vi.fn(async () => run)
    const reason = 'Two files deploy as "src/game.ts"; scene file names are case-insensitive'
    const build = createBuildTool({
      saveScene: async () => {},
      fileWrites: async () => {},
      vendorRuntime: async () => {},
      compile: async () => ({ ok: true, diagnostics: [] }),
      publish: async () => false,
      publishFailure: () => reason,
      run: reload,
      mobilePreview: () => 'closed'
    })
    await expect(build(new AbortController().signal)).resolves.toMatchObject({
      ok: false,
      diagnostics: [{ severity: 'error', message: expect.stringContaining(reason) }]
    })
    expect(reload).not.toHaveBeenCalled()
  })
})
