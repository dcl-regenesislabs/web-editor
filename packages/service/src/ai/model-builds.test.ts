import { validateToolArguments, type JsonValue } from '@earendil-works/pi-ai'
import { expect, it, vi } from 'vitest'
import { createModelBuilds, MAX_MODEL_BUILDS, MODEL_WRITER_PROMPT } from './model-builds.ts'
import type { ModelWriter } from './model-builds.ts'
import { designOf } from './game-plan.ts'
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

it('points the coordinator directly at the pending display model without polling', async () => {
  const scene = { scene: { base: '0,0', parcels: ['0,0'] }, spawnPoints: [
    { position: { x: 8, y: 0, z: 4 }, cameraTarget: { x: 8, y: 1, z: 10 } }
  ] }
  const builds = createModelBuilds({
    write: async () => ({ text: 'build()', usage }),
    call: async (tool, args) => {
      if (tool === 'read_file') return JSON.stringify({ content: JSON.stringify(scene) })
      if (JSON.stringify(args).includes('createEntity')) return JSON.stringify({ results: [{ ok: true, result: { id: '512' } }] })
      return built
    }
  })
  const result = await builds.tool.execute('call', {
    style: 'Oak', models: [{ into: 'Chest', brief: 'A small box with a lid', nearSpawn: true }]
  }, undefined, undefined, {} as never)
  expect(result.content[0]).toMatchObject({ text: expect.stringContaining('view with target:"editor" and entity "512"') })
  await builds.settled()
  expect(builds.takeReport()?.text).toContain('1200 triangles')
})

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
  expect(call.mock.calls[0].slice(0, 2)).toEqual(['scene_request', { request: { type: 'buildModel', into: 'Stove', code: '// Stove. A Stove, 1 m wide.' }, label: 'Building Stove' }])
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

const master = { id: '512', model: 'models/stove-abcdea12.glb', script: 'models/src/stove.js', clips: ['Bake'],
  stats: { triangles: 5200, materials: 7 }, kb: 80, modelBuildMs: 43, previewMs: 80,
  preview: { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 } }

it('passes the same physical reference and finish on to later batches', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const builds = createModelBuilds({ write, call: async () => built })
  const reference = 'Shallow trays sit between paired tubular uprights.'
  const materials = 'Enamel #d9e0d8, steel #778187'
  for (const into of ['Trolley', 'Shelves']) {
    const direction = into === 'Trolley' ? { reference, materials } : undefined
    await builds.tool.execute(into, { style: 'Quiet clinic', direction, models: [{ into, brief: into }] }, undefined, undefined, {} as never)
    await builds.settled()
  }
  expect(write).toHaveBeenCalledTimes(2)
  for (const [turns] of write.mock.calls) {
    expect(turns[0].text).toContain(reference)
    expect(turns[0].text).toContain(materials)
  }
})

it('shares the focal subject and view without imposing triangle targets or overriding finishes', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'build()', usage }))
  const call = vi.fn().mockResolvedValue(built)
  const models = [
    { into: 'Rotor', role: 'focal', view: 'close' },
    { into: 'Hills', role: 'background', view: 'distant' },
    { into: 'Balcony', role: 'background', view: 'close' },
    { into: 'Signal', role: 'background', view: 'distant' },
    { into: 'Balustrade', role: 'support' }
  ]
  const source = { models, bindings: { actions: [{ id: 'light', target: 'Signal' }] } }
  const builds = createModelBuilds({ write, call, design: () => ({ look: 'Copper', place: 'Tower', source }) })
  for (const { into } of models) {
    await builds.tool.execute(into, { style: '', models: [{ into, brief: into }] }, undefined, undefined, {} as never)
    await builds.settled()
  }
  const prompts = write.mock.calls.map(([turns]) => turns[0].text)
  for (const prompt of prompts.slice(1)) expect(prompt).toContain('Rotor')
  expect(prompts[0]).toContain('Closest gameplay view: close')
  expect(prompts[1]).toContain('Closest gameplay view: distant')
  expect(prompts[4]).toContain('Closest gameplay view: play')
  for (const prompt of prompts) expect(prompt).not.toMatch(/[\d,]+ triangles/)
  expect(call.mock.calls.every(([, args]) => args.request.detail === undefined)).toBe(true)
  expect(call.mock.calls.every(([, args]) => args.request.triangles === undefined)).toBe(true)
})

it('uses local mood for named and world placements, keeping the whole route for copies and child offsets', async () => {
  const area = { x: 10, z: 10, height: 0, radius: 5, introduces: 'Explore' }
  const design = designOf({
    game: 'Explore', look: 'Painted wood', place: 'Harbour', framing: 'Shoulder camera', firstTenSeconds: 'Arrive',
    loop: 'Trade', content: 'Boats', session: 'Day', feedback: 'Coins', screen: 'Purse',
    areas: [
      { ...area, name: 'Pier', landmark: 'Lighthouse', mood: 'Sea spray' },
      { ...area, name: 'Market', x: 30, landmark: 'Clocktower', mood: 'Amber lanterns', atmosphere: { ground: '#db9545', mist: 0.2 } }
    ]
  })
  const write = vi.fn<ModelWriter>(async () => ({ text: 'build()', usage }))
  const builds = createModelBuilds({ write, design: () => design, call: async (_, args) =>
    args.label === 'Placing model targets'
      ? JSON.stringify({ results: ['512', '513', '514', '515'].map(id => ({ ok: true, result: { id } })) })
      : built })
  await builds.tool.execute('call', { style: '', models: [
    { into: 'Stall', brief: 'Fruit', at: [0, 0, 0], area: 'market' },
    { into: 'Lantern', brief: 'Brass', at: [36, 1, 10] },
    { into: 'Sign', brief: 'Painted', at: [27, 1, 12], parent: 'Wall' },
    { into: 'Barrel', brief: 'Oak', at: [2, 0, 0], area: 'Market', also: ['Spare'] }
  ] }, undefined, undefined, {} as never)
  await builds.settled()
  const messages = write.mock.calls.map(([turns]) => turns[0].text)
  expect(messages).toHaveLength(4)
  for (const message of messages) {
    expect(message).toContain('Amber lanterns')
    expect(message).toContain('Clocktower')
    expect(message).toContain('Shoulder camera')
  }
  expect(messages.find(m => m.includes('Fruit'))).not.toContain('Sea spray')
  expect(messages.find(m => m.includes('Brass'))).not.toContain('Sea spray')
  expect(messages.find(m => m.includes('Brass'))).toContain('#db9545')
  expect(messages.find(m => m.includes('Build: Sign'))).toContain('Sea spray')
  expect(messages.find(m => m.includes('Oak'))).toContain('Sea spray')
})

it('tells the writer how many instances share the design without adding another pass', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn(async () => built)
  const builds = createModelBuilds({ write, call })
  await builds.tool.execute('call', { style: 'Paper', models: [
    { into: 'Lantern', brief: 'A red lantern', also: ['Lantern 2', 'Lantern 3'] }
  ] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(1)
  const prompt = write.mock.calls[0][0][0].text
  expect(prompt).toContain('3 instances')
  expect(prompt).not.toMatch(/[\d,]+ triangles/)
  expect(call).toHaveBeenCalledTimes(1)
})

it('reduces a finished export in the browser, retains the master and describes both views with one writer call', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const candidate = { id: master.id, model: 'models/stove-abcdea12-optimized-123.glb', sourceModel: master.model,
    stats: { triangles: 1580, materials: 7 }, kb: 28, clips: ['Bake'], clipDetails: [{ name: 'Bake', tracks: 2, durationSeconds: 3, keyframes: 9 }],
    optimizeMs: 21, previewMs: 57, preview: { ...master.preview, image: 'BBBB' } }
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ ...master, warnings: ['Scene uses 70 textures.'] })).mockResolvedValueOnce(JSON.stringify(candidate))
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()

  expect(write).toHaveBeenCalledTimes(1)
  expect(write.mock.calls[0][0][0].text).not.toMatch(/1,?500|6 materials recommended/)
  expect(call.mock.calls[1][1].request).toEqual({ type: 'optimizeModel', into: master.id, source: master.model, triangles: 1500 })
  const report = builds.takeReport()
  expect(report?.text).toContain('built (1580 triangles, 7 materials, 28 kb)')
  expect(report?.text).toContain('Scene uses 70 textures.')
  for (const field of [master.script, master.model, candidate.model, 'clips: Bake (3 s, 2 tracks, 9 keys)', '5200 triangles, 80 kb', 'OVER its share', 'mesh optimization 21 ms', 'model export 43 ms', 'studio previews 137 ms']) expect(report?.text).toContain(field)
  expect(report?.content.filter(part => part.type === 'image').map(part => part.data)).toEqual(['BBBB', 'AAAA'])
  await builds.tool.execute('related', { styleFrom: 'Stove', style: 'Copper', models: [{ into: 'Bellows', brief: 'Pleated leather.' }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write.mock.calls[1][0][0]).toMatchObject({ images: [{ data: 'BBBB' }] })
})

it('scopes high detail to the requested model and still delivers an explicit triangle target', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ ...master, stats: { triangles: 190000 } }))
    .mockResolvedValueOnce(JSON.stringify({ id: master.id, model: 'reduced.glb', sourceModel: master.model, stats: { triangles: 120000 }, optimizeMs: 60 }))
    .mockResolvedValueOnce(built)
  const builds = createModelBuilds({ write, call, atOnce: 1 })
  const order: Record<string, JsonValue> = { style: 'Enamel', models: [
    { into: 'Range', brief: 'Working stove', role: 'background', view: 'distant', detail: 'high', triangles: 120000 },
    { into: 'Tray', brief: 'Spare tray' }
  ] }
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'order', name: 'build_models', arguments: order })
  await builds.tool.execute('order', args, undefined, undefined, {} as never)
  await builds.settled()
  expect(write.mock.calls[0][0][0].text).toContain('Build for close inspection')
  expect(write.mock.calls[1][0][0].text).not.toContain('Build for close inspection')
  expect(call.mock.calls.map(([, args]) => args.request)).toEqual([
    { type: 'buildModel', into: 'Range', code: 'root.add(mesh)', detail: 'high' },
    { type: 'optimizeModel', into: master.id, source: master.model, triangles: 120000 },
    { type: 'buildModel', into: 'Tray', code: 'root.add(mesh)' }
  ])
})

it('has the browser move the copies a build placed onto its reduction too', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const placed = { ...master, also: [{ into: 'Stove 2', id: '513' }, { into: 'Ghost', refused: 'No editable entity matches that reference.' }] }
  const candidate = { id: master.id, model: 'models/stove-abcdea12-optimized-123.glb', sourceModel: master.model, stats: { triangles: 1580, materials: 7 }, kb: 28,
    clips: ['Bake'], optimizeMs: 21, also: ['513'] }
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify(placed)).mockResolvedValueOnce(JSON.stringify(candidate))
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()
  expect(call.mock.calls[1][1].request).toEqual({ type: 'optimizeModel', into: master.id, source: master.model, triangles: 1500, also: ['513'] })
})

it('reports an unsupported master without paying for another script or claiming a successful reduction', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify(master)).mockRejectedValueOnce(new Error('Unsupported skinning'))
  const builds = createModelBuilds({ write, call })
  await start(builds, ['Stove'])
  await builds.settled()
  const report = builds.takeReport()
  expect(write).toHaveBeenCalledTimes(1)
  expect(call).toHaveBeenCalledTimes(2)
  expect(report?.text).toContain('optimization unconfirmed (Unsupported skinning)')
  expect(report?.text).toContain(master.model)
  expect(report?.text).toContain('OVER its share')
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

it('builds a focal asset without an allocation, keeps the first accepted export and reports its measured cost', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.add(mesh)', usage }))
  const warning = '12400 triangles exceeds the recommendation of 8000.'
  const call = vi.fn(async () => JSON.stringify({ stats: { triangles: 12400, materials: 7 }, kb: 210, warnings: [warning] }))
  const builds = createModelBuilds({ write, call })
  const brief = 'A range seen from above, with recessed burners and a thick handle around the pot.'
  const args = { style: 'Cream enamel and cast iron.', models: [{ into: 'Range', brief }] }
  const validated = validateToolArguments(builds.tool, { type: 'toolCall', name: 'build_models', id: 'call', arguments: args })
  await builds.tool.execute('call', validated, undefined, undefined, {} as never)
  await builds.settled()

  expect(write).toHaveBeenCalledTimes(1)
  expect(call).toHaveBeenCalledTimes(1)
  const request = write.mock.calls[0][0][0].text
  expect(request).toContain(brief)
  expect(request).not.toContain('Delivery target:')
  expect(`${MODEL_WRITER_PROMPT}\n${request}`).not.toMatch(/8,?000 triangles|6 materials recommended|2[–-]4 compatible materials/i)
  const report = builds.takeReport()?.text
  expect(report).toContain('built (12400 triangles, 7 materials, 210 kb)')
  expect(report).toContain(warning)
  expect(report).not.toContain('OVER its share')
})

it('accepts an explicit delivery target above both former triangle limits', async () => {
  const call = vi.fn(async () => built)
  const builds = createModelBuilds({ write: async () => ({ text: 'root.add(mesh)', usage }), call })
  const args = { style: 'Enamel.', models: [{ into: 'Tray', brief: 'A baking tray.', triangles: 480_000 }] }
  const input = validateToolArguments(builds.tool, { type: 'toolCall', name: 'build_models', id: 'call', arguments: args })
  await builds.tool.execute('call', input, undefined, undefined, {} as never)
  await builds.settled()
  expect(call).toHaveBeenCalledTimes(1)
})

it.each([null, '1500', 49, 80.5, Number.MAX_SAFE_INTEGER + 1])('rejects an invalid explicit triangle allocation %s before starting writers', async (triangles) => {
  const write = vi.fn<ModelWriter>()
  const builds = createModelBuilds({ write, call: vi.fn(async () => built) })
  await expect(builds.tool.execute('call', {
    style: 'Cream enamel.', models: [{ into: 'Range', brief: 'A kitchen range.' }, { into: 'Tray', brief: 'A baking tray.', triangles }]
  }, undefined, undefined, {} as never)).rejects.toThrow('triangles')
  expect(write).not.toHaveBeenCalled()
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

it('only forwards selected images, from this creator turn and the matching export, before commissioning a batch', async () => {
  const script = 'models/src/press.js'
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const builds = createModelBuilds({ write, call: async () => built })
  const request = { type: 'buildModel', into: 'Press' }
  const spec = { into: 'Press', brief: 'Enamel handles', script, usePreview: true }
  const order = (...models: unknown[]) => builds.tool.execute('call', { style: 'Cream.', models }, undefined, undefined, {} as never)
  const tile = { id: '512', script, preview: { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 } }
  builds.resetImages([{ type: 'image', mimeType: 'image/png', data: 'BBBB' }])
  const other = { into: 'Shelf', brief: 'Oak.' }
  await expect(order(other, { ...spec, referenceImage: 2 })).rejects.toThrow('absent')
  await expect(order(other, { ...spec, referenceImage: '../picture' })).rejects.toThrow('referenceImage')
  builds.observeExport({ type: 'batch', requests: [request] }, JSON.stringify({ results: [{ ok: true, result: tile }] }))
  await expect(order({ ...spec, into: 'Other' })).rejects.toThrow('usePreview')
  await expect(order({ ...spec, script: 'models/src/other.js' })).rejects.toThrow('usePreview')
  await expect(order({ ...spec, script: undefined })).rejects.toThrow('usePreview')
  builds.observeExport({ type: 'buildModel', into: '512' }, JSON.stringify({ ...tile, preview: { ...tile.preview, width: 0 } }))
  await expect(order(spec)).rejects.toThrow('usePreview')
  builds.observeExport(request, JSON.stringify(tile))
  builds.resetImages()
  await expect(order(spec)).rejects.toThrow('usePreview')
  await expect(order({ ...other, referenceImage: 1 })).rejects.toThrow('absent')
  expect(write).not.toHaveBeenCalled()
  builds.resetImages([{ type: 'image', mimeType: 'image/png', data: 'BBBB' }])
  await order(other)
  await builds.settled()
  expect(write.mock.calls[0][0][0]).not.toHaveProperty('images')
})

it('sends two related writers the completed focal export on a text-only request', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const focal = { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 }
  const builds = createModelBuilds({ write, call: async () => JSON.stringify({ id: '520', script: 'models/src/beacon.js', preview: focal }) })
  await start(builds, ['Beacon'])
  await builds.settled()
  const batch = { style: 'Weathered copper.', styleFrom: 'Beacon', models: [
    { into: 'Winch', brief: 'A spool and crank.' }, { into: 'Bollard', brief: 'Two cast posts.' }
  ] }
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'kit', name: 'build_models', arguments: batch })
  await builds.tool.execute('kit', args, undefined, undefined, {} as never)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(3)
  expect(write.mock.calls[0][0][0]).not.toHaveProperty('images')
  for (const [i, model] of batch.models.entries()) {
    const turn = write.mock.calls[i + 1][0][0]
    expect(turn.text).toContain(model.brief)
    expect(turn.text).toContain('Image 1 is the focal export of "Beacon"')
    expect(turn).toMatchObject({ images: [{ type: 'image', mimeType: 'image/jpeg', data: focal.image }] })
  }
})

it('restores shared batch fields for exports and invalidates focal images after compacted edits', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const builds = createModelBuilds({ write, call: async () => built })
  const preview = { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 }
  const script = 'models/src/lamp.js'
  const order = (styleFrom: string) => builds.tool.execute('kit', { styleFrom, style: 'Copper.',
    models: [{ into: 'Winch', brief: 'A spool.' }] }, undefined, undefined, {} as never)
  builds.observeExport({ type: 'batch', requests: ['North', 'South'].map(into => ({ type: 'buildModel', into, script })) },
    JSON.stringify({ same: { buildModel: { script } }, results: [
      { ok: true, result: { id: '520', preview } }, { ok: true, result: { id: '521', preview: { ...preview, image: 'BBBB' } } }
    ] }))
  await order('South')
  await builds.settled()
  expect(write.mock.calls[0][0][0]).toMatchObject({ images: [{ data: 'BBBB' }] })
  const replace = { type: 'setComponent', component: 'GltfContainer', patch: { src: 'models/new.glb' } }
  builds.observeExport({ type: 'batch', requests: ['520', '520', '521'].map(to => ({ ...replace, to })) },
    JSON.stringify({ same: { setComponent: { id: '520' } }, results: [
      { ok: true }, { ok: true }, { ok: true, result: { id: '521' } }
    ] }))
  await expect(order('North')).rejects.toThrow('styleFrom')
  await expect(order('South')).rejects.toThrow('styleFrom')
  expect(write).toHaveBeenCalledTimes(1)
})

it('labels creator, correction and focal images independently and enforces the combined studio image budget', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const builds = createModelBuilds({ write, call: async name => name === 'read_file' ? '{"content":"root.clear()","revision":"a"}'
    : name === 'write_file' ? '{"revision":"b"}' : '{}' })
  const observe = (into: string, id: string, script: string, image: string) => builds.observeExport({ type: 'buildModel', into },
    JSON.stringify({ id, script, preview: { mimeType: 'image/jpeg', image, width: 4, height: 4 } }))
  const script = 'models/src/winch.js'
  const models = [{ into: 'Winch', brief: 'Fix the crank.', script, referenceImage: 1, usePreview: true }]
  const order = (styleFrom: string) => builds.tool.execute('kit', { style: 'Copper.', styleFrom, models }, undefined, undefined, {} as never)
  builds.resetImages([{ type: 'image', mimeType: 'image/png', data: 'BBBB' }])
  observe('Beacon', '520', 'models/src/beacon.js', 'A'.repeat(200_001))
  observe('Winch', '521', script, 'C'.repeat(200_000))
  await expect(order('520')).rejects.toThrow('size limit')
  expect(write).not.toHaveBeenCalled()
  observe('Beacon', '520', 'models/src/beacon.js', 'AAAA')
  observe('Winch', '521', script, 'CCCC')
  await order('520')
  await builds.settled()
  const turn = write.mock.calls[0][0][0]
  expect(turn).toMatchObject({ images: [{ data: 'BBBB' }, { data: 'CCCC' }, { data: 'AAAA' }] })
  expect(turn.text).toContain('Image 1 is the selected creator design reference')
  expect(turn.text).toContain("Image 2 is the studio preview of this target's existing export")
  expect(turn.text).toContain('Image 3 is the focal export of "Beacon"')
  observe('Winch', '521', script, 'CCCC')
  await order('Winch')
  await builds.settled()
  expect(write.mock.calls[1][0][0]).toMatchObject({ images: [{ data: 'BBBB' }, { data: 'CCCC' }] })
  expect(write.mock.calls[1][0][0].text).toContain('Image 2 is the focal export of "Winch"')
})

it('refuses missing, invalid, ambiguous, evicted and earlier-turn style targets before starting any writer', async () => {
  const write = vi.fn<ModelWriter>()
  const builds = createModelBuilds({ write, call: async () => built })
  const observe = (id: number, width = 4) => builds.observeExport({ type: 'buildModel', into: 'Beacon' }, JSON.stringify({
    id: String(id), script: 'models/src/beacon.js', preview: { mimeType: 'image/jpeg', image: 'AAAA', width, height: 4 }
  }))
  const order = (styleFrom: unknown) => builds.tool.execute('kit', { style: 'Copper.', styleFrom,
    models: [{ into: 'Winch', brief: 'A spool.' }, { into: 'Lamp', brief: 'A lamp.' }] }, undefined, undefined, {} as never)
  for (const invalid of [null, 123, ' ', 'Unknown']) await expect(order(invalid)).rejects.toThrow('styleFrom')
  observe(100, 0)
  await expect(order('100')).rejects.toThrow('styleFrom')
  observe(100)
  builds.observeExport({ type: 'placeModel', into: 'Beacon' }, '{"id":"100","model":"models/other.glb"}')
  await expect(order('Beacon')).rejects.toThrow('styleFrom')
  observe(100)
  builds.observeExport({ type: 'deleteEntity', entity: 'Parent' }, '{"deleted":[{"id":"99"},{"id":"100"}]}')
  await expect(order('100')).rejects.toThrow('styleFrom')
  for (let i = 0; i <= MAX_MODEL_BUILDS; i++) observe(i)
  await expect(order('Beacon')).rejects.toThrow('entity ID')
  await expect(order('0')).rejects.toThrow('styleFrom')
  builds.resetImages()
  await expect(order(String(MAX_MODEL_BUILDS))).rejects.toThrow('styleFrom')
  expect(write).not.toHaveBeenCalled()
})

it('requires a completed focal build when a visible export still lacks a requested clip', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const builds = createModelBuilds({ write, call: async () => JSON.stringify({ id: '510', script: 'models/src/crane.js',
    preview: { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 }, clips: [] }) })
  await builds.tool.execute('focal', { style: 'Steel.', models: [{ into: 'Crane', brief: 'A crane with a hoist.', requiredClips: ['Lift'] }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(builds.takeReport()?.text).toContain('NOT ready')
  await expect(builds.tool.execute('kit', { styleFrom: 'Crane', style: 'Steel.', models: [{ into: 'Winch', brief: 'A spool.' }] },
    undefined, undefined, {} as never)).rejects.toThrow('styleFrom')
  expect(write).toHaveBeenCalledTimes(2)
})

it('repairs a named animation with no exported tracks, before considering triangle reduction', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ clips: ['Lift'], clipDetails: [{ name: 'Lift', tracks: 0, keyframes: 0 }] }))
    .mockResolvedValueOnce(JSON.stringify({ clips: ['Lift'], clipDetails: [{ name: 'Lift', tracks: 1, keyframes: 3, durationSeconds: 2 }] }))
  const builds = createModelBuilds({ write, call })
  await builds.tool.execute('crane', { style: 'Steel', models: [{ into: 'Crane', brief: 'Lift the loading hook.', requiredClips: ['Lift'] }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write.mock.calls[1][0][2].text).toContain('missing required animation clips: Lift')
  expect(builds.takeReport()?.text).toContain('clips: Lift (2 s, 1 track, 3 keys)')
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
  expect(builds.takeReport()?.text).toContain(`- "Counter 1": built (900 triangles, 2 materials, 20 kb); clips: none; The scene now has 31 of its 30 materials.; ` +
    `also on 2 targets; not on "Crate", "Crate 2": ${attached}; not on "Ghost": ${unknown}\n`)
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
  expect(report).toContain(`- "Counter": built (900 triangles, 2 materials, 20 kb); model: models/counter-0badc0de.glb; clips: none; not on "Counter 2", "Counter 3": ${copy('models/counter-0badc0de.glb')}\n`)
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
  await builds.tool.execute('call', { style: 'Steel press.', models: [{ into: 'Press', brief: 'A moving press, one metre wide.', requiredClips: ['Rest', 'Work'] }] }, undefined, undefined, {} as never)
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

it('forgets a focal export deleted through a request sent as JSON text', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const builds = createModelBuilds({ write, call: async () => built })
  const preview = { mimeType: 'image/jpeg', image: 'AAAA', width: 4, height: 4 }
  builds.observeExport({ type: 'buildModel', into: 'Beacon' }, JSON.stringify({ id: '520', script: 'models/src/beacon.js', preview }))
  builds.observeExport(JSON.stringify({ type: 'deleteEntity', id: '520' }), JSON.stringify({ deleted: [{ id: '520' }] }))
  await expect(builds.tool.execute('kit', { styleFrom: 'Beacon', style: 'Copper.', models: [{ into: 'Winch', brief: 'A spool.' }] },
    undefined, undefined, {} as never)).rejects.toThrow('styleFrom')
  expect(write).not.toHaveBeenCalled()
})

it('creates new model targets in one pass and uses the returned IDs for writing and animation repairs', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make()', usage }))
  let exports = 0
  const call = vi.fn(async (_: string, args: Record<string, unknown>) => {
    if (args.label === 'Placing model targets') {
      return JSON.stringify({ results: [
        { ok: true, result: { id: '704' } },
        { ok: false, error: 'Parent not found' },
        { ok: true, result: { id: '705', failed: ['Transform'] } }
      ] })
    }
    return JSON.stringify({ id: '704', clips: ++exports > 1 ? ['Open'] : [] })
  })
  const builds = createModelBuilds({ write, call,
    design: () => ({ look: '', place: '', origins: [{ name: 'Grove', x: 20, z: 10, height: 3 }] }) })
  const models: Array<Record<string, string | number[] | string[]>> = [
    { into: 'Bloom', brief: 'Opening flower', area: 'Grove', at: [1, 0, -4], requiredClips: ['Open'] },
    { into: 'Perch', brief: 'Shaded seat', parent: 'Branch', at: [0, 2, 0] },
    { into: 'Arch', brief: 'Trellis', at: [3, 4, 5] }
  ]
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'test', name: 'build_models', arguments: { models, style: 'Aged' } })
  const result = await builds.tool.execute('call', args, undefined, undefined, {} as never)
  expect(JSON.stringify(result.content)).toContain('Parent not found')
  expect(JSON.stringify(result.content)).toContain('Started 1 model build')
  expect(call.mock.calls[0][1].request).toMatchObject({ type: 'batch', requests: [
    { type: 'createEntity', name: 'Bloom', components: { Transform: { position: { x: 21, y: 3, z: 6 } } } },
    { parent: 'Branch', components: { Transform: { position: { x: 0, y: 2, z: 0 } } } },
    { name: 'Arch' }
  ] })
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  for (const [, request] of call.mock.calls.slice(1)) expect(request.request).toMatchObject({ type: 'buildModel', into: '704' })
  expect(builds.takeReport()?.text).toContain('"Bloom": built')
})

it('places a parented model\'s copies under the same parent, and refuses copies a revision or an existing ID would place', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make()', usage }))
  const call = vi.fn(async (_: string, args: Record<string, unknown>) => args.label === 'Placing model targets'
    ? JSON.stringify({ results: [{ ok: true, result: { id: '700' } }, { ok: true, result: { id: '701' } }] })
    : JSON.stringify({ id: '700', also: [{ into: '701', id: '701' }] }))
  const builds = createModelBuilds({ write, call, design: () => ({ look: '', place: '', origins: [] }) })
  const order = async (models: JsonValue[]) => {
    const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'test', name: 'build_models', arguments: { models, style: '' } })
    return builds.tool.execute('call', args, undefined, undefined, {} as never)
  }
  await order([{ into: 'Lamp', parent: 'Pier', at: [1, 0, 0], brief: 'Copper lamp', also: [{ into: 'Lamp 2', at: [3, 0, 0] }] }])
  await builds.settled()
  expect(call.mock.calls[0][1].request).toMatchObject({ requests: [{ name: 'Lamp', parent: 'Pier' }, { name: 'Lamp 2', parent: 'Pier' }] })
  await expect(order([{ into: '512', script: 'models/src/lamp.js', brief: 'Brighter', also: [{ into: 'Lamp 3', at: [5, 0, 0] }] }]))
    .rejects.toThrow('Omit copy placements for revisions')
  await expect(order([{ into: 'Lamp 4', at: [7, 0, 0], brief: 'Copper lamp', also: [{ into: '701', at: [9, 0, 0] }] }]))
    .rejects.toThrow('Omit at for the existing target 701')
})

it('places repeated art once by ID and never falls back to the name of a failed copy', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make()', usage }))
  const call = vi.fn(async (_: string, args: Record<string, unknown>) => args.label === 'Placing model targets'
    ? JSON.stringify({ results: [{ ok: true, result: { id: '700' } }, { ok: true, result: { id: '701' } }, { ok: false, error: 'Occupied' }] })
    : JSON.stringify({ id: '700', also: [{ into: '701', id: '701' }, { into: 'Existing', id: '720' }] }))
  const builds = createModelBuilds({ write, call,
    design: () => ({ look: '', place: '', origins: [{ name: 'Pier', x: 20, z: 10, height: 3 }] }) })
  const models: JsonValue[] = [{ into: 'Lantern', at: [20, 3, 8], brief: 'Copper lantern', also: [
    { into: 'Left', area: 'Pier', at: [2, 0, -2], face: [0, -2], collisions: 'none' },
    'Existing', { into: 'Right', at: [18, 3, 8] }
  ] }]
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'test', name: 'build_models', arguments: { models, style: '' } })
  const result = await builds.tool.execute('call', args, undefined, undefined, {} as never)
  await builds.settled()
  expect(result.content[0]).toMatchObject({ text: expect.stringContaining('Started 1 model build') })
  expect(result.content[0]).toMatchObject({ text: expect.stringContaining('"Right":"Occupied"') })
  expect(write).toHaveBeenCalledTimes(1)
  // its own copies are not neighbours to leave room for; the writer is told they exist
  expect(write.mock.calls[0][0][0].text).not.toContain('["Left"')
  expect(write.mock.calls[0][0][0].text).toContain('places 1 copy of this piece')
  expect(call.mock.calls[0][1].request).toMatchObject({ requests: [{ name: 'Lantern' },
    { name: 'Left', components: { Transform: { position: { x: 22, y: 3, z: 8 }, rotation: { y: expect.closeTo(Math.SQRT1_2) } } } },
    { name: 'Right' }] })
  expect(call.mock.calls[1][1].request).toEqual({ type: 'buildModel', into: '700', code: 'make()', also: [{ into: '701', collisions: 'none' }, 'Existing'] })
  expect(builds.status().building).toEqual([])
})

it('places existing behaviors together and builds only confirmed children under the returned IDs', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make()', usage }))
  const call = vi.fn(async (_: string, args: Record<string, unknown>) => {
    if (args.label === 'Placing model behaviors') return JSON.stringify({ results: [
      { ok: true, result: { rootId: '710' } },
      { ok: true, result: { rootId: '711', problems: ['Invalid cost'] } },
      { ok: false, error: 'Placement failed' }
    ] })
    if (args.label === 'Placing model targets') return JSON.stringify({ results: [
      { ok: true, result: { id: '712' } }, { ok: true, result: { id: '713' } }
    ] })
    return built
  })
  const builds = createModelBuilds({ write, call,
    design: () => ({ look: '', place: '', origins: [{ name: 'Pier', x: 6, z: 15, height: 2 }] }) })
  const slug = 'builtin:task-point'
  const params = { verb: 'Ring', gives: 'Signal', amount: 2 }
  const models: JsonValue[] = [
    { into: 'Bell', brief: 'Brass bell', area: 'Pier', at: [1, 0, 2], placePrefab: { slug, name: 'Call', params, offset: [0, 1, 0] } },
    { into: 'Beam', brief: 'Oak', at: [5, 0, 2] },
    { into: 'Sail', brief: 'Canvas', at: [4, 0, 2], placePrefab: { slug, name: 'Hoist' } },
    { into: 'Knot', brief: 'Rope', at: [0, 0, 0], parent: 'Boat', placePrefab: { slug, name: 'Tie' } }
  ]
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'new', name: 'build_models', arguments: { models, style: 'Salt' } })
  const result = await builds.tool.execute('call', args, undefined, undefined, {} as never)
  expect(call.mock.calls[0][1].request).toMatchObject({ requests: [
    { type: 'placePrefab', slug, name: 'Call', params, position: { x: 7, y: 2, z: 17 } },
    { name: 'Hoist' }, { name: 'Tie', parent: 'Boat' }
  ] })
  expect(call.mock.calls[1][1].request).toMatchObject({ requests: [
    { type: 'createEntity', name: 'Bell', parent: '710', components: { Transform: { position: { x: 0, y: 1, z: 0 } } } },
    { name: 'Beam', components: { Transform: { position: { x: 5, y: 0, z: 2 } } } }
  ] })
  for (const note of ['711', 'Invalid cost', 'Placement failed']) expect(JSON.stringify(result.content)).toContain(note)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  const briefs = write.mock.calls.map(call => call[0][0].text)
  expect(briefs.find(b => b.includes('Build: Beam.'))).toContain('["Bell",2,3,15]')
  expect(briefs.find(b => b.includes('Build: Bell.'))).toContain('["Beam",-2,-3,-15]')
  expect(briefs.join('')).not.toContain('Sail')
})

it('rejects invalid new model placements before edits or writer calls', async () => {
  const call = vi.fn(async () => '{}')
  const write = vi.fn<ModelWriter>(async () => ({ text: '', usage }))
  const builds = createModelBuilds({ write, call })
  const placePrefab = { slug: 'builtin:task-point', name: 'Grow' }
  for (const patch of [
    { placePrefab }, { placePrefab, nearSpawn: true }, { at: [1, 2, 3], placePrefab: { ...placePrefab, name: ' leaf ' } },
    { at: [1, 2, 3], placePrefab: { ...placePrefab, offset: [1] } }, { at: [1] }, { area: 'missing' }, { at: [1, 2, 3], script: 'models/src/leaf.js' }]) {
    const args = { style: '', models: [{ into: 'Leaf', brief: 'A leaf', ...patch }] }
    await expect(builds.tool.execute('call', args, undefined, undefined, {} as never)).rejects.toThrow()
  }
  expect(call).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})

it.each([
  { edits: [['1.5', '2.5']], target: 'const height=2.5; root.position.y=height', full: 0 },
  { edits: [['height', 'depth']], target: 'complete()', full: 1 },
  { edits: [], target: 'complete()', full: 1 }
])('revises saved scripts through unique replacements and falls back on ambiguity ($edits)', async ({ edits, target, full }) => {
  const script = 'models/src/press.js'
  const original = 'const height=1.5; root.position.y=height'
  const revise = vi.fn<ModelWriter>(async () => ({ text: JSON.stringify({ finding: 'Adjust height', edits }), usage }))
  const write = vi.fn<ModelWriter>(async () => ({ text: 'complete()', usage }))
  const saves: unknown[] = []
  const builds = createModelBuilds({ write, revise, call: async (name, args) => {
    if (name === 'read_file') return JSON.stringify({ content: original, revision: 'first' })
    if (name === 'write_file') {
      saves.push(args)
      return JSON.stringify({ revision: 'second' })
    }
    return built
  } })
  await builds.tool.execute('patch', { style: 'Steel', models: [{ into: 'Press', script, brief: 'Raise the press' }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(revise.mock.calls[0][0][1].text).toContain(original)
  expect(write).toHaveBeenCalledTimes(full)
  expect(saves).toEqual([{ path: script, content: target, revision: 'first' }])
  expect(builds.takeReport()?.text).toContain('built (1200 triangles')
})

it.each([
  { slug: 'builtin:task-point', params: { successClip: 'Lift' }, motion: 'On success' },
  { slug: 'builtin:work-station', params: { mode: 'hold to work', workClip: 'Lift', workAnimation: 'chop' }, motion: '0.6 s loop' }
])('reserves the $slug animation for interaction and repairs constant motion', async ({ slug, params, motion }) => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const model = (changing: boolean) => JSON.stringify({ clips: ['Lift'], clipDetails: [{ name: 'Lift', tracks: 1, keyframes: 3, changing }] })
  const station = slug === 'builtin:work-station'
  const result = station ? { rootId: '700', visualId: '701' } : { rootId: '700' }
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result }] }))
  if (!station) call.mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '701' } }] }))
  call.mockResolvedValueOnce(model(false)).mockResolvedValueOnce(model(true))
  const builds = createModelBuilds({ write, call })
  const placePrefab = { slug, name: 'Operate', params }
  const models = [{ into: 'Gate', brief: 'A sluice', at: [3, 0, 4], placePrefab }]
  await builds.tool.execute('job', { style: 'Iron', models }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write.mock.calls[0][0][0].text).toContain(motion)
  if (station) expect(write.mock.calls[0][0][0].text).toContain('local [0,1.05,0]')
  else expect(write.mock.calls[0][0][0].text).not.toContain('changing item')
  expect(write.mock.calls[0][0][0].text).toContain('Required animation clips (exact names): Lift')
  expect(write.mock.calls[1][0][2].text).toContain('missing required animation clips: Lift')
  expect(call.mock.calls[station ? 1 : 2][1].request).toMatchObject({ type: 'buildModel', into: '701', autoplay: false })
  expect(builds.takeReport()?.text).toContain('clips: Lift')
})

it('binds a planned chop to both the placed station and the model writer before either starts', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { rootId: '700', visualId: '701' } }] }))
    .mockResolvedValue(JSON.stringify({ clips: ['Slice'], clipDetails: [{ name: 'Slice', tracks: 1, keyframes: 3, changing: true }] }))
  const action = { id: 'prep', target: 'Board', avatar: 'chop', clip: 'Slice', contact: 'waist height' }
  const design = () => ({ look: 'oak', place: 'kitchen', source: { bindings: { actions: [action] } } })
  const builds = createModelBuilds({ write, call, design })
  const placePrefab = { slug: 'builtin:work-station', name: 'Board', params: { turns: 'Apple > Slices' } }
  const models = [{ into: 'Countertop', brief: 'A cutting board', at: [2, 0, 4], placePrefab }]
  await builds.tool.execute('job', { style: 'Oak', models }, undefined, undefined, {} as never)
  await builds.settled()
  expect(call.mock.calls[0][1].request.requests[0]).toMatchObject({
    name: 'Board', params: { mode: 'hold to work', turns: 'Apple > Slices', workAnimation: 'chop', workClip: 'Slice' }
  })
  expect(write.mock.calls[0][0][0].text).toContain('0.6 s loop')
  expect(write.mock.calls[0][0][0].text).toContain('waist height')
})

it('replaces the pickup box itself without keeping a scaled cube in the hand', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { rootId: '700' } }] }))
    .mockResolvedValueOnce(JSON.stringify({ clips: [] }))
  const builds = createModelBuilds({ write, call })
  const placePrefab = { slug: 'builtin:pickup-item', name: 'Parcel' }
  const models = [{ into: 'Gift', brief: 'Folded paper', at: [3, 1, 4], placePrefab }]
  await builds.tool.execute('job', { style: 'Paper', models }, undefined, undefined, {} as never)
  await builds.settled()
  expect(call.mock.calls[1][1].request).toMatchObject({ type: 'buildModel', into: '700' })
})

it('reserves the live item position even for an offset counter without a clip', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { rootId: '700', visualId: '701' } }] }))
    .mockResolvedValueOnce(JSON.stringify({ clips: [] }))
  const builds = createModelBuilds({ write, call })
  const placePrefab = { slug: 'builtin:work-station', name: 'Press', offset: [0.1, 0.2, -0.3], params: { itemHeight: 0.9 } }
  const models = [{ into: 'Surface', brief: 'Press', at: [3, 0, 4], placePrefab }]
  await builds.tool.execute('job', { style: 'Iron', models }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write.mock.calls[0][0][0].text).toContain('local [-0.1,0.7,0.3]')
})

it('carries contact and motion from an earlier station batch into a separate model order', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'root.clear()', usage }))
  const call = vi.fn().mockResolvedValue(JSON.stringify({ clips: ['Lift'], clipDetails: [{ name: 'Lift', changing: true }] }))
  const builds = createModelBuilds({ write, call })
  const station = { type: 'placePrefab', slug: 'builtin:work-station', name: 'Press',
    params: { itemHeight: 1.2, mode: 'hold to work', workClip: 'Lift' } }
  const placed = { rootId: '811', visualId: '812' }
  const order = async (into: string) => {
    await builds.tool.execute('job', { style: 'Steel', models: [{ into, brief: 'Build the press' }] }, undefined, undefined, {} as never)
    await builds.settled()
    return write.mock.calls.at(-1)?.[0][0].text
  }
  builds.observeExport({ type: 'batch', requests: [station] }, JSON.stringify({
    same: { placePrefab: { problems: [] } }, results: [{ ok: true, result: placed }]
  }))
  expect(await order('812')).toContain('local [0,1.2,0]')
  expect(await order('811')).toContain('Required animation clips (exact names): Lift')
  expect(call).toHaveBeenCalledTimes(2)
  expect(call.mock.calls[0][1].request).toMatchObject({ type: 'buildModel', into: '812', autoplay: false })
  builds.observeExport({ type: 'setParams', to: '811', params: { itemHeight: 0.8 } }, '{}')
  expect(await order('812')).not.toContain('local [0,1.2,0]')
  builds.observeExport(station, JSON.stringify({ ...placed, problems: ['bad clip'] }))
  expect(await order('812')).not.toContain('Required animation clips')
  builds.observeExport(station, JSON.stringify(placed))
  expect(await order('Press')).toContain('local [0,1.2,0]')
  builds.observeExport({ type: 'deleteEntity' }, JSON.stringify({ deleted: [{ id: '811' }] }))
  expect(await order('812')).not.toContain('Required animation clips')
  builds.observeExport(station, JSON.stringify(placed))
  builds.resetImages()
  expect(await order('812')).not.toContain('Required animation clips')
})
