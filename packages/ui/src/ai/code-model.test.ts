import { describe, expect, it, vi } from 'vitest'

const { replies, sent } = vi.hoisted(() => ({ replies: [] as unknown[], sent: vi.fn() }))
vi.mock('../three/client', () => ({
  startThreeWorker: async () => {
    const worker = {
      onmessage: null as ((event: { data: unknown }) => void) | null,
      postMessage: (request: unknown) => {
        sent(request)
        queueMicrotask(() => worker.onmessage?.({ data: replies.shift() }))
      },
      terminate: () => {}
    }
    return worker
  }
}))
import { buildCodeModel, optimizeCodeModel, overBudget } from './code-model'

const built = (extra: Record<string, unknown>) => ({ kind: 'built', glb: new ArrayBuffer(8), clips: [], library: [], ...extra })

it('requires optimizer replies and leaves the master available after a refusal', async () => {
  const master = Uint8Array.of(10, 20)
  const signal = new AbortController().signal
  replies.push(built({}), { kind: 'failed', error: 'Unsupported geometry' }, { kind: 'optimized', glb: Uint8Array.of(11).buffer })
  await expect(optimizeCodeModel(master, 0.5, signal)).rejects.toThrow('No optimized model')
  await expect(optimizeCodeModel(master, 0.5, signal)).rejects.toThrow('Unsupported geometry')
  await expect(optimizeCodeModel(master, 0.5, signal)).resolves.toEqual(Uint8Array.of(11))
  expect(master).toEqual(Uint8Array.of(10, 20))
})

describe('a build reply the model script may have forged', () => {
  it('is refused when it names a shared material that is not in the library, or carries an oversized model', async () => {
    replies.push(built({ library: ['x/0'] }), built({ glb: new ArrayBuffer(50_000_001) }))
    await expect(buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)).rejects.toThrow(/unknown shared material/)
    await expect(buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)).rejects.toThrow(/over 50 MB/)
  })

  it('accepts large models at either level but checks timing against the worker deadline', async () => {
    const glb = new ArrayBuffer(24 * 1024 * 1024)
    const times = { geometry: 22_000, glb: 150, surfaces: 240 }
    const signal = new AbortController().signal
    replies.push(built({ glb, times }), built({ glb, times }))
    const high = await buildCodeModel('root', 'Ocean', signal, undefined, 'high')
    expect(sent).toHaveBeenLastCalledWith(expect.objectContaining({ detail: 'high' }))
    expect(high.bytes.buffer).toBe(glb)
    expect(high.times).toEqual(times)
    const standard = await buildCodeModel('root', 'Ocean', signal)
    expect(standard.bytes.buffer).toBe(glb)
    expect(standard.times).toBeUndefined()
  })

  it('drops implausible or malformed worker times and strips unknown fields', async () => {
    const timing = { geometry: 150, surfaces: 14, glb: 92 }
    const build = () => buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)
    for (const times of [null, { ...timing, glb: 100000 }, { ...timing, surfaces: NaN }, { ...timing, geometry: -1 }]) {
      replies.push(built({ times }))
      expect(await build()).not.toHaveProperty('times')
    }
    replies.push(built({ times: { ...timing, other: 'x' } }))
    expect(await build()).toMatchObject({ times: timing })
    replies.push(built({ times: { ...timing, other: 'x' } }))
    expect(await build()).not.toHaveProperty('times.other')
  })

  it('keeps only a bounded list of text notes', async () => {
    replies.push(built({ notes: [7, 'a'.repeat(5000), ...Array.from({ length: 40 }, () => 'h 2.2')] }))
    const { notes } = await buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)
    expect(notes).toHaveLength(20)
    expect(notes[0]).toHaveLength(600)
  })

  it('passes a well-formed reply through', async () => {
    replies.push(built({ library: ['stone-blocks'], clips: ['Wag'] }))
    const result = await buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)
    expect(result.library).toEqual(['stone-blocks'])
    expect(result.clips).toEqual(['Wag'])
  })

  it('keeps only a few short string warnings', async () => {
    replies.push(built({ warnings: [42, 'x'.repeat(5000), ...Array<string>(20).fill('w')] }))
    const { warnings } = await buildCodeModel('root.add(x)', 'Tower', new AbortController().signal)
    expect(warnings).toHaveLength(8)
    expect(warnings[0]).toHaveLength(300)
  })
})

describe('model export checks', () => {
  it('retains complex surfaces and enforces the export resolution in both modes', () => {
    const hero = { triangles: 500000, materials: 40, textures: 34, largestTexture: 1024 }
    for (const detail of [undefined, 'high'] as const) {
      expect(overBudget(hero, [], detail)).toEqual([])
      expect(overBudget({ ...hero, largestTexture: 2048 }, [], detail)).toEqual(['largestTexture 2048 > 1024'])
    }
  })

  it('lists a texture that is not a power of two with the sizes to use', () => {
    expect(overBudget({ triangles: 10, materials: 1, textures: 1, largestTexture: 300 }, ['300x150 is not a power of two']))
      .toEqual(['300x150 is not a power of two; use 64/128/256/512/1024'])
  })
})
