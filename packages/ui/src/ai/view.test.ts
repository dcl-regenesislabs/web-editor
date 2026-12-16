import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { captureView, MOBILE_VIEW_TIMEOUT_MS, VIEW_TIMEOUT_MS } from './view'

const engine = vi.hoisted(() => ({ consoleCommand: vi.fn(() => new Promise<string>(() => {})) }))
vi.mock('../engine/console', () => engine)
vi.mock('../actions/selection', () => ({ uiFocusEntity: vi.fn() }))
vi.mock('../actions/viewport', () => ({ uiHoldCamera: vi.fn(async () => {}), uiReleaseCamera: vi.fn(async () => {}), uiPoseCamera: vi.fn(async () => {}) }))

const request = { target: 'editor' as const, openIfClosed: false, entity: null, from: null, lookAt: null }

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('fails a view the engine never answers instead of holding the turn', async () => {
  vi.stubGlobal('window', {})
  const rejected = expect(captureView(request, new AbortController().signal)).rejects.toThrow(/did not give a picture within 45 s/)
  await vi.advanceTimersByTimeAsync(VIEW_TIMEOUT_MS)
  await rejected
  expect(engine.consoleCommand).toHaveBeenCalledWith('/screenshot')
  expect(vi.getTimerCount()).toBe(0)
})

it('fails a mobile view whose preview never gives a picture', async () => {
  const shell = {
    phonePreviewState: () => ({ mode: 'embedded' as const, ready: true, url: 'http://preview.test/' }),
    onPhonePreviewState: () => () => {},
    capturePhonePreview: vi.fn(() => new Promise(() => {}))
  }
  vi.stubGlobal('window', { editorShell: shell })
  const rejected = expect(captureView({ ...request, target: 'mobile' }, new AbortController().signal)).rejects.toThrow(/mobile preview did not give a picture/)
  await vi.advanceTimersByTimeAsync(MOBILE_VIEW_TIMEOUT_MS)
  await rejected
  expect(shell.capturePhonePreview).toHaveBeenCalledOnce()
})

it('ends a stuck view as soon as the turn is cancelled', async () => {
  vi.stubGlobal('window', {})
  const controller = new AbortController()
  const rejected = expect(captureView(request, controller.signal)).rejects.toThrow()
  await vi.advanceTimersByTimeAsync(10)
  controller.abort(new Error('Turn cancelled'))
  await rejected
  expect(vi.getTimerCount()).toBe(0)
})


it('compares two engine samples only when requested in Play', async () => {
  const frozen = state.frozen
  state.frozen = false
  let shade = 55
  const close = vi.fn()
  class Surface {
    constructor(public width: number, public height: number) {}
    getContext() {
      return {
        drawImage: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(this.width * this.height * 4).fill(shade) })
      }
    }
    async convertToBlob() { return new Blob() }
  }
  class Reader {
    result = 'data:image/jpeg;base64,AAAA'
    onload = () => {}
    readAsDataURL() { this.onload() }
  }
  vi.stubGlobal('window', {})
  vi.stubGlobal('fetch', async () => ({ blob: async () => new Blob() }))
  vi.stubGlobal('createImageBitmap', async () => ({ width: 720, height: 480, close }))
  vi.stubGlobal('OffscreenCanvas', Surface)
  vi.stubGlobal('FileReader', Reader)
  engine.consoleCommand.mockClear()
  engine.consoleCommand.mockResolvedValue('AAAA')
  try {
    const signal = new AbortController().signal
    const check = captureView({ ...request, compareFrames: true }, signal)
    await vi.advanceTimersByTimeAsync(200)
    shade = 123
    await vi.advanceTimersByTimeAsync(200)
    expect((await check).comparison).toMatchObject({ changedPercent: [100,100,100], later: { width: 512 } })
    expect(engine.consoleCommand).toHaveBeenCalledTimes(2)
    expect(close).toHaveBeenCalledTimes(3)
    state.frozen = true
    expect((await captureView({ ...request, compareFrames: true }, signal)).comparison).toBeUndefined()
    expect(engine.consoleCommand).toHaveBeenCalledTimes(3)
  } finally {
    state.frozen = frozen
    engine.consoleCommand.mockReset()
  }
})
