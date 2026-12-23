import { beforeEach, describe, expect, it, vi } from 'vitest'

const { files, removed, texts, failing, same, save } = vi.hoisted(() => ({
  files: new Map<string, number>(), removed: [] as string[][], texts: new Map<string, string>(), failing: new Set<string>(),
  // paths that hold the same bytes as another, by a content id they share
  same: new Map<string, string>(),
  // an edit still waiting to be saved, and whether saving works
  save: { pending: null as (() => void) | null, ok: true }
}))
vi.mock('./core/autosave', () => ({
  flushPendingSave: async () => {
    if (save.ok) save.pending?.()
    save.pending = null
    return { pending: true, ok: save.ok }
  }
}))
vi.mock('./engine/datalayer', () => ({
  dataLayerListFiles: async () => [...files.keys()],
  dataLayerReadFile: async (path: string) => texts.get(path) ?? '',
  dataLayerReadFileBytes: async () => { throw new Error('not a readable model') },
  dataLayerRealm: () => 'project',
  dataLayerPathTick: () => 0,
  dataLayerRemoveFiles: async (paths: string[]) => {
    removed.push(paths)
    for (const path of paths) if (!failing.has(path)) files.delete(path)
    return paths.filter((path) => failing.has(path))
  }
}))
import { state } from '@scene/state'
import { deleteSpareFiles, deploySize } from './deploy-files'
import { setPublishedSize } from './scene-budget'

const MB = 1024 * 1024
const MASTER = 'models/tower-11111111.glb'
const COPY = `models/tower-11111111-optimized-${'f'.repeat(64)}.glb`
const PRIOR = 'models/tower-22222222.glb'
const ORPHAN = 'models/rock.glb'
const SIGN = 'models/sign.glb'

beforeEach(() => {
  files.clear(); removed.length = 0; texts.clear(); failing.clear(); same.clear()
  save.pending = null; save.ok = true
  for (const [path, size] of [[MASTER, 30 * MB], [COPY, 2 * MB], [PRIOR, 20 * MB], [ORPHAN, 5 * MB], [SIGN, 1536], ['src/index.ts', 100], ['scene.json', 10]] as const) files.set(path, size)
  texts.set('src/index.ts', `GltfContainer.create(e, { src: '${SIGN}' })`)
  state.snapshot = { '512': { GltfContainer: { src: COPY } } }
  // the host leaves the scene's source out of a deployment, and counts identical files once
  setPublishedSize(async () => {
    const sizes = new Map([...files].filter(([path]) => !path.endsWith('.ts')))
    const contents = new Map([...sizes.keys()].map((path) => [path, same.get(path) ?? path]))
    const unique = new Map([...sizes].map(([path, size]) => [contents.get(path), size]))
    return { bytes: [...unique.values()].reduce((total, size) => total + size, 0), files: sizes.size, sizes, contents }
  })
})

describe('what a deployment weighs', () => {
  it('sets apart the files the published scene does without, largest first, from the largest it uses', async () => {
    const size = await deploySize()
    expect(size).toMatchObject({
      megabytes: 57,
      files: 6,
      deletable: {
        megabytes: 55,
        files: [
          { path: MASTER, kb: 30 * 1024, use: 'master' },
          { path: PRIOR, kb: 20 * 1024, use: 'older build' },
          { path: ORPHAN, kb: 5 * 1024, use: 'unused' }
        ]
      },
      largest: [{ path: COPY, kb: 2 * 1024 }, { path: SIGN, kb: 2 }, { path: 'scene.json', kb: 1 }]
    })
    expect(size.deletable).not.toHaveProperty('more')
  })

  it('counts what deleting frees as a publish does: identical files once, and nothing for bytes a kept file also holds', async () => {
    const TWIN = 'models/boulder.glb'
    const SPARE_SIGN = 'models/placard.glb'
    files.set(TWIN, 5 * MB)
    files.set(SPARE_SIGN, 1536)
    for (const [path, content] of [[ORPHAN, 'rock'], [TWIN, 'rock'], [SIGN, 'sign'], [SPARE_SIGN, 'sign']] as const) same.set(path, content)
    const size = await deploySize()
    expect(size.deletable.files.map((file) => file.path)).toEqual([MASTER, PRIOR, ORPHAN, TWIN, SPARE_SIGN])
    expect([size.megabytes, size.files, size.deletable.megabytes]).toEqual([57, 8, 55])
    expect((await deleteSpareFiles([MASTER, PRIOR, ORPHAN, TWIN, SPARE_SIGN])).megabytes).toBe(2)
  })

  it('measures the scene as last edited, not as last saved', async () => {
    // a file the host does not see until the pending save writes it
    save.pending = () => files.set('assets/scene/main.composite', 3 * MB)
    expect((await deploySize()).megabytes).toBe(60)
    save.pending = () => files.set('assets/scene/main.composite', 4 * MB)
    save.ok = false
    await expect(deploySize()).rejects.toThrow('could not be saved')
  })

  it('says how many deletable files it left out of a long list', async () => {
    for (let i = 0; i < 45; i++) files.set(`models/prop${i}.glb`, 1024)
    const { deletable } = await deploySize()
    expect(deletable.files).toHaveLength(40)
    expect(deletable.more).toBe(8)
  })

  it('refuses where no host measures a deployment, rather than guess from the placed models', async () => {
    setPublishedSize(async () => ({ bytes: 1, files: 1 }))
    await expect(deploySize()).rejects.toThrow('cannot measure')
    setPublishedSize(null)
    await expect(deploySize()).rejects.toThrow('cannot measure')
  })
})

describe('deleting what the published scene does without', () => {
  it('deletes only the files the scan calls spare, and answers what is left to deploy', async () => {
    const answer = await deleteSpareFiles([PRIOR, COPY, SIGN, ORPHAN, 'models/nothing.glb'])
    expect(answer.deleted).toEqual([PRIOR, ORPHAN])
    expect(answer.refused.map((r) => r.path)).toEqual([COPY, SIGN, 'models/nothing.glb'])
    expect([answer.megabytes, answer.files]).toEqual([32, 4])
    expect([...files.keys()]).toEqual([MASTER, COPY, SIGN, 'src/index.ts', 'scene.json'])
  })

  it('lets a master go while its optimized copy stays placed, and keeps the script it is rebuilt from', async () => {
    files.set('models/src/tower.js', 400)
    expect((await deleteSpareFiles([MASTER])).deleted).toEqual([MASTER])
    expect(files.has(COPY)).toBe(true)
    expect(files.has('models/src/tower.js')).toBe(true)
  })

  it('reports a file the store would not delete instead of dropping it', async () => {
    failing.add(ORPHAN)
    const answer = await deleteSpareFiles([ORPHAN, PRIOR])
    expect(answer.deleted).toEqual([PRIOR])
    expect(answer.refused).toEqual([{ path: ORPHAN, why: `${ORPHAN} could not be deleted` }])
  })

  it('answers what it deleted when what is left cannot be measured, as nothing brings those files back', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setPublishedSize(async () => { throw new Error('offline') })
    const answer = await deleteSpareFiles([ORPHAN, SIGN])
    expect(answer).toMatchObject({ deleted: [ORPHAN], refused: [{ path: SIGN }], note: expect.stringContaining('run deploySize') })
    expect(answer).not.toHaveProperty('megabytes')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('asks for paths', async () => {
    await expect(deleteSpareFiles(undefined)).rejects.toThrow('deleteFiles needs paths')
    await expect(deleteSpareFiles([])).rejects.toThrow('deleteFiles needs paths')
    await expect(deleteSpareFiles([7])).rejects.toThrow('deleteFiles needs paths')
    expect(removed).toEqual([])
  })
})
