import { expect, it, vi } from 'vitest'
import { createModelBuilds } from './model-builds.ts'
import type { ModelWriter } from './model-builds.ts'

const usage = { cost: 0.05, input: 10, output: 900, cacheRead: 0, cacheWrite: 0 }
const built = JSON.stringify({ id: '512', stats: { triangles: 1200, materials: 3 }, kb: 22 })

async function start(builds: ReturnType<typeof createModelBuilds>, names: string[]): Promise<string> {
  const result = await builds.tool.execute('call', {
    style: 'Bright kitchen; addons.material("metal") for steel.',
    models: names.map((into) => ({ into, brief: `A ${into}, 1 m wide.`, triangles: 1500 }))
  }, undefined, undefined, {} as never)
  const first = result.content[0]
  return first.type === 'text' ? first.text : ''
}

it('answers at once, writes a few at a time, and turns each stand-in into its model as its script lands, fenced or not', async () => {
  let writing = 0
  let most = 0
  const release: Array<() => void> = []
  const write: ModelWriter = async (turns) => {
    writing++
    most = Math.max(most, writing)
    await new Promise<void>((resolve) => { release.push(resolve) })
    writing--
    return { text: `Here it is:\n\`\`\`js\n// ${turns[0].text.split('Build: ')[1]}\n\`\`\`\n`, usage }
  }
  const call = vi.fn(async (..._args: unknown[]) => built)
  const builds = createModelBuilds({ write, call, atOnce: 2 })

  expect(await start(builds, ['Stove', 'Counter', 'Bin'])).toContain('Started 3 model builds')
  expect(builds.takeReport()).toBeNull()
  await vi.waitFor(() => expect(release).toHaveLength(2))
  release[0]()
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(1))
  expect(call.mock.calls[0].slice(0, 2)).toEqual(['scene_request', { request: { type: 'buildModel', into: 'Stove', code: '// Stove. A Stove, 1 m wide.\nLimits: at most 1500 triangles and 3 materials.' }, label: 'Building Stove' }])
  expect(builds.takeReport()).toBe('[Model builds finished]\n- "Stove": built (1200 triangles, 3 materials, 22 kb)\n2 still building.')

  await vi.waitFor(() => expect(release).toHaveLength(3))
  release[1]()
  release[2]()
  await builds.settled()
  expect(most).toBe(2)
  expect(builds.takeReport()).toContain('All model builds are done')
  expect(builds.takeUsage()).toEqual({ cost: 0.15000000000000002, input: 30, output: 2700, cacheRead: 0, cacheWrite: 0, calls: 3 })
  expect(builds.takeUsage().calls).toBe(0)
})

it('sends a refused script back to its writer once, with the editor\'s reason, then leaves the stand-in to the assistant', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn(async (_tool: string, args: Record<string, unknown>) => {
    if (JSON.stringify(args).includes('Bin')) throw new Error('The model is over budget (9,400 triangles).')
    return built
  })
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove', 'Bin'])
  await builds.settled()

  const retry = write.mock.calls.find(([turns]) => turns.length === 3)?.[0]
  expect(retry?.[2]).toEqual({ role: 'user', text: 'The editor refused that script: The model is over budget (9,400 triangles).\nReply with the whole corrected script.' })
  expect(write).toHaveBeenCalledTimes(3)
  expect(builds.takeReport()).toContain('- "Bin": NOT built, the editor refused its script: The model is over budget (9,400 triangles).. It is still a stand-in: build it yourself with buildModel.')
})

it('reports a writer that failed, and refuses two briefs for one stand-in', async () => {
  const builds = createModelBuilds({ write: async () => { throw new Error('429 rate limited') }, call: vi.fn(async () => built) })
  await expect(start(builds, ['Stove', 'stove'])).rejects.toThrow('same stand-in')
  await start(builds, ['Stove'])
  await builds.settled()
  expect(builds.takeReport()).toContain('- "Stove": NOT built, its script was not written (429 rate limited)')
})

it('drops the builds that have not started when the turn is stopped', async () => {
  const signals: AbortSignal[] = []
  const write: ModelWriter = (_turns, signal) => new Promise((_resolve, reject) => {
    signals.push(signal)
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  })
  const call = vi.fn(async () => built)
  const builds = createModelBuilds({ write, call, atOnce: 1 })
  await start(builds, ['Stove', 'Counter'])
  await vi.waitFor(() => expect(signals).toHaveLength(1))
  builds.abort()
  await builds.settled()
  expect(signals).toHaveLength(1)
  expect(call).not.toHaveBeenCalled()
})

it('sends a build that is far over its share back once, and keeps the second with a note when it is still heavy', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const heavy = JSON.stringify({ stats: { triangles: 5200, materials: 5 }, kb: 80 })
  const call = vi.fn(async () => heavy)
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()

  expect(write.mock.calls[1][0][2].text).toBe('That built, but it is over this piece\'s share of the scene: 5200 triangles (this piece may use 1500) and 5 materials (a piece may use 3). Reply with the whole script again, simpler.')
  expect(call).toHaveBeenCalledTimes(2)
  expect(builds.takeReport()).toContain('- "Stove": built (5200 triangles, 5 materials, 80 kb); OVER its share: 5200 triangles (this piece may use 1500) and 5 materials (a piece may use 3)')
})
