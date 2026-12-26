import { expect, it, vi } from 'vitest'
import { planDistrict } from '../../../contract/src/district.ts'
import { createSkillsComponent } from '../adapters/skills.ts'
import { applyReview } from './craft.ts'
import { districtSites } from './district-sites.ts'
import { createModelBuilds, MODEL_WRITER_PROMPT, type ModelWriter, type WriterTurn } from './model-builds.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'

it('requires exact unambiguous disjoint corrections and applies them against the original', () => {
  const fix = (...edits: string[][]) => applyReview('one two two', JSON.stringify({ finding: 'edges', edits })).code
  expect(fix(['one', 'much longer'], ['two two', 'new'])).toBe('much longer new')
  expect(() => fix(['two', 'new'])).toThrow(/Ambiguous/)
  expect(() => fix(['three', 'new'])).toThrow(/Ambiguous/)
  expect(() => fix(['one two', 'new'], ['two two', 'later'])).toThrow(/Overlapping/)
})
const usage = { cost: 0, input: 7, output: 4, cacheRead: 0, cacheWrite: 0 }
const preview = { mimeType: 'image/jpeg', width: 40, height: 40, image: 'AAAA' }

it.each([true, false])(
  'sends the real preview for inspection and reports the confirmed export, successful edit %s',
  async (succeeds) => {
    const call = vi.fn(async (..._args: unknown[]) =>
      JSON.stringify({
        id: '512',
        script: 'models/src/foo.js',
        model: 'models/new.glb',
        clips: ['Wave'],
        also: [{ into: 'Copy', id: '513' }],
        modelBuildMs: 29,
        previewMs: 43,
        preview
      })
    )
    call.mockResolvedValueOnce(
      JSON.stringify({
        id: '512',
        script: 'models/src/foo.js',
        model: 'models/first.glb',
        sourceHash: 'before',
        also: [{ into: 'Copy', id: '513' }, { into: 'Missing', refused: 'No such target' }],
        modelBuildMs: 11,
        previewMs: 17,
        clips: ['Wave'],
        clipDetails: [{ name: 'Wave', changing: true }],
        preview
      })
    )
    if (!succeeds) call.mockRejectedValueOnce(Error('Model changed during review'))
    const review = vi.fn(async (_turns: WriterTurn[]) => ({
      text: JSON.stringify({ finding: 'thin lip', edits: [['thin', 'thick']] }),
      usage
    }))
    const builds = createModelBuilds({ call, write: async () => ({ text: 'thin', usage }), review })
    await builds.tool.execute(
      'call',
      { style: 'real', models: [{ into: 'Foo', brief: 'An articulated piece', also: ['Copy', 'Missing'], requiredClips: ['Wave'] }] },
      undefined,
      undefined,
      {} as never
    )
    await builds.settled()
    expect(review.mock.calls[0][0][0]).toMatchObject({ images: [{ type: 'image', data: 'AAAA' }] })
    expect(call.mock.calls[1][1]).toMatchObject({
      request: { type: 'buildModel', code: 'thick', reviewOf: { sourceHash: 'before', clips: ['Wave'], moving: ['Wave'] } }
    })
    const text = builds.takeReport()?.text
    expect(text).toContain('also on 1 target; not on "Missing": No such target')
    expect(text).toContain(succeeds ? 'models/new.glb' : 'models/first.glb')
    expect(text).toContain(
      succeeds ? 'model export 40 ms, studio previews 60 ms' : 'model export 11 ms, studio previews 17 ms'
    )
    expect(builds.takeUsage()).toMatchObject({ calls: 2, input: 14 })
  }
)

it('shares scene colors across batches and rejects a malformed override before writing', async () => {
  const palette = { base: '#fedc00', trim: '#224466', metal: '#556677', light: '#fffbea', accent: '#a41233' }
  const write = vi.fn(async (_turns: WriterTurn[]) => ({ text: 'root.add(mesh)', usage }))
  const builds = createModelBuilds({ write, colors: {}, call: async () => '{}' })
  const order = (into: string, colors?: unknown) =>
    builds.tool.execute(
      'call',
      {
        models: [{ into, brief: 'enamel' }],
        style: 'Warm brass',
        palette: colors
      },
      undefined,
      undefined,
      {} as never
    )
  await order('Frame', palette)
  await expect(order('Hook', { ...palette, trim: 'invalid' })).rejects.toThrow('palette')
  await order('Latch')
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  for (const [turns] of write.mock.calls) expect(turns[0].text).toContain('#224466')
})

it('reserves targets across overlapping batches and releases failed placements', async () => {
  let finish: (result: string) => void = () => {}
  const call = vi.fn(() => new Promise<string>(resolve => { finish = resolve }))
  const builds = createModelBuilds({ call, write: async () => ({ text: 'ok', usage }) })
  const order = (into: string) => builds.tool.execute('call', {
    style: 'brass', models: [{ into, at: [1, 0, 2], brief: 'lamp' }]
  }, undefined, undefined, {} as never)
  const first = order('Lamp')
  const second = order('lamp')
  const idle = vi.fn()
  const settled = builds.settled().then(idle)
  expect(call).toHaveBeenCalledTimes(1)
  await expect(second).rejects.toThrow('already building')
  expect(idle).not.toHaveBeenCalled()
  finish('{"results":[]}')
  await first
  await settled
  expect(idle).toHaveBeenCalledOnce()
  expect(builds.status().building).toEqual([])
  const retry = order('Lamp')
  finish('{"results":[]}')
  await retry
  expect(call).toHaveBeenCalledTimes(2)
})

it.each(['repair', 'ambiguous', 'unavailable'])('repairs a refused draft before rewriting it (%s)', async mode => {
  const write = vi.fn(async () => ({ text: 'const radius = 0; draw(radius)', usage }))
    .mockResolvedValueOnce({ text: 'const radius = 0; draw(radius)', usage })
    .mockResolvedValueOnce({ text: 'draw(1)', usage })
  const revise = vi.fn(async (_turns: WriterTurn[]) => {
    if (mode === 'unavailable') throw Error('No patch')
    return { text: JSON.stringify({ finding: 'Invalid radius', edits: [[mode === 'repair' ? '0' : 'radius', '1']] }), usage }
  })
  const call = vi.fn(async (..._args: unknown[]) =>
    JSON.stringify({ id: '512', model: 'models/part.glb', script: 'models/src/part.js', clips: [] })
  ).mockRejectedValueOnce(Error('Use a positive radius'))
  const builds = createModelBuilds({ call, write, revise })
  await builds.tool.execute('call', { style: 'steel', models: [{ into: 'Part', brief: 'A wheel' }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(revise).toHaveBeenCalledOnce()
  expect(revise.mock.calls[0][0].at(-1)?.text).toContain('Use a positive radius')
  expect(revise.mock.calls[0][0].at(-1)?.text).toContain('const radius = 0; draw(radius)')
  expect(write).toHaveBeenCalledTimes(mode === 'repair' ? 1 : 2)
  expect(call.mock.calls[1][1]).toMatchObject({
    request: { code: mode === 'repair' ? 'const radius = 1; draw(radius)' : 'draw(1)' }
  })
})

it('carries the whole art direction across batches, including reviews, and rejects malformed overrides', async () => {
  const direction = {
    materials: 'honey limestone, patinated bronze',
    forms: 'shallow arches at 2.5 m intervals',
    lighting: 'warm sunset, cold sky bounce',
    surfaces: 'half metre tiles with worn thresholds',
    motifs: 'sun discs and fluted trims',
    motion: 'breeze from the west'
  }
  const write = vi.fn(async (_turns: WriterTurn[]) => ({ text: 'make()', usage }))
  const review = vi.fn(async (_turns: WriterTurn[]) => ({ text: '{"finding":"ok","edits":[]}', usage }))
  const builds = createModelBuilds({ colors: {}, write, review,
    call: async () => JSON.stringify({ id: '512', model: 'models/part.glb', script: 'models/src/part.js', sourceHash: 'hash', warnings: ['Check UVs'], preview })
  })
  const order = (into: string, art?: unknown) => builds.tool.execute('x', {
    style: into + ' details', models: [{ into, brief: 'a new shape' }], direction: art
  }, undefined, undefined, {} as never)
  const first = await order('Portal', direction)
  await builds.settled()
  expect(first.details).toMatchObject({ direction })
  await expect(order('Shelf', { ...direction, forms: 9 })).rejects.toThrow('direction')
  await order('Altar')
  await builds.settled()
  expect(review.mock.calls[1][0][0].text).toContain('Check UVs')
  for (const writer of [write, review]) {
    expect(writer).toHaveBeenCalledTimes(2)
    for (const value of Object.values(direction)) expect(writer.mock.calls[1][0][0].text).toContain(value)
  }
})

it.each(['retry', 'rewrite', 'new turn', 'delete', 'replace', 'another target'])(
  'limits a second model order to the rejected source of the same target and turn (%s)',
  async mode => {
    const write = vi.fn<ModelWriter>(async () => ({ text: 'make(0)', usage }))
    const revise = vi.fn(async (turns: WriterTurn[]) => {
      const from = turns.at(-1)?.text.endsWith('make(1)') ? '1' : '0'
      if (mode === 'rewrite' && from === '1') return { text: JSON.stringify({ finding: 'Rebuild', edits: [] }), usage }
      return { text: JSON.stringify({ finding: 'Range', edits: [[from, String(Number(from) + 1)]] }), usage }
    })
    const call = vi.fn(async (_tool: string, _args: Record<string, unknown>) =>
      JSON.stringify({ id: '720', model: 'models/part.glb', clips: [] }))
    call.mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '720' } }] }))
      .mockRejectedValueOnce(Error('The model script failed: too small'))
      .mockRejectedValueOnce(Error('The model script failed: still too small'))
      .mockRejectedValueOnce(Error('The model script failed: still too small'))
    write.mockResolvedValueOnce({ text: 'make(0)', usage }).mockResolvedValueOnce({ text: 'make(1)', usage })
    const builds = createModelBuilds({ call, write, revise })
    async function order(into: string, at?: number[]) {
      const detail = mode === 'retry' ? 'high' : undefined
      await builds.tool.execute('order', { style: 'paint', models: [{ into, at, detail, brief: 'Latch' }] }, undefined, undefined, {} as never)
      await builds.settled()
      return builds.takeReport()?.text
    }
    const refusal = await order('Latch', [1, 0, 1])
    expect(refusal).toContain('into "720"')
    expect(call).toHaveBeenCalledTimes(4)
    if (mode === 'new turn') builds.resetImages()
    if (mode === 'delete') builds.observeExport({ type: 'deleteEntity' }, '{"deleted":[{"id":"720"}]}')
    if (mode === 'replace') builds.observeExport({ type: 'buildModel', into: '720' }, '{"id":"720"}')
    const target = mode === 'another target' ? '721' : '720'
    expect(await order(target)).toContain('built')
    expect(write).toHaveBeenCalledTimes(mode === 'retry' ? 2 : 3)
    if (mode === 'rewrite') {
      const [turns] = write.mock.calls[2]
      expect(turns.slice(1)).toEqual([
        { role: 'assistant', text: 'make(1)' },
        { role: 'user', text: expect.stringContaining('still too small') }
      ])
    }
    expect(call.mock.calls.at(-1)?.[1]).toMatchObject({ request: { into: target, code: mode === 'retry' ? 'make(2)' : 'make(0)' } })
    if (mode === 'retry') {
      expect(refusal).toContain('detail:"high"')
      expect(revise.mock.calls[1][0][0].text).toContain('32 materials, 24 custom textures')
      expect(call.mock.calls.at(-1)?.[1]).toMatchObject({ request: { detail: 'high' } })
      expect(revise.mock.calls[1][0].at(-1)?.text).toContain('still too small')
      expect(revise.mock.calls[1][0].at(-1)?.text).toContain('make(1)')
    }
  }
)

const vertexCap = 'The model script failed: the script made over 1,000,000 vertices'
it.each([
  ['The model script failed: Give one radius per point.', vertexCap, true],
  [vertexCap, 'The model exceeds the authoring limits (triangles 328655 > 100000)', true],
  [vertexCap, vertexCap, false],
  [vertexCap, 'The model script failed: Invalid path', false]
] as const)('repairs a draft only when it progresses from %s to %s', async (first, second, progresses) => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'draw(8)', usage }))
  const revise = vi.fn<ModelWriter>(async () => ({ text: JSON.stringify({ finding: 'Reduce radial segments', edits: [['4', '2']] }), usage }))
    .mockResolvedValueOnce({ text: JSON.stringify({ finding: 'Use one radius', edits: [['8', '4']] }), usage })
  const call = vi.fn(async () => JSON.stringify({ id: '512', model: 'models/island.glb', clips: [] }))
    .mockRejectedValueOnce(Error(first)).mockRejectedValueOnce(Error(second))
  const builds = createModelBuilds({ call, write, revise })
  await builds.tool.execute('order', { style: 'rock', models: [{ into: 'Shore', brief: 'Island cliffs' }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(call).toHaveBeenCalledTimes(3)
  expect(write).toHaveBeenCalledTimes(progresses ? 1 : 2)
  expect(revise).toHaveBeenCalledTimes(progresses ? 2 : 1)
})

it.each([102000, 160000])('uses a second small edit only after a measured improvement to %i triangles', async triangles => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make(24)', usage })).mockResolvedValueOnce({ text: 'make(72)', usage })
  const revise = vi.fn<ModelWriter>(async () => ({ text: JSON.stringify({ finding: 'fewer segments', edits: [['48', '40']] }), usage }))
    .mockResolvedValueOnce({ text: JSON.stringify({ finding: 'fewer segments', edits: [['72', '48']] }), usage })
  const refused = (n: number) => Error(`The model exceeds the authoring limits (triangles ${n} > 100000); simplify it and build again.`)
  const call = vi.fn(async (_tool: string, _args: Record<string, unknown>) => JSON.stringify({ id: '512', model: 'models/lamp.glb', clips: [] }))
    .mockRejectedValueOnce(refused(160000)).mockRejectedValueOnce(refused(triangles))
  const builds = createModelBuilds({ call, write, revise })
  await builds.tool.execute('order', { style: 'brass', models: [{ into: 'Lamp', brief: 'Night lantern' }] }, undefined, undefined, {} as never)
  await builds.settled()
  const progress = triangles < 160000
  expect(write).toHaveBeenCalledTimes(progress ? 1 : 2)
  expect(revise).toHaveBeenCalledTimes(progress ? 2 : 1)
  expect(call.mock.calls.at(-1)?.[1]).toMatchObject({ request: { code: progress ? 'make(40)' : 'make(24)' } })
  expect(builds.takeReport()?.text).toContain('built')
})

it.each(['standard', 'high', 'rewrite'])('tries a focused correction before a full retry (%s)', async mode => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make(2)', usage }))
    .mockResolvedValueOnce({ text: 'make(5)', usage })
  const revise = vi.fn<ModelWriter>(async () => ({
    text: JSON.stringify({ finding: 'Reduce tessellation', edits: [['5', '3']] }), usage
  }))
  const call = vi.fn(async (_name: string, _args: Record<string, unknown>) =>
    JSON.stringify({ id: '512', model: 'models/part.glb', clips: [] }))
    .mockRejectedValueOnce(Error('The model script failed: too many vertices'))
  if (mode === 'rewrite') call.mockRejectedValueOnce(Error('The model script failed: still too large'))
  const builds = createModelBuilds({ call, write, revise })
  const detail = mode === 'standard' ? undefined : 'high'
  await builds.tool.execute('call', { style: 'steel', models: [{ into: 'Part', detail, brief: 'A wheel' }] }, undefined, undefined, {} as never)
  await builds.settled()
  expect(revise).toHaveBeenCalledOnce()
  expect(call.mock.calls[1][1]).toMatchObject({ request: { code: 'make(3)' } })
  expect(write).toHaveBeenCalledTimes(mode === 'rewrite' ? 2 : 1)
  expect(call.mock.calls.at(-1)?.[1]).toMatchObject({ request: { code: mode === 'rewrite' ? 'make(2)' : 'make(3)' } })
  expect(builds.takeReport()?.text).toContain('built')
})

const village = () => districtSites(planDistrict({
  seed: 7, alignedEntry: true, custom: { ground: '#8ac0a0', path: '#e0c8a0', sky: { zenith: '#101828', horizon: '#c05020' } }
}), { trees: [[8, 0, 8]] })!

it('reserves a district’s lots before concurrent orders can place a second set of houses', async () => {
  const sites = village()
  const batches: number[] = []
  const builds = createModelBuilds({
    sites: () => sites, write: async () => ({ text: 'make(0)', usage }),
    call: async (_, args) => {
      const request = args.request as { type: string; requests: unknown[] }
      if (request.type !== 'batch') return JSON.stringify({ id: '700', model: 'models/hut.glb', clips: [] })
      batches.push(request.requests.length)
      return JSON.stringify({ results: request.requests.map((_, i) => ({ ok: true, result: { id: String(700 + i) } })) })
    }
  })
  const order = (into: string) => builds.tool.execute(into, {
    style: 'paint', models: [{ into, brief: 'a house', site: 'lots' }]
  }, undefined, undefined, {} as never)
  const first = order('Cottage')
  await expect(order('Lodge')).rejects.toThrow(/lots/)
  await first
  await builds.settled()
  expect(batches).toEqual([sites.spots.lots.length])
})

it('releases failed sites for another order and only records placed sites', async () => {
  const sites = village()
  const call = vi.fn(async () => JSON.stringify({ id: '700', model: 'models/tree.glb', clips: [] }))
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce(JSON.stringify({ results: [
      { ok: true, result: { id: '700' } }, ...sites.spots.lots.map(() => ({ ok: false, error: 'placement failed' }))
    ] }))
  const builds = createModelBuilds({ sites: () => sites, call, write: async () => ({ text: 'make(0)', usage }) })
  const order = () => builds.tool.execute('kit', { style: 'paint', models: [
    { into: 'Tree', brief: 'an oak', site: 'trees' }, { into: 'House', brief: 'a hut', site: 'lots' }
  ] }, undefined, undefined, {} as never)
  await expect(order()).rejects.toThrow('offline')
  expect((await order()).details).toMatchObject({ sites: ['trees'] })
  await builds.settled()
  expect(sites.used.has('lots')).toBe(false)
})

it('names the copies of a refused building and keeps its lot size through correction without an implicit triangle target', async () => {
  const plan = planDistrict({ seed: 7, alignedEntry: true, custom: { ground: '#8ac0a0', path: '#e0c8a0', sky: { zenith: '#101828', horizon: '#c05020' } } })
  const sites = districtSites(plan, {})
  const write = vi.fn<ModelWriter>(async () => ({ text: 'make(0)', usage }))
  const revise = vi.fn<ModelWriter>(async () => ({ text: JSON.stringify({ finding: 'Range', edits: [] }), usage }))
  const call = vi.fn(async (_tool: string, _args: Record<string, unknown>) => JSON.stringify({ id: '700', model: 'models/hut.glb', clips: [] }))
    .mockResolvedValueOnce(JSON.stringify({ results: plan.lots.map((_, i) => ({ ok: true, result: { id: String(700 + i) } })) }))
    .mockRejectedValueOnce(Error('The model script failed: too small'))
    .mockRejectedValueOnce(Error('The model script failed: too small'))
    .mockRejectedValueOnce(Error('The model script failed: too small'))
  const builds = createModelBuilds({ call, write, revise, sites: () => sites })
  async function order(model: Record<string, unknown>) {
    await builds.tool.execute('order', { style: 'paint', models: [model] } as never, undefined, undefined, {} as never)
    await builds.settled()
    return builds.takeReport()?.text
  }
  const others = plan.lots.slice(1).map((_, i) => String(701 + i))
  expect(others.length).toBeGreaterThan(1)
  expect(await order({ into: 'Hut', brief: 'A round hut', site: 'lots' })).toContain(`also:${JSON.stringify(others)}`)
  await order({ into: '700', brief: 'A round hut', also: others })
  const correction = revise.mock.calls.at(-1)![0][0].text
  expect(correction).toContain('Keep its walls within')
  expect(correction).not.toMatch(/build it in at most \d+ triangles/)
  expect(call.mock.calls.at(-1)?.[1]).toMatchObject({ request: { into: '700', also: others } })
})

it.each([
  'The model script failed: wrong height',
  'The model exceeds the authoring limits (materials 20 > 16); simplify it and build again.'
])('keeps cover passable and its triangle target through a same-turn repair of %s', async reason => {
  const sites = village()
  const write = async () => ({ text: 'const variants = [plant()]', usage })
  const call = vi.fn(async (_tool: string, _args: Record<string, unknown>) =>
    JSON.stringify({ id: '700', model: 'models/reeds.glb', stats: { triangles: 3500 } }))
    .mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '700' } }] }))
    .mockRejectedValueOnce(Error(reason))
    .mockRejectedValueOnce(Error(reason))
    .mockRejectedValueOnce(Error(reason))
  const revise = async () => ({ text: JSON.stringify({ finding: 'Height', edits: [] }), usage })
  const builds = createModelBuilds({ call, write, revise, sites: () => sites })
  const order = async (into: string, first = false) => {
    await builds.tool.execute('order', { style: 'Paper', models: [
      { into, brief: 'Reeds', ...(first ? { site: 'cover' as const, triangles: 2000 } : {}) }
    ] }, undefined, undefined, {} as never)
    await builds.settled()
    return builds.takeReport()?.text
  }
  expect(await order('Reeds', true)).toContain('into "700"')
  await order('700')
  const script = expect.stringContaining('addons.strew(root, variants, ' + JSON.stringify(sites.spec))
  expect(call.mock.calls[1][1].request).toMatchObject({ code: script })
  expect(call.mock.calls.slice(-2).map(([, args]) => args.request)).toMatchObject([
    { into: '700', type: 'buildModel', collisions: 'none', code: script },
    { into: '700', type: 'optimizeModel', triangles: 2000 }
  ])
})

it('defaults the coordinator and model writer to Decentraland texture sizes even in high detail', async () => {
  // the coordinator reads the script rules on demand, before writing model code itself
  expect(WEB_ASSISTANT_PROMPT).toContain('read model-building/script.md')
  for (const prompt of [(await createSkillsComponent()).read('model-building/script.md'), MODEL_WRITER_PROMPT]) {
    expect(prompt).toContain('power-of-two textures up to 1024 px per side, even for AAA models')
    expect(prompt).toContain('Reserve larger high-detail canvases (up to 4096 px) for deliberate downsampling')
  }
})

it('carries high detail through the repair and the visual edits of a model', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: 'rim(2)', usage }))
  const review = vi.fn<ModelWriter>(async () => ({
    text: JSON.stringify({ finding: 'Small lip', edits: [['rim', 'flange']] }), usage
  }))
  const call = vi.fn(async (_name: string, _args: Record<string, unknown>) =>
    JSON.stringify({ id: '533', script: 'models/src/pot.js', model: 'models/pot.glb', sourceHash: 'new', clips: [], preview }))
    .mockRejectedValueOnce(Error('Missing argument'))
  const builds = createModelBuilds({ write, review, call })
  await builds.tool.execute('call', {
    style: 'Gloss enamel', models: [{ into: 'Pot', brief: 'Enamel with a raised rim', detail: 'high' }]
  }, undefined, undefined, {} as never)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  expect(review).toHaveBeenCalledOnce()
  for (const [turns] of [...write.mock.calls, ...review.mock.calls]) {
    expect(turns[0].text).toContain('32 materials, 24 custom textures')
    expect(turns[0].text).toContain('Author textures at 1024 px per side or smaller')
    expect(turns[0].text).toContain('1024 px per side in the exported GLB')
    expect(turns[0].text).toContain('Enamel with a raised rim')
  }
  expect(call.mock.calls.map(([, args]) => args)).toMatchObject([
    { request: { type: 'buildModel', detail: 'high', code: 'rim(2)' } },
    { request: { type: 'buildModel', detail: 'high', code: 'rim(2)' } },
    { request: { type: 'buildModel', detail: 'high', code: 'flange(2)', reviewOf: { sourceHash: 'new' } } }
  ])
})
