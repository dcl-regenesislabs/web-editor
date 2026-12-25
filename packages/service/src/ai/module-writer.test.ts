import { expect, it, vi } from 'vitest'
import { createModelBuilds, type ModelWriter } from './model-builds.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { GAME_PLAN_RULE, type RecordedDesign } from './game-plan.ts'
import { backgroundModules, MODULE_PROMPT, moduleTool } from './module-writer.ts'

it('defaults both the coordinator and script writer to native interaction feedback', () => {
  for (const prompt of [WEB_ASSISTANT_PROMPT, MODULE_PROMPT]) {
    expect(prompt).toContain('namedEntity')
    expect(prompt).toContain('./runtime/sceneNames')
    expect(prompt).toContain('pointerEventsSystem.onPointerDown')
    expect(prompt).toContain('showHighlight:true')
    expect(prompt).toContain('addInteractions')
    expect(prompt).toContain('declareInteractButtons')
    expect(prompt).toContain('same validated action')
    expect(prompt).toContain('Never draw action prompts with TextShape')
    expect(prompt).not.toContain('only for deliberate aiming')
  }
})

it('keeps control hints tied to the device and the current input window', () => {
  for (const prompt of [WEB_ASSISTANT_PROMPT, MODULE_PROMPT]) {
    expect(prompt).toContain('Name the action on phones (isMobile()), keys on desktop')
    expect(prompt).toContain('retry and exit messages')
    expect(prompt).toContain('same timing check')
    expect(prompt).toContain('waiting hint')
  }
})

it('shares the player and camera timing rule between planning and implementation', () => {
  for (const prompt of [GAME_PLAN_RULE, MODULE_PROMPT]) {
    expect(prompt).toContain('own Decentraland avatar with wearables')
    expect(prompt).toContain('unranked solo play and CPU rivals locally')
    expect(prompt).toContain('shared results, records and rewards server-authoritative')
    expect(prompt).toContain('createMotionController')
    expect(prompt).toContain('camera.aimOverShoulder(yaw,pitch)')
    expect(prompt).toContain('view.pointAt')
    expect(prompt).toContain('aim from view.position along view.forward')
    expect(prompt).toContain('fitView(points,width/height,{insets})')
    expect(prompt).toContain('same motion sample')
    expect(prompt).toContain('pure/arena.ts')
    expect(prompt).toContain('pure/groupCamera.ts')
    expect(prompt).toContain('./runtime/pure/travel')
    expect(prompt).toContain('makeTravel')
    expect(prompt).toContain('carry:{x,z}')
    expect(prompt).toContain('createDiskArena')
    expect(prompt).toContain('overflow')
    expect(prompt).toContain('custom integrate step')
    expect(prompt).toContain('reset smoothing on teleport')
    expect(prompt).toContain('Restore camera and input')
    expect(prompt).not.toContain('outside the full course')
  }
})

const usage = { cost: 0.02, input: 10, output: 100, cacheRead: 1, cacheWrite: 0 }
const files = ['Rules', 'Effects', 'Screen'].map(name => ({
  path: 'src/scripts/' + name + '.ts', job: name, runtime: ['game.ts']
}))
const contract = 'One owner for each event'
const design = () => ({ text: 'A festival controlled by the tides', look: 'brass', place: 'beach' })

function setup(write: ModelWriter, plan: () => RecordedDesign = design) {
  const project = new Map([['src/scripts/Effects.ts', 'original']])
  const call = vi.fn(async (tool: string, args: Record<string, unknown>) => {
    if (tool === 'read_file') return JSON.stringify({ content: 'runtime source' })
    if (tool !== 'write_file' || typeof args.path !== 'string' || typeof args.content !== 'string' ||
      args.revision !== null || project.has(args.path)) throw Error('File conflict')
    project.set(args.path, args.content)
    return JSON.stringify({ created: true })
  })
  const builds = createModelBuilds({ write, call, atOnce: 2 })
  const tool = moduleTool({ write, call, design: plan, slot: builds.slot, charge: builds.charge })
  const run = (entries: unknown[], signal?: AbortSignal) =>
    tool.execute('test', { contract, files: entries }, signal, undefined, {} as never)
  return { call, project, builds, run, tool }
}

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
  expect(jobs.before('build', {})).toBe(done)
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

it('only sends the control helper to the module responsible for a continuous grip', async () => {
  const source = { bindings: { actions: [{ id: 'turn', via: 'Effects' }] },
    avatarClips: [{ action: 'turn', playback: 'movement', control: {} }] }
  const prompts = new Map<string, string[]>()
  const { run } = setup(async turns => {
    const input = JSON.parse(turns[0].text) as { writeOnly: string; runtime: { name: string }[] }
    prompts.set(input.writeOnly, input.runtime.map(r => r.name))
    return { text: 'export function go() {}', usage }
  }, () => ({ ...design(), source }))
  await run([files[0], { ...files[1], runtime: [] }, files[2]])
  expect(prompts.get(files[0].path)).toEqual(['game.ts'])
  expect(prompts.get(files[1].path)).toEqual(['control.ts'])
  expect(prompts.get(files[2].path)).toEqual(['game.ts'])
})

it('routes the controller and its input types to the movement owner without burdening unrelated files', async () => {
  const source = { bindings: { actions: [{ id: 'dive', via: 'Effects' }] }, avatarClips: [{ action: 'dive', playback: 'movement' }] }
  const prompts = new Map<string, string[]>()
  const { run, call } = setup(async turns => {
    const input = JSON.parse(turns[0].text) as { writeOnly: string; runtime: { name: string }[] }
    prompts.set(input.writeOnly, input.runtime.map(r => r.name))
    return { text: 'export function go() {}', usage }
  }, () => ({ ...design(), source }))
  await run([files[0], { ...files[1], runtime: [] }, files[2]])
  expect(prompts.get(files[0].path)).toEqual(['game.ts'])
  expect(prompts.get(files[1].path)).toEqual(['motion.ts', 'pure/motion.ts', 'pure/follow.ts'])
  expect(prompts.get(files[2].path)).toEqual(['game.ts'])
  expect(call.mock.calls.filter(([tool]) => tool === 'read_file')).toHaveLength(4)
})

it('gives writers the shared mechanics once per file and reads each reference once per batch', async () => {
  const bindings = { race: {}, actions: [{ via: 'runtime:shove' }, { via: 'runtime:../bad' }, { via: 'Rules.ts' }] }
  const prompts: string[][] = []
  const { run, call } = setup(async turns => {
    const input = JSON.parse(turns[0].text) as { runtime: { name: string }[] }
    prompts.push(input.runtime.map(r => r.name).sort())
    return { text: 'export function go() {}', usage }
  }, () => ({ ...design(), source: { bindings } }))
  await run(files.map(file => ({ ...file, runtime: ['shove.ts'] })))
  expect(prompts).toEqual(files.map(() => ['pure/roundTrade.ts', 'shove.ts']))
  expect(call.mock.calls.filter(([tool]) => tool === 'read_file')).toHaveLength(2)
})
