import { afterEach, describe, expect, it, vi } from 'vitest'
import { parsePrefabComposite, parsePrefabData, substituteAssetPath } from '@ui/prefabs/format'
import { createBuiltinPrefabs } from './builtin-prefabs'
import { createPrefabLibrary, type ProjectFiles } from './prefab-library'
import { prefabModelBuilder, type ModelBuilder } from './prefab-models'

const name = 'beacon-tower'
const data = JSON.stringify({ id: 'b07a3f08-26ad-4035-8938-9283d92de63b', name: 'Beacon Tower', category: 'custom', tags: ['light'], origin: { source: 'builtin' } })
const recipe = { model: 'lighthouse', style: 'harbor' }
const ref = 'builtin:' + name

function example(build: ModelBuilder) {
  const files = new Map<string, Uint8Array>([['scene.json', new Uint8Array()], ['src/index.ts', new TextEncoder().encode('custom rules')]])
  const project: ProjectFiles = {
    id: 'alpha', files: () => files,
    write: async (path, bytes) => { files.set(path, bytes) },
    remove: async path => { files.delete(path) }
  }
  const builtin = createBuiltinPrefabs('https://example.org/', 'expected', async (_url, integrity) => {
    expect(integrity).toBe('expected')
    return Response.json([{ name, data, recipe, files: {} }])
  }, build)
  return { project, files, library: createPrefabLibrary({ builtin, user: () => null }) }
}

describe('visual parts in the prefab library', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('lists without building, copies a normal prefab and reuses it without changing game scripts', async () => {
    const build = vi.fn(async () => ({ bytes: Uint8Array.of(42), clips: ['Motion'] }))
    const { library, files, project } = example(build)
    expect(await library.list()).toEqual([{ ref, data, scope: 'builtin' }])
    expect(build).not.toHaveBeenCalled()
    const folder = 'custom/beacon_tower'
    expect(await library.copyIn(ref, project)).toMatchObject({ folder, reused: false })
    expect(await library.copyIn(ref, project)).toMatchObject({ folder, reused: true })
    expect(build).toHaveBeenCalledOnce()
    expect(build).toHaveBeenCalledWith(recipe, expect.any(Number))
    const text = (path: string) => new TextDecoder().decode(files.get(path))
    expect(text('src/index.ts')).toBe('custom rules')
    expect(parsePrefabData(text(folder + '/data.json'), name, '')).toMatchObject({ name: 'Beacon Tower' })
    const composite = parsePrefabComposite(text(folder + '/composite.json'), folder)
    substituteAssetPath(composite.components, folder)
    expect(composite.components).toMatchObject([
      { name: 'core-schema::Name' },
      { name: 'core::GltfContainer', data: { 0: { json: { src: folder + '/model.glb' } } } },
      { name: 'core::Animator', data: { 0: { json: { states: [{ clip: 'Motion', playing: true }] } } } }
    ])
    expect(files.get(folder + '/model.glb')).toEqual(Uint8Array.of(42))
    expect(files.size).toBe(5)
  })

  it('finishes generation before the first write and disposes a failed worker', async () => {
    const stop = vi.fn()
    vi.stubGlobal('Worker', class {
      terminate = stop
      onmessage?: (event: { data: { error: string } }) => void
      postMessage() { this.onmessage?.({ data: { error: 'invalid GLB' } }) }
    })
    const { project, files, library } = example(prefabModelBuilder(async () => ''))
    await expect(library.copyIn(ref, project)).rejects.toThrow('invalid GLB')
    expect(stop).toHaveBeenCalledOnce()
    expect(files.size).toBe(2)
  })
})
