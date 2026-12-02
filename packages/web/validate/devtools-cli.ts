import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { PreviewConnection } from './preview-cdp.mjs'

const run = promisify(execFile)
type JobResult<T> = { status: 'pending' } | { status: 'missing' } | { status: 'done'; value: T } | { status: 'failed'; error: string }
export function connectDevtoolsCli(options: { cli: string; pageId: string; canvasUid?: string; timeoutMs?: number }): PreviewConnection {
  const lifetime = new AbortController()
  return {
    async evaluate<T, A>(fn: (arg: A) => T | Promise<T>, arg?: A): Promise<T> {
      lifetime.signal.throwIfAborted()
      const id = randomUUID()
      const dir = await fs.mkdtemp(path.join(tmpdir(), 'editor-benchmark-'))
      const deadline = Date.now() + (options.timeoutMs ?? 15 * 60_000)
      const prefix = options.canvasUid ? '(canvas) => { const window = canvas.ownerDocument.defaultView;' : '() => { const window = globalThis;'
      let sequence = 0
      const invoke = async <R>(body: string): Promise<R> => {
        lifetime.signal.throwIfAborted()
        const call = path.join(dir, `call-${++sequence}.js`), output = path.join(dir, `result-${sequence}.json`)
        await fs.writeFile(call, `${prefix}${body}}`)
        const { stdout, stderr } = await run(process.execPath, [options.cli, 'evaluate_script', '--pageId', options.pageId,
          ...(options.canvasUid ? ['--args', options.canvasUid] : []), '--sourcePath', call, '--filePath', output, '--waitForStableDom', 'false'],
          { timeout: Math.max(1, Math.min(70_000, deadline - Date.now())), signal: lifetime.signal, maxBuffer: 1024 * 1024 })
        const text = await fs.readFile(output, 'utf8').catch(() => {
          throw new Error(`DevTools returned no result: ${[stdout, stderr].filter(Boolean).join('\n').trim().slice(-4000) || 'no diagnostic output'}`)
        })
        return JSON.parse(text) as R
      }
      let launchError: unknown
      try {
        // Short requests retain one browser operation across lost observations.
        try {
          await invoke(`const jobs = window.__editorBenchmarkJobs ??= new Map();
            const record = { status: 'pending' }; jobs.set(${JSON.stringify(id)}, record);
            Promise.resolve().then(() => (${fn.toString()})(${JSON.stringify(arg) ?? ''})).then(
              value => Object.assign(record, { status: 'done', value }),
              error => Object.assign(record, { status: 'failed', error: error instanceof Error ? error.stack ?? error.message : String(error) }));
            return { started: true };`)
        } catch (error) {
          lifetime.signal.throwIfAborted()
          launchError = error
          console.warn(`DevTools launch response lost for ${id}; observing the same operation: ${String(error)}`)
        }
        let lastError: unknown = launchError
        while (Date.now() < deadline) {
          lifetime.signal.throwIfAborted()
          let current: JobResult<T> | undefined
          try {
            current = await invoke<JobResult<T>>(`return window.__editorBenchmarkJobs?.get(${JSON.stringify(id)}) ?? { status: 'missing' };`)
          } catch (error) {
            lifetime.signal.throwIfAborted()
            lastError = error
          }
          if (current?.status === 'missing') throw new Error(`Browser operation ${id} is missing; the page may have reloaded. ${launchError ? String(launchError) : 'Do not replay it without checking the scene.'}`)
          if (current?.status === 'done' || current?.status === 'failed') {
            try { await invoke(`window.__editorBenchmarkJobs.delete(${JSON.stringify(id)}); return true;`) }
            catch (error) { console.warn(`Could not release completed browser operation ${id}: ${String(error)}`) }
            if (current.status === 'failed') throw new Error(current.error)
            return current.value
          }
          await new Promise<void>((resolve, reject) => {
            const finish = () => { lifetime.signal.removeEventListener('abort', abort); resolve() }
            const timer = setTimeout(finish, Math.max(1, Math.min(1000, deadline - Date.now())))
            const abort = () => { clearTimeout(timer); reject(lifetime.signal.reason) }
            lifetime.signal.addEventListener('abort', abort, { once: true })
          })
        }
        throw new Error(`Still waiting for browser operation ${id}; it may still be running. Do not replay it. ${lastError ? String(lastError) : ''}`)
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    },
    close(): void { lifetime.abort(new Error('Browser observation closed; pending operations were not cancelled or replayed.')) }
  }
}
