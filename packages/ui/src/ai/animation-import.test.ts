import { afterEach, expect, it, vi } from 'vitest'
import { createAssetRequests } from './assets'
import { state } from '@scene/state'

const fixture = vi.hoisted(() => {
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], animations: [{ name: 'Work' }] })
  const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, ' '))
  const bytes = new Uint8Array(20 + text.length)
  const view = new DataView(bytes.buffer)
  for (const [at, value] of [[0, 0x46546c67], [4, 2], [8, bytes.length], [12, text.length], [16, 0x4e4f534a]]) view.setUint32(at, value, true)
  bytes.set(text, 20)
  return { bytes, catalog: [{ ref: 'avatar:work', name: 'Work', category: 'actions', seconds: 2.5, description: 'Working hands', tags: ['craft'], filename: 'Work_emote.glb', hash: 'test-content', sha256: '' }] }
})
// the catalog index copies its entries on load, so the hash is in the mock, not set on the fixture afterwards
vi.mock('../avatar-animations/catalog.json', async () => {
  const { createHash: hash } = await vi.importActual<typeof import('node:crypto')>('node:crypto')
  return { default: fixture.catalog.map((clip) => ({ ...clip, sha256: hash('sha256').update(fixture.bytes).digest('hex') })) }
})
vi.mock('../avatar-animations/library.json', () => ({ default: [] }))
vi.mock('../avatar-animations/builtin.json', () => ({ default: [] }))
vi.mock('@scene/state', () => ({ state: { frozen: true } }))
vi.mock('../actions/playback', () => ({ playback: { by: null } }))
vi.mock('../features/editor/entry-mode', () => ({ entryMode: () => false }))
vi.mock('./playtest', () => ({ stopPlay: vi.fn() }))
vi.mock('../prefabs/library', () => ({ listLibrary: vi.fn(), copyLibraryPrefabIntoProject: vi.fn() }))

function setup() {
  const files = new Map<string, Uint8Array>()
  const write = vi.fn(async (path: string, bytes: Uint8Array, expected: Uint8Array | null, signal: AbortSignal) => {
    signal.throwIfAborted()
    if (expected !== null || files.has(path)) throw new Error('File changed')
    files.set(path, bytes)
  })
  const fetch = vi.fn(async () => new Response(fixture.bytes))
  vi.stubGlobal('fetch', fetch)
  const assets = createAssetRequests({ files: () => files, write })
  return { files, write, fetch, run: (request: Record<string, unknown>, signal = new AbortController().signal) => assets(request, signal) }
}

afterEach(() => { vi.unstubAllGlobals(); state.frozen = true })

it('discovers and imports an avatar clip, then reuses the exact saved bytes without downloading again', async () => {
  const { run, fetch, files } = setup()
  expect(await run({ action: 'search_animations', query: 'craft' })).toMatchObject({ total: 1, results: [{ ref: 'avatar:work' }] })
  expect(await run({ action: 'import_animation', ref: 'avatar:work' })).toMatchObject({ path: 'animations/Work_emote.glb', clips: ['Work'], reused: false })
  expect(files.get('animations/Work_emote.glb')).toEqual(fixture.bytes)
  expect(fetch).toHaveBeenCalledWith('https://builder-items.decentraland.org/contents/test-content', expect.objectContaining({ credentials: 'omit', redirect: 'error' }))
  expect(await run({ action: 'import_animation', ref: 'avatar:work' })).toMatchObject({ reused: true })
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('rejects arbitrary refs, changed local files and changed remote content before writing', async () => {
  const { run, fetch, files, write } = setup()
  await expect(run({ action: 'import_animation', ref: 'https://example.com/clip.glb' })).rejects.toThrow('search_animations')
  expect(fetch).not.toHaveBeenCalled()
  files.set('animations/Work_emote.glb', new Uint8Array([1, 2]))
  await expect(run({ action: 'import_animation', ref: 'avatar:work' })).rejects.toThrow('different content')
  expect(fetch).not.toHaveBeenCalled()
  files.clear()
  fetch.mockResolvedValueOnce(new Response(new Uint8Array([3, 4])))
  await expect(run({ action: 'import_animation', ref: 'avatar:work' })).rejects.toThrow('hash')
  expect(write).not.toHaveBeenCalled()
})

it('refuses imports during Play and rechecks edit mode and cancellation after downloading', async () => {
  const { run, fetch, write } = setup()
  state.frozen = false
  expect(await run({ action: 'search_animations', query: 'work' })).toMatchObject({ total: 1 })
  await expect(run({ action: 'import_animation', ref: 'avatar:work' })).rejects.toThrow('Ask the creator to press Stop')
  expect(fetch).not.toHaveBeenCalled()
  state.frozen = true
  fetch.mockImplementationOnce(async () => { state.frozen = false; return new Response(fixture.bytes) })
  await expect(run({ action: 'import_animation', ref: 'avatar:work' })).rejects.toThrow('Ask the creator to press Stop')
  state.frozen = true
  const controller = new AbortController()
  fetch.mockImplementationOnce(async () => { controller.abort(new Error('Cancelled')); return new Response(fixture.bytes) })
  await expect(run({ action: 'import_animation', ref: 'avatar:work' }, controller.signal)).rejects.toThrow('Cancelled')
  expect(write).not.toHaveBeenCalled()
})
