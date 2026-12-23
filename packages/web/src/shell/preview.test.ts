import type { SceneBuildEvent } from '@dcl-editor/contract'
import * as compiler from '@dcl-editor/scene-compiler'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryProfile } from '../store/memory-backend'
import { ProjectStore } from '../store/project-store'
import { clearClosedPreviews, createPreviews } from './preview'

it('cleans closed previews without taking a running game offline in another tab', async () => {
  const backend = memoryProfile()
  const editing = new ProjectStore(backend)
  const closing = new ProjectStore(backend)
  const { id } = await editing.create('Festival', [])
  await editing.patch(id, { previewId: 'festival' })
  await editing.open(id)
  const train = await closing.create('Train', [])
  await closing.open(train.id)
  const root = 'https://editor.test/app/preview/'
  const keys = new Set(['festival/manifest', 'festival/content/scene', train.id + '/manifest', 'obsolete/manifest', '/another/preview/manifest']
    .map(path => new URL(path, root).href))
  const cache = {
    keys: async () => [...keys].map(url => new Request(url)),
    delete: async (request: Request) => keys.delete(request.url)
  }
  await clearClosedPreviews(cache, root, closing)
  expect([...keys]).toEqual([root + 'festival/manifest', root + 'festival/content/scene', root + train.id + '/manifest', 'https://editor.test/another/preview/manifest'])
  closing.close(train.id)
  await clearClosedPreviews(cache, root, closing)
  expect(keys.has(root + train.id + '/manifest')).toBe(false)
  expect(keys.has(root + 'festival/content/scene')).toBe(true)
  editing.close(id)
  await clearClosedPreviews(cache, root, closing)
  expect([...keys]).toEqual(['https://editor.test/another/preview/manifest'])
})

// the build worker and the Cache API belong to the browser
vi.mock('@dcl-editor/scene-compiler', async (importOriginal) => ({
  ...(await importOriginal<typeof compiler>()),
  createSceneBuilder: vi.fn(),
  publishPreview: vi.fn()
}))

const store: compiler.PackageStore = { has: () => false, list: () => [], read: () => undefined, write: () => {}, remove: () => {} }
const served = { realmUrl: '', entityId: '' }

function open(emit: (event: SceneBuildEvent) => void = () => {}, more: string[] = []) {
  vi.mocked(compiler.createSceneBuilder).mockReturnValue({
    ready: Promise.resolve({ sdkVersion: '7.0.0', esbuildVersion: '0.0.0', snapshot: { sdkVersion: '7.0.0', provided: {} } }),
    build: async () => ({ buildId: 1, ok: true, outputs: new Map(), diagnostics: [], events: [], ms: 1 }),
    setPackages: async () => ({ packages: 0, files: 0, bytes: 0, shadowed: [] }),
    dispose: () => {}
  })
  const previews = createPreviews({
    pageDir: 'http://localhost:5173/',
    urls: { workerUrl: '', wasmUrl: '', snapshotUrl: '' },
    machineId: async () => 'machine',
    emit,
    log: () => {},
    packages: store,
    saveLock: async () => {},
    onPackages: () => {}
  })
  const files = new Map([['scene.json', new TextEncoder().encode('{"scene":{"parcels":["0,0"],"base":"0,0"}}')]])
  for (const path of more) files.set(path, new TextEncoder().encode('export {}\n'))
  return previews.open('project', files)
}

describe('the open project\'s preview', () => {
  beforeEach(() => {
    vi.mocked(compiler.publishPreview).mockReset()
  })

  it('makes imported runtime helpers available on the first build and respects a creator copy', async () => {
    const publish = vi.mocked(compiler.publishPreview).mockResolvedValue(served)
    const preview = open()
    const script = 'src/scripts/game/Rider.ts'
    const ride = 'src/scripts/runtime/ride.ts'
    const local = new TextEncoder().encode('export const custom = 1')
    preview.files.set(script, new TextEncoder().encode("import { rideFrame } from '../runtime/ride'"))
    await preview.start()
    expect(new TextDecoder().decode(publish.mock.calls[0][0].files.get(ride))).toContain('function rideFrame')
    expect(preview.files.has(ride)).toBe(false)
    preview.files.set(ride, local)
    preview.files.set(script, new TextEncoder().encode("import '../runtime/ride'\nimport '../runtime/avatarAction'"))
    preview.changed(script)
    await preview.flush()
    const next = publish.mock.calls[1][0].files
    expect(next.get(ride)).toBe(local)
    expect(next.has('src/scripts/runtime/avatarAction.ts')).toBe(true)
  })

  it('forgets edited buffers while retaining unrelated asset versions in this project only', async () => {
    const publish = vi.mocked(compiler.publishPreview).mockResolvedValue(served)
    const preview = open(undefined, ['sail.glb', 'rope.glb'])
    await preview.start()
    const { files, versions } = publish.mock.calls[0][0]
    const sail = files.get('sail.glb')!
    const rope = files.get('rope.glb')!
    versions!.set(sail, 'sail').set(rope, 'rope')
    sail[0]++
    preview.changed('sail.glb')
    await preview.flush()
    const next = publish.mock.calls[1][0].versions
    expect(next?.get(sail)).toBeUndefined()
    expect(next?.get(rope)).toBe('rope')
    await open().start()
    expect(publish.mock.calls[2][0].versions).not.toBe(next)
  })

  it('builds again when flushed after a failed build, though no file changed', async () => {
    vi.mocked(compiler.publishPreview)
      .mockRejectedValueOnce(new Error('The preview could not be stored'))
      .mockResolvedValue(served)
    const preview = open()
    await expect(preview.start()).resolves.toBe(false)
    expect(preview.failure()).toBe('The preview could not be stored')
    await expect(preview.flush()).resolves.toBe(true)
    expect(preview.failure()).toBeNull()
    // once served, a flush with nothing new builds nothing
    await expect(preview.flush()).resolves.toBe(true)
    expect(compiler.publishPreview).toHaveBeenCalledTimes(2)
  })

  it('names a failed build\'s file in the builds after it until one works, never retrying it on its own', async () => {
    vi.mocked(compiler.publishPreview)
      .mockResolvedValueOnce(served)
      .mockRejectedValueOnce(new Error('The preview could not be stored'))
      .mockRejectedValueOnce(new Error('The preview could not be stored'))
      .mockResolvedValue(served)
    const named: string[][] = []
    const preview = open((event) => {
      if (event.type === 'buildStarted') named.push(event.changed)
    })
    await expect(preview.start()).resolves.toBe(true)
    preview.changed('src/game.ts')
    await expect(preview.flush()).resolves.toBe(false)
    // the next build names it, whether a flush with nothing changed forces it or a change starts it
    await expect(preview.flush()).resolves.toBe(false)
    preview.changed('assets/scene/main.composite')
    await expect(preview.flush()).resolves.toBe(true)
    // served now: a later build names only its own files
    preview.changed('assets/scene/main.composite')
    await expect(preview.flush()).resolves.toBe(true)
    expect(named).toEqual([
      [],
      ['src/game.ts'],
      ['src/game.ts'],
      ['src/game.ts', 'assets/scene/main.composite'],
      ['assets/scene/main.composite']
    ])
  })

  it('names every file in the build after a failed first build, which built none of them', async () => {
    vi.mocked(compiler.publishPreview).mockRejectedValueOnce(new Error('The preview could not be stored')).mockResolvedValue(served)
    const named: string[][] = []
    const preview = open((event) => {
      if (event.type === 'buildStarted') named.push(event.changed)
    }, ['src/index.ts'])
    await expect(preview.start()).resolves.toBe(false)
    preview.changed('assets/scene/main.composite')
    await expect(preview.flush()).resolves.toBe(true)
    expect(named).toEqual([[], ['scene.json', 'src/index.ts', 'assets/scene/main.composite']])
  })
})
