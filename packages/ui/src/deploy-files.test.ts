import { beforeEach, describe, expect, it, vi } from 'vitest'

const { files, removed, texts, failing } = vi.hoisted(() => ({
  files: new Map<string, number>(), removed: [] as string[][], texts: new Map<string, string>(), failing: new Set<string>()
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
  files.clear(); removed.length = 0; texts.clear(); failing.clear()
  for (const [path, size] of [[MASTER, 30 * MB], [COPY, 2 * MB], [PRIOR, 20 * MB], [ORPHAN, 5 * MB], [SIGN, 1536], ['src/index.ts', 100], ['scene.json', 10]] as const) files.set(path, size)
  texts.set('src/index.ts', `GltfContainer.create(e, { src: '${SIGN}' })`)
  state.snapshot = { '512': { GltfContainer: { src: COPY } } }
  // the host leaves the scene's source out of a deployment
  setPublishedSize(async () => {
    const sizes = new Map([...files].filter(([path]) => !path.endsWith('.ts')))
    return { bytes: [...sizes.values()].reduce((total, size) => total + size, 0), files: sizes.size, sizes }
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
    expect(answer.megabytes).toBe(32)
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

  it('asks for paths', async () => {
    await expect(deleteSpareFiles(undefined)).rejects.toThrow('deleteFiles needs paths')
    await expect(deleteSpareFiles([])).rejects.toThrow('deleteFiles needs paths')
    await expect(deleteSpareFiles([7])).rejects.toThrow('deleteFiles needs paths')
    expect(removed).toEqual([])
  })
})
