import { expect, it, vi } from 'vitest'
import { createModelBuilds } from './model-builds.ts'
import type { ModelWriter } from './model-builds.ts'
import { MODEL_TARGET_HAS_ATTACHMENTS } from '../../../contract/src/model-placement.ts'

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
  expect(call.mock.calls[0].slice(0, 2)).toEqual(['scene_request', { request: { type: 'buildModel', into: 'Stove', code: '// Stove. A Stove, 1 m wide.\nAllocation: at most 1500 triangles. 6 materials recommended; up to 16 allowed when the construction needs them.' }, label: 'Building Stove' }])
  expect(builds.takeReport()?.text).toBe('[Model builds finished]\n- "Stove": built (1200 triangles, 3 materials, 22 kb)\n2 still building.')

  await vi.waitFor(() => expect(release).toHaveLength(3))
  release[1]()
  release[2]()
  await builds.settled()
  expect(most).toBe(2)
  expect(builds.takeReport()?.text).toContain('All model builds are done')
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
  expect(builds.takeReport()?.text).toContain('- "Bin": NOT built, the editor refused its script: The model is over budget (9,400 triangles).. Inspect the target and repair it with buildModel.')
})

it('reports a writer that failed, and refuses a call that names one target twice, in into or also', async () => {
  const builds = createModelBuilds({ write: async () => { throw new Error('429 rate limited') }, call: vi.fn(async () => built) })
  const order = (models: object[]) => builds.tool.execute('call', { style: 'Steel.', models }, undefined, undefined, {} as never)
  const counter = { into: 'Counter 1', brief: 'A counter, 2 m wide.', triangles: 900 }
  const plate = { into: 'Plate Look', brief: 'A plate, 0.3 m wide.', triangles: 300 }
  await expect(start(builds, ['Stove', 'stove'])).rejects.toThrow('"stove" is named twice')
  await expect(order([{ ...counter, also: ['Counter 2'] }, { ...plate, also: [{ into: 'counter 2 ', collisions: 'none' }] }])).rejects.toThrow('"counter 2 " is named twice')
  await expect(order([{ ...counter, also: ['plate look'] }, plate])).rejects.toThrow('"Plate Look" is named twice')
  await start(builds, ['Stove'])
  await builds.settled()
  expect(builds.takeReport()?.text).toContain('- "Stove": NOT built, its script was not written (429 rate limited)')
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

it('tells a build whether any model was ordered and which stand-ins still wait for theirs, its copies too, none once the turn is stopped', async () => {
  const release: Array<() => void> = []
  const write: ModelWriter = async () => {
    await new Promise<void>((resolve) => { release.push(resolve) })
    return { text: 'root.add(mesh)', usage }
  }
  const builds = createModelBuilds({ write, call: async () => built, atOnce: 1 })
  expect(builds.status()).toEqual({ started: false, building: [] })
  await builds.tool.execute('call', { style: 'Steel.', models: [
    { into: 'Stove', brief: 'A stove, 1 m wide.', triangles: 1500, also: ['Stove 2', { into: 'Stove 3', collisions: 'none' }] },
    { into: 'Counter', brief: 'A counter, 2 m wide.', triangles: 1500 }
  ] }, undefined, undefined, {} as never)
  expect(builds.status()).toEqual({ started: true, building: ['Stove', 'Stove 2', 'Stove 3', 'Counter'] })
  await vi.waitFor(() => expect(release).toHaveLength(1))
  release[0]()
  await vi.waitFor(() => expect(builds.status().building).toEqual(['Counter']))
  builds.abort()
  expect(builds.status()).toEqual({ started: true, building: [] })
  await vi.waitFor(() => expect(release).toHaveLength(2))
  release[1]()
  await builds.settled()
})

it('sends a build that is far over its share back once, and keeps the second with a note when it is still heavy', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const heavy = JSON.stringify({ stats: { triangles: 5200, materials: 7 }, kb: 80 })
  const call = vi.fn(async () => heavy)
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()

  expect(write.mock.calls[1][0][2].text).toBe('That built, but it is over this piece\'s share of the scene: 5200 triangles (this piece may use 1500). Reply with the whole script again, simpler.')
  expect(call).toHaveBeenCalledTimes(2)
  expect(builds.takeReport()?.text).toContain('- "Stove": built (5200 triangles, 7 materials, 80 kb); OVER its share: 5200 triangles (this piece may use 1500)')
})

it('keeps an accepted model above the material recommendation without commissioning a simplification', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const warning = '7 materials exceeds the recommendation of 6.'
  const call = vi.fn(async () => JSON.stringify({ id: '512', stats: { triangles: 1200, materials: 7 }, kb: 80, warnings: [warning] }))
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(1)
  expect(call).toHaveBeenCalledTimes(1)
  const report = builds.takeReport()?.text
  expect(report).toContain('built (1200 triangles, 7 materials, 80 kb)')
  expect(report).toContain(warning)
  expect(report).not.toContain('OVER its share')
})

it('returns the saved model source and clips so the coordinator can connect motion', async () => {
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }),
    call: async () => JSON.stringify({ id: '512', script: 'models/src/press.js', stats: { triangles: 900, materials: 2 }, kb: 20, clips: ['Rest', 'Work'] }) })
  await start(builds, ['Press'])
  await builds.settled()
  const report = builds.takeReport()?.text
  expect(report).toContain('models/src/press.js')
  expect(report).toContain('Rest')
  expect(report).toContain('Work')
})

it('keeps what the editor answered a build short in the report, however long it was', async () => {
  const long = 'x'.repeat(600_000)
  const answers = [() => Promise.reject(new Error(long)), () => Promise.reject(new Error(long)),
    () => Promise.resolve(JSON.stringify({ stats: { triangles: 900, materials: 2 }, kb: 30, warnings: [long] }))]
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }), call: vi.fn(async () => answers.shift()!()), atOnce: 1 })
  await start(builds, ['Bin', 'Stove'])
  await builds.settled()
  const report = builds.takeReport()?.text ?? ''
  expect(report).toContain('- "Bin": NOT built, the editor refused its script: xxx')
  expect(report).toContain('- "Stove": built (900 triangles, 2 materials, 30 kb); xxx')
  expect(report.length).toBeLessThan(10_000)
})

it('keeps a visual model non-colliding through animation repair, each build marked as read by its writer only', async () => {
  const call = vi.fn(async () => JSON.stringify({ stats: { triangles: 900, materials: 2 }, clips: [] }))
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }), call })
  await builds.tool.execute('call', { style: 'Steel.', models: [
    { into: 'Press Visual', brief: 'A moving press.', triangles: 1500, collisions: 'none', requiredClips: ['Work'] }
  ] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(call).toHaveBeenCalledTimes(2)
  for (const args of call.mock.calls) expect(args).toEqual([
    'scene_request', { request: { type: 'buildModel', into: 'Press Visual', code: 'root.add(mesh)', collisions: 'none' }, label: 'Building Press Visual' }, expect.any(AbortSignal),
    { writerOnly: true }
  ])
})

it('has the editor place a model on its other targets too, and reports how many show it and each reason any does not, once', async () => {
  const attached = `${MODEL_TARGET_HAS_ATTACHMENTS} Put the model on a separate empty visual entity so its scale reset cannot move gameplay attachments, ` +
    'or supply an explicit scale after checking those attachments.'
  const unknown = 'No editable entity matches that reference.'
  const answer = { stats: { triangles: 900, materials: 2 }, kb: 20, clips: [], warnings: ['The scene now has 31 of its 30 materials.'],
    also: [{ into: 'Crate', refused: attached }, { into: 'Counter 2', id: '520' }, { into: 'Ghost', refused: unknown }, { into: 'Crate 2', refused: attached },
      { into: 'Plate Look', id: '521' }] }
  const call = vi.fn(async (..._args: unknown[]) => JSON.stringify(answer))
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }), call })
  const also = ['Crate', 'Counter 2', 'Ghost', 'Crate 2', { into: 'Plate Look', collisions: 'none' }]
  await builds.tool.execute('call', { style: 'Steel.', models: [{ into: 'Counter 1', brief: 'A counter, 2 m wide.', triangles: 900, collisions: 'model', also }] },
    undefined, undefined, {} as never)
  await builds.settled()
  expect(call).toHaveBeenCalledTimes(1)
  expect(call.mock.calls[0][1]).toEqual({ request: { type: 'buildModel', into: 'Counter 1', code: 'root.add(mesh)', collisions: 'model', also }, label: 'Building Counter 1' })
  expect(builds.takeReport()?.text).toContain(`- "Counter 1": built (900 triangles, 2 materials, 20 kb); clips: none; also on 2 targets; ` +
    `not on "Crate", "Crate 2": ${attached}; not on "Ghost": ${unknown}; The scene now has 31 of its 30 materials.\n`)
})

it('has the assistant copy a model onto its other targets itself when the editor answers none of them, as one from before also does', async () => {
  // what such an editor answers: into alone was placed
  const call = vi.fn(async (_tool: string, args: Record<string, unknown>) => JSON.stringify({ id: '512',
    model: JSON.stringify(args).includes('Press') ? 'models/press-0badc0de.glb' : 'models/counter-0badc0de.glb', stats: { triangles: 900, materials: 2 }, kb: 20, clips: [] }))
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }), call })
  await builds.tool.execute('call', { style: 'Steel.', models: [
    { into: 'Counter', brief: 'A counter, 2 m wide.', triangles: 900, also: ['Counter 2', { into: 'Counter 3', collisions: 'none' }] },
    { into: 'Press', brief: 'A moving press.', triangles: 900, requiredClips: ['Work'], also: ['Press 2'] }
  ] }, undefined, undefined, {} as never)
  await builds.settled()
  const report = builds.takeReport()?.text
  const copy = (file: string) => `this editor does not place also targets: copy ${file} onto them yourself, and again after each rebuild`
  expect(report).toContain(`- "Counter": built (900 triangles, 2 materials, 20 kb); clips: none; not on "Counter 2", "Counter 3": ${copy('models/counter-0badc0de.glb')}\n`)
  expect(report).toContain(`- "Press": NOT ready, missing required animation clips: Work; not on "Press 2": ${copy('models/press-0badc0de.glb')}. A model was placed;`)
})

it('returns a hierarchy problem to the coordinator without asking the mesh writer to repair it', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn(async () => { throw new Error(MODEL_TARGET_HAS_ATTACHMENTS) })
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Door'])
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(1)
  expect(call).toHaveBeenCalledTimes(1)
  expect(builds.takeReport()?.text).toContain(MODEL_TARGET_HAS_ATTACHMENTS)
})

it('repairs a valid export missing required motion and reports an incomplete asset if repair still omits it', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn(async () => JSON.stringify({ id: '512', stats: { triangles: 900, materials: 2 }, kb: 20, clips: [] }))
  const builds = createModelBuilds({ write, call })
  await builds.tool.execute('call', { style: 'Steel press.', models: [{ into: 'Press', brief: 'A moving press, one metre wide.', triangles: 1500, requiredClips: ['Rest', 'Work'] }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  expect(write.mock.calls[0][0][0].text).toContain('Rest')
  expect(write.mock.calls[1][0][2].text).toContain('missing required animation clips: Rest, Work')
  const report = builds.takeReport()?.text
  expect(report).toContain('NOT ready')
  expect(report).not.toContain('still a stand-in')
})

it('gives another request of the model a writer\'s place after the builds running and before those waiting, and settled() never waits for it', async () => {
  const answers: Array<() => void> = []
  const write: ModelWriter = async (turns) => {
    await new Promise<void>((resolve) => { answers.push(resolve) })
    return { text: `// ${turns[0].text.split('Build: ')[1]}`, usage }
  }
  const call = vi.fn(async (..._args: unknown[]) => built)
  const builds = createModelBuilds({ write, call, atOnce: 2 })
  await start(builds, ['Stove', 'Counter', 'Bin'])
  await vi.waitFor(() => expect(answers).toHaveLength(2))

  let place: { release(): void; writers: number } | undefined
  const placed = builds.slot(new AbortController().signal).then((granted) => { place = granted })
  const dropped = new AbortController()
  const gone = builds.slot(dropped.signal)
  dropped.abort(new Error('The turn ended.'))
  await expect(gone).rejects.toThrow('The turn ended.')
  expect(place).toBeUndefined()

  // the Stove's writer answers: its place goes to the request, and the Bin waits on
  answers[0]()
  await placed
  expect(place?.writers).toBe(1)
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(1))
  expect(answers).toHaveLength(2)
  place?.release()
  await vi.waitFor(() => expect(answers).toHaveLength(3))

  answers[1]()
  await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2))
  const held = await builds.slot(new AbortController().signal)
  expect(held.writers).toBe(1)
  answers[2]()
  await builds.settled()
  expect(builds.takeReport()?.text).toContain('All model builds are done')
  held.release()
})
