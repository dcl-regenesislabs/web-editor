import * as compiler from '@dcl-editor/scene-compiler'
import { describe, expect, it, vi } from 'vitest'
import { createPreviews } from './preview'

// the build worker and the Cache API belong to the browser
vi.mock('@dcl-editor/scene-compiler', async (importOriginal) => ({
  ...(await importOriginal<typeof compiler>()),
  createSceneBuilder: vi.fn(),
  publishPreview: vi.fn()
}))

const store: compiler.PackageStore = { has: () => false, list: () => [], read: () => undefined, write: () => {}, remove: () => {} }

function open() {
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
    emit: () => {},
    log: () => {},
    packages: store,
    saveLock: async () => {},
    onPackages: () => {}
  })
  return previews.open('project', new Map([['scene.json', new TextEncoder().encode('{"scene":{"parcels":["0,0"],"base":"0,0"}}')]]))
}

describe('the open project\'s preview', () => {
  it('builds again when flushed after a failed build, though no file changed', async () => {
    vi.mocked(compiler.publishPreview)
      .mockRejectedValueOnce(new Error('The preview could not be stored'))
      .mockResolvedValue({ realmUrl: '', entityId: '' })
    const preview = open()
    await expect(preview.start()).resolves.toBe(false)
    await expect(preview.flush()).resolves.toBe(true)
    // once served, a flush with nothing new builds nothing
    await expect(preview.flush()).resolves.toBe(true)
    expect(compiler.publishPreview).toHaveBeenCalledTimes(2)
  })
})
