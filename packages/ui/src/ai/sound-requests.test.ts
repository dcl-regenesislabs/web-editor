import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureContentMapped } from '../assets'
import { dataLayerListFiles, dataLayerSaveFileBytes } from '../engine/datalayer'
import { saveSound } from './sound-requests'

vi.mock('../assets', () => ({ ensureContentMapped: vi.fn(async () => true) }))
vi.mock('../engine/datalayer', () => ({ dataLayerListFiles: vi.fn(), dataLayerSaveFileBytes: vi.fn() }))

const mp3 = btoa(String.fromCharCode(0xff, 0xfb, 0x90, 0x00))
const signal = new AbortController().signal

describe('saveSound', () => {
  let files: string[]
  beforeEach(() => {
    files = []
    vi.mocked(dataLayerListFiles).mockImplementation(async () => [...files])
    vi.mocked(dataLayerSaveFileBytes).mockClear().mockImplementation(async (path) => { files.push(path) })
  })

  it('never writes over an earlier take, also when two arrive together', async () => {
    files = ['assets/audio/generated/Cannon.mp3']
    const saved = await Promise.all([saveSound({ name: 'cannon', audio: mp3 }, signal), saveSound({ name: 'cannon', audio: mp3 }, signal)])
    expect(saved.map(({ path }) => path)).toEqual(['assets/audio/generated/cannon-2.mp3', 'assets/audio/generated/cannon-3.mp3'])
    expect(vi.mocked(dataLayerSaveFileBytes).mock.calls[0][1]).toEqual(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))
  })

  it('says when the running scene cannot play it yet', async () => {
    vi.mocked(ensureContentMapped).mockResolvedValueOnce(false)
    expect(await saveSound({ name: 'sea', audio: mp3 }, signal)).toMatchObject({ path: 'assets/audio/generated/sea.mp3', mapped: false, note: expect.stringContaining('next build') })
  })

  it('refuses a name that leaves the folder and bytes that are not an mp3', async () => {
    for (const request of [{ name: '../x', audio: mp3 }, { name: 'x', audio: btoa('<html>') }, { name: 'x', audio: '?' }, { name: 'x' }]) {
      await expect(saveSound(request, signal)).rejects.toThrow('saveSound needs')
    }
    await expect(saveSound({ name: 'x', audio: mp3 }, AbortSignal.abort())).rejects.toThrow()
    expect(dataLayerSaveFileBytes).not.toHaveBeenCalled()
  })
})
