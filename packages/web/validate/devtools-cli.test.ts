import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectDevtoolsCli } from './devtools-cli'

const fake = vi.hoisted(() => ({
  files: new Map<string, string>(),
  page: {} as Record<string, unknown>,
  run: vi.fn(),
  dropped: new Set<string>()
}))
vi.mock('node:child_process', () => ({ execFile: Object.assign(vi.fn(), { [Symbol.for('nodejs.util.promisify.custom')]: fake.run }) }))
vi.mock('node:fs/promises', () => ({ default: {
  mkdtemp: vi.fn(async () => '/test/browser-call'),
  writeFile: vi.fn(async (file: string, text: string) => { fake.files.set(file, text) }),
  readFile: vi.fn(async (file: string) => {
    const value = fake.files.get(file)
    if (value === undefined) throw new Error('Missing output')
    return value
  }),
  rm: vi.fn(async () => {})
} }))

beforeEach(() => {
  vi.useFakeTimers()
  fake.files.clear()
  fake.dropped.clear()
  fake.page = { executions: 0, completed: 0 }
  fake.run.mockReset().mockImplementation(async (_command: string, args: string[]) => {
    const source = fake.files.get(args[args.indexOf('--sourcePath') + 1])!
    const operation = source.includes('jobs.set(') ? 'launch' : source.includes('.delete(') ? 'release' : 'poll'
    const execute = runInNewContext(source, { globalThis: fake.page, setTimeout, Promise, Map, Error }) as (canvas?: unknown) => Promise<unknown> | unknown
    const value = await execute(args.includes('--args') ? { ownerDocument: { defaultView: fake.page } } : undefined)
    if (fake.dropped.delete(operation)) throw new Error('Timeout waiting for daemon response')
    fake.files.set(args[args.indexOf('--filePath') + 1], JSON.stringify(value))
    return { stdout: '', stderr: '' }
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const options = { cli: '/test/devtools.js', pageId: '2', canvasUid: '2_1' }
function delayedAction() {
  const page = window as unknown as { executions: number; completed: number }
  page.executions++
  return new Promise<number>(resolve => setTimeout(() => { resolve(++page.completed) }, 61_000))
}

it('retrieves a long operation once despite lost launch and poll responses', async () => {
  fake.dropped.add('launch')
  fake.dropped.add('poll')
  const connection = connectDevtoolsCli(options)
  const result = connection.evaluate(delayedAction)
  await Promise.all([expect(result).resolves.toBe(1), vi.advanceTimersByTimeAsync(62_000)])
  expect(fake.page.executions).toBe(1)
  expect((fake.page.__editorBenchmarkJobs as Map<string, unknown>).size).toBe(0)
  connection.close()
})

it('reports browser errors without replaying the operation', async () => {
  const connection = connectDevtoolsCli(options)
  await expect(connection.evaluate(() => { throw new Error('Scene action failed') })).rejects.toThrow('Scene action failed')
  expect((fake.page.__editorBenchmarkJobs as Map<string, unknown>).size).toBe(0)
  connection.close()
})

it('reports a missing operation after a page reload without relaunching', async () => {
  const connection = connectDevtoolsCli(options)
  const result = expect(connection.evaluate(delayedAction)).rejects.toThrow('missing')
  await vi.advanceTimersByTimeAsync(500)
  const firstPage = fake.page
  fake.page = {}
  await vi.advanceTimersByTimeAsync(1000)
  await result
  expect(firstPage.executions).toBe(1)
  expect(fake.page.executions).toBeUndefined()
  connection.close()
})

it.each(['close', 'deadline'] as const)('ends observation honestly on %s while browser work can continue', async mode => {
  const connection = connectDevtoolsCli({ ...options, timeoutMs: 2000 })
  const result = expect(connection.evaluate(delayedAction)).rejects.toThrow(mode === 'close' ? 'not cancelled or replayed' : 'may still be running')
  await vi.advanceTimersByTimeAsync(1000)
  if (mode === 'close') connection.close()
  await vi.advanceTimersByTimeAsync(2000)
  await result
  expect(fake.page.executions).toBe(1)
  expect(fake.page.completed).toBe(0)
  await vi.advanceTimersByTimeAsync(61_000)
  expect(fake.page.completed).toBe(1)
  connection.close()
})
