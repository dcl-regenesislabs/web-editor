import type { SceneBuildEvent } from '@dcl-editor/contract'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureContentMapped } from './assets'

const { sceneContent } = vi.hoisted(() => ({ sceneContent: vi.fn<() => Promise<string[]>>() }))
vi.mock('./engine/cmd', () => ({ cmd: { sceneContent } }))
vi.mock('./engine/datalayer', () => ({ dataLayerAvailable: () => true, dataLayerListFiles: async () => [], dataLayerSaveFileBytes: async () => {} }))
vi.mock('./engine/bus', () => ({ sceneRpc: async () => null }))
vi.mock('@scene/inspector', () => ({ createEntities: async () => [] }))
vi.mock('@scene/state', () => ({ state: { snapshot: {} }, setSelected: () => {} }))
vi.mock('./panels/reveal', () => ({ revealInTree: () => {} }))
vi.mock('@scene/custom-components', () => ({ NAME_COMPONENT: 'core-schema::Name' }))
vi.mock('./log', () => ({ log: { warn: () => {}, debug: () => {}, error: () => {} } }))

const SOUND = 'assets/audio/library/coin.mp3'

describe('mapping new content into the running scene', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    sceneContent.mockReset()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('answers as soon as the content map lists the file', async () => {
    sceneContent.mockResolvedValueOnce([]).mockResolvedValue(['Assets/Audio/Library/Coin.mp3'])
    const mapped = ensureContentMapped(SOUND)
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(mapped).resolves.toBe(true)
  })

  it('refreshes a model and its shared textures together and waits for the last one', async () => {
    const model = 'models/street.glb'
    const maps = ['models/brick.png', 'models/stone.png']
    sceneContent.mockResolvedValueOnce([model, maps[0]]).mockResolvedValue([model, ...maps])
    const pending = ensureContentMapped(model, maps)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe(true)
    expect(sceneContent).toHaveBeenCalledTimes(2)
  })

  it('releases a queued writer on a matching failed publication and allows a later repair', async () => {
    let emit!: (event: SceneBuildEvent) => void
    const onBuildEvent = vi.fn((cb: typeof emit) => { emit = cb })
    vi.stubGlobal('window', { editorShell: { onBuildEvent } })
    sceneContent.mockResolvedValue([])
    const model = 'models/gate.glb'
    const pending = ensureContentMapped(model, ['models/stone.png'])
    const sound = ensureContentMapped(SOUND)
    emit({ type: 'buildStarted', changed: ['Models/Stone.png'] })
    emit({ type: 'failed', message: 'Compilation failed' })
    let result: boolean | undefined
    void pending.then(ok => { result = ok })
    await vi.advanceTimersByTimeAsync(600)
    expect(result).toBe(false)
    const repaired = ensureContentMapped(model, ['models/stone.png'])
    await vi.advanceTimersByTimeAsync(600)
    emit({ type: 'buildStarted', changed: [SOUND, model, 'models/stone.png'] })
    sceneContent.mockResolvedValue([SOUND, model, 'models/stone.png'])
    emit({ type: 'bundleSaved' })
    await vi.advanceTimersByTimeAsync(600)
    await expect(sound).resolves.toBe(true)
    await expect(repaired).resolves.toBe(true)
    expect(onBuildEvent).toHaveBeenCalledTimes(1)
  })

  it('gives up within its time budget when each refresh of the map is slow', async () => {
    // the preview refreshes the map before answering: seconds per poll on a slow one
    sceneContent.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve([]), 5_500)))
    let settled: boolean | null = null
    void ensureContentMapped(SOUND).then((mapped) => { settled = mapped })
    await vi.advanceTimersByTimeAsync(11_000)
    expect(settled).toBe(false)
  })

  it('gives up when the engine never answers', async () => {
    sceneContent.mockImplementation(() => new Promise(() => {}))
    let settled: boolean | null = null
    void ensureContentMapped(SOUND).then((mapped) => { settled = mapped })
    await vi.advanceTimersByTimeAsync(11_000)
    expect(settled).toBe(false)
  })
})
