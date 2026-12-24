import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureContentMapped } from '../assets'
import { dataLayerListFiles, dataLayerSaveFileBytes } from '../engine/datalayer'
import { saveSound, soundPaths } from './sound-requests'

vi.mock('../assets', () => ({ ensureContentMapped: vi.fn(async () => true) }))
vi.mock('../engine/datalayer', () => ({ dataLayerListFiles: vi.fn(), dataLayerSaveFileBytes: vi.fn() }))

const mp3 = btoa(String.fromCharCode(0xff, 0xfb, 0x90, 0x00))
const signal = new AbortController().signal

const folder = 'assets/audio/generated'

describe('made sounds', () => {
  let files: string[]
  beforeEach(() => {
    files = []
    vi.mocked(dataLayerListFiles).mockImplementation(async () => [...files])
    vi.mocked(dataLayerSaveFileBytes).mockClear().mockImplementation(async (path) => { files.push(path) })
  })

  it('names sounds before they are made, around the files there are and the paths already promised', async () => {
    files = [`${folder}/cannon.mp3`]
    expect(await soundPaths({ names: ['cannon', 'sea', 'bell'], taken: [`${folder}/sea.mp3`] }))
      .toEqual({ paths: [`${folder}/cannon-2.mp3`, `${folder}/sea-2.mp3`, `${folder}/bell.mp3`] })
    for (const request of [{}, { names: ['../x'] }, { names: [1] }, { names: ['x'], taken: 'y' }]) await expect(soundPaths(request)).rejects.toThrow('soundPaths needs')
  })

  it('never writes over an earlier take, also when two arrive together', async () => {
    files = [`${folder}/Cannon.mp3`]
    const cannon = { path: `${folder}/cannon.mp3`, audio: mp3 }
    const saved = await Promise.all([saveSound(cannon, signal), saveSound(cannon, signal)])
    expect(saved.map(({ path }) => path)).toEqual(['assets/audio/generated/cannon-2.mp3', 'assets/audio/generated/cannon-3.mp3'])
    expect(vi.mocked(dataLayerSaveFileBytes).mock.calls[0][1]).toEqual(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))
  })

  it('says when the running scene cannot play it yet', async () => {
    vi.mocked(ensureContentMapped).mockResolvedValueOnce(false)
    expect(await saveSound({ path: `${folder}/sea.mp3`, audio: mp3 }, signal)).toMatchObject({ path: 'assets/audio/generated/sea.mp3', mapped: false, note: expect.stringContaining('next build') })
  })

  it('refuses a name that leaves the folder and bytes that are not an mp3', async () => {
    const path = `${folder}/x.mp3`
    for (const request of [{ path: `${folder}/../x.mp3`, audio: mp3 }, { path: 'assets/x.mp3', audio: mp3 }, { path, audio: btoa('<html>') }, { path, audio: '?' }, { path }]) {
      await expect(saveSound(request, signal)).rejects.toThrow('saveSound needs')
    }
    await expect(saveSound({ path, audio: mp3 }, AbortSignal.abort())).rejects.toThrow()
    expect(dataLayerSaveFileBytes).not.toHaveBeenCalled()
  })
})
