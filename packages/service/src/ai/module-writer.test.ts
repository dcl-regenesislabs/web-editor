import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'
import { gameReference } from './module-game-api.ts'
import { createModelBuilds, type ModelWriter } from './model-builds.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { backgroundModules, MODULE_PROMPT, moduleTool } from './module-writer.ts'

it('defaults both the coordinator and script writer to native interaction feedback', () => {
  for (const prompt of [WEB_ASSISTANT_PROMPT, MODULE_PROMPT]) {
    expect(prompt).toContain('pointerEventsSystem.onPointerDown')
    expect(prompt).toContain('showHighlight:true')
    expect(prompt).toContain('Never draw action prompts with TextShape')
    expect(prompt).not.toContain('only for deliberate aiming')
  }
})

const usage = { cost: 0.02, input: 10, output: 100, cacheRead: 1, cacheWrite: 0 }
const files = ['Rules', 'Effects', 'Screen'].map(name => ({
  path: 'src/scripts/' + name + '.ts', job: name, runtime: ['game.ts']
}))
const contract = 'One owner for each event'
const design = () => ({ text: 'A festival controlled by the tides', look: 'brass', place: 'beach' })

type WriterOptions = Parameters<typeof moduleTool>[0]

function setup(write: ModelWriter, onStarted?: WriterOptions['onStarted'], refs?: Pick<WriterOptions, 'moduleApi' | 'onReference'>) {
  const project = new Map([['src/scripts/Effects.ts', 'original']])
  const call = vi.fn(async (tool: string, args: Record<string, unknown>) => {
    if (tool === 'read_file') return JSON.stringify({ content: 'runtime source' })
    if (tool !== 'write_file' || typeof args.path !== 'string' || typeof args.content !== 'string' ||
      args.revision !== null || project.has(args.path)) throw Error('File conflict')
    project.set(args.path, args.content)
    return JSON.stringify({ created: true })
  })
  const builds = createModelBuilds({ write, call, atOnce: 2 })
  const tool = moduleTool({ write, call, design, slot: builds.slot, charge: builds.charge, onStarted, ...refs })
  const run = (entries: unknown[], signal?: AbortSignal) =>
    tool.execute('test', { contract, files: entries }, signal, undefined, {} as never)
  return { call, project, builds, run, tool }
}

function master(path: string) {
  return readFileSync(new URL('../../../kit/runtime-modules/' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
}

it('keeps every game export and its JSDoc, plus the referenced runtime types', () => {
  const source = master('game.ts')
  const api = gameReference(source)
  if (!api) throw Error('Review the new game.ts declarations before updating the module API fingerprint.')
  expect(gameReference(source.replaceAll('\n', '\r\n'))).toBe(api)
  expect(api.length).toBeLessThan(source.length / 5)
  expect(api).not.toContain('driver()')
  const declarations = (text: string) => ts.transpileDeclaration(text, {
    fileName: 'game.ts', compilerOptions: { newLine: ts.NewLineKind.LineFeed }
  }).outputText.replace(/^import .*\n/gm, '')
  const publicSource = declarations(source)
  const emitted = declarations(api)
  expect(emitted.slice(emitted.indexOf('/**'))).toBe(publicSource)
  for (const [file, names] of [
    ['pure/gameCore.ts', ['Player', 'RoundInfo']], ['pure/rng.ts', ['Rng']], ['pure/worldTransform.ts', ['Vec3']]
  ] as const) {
    const types = ts.createSourceFile(file, master(file), ts.ScriptTarget.Latest)
    for (const name of names) {
      const type = types.statements.find(s => (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name.text === name)
      const compact = (s: string) => s.replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/[;\s]/g, '')
      expect(compact(api)).toContain(compact(type!.getText(types).replace(/^export /, '')))
    }
  }
})

it.each([false, true])('measures the reference delivered to each writer, API enabled %s', async moduleApi => {
  const game = master('game.ts')
  const onReference = vi.fn()
  const prompts: string[] = []
  const { run, call } = setup(async turns => {
    prompts.push(turns[0].text)
    return { text: 'export function go() {}', usage }
  }, undefined, { moduleApi, onReference })
  call.mockResolvedValueOnce(JSON.stringify({ content: game }))
  await run([files[0], files[2]])
  const source = moduleApi ? gameReference(game) : game
  expect(prompts).toHaveLength(2)
  for (const prompt of prompts) expect(JSON.parse(prompt).runtime).toEqual([{ name: 'game.ts', source }])
  expect(onReference).toHaveBeenCalledTimes(2)
  expect(onReference).toHaveBeenCalledWith({ originalChars: game.length, sentChars: source!.length, mode: moduleApi ? 'api' : 'full' })
  expect(call.mock.calls.filter(([name]) => name === 'read_file')).toHaveLength(1)
})

it('passes changed and unrelated sources through and counts missing references separately', async () => {
  const onReference = vi.fn()
  const changed = master('game.ts') + '\nexport const added = true'
  const prompts: string[] = []
  const { run, call } = setup(async turns => {
    prompts.push(turns[0].text)
    return { text: 'export function go() {}', usage }
  }, undefined, { moduleApi: true, onReference })
  call.mockResolvedValueOnce(JSON.stringify({ content: changed }))
    .mockResolvedValueOnce(JSON.stringify({ content: 'export const other = 1' }))
    .mockResolvedValueOnce(JSON.stringify({ content: null }))
  await run([{ ...files[0], runtime: ['game.ts', 'other.ts', 'absent.ts'] }])
  const runtime = JSON.parse(prompts[0]).runtime
  expect(runtime[0].source).toBe(changed)
  expect(runtime[1].source).toBe('export const other = 1')
  expect(runtime[2].source).toContain('Do not import')
  expect(onReference.mock.calls.map(([stats]) => stats.mode)).toEqual(['fallback', 'full', 'missing'])
  expect(onReference).toHaveBeenCalledWith({ mode: 'missing', originalChars: 0, sentChars: runtime[2].source.length })
})

it('measures the last confirmed script in completion order and excludes partial batches from gap timing', async () => {
  vi.useFakeTimers({ now: 1000 })
  try {
    const finished = vi.fn()
    const started = vi.fn(() => finished)
    const { run } = setup(async turns => {
      const slow = JSON.parse(turns[0].text).writeOnly === files[0].path
      await new Promise(resolve => setTimeout(resolve, slow ? 300 : 100))
      return { text: 'export function go() {}', usage }
    }, started)
    const group = run([files[0], files[2]])
    await vi.advanceTimersByTimeAsync(300)
    await group
    expect(started).toHaveBeenCalledWith(2, 1000)
    expect(finished).toHaveBeenCalledWith(2, 300, { gapMs: 200, slotMs: 0, writerMs: 300 })
    const retry = run([files[1], { ...files[2], path: 'src/scripts/New.ts' }])
    await vi.advanceTimersByTimeAsync(100)
    await retry
    expect(finished).toHaveBeenLastCalledWith(1, 100, undefined)
  } finally { vi.useRealTimers() }
})

it('shares references, obeys writer concurrency, accounts for usage and keeps existing edits', async () => {
  let active = 0
  let peak = 0
  const { project, call, builds, run } = setup(async turns => {
    const prompt = JSON.parse(turns[0].text)
    expect(prompt).toMatchObject({ contract, design: design().text, runtime: [{ name: 'game.ts', source: 'runtime source' }] })
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 2))
    active--
    return { text: '```ts\nexport function update() {}\n```', usage }
  })
  const result = await run(files)
  expect(peak).toBe(2)
  expect(project.get(files[0].path)).toBe('export function update() {}')
  expect(project.get(files[1].path)).toBe('original')
  expect(project.get(files[2].path)).toBe('export function update() {}')
  expect(call.mock.calls.filter(([name]) => name === 'read_file')).toHaveLength(1)
  expect(JSON.stringify(result.content)).toContain('File conflict')
  expect(builds.takeUsage()).toMatchObject({ output: 300, calls: 3 })
})

it('refuses invalid or conflicting paths before writing', async () => {
  const { call, run } = setup(async () => ({ text: '', usage }))
  for (const patch of [{ path: 'src/scripts/Rules.tsx' }, { path: '../x.ts' }, { runtime: ['../file.ts'] }, { path: 'src/scripts/runtime/Other.ts' }]) {
    await expect(run([files[0], { ...files[1], ...patch }])).rejects.toThrow()
  }
  expect(call).not.toHaveBeenCalled()
})

it('stops pending writes on cancellation and releases the writer slots', async () => {
  const controller = new AbortController()
  const { project, builds, run } = setup(async () => {
    controller.abort()
    return { text: 'export const a = 1', usage }
  })
  await expect(run(files, controller.signal)).rejects.toThrow()
  expect(project.size).toBe(1)
  const signal = new AbortController().signal
  const slots = await Promise.all([builds.slot(signal), builds.slot(signal)])
  for (const slot of slots) slot.release()
})

function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

it('overlaps layout with script generation and joins it before attachment or validation', async () => {
  const latch = deferred()
  const { tool, project } = setup(async () => {
    await latch.promise
    return { text: 'export function go() {}', usage }
  })
  const jobs = backgroundModules(tool)
  const start = () => jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  await start()
  await expect(start()).rejects.toThrow('already running')
  expect(jobs.before('scene_request', { request: { type: 'createEntity' } })).toBeUndefined()
  expect(jobs.before('read_file', { path: 'scene.json' })).toBeUndefined()
  expect(jobs.takeReport()).toBeUndefined()
  const done = jobs.settled()
  expect(done).toBeDefined()
  expect(jobs.before('read_file', { path: files[0].path })).toBe(done)
  expect(jobs.before('scene_request', { request: { type: 'batch', requests: [{ type: 'attachScript' }] } })).toBe(done)
  for (const name of ['build', 'playtest', 'mobile_check']) expect(jobs.before(name, {})).toBe(done)
  expect(project.size).toBe(1)
  latch.resolve()
  await done
  expect(project.size).toBe(3)
  expect(jobs.takeReport()).toContain('File conflict')
  expect(jobs.takeReport()).toBeUndefined()
})

it('starts a lone game script beside art and rejects invalid jobs before reporting a start', async () => {
  const latch = deferred()
  const { tool, project, builds } = setup(async () => {
    await latch.promise
    return { text: 'export class Entry {}', usage }
  })
  const jobs = backgroundModules(tool)
  const start = (files: unknown[]) => jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  await expect(start([])).rejects.toThrow('1–4')
  await expect(start([files[0], files[0]])).rejects.toThrow('distinct')
  expect(jobs.settled()).toBeUndefined()
  await start([files[0]])
  const art = await builds.slot(new AbortController().signal)
  expect(project.has(files[0].path)).toBe(false)
  expect(jobs.before('scene_request', { request: { type: 'placePrefab' } })).toBeUndefined()
  const ready = jobs.before('build', {})
  expect(ready).toBeDefined()
  art.release()
  latch.resolve()
  await ready
  expect(project.get(files[0].path)).toBe('export class Entry {}')
  expect(jobs.takeReport()).toContain('export class Entry')
})

it('cancels independent writers before a new turn can inherit their changes', async () => {
  const latch = deferred()
  const { tool, project } = setup(async () => {
    await latch.promise
    return { text: 'export function go() {}', usage }
  })
  const jobs = backgroundModules(tool)
  await jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  jobs.abort()
  latch.resolve()
  await jobs.settled()
  expect(project.size).toBe(1)
  expect(jobs.takeReport()).toBeUndefined()
})

it('keeps a writer running when an optional runtime reference does not exist', async () => {
  const { run, project, call } = setup(async turns => {
    expect(JSON.parse(turns[0].text).runtime[0].source).toContain('Do not import')
    return { text: 'export const start = () => 123', usage }
  })
  call.mockResolvedValueOnce(JSON.stringify({ content: null, revision: null }))
  await run([files[0]])
  expect(project.get(files[0].path)).toContain('start')
})
