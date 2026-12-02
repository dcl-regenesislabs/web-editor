import { afterEach, expect, it, vi } from 'vitest'
import { mobileTouch } from './mobile-touch'

const motion = vi.hoisted(() => ({ started: 0, sample: undefined as ((ms: number) => string) | undefined }))
vi.mock('./mobile-view', () => ({ captureMobileView: async () => ({ mimeType: 'image/jpeg', image: motion.sample?.(Date.now() - motion.started) ?? 'frame', width: 1024, height: 461 }) }))
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); motion.sample = undefined })

async function poses(durationMs: number, cycle: number, workingFor = Infinity): Promise<string[]> {
  vi.useFakeTimers()
  vi.stubGlobal('performance', { timeOrigin: 0, now: () => Date.now() })
  motion.sample = ms => ms < workingFor ? `work-${Math.round(ms % cycle)}` : 'idle'
  vi.stubGlobal('window', { editorShell: { touchPhonePreview: async () => {
    motion.started = Date.now()
    await new Promise(resolve => setTimeout(resolve, durationMs))
    return { startedAtMs: motion.started, endedAtMs: Date.now(), touches: 1 }
  } } })
  const pending = mobileTouch({ touches: [{ x: 0.8, y: 0.8 }], durationMs, view: true }, new AbortController().signal)
  await vi.runAllTimersAsync()
  const result = await pending as { frames: Array<{ duringTouch: boolean; view: { image: string } }> }
  return result.frames.filter(frame => frame.duringTouch && frame.view.image !== 'idle').map(frame => frame.view.image)
}

it('observes short work before a longer held button outlasts it', async () => {
  const captured = await poses(5000, 250, 1200)
  expect(new Set(captured).size).toBeGreaterThan(1)
})

it.each([[2500, 250], [4000, 400], [5000, 500]])('observes different phases of a %i ms hold with a %i ms animation cycle', async (durationMs, cycle) => {
  expect(new Set(await poses(durationMs, cycle)).size).toBeGreaterThan(1)
})

it('marks only frames obtained inside the actual hold interval as active motion evidence', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('performance', { timeOrigin: 0, now: () => Date.now() })
  vi.stubGlobal('window', { editorShell: { touchPhonePreview: async ({ durationMs }: { durationMs: number }) => {
    const startedAtMs = Date.now()
    await new Promise(resolve => setTimeout(resolve, durationMs))
    return { startedAtMs, endedAtMs: Date.now(), touches: 1 }
  } } })
  const result = mobileTouch({ touches: [{ x: 0.8, y: 0.8 }], durationMs: 1000, view: true }, new AbortController().signal)
  const checked = expect(result).resolves.toMatchObject({ ok: true, platform: 'mobile-runtime', frames: [{ duringTouch: true }, { duringTouch: true }, { duringTouch: false }] })
  await vi.advanceTimersByTimeAsync(1400)
  await checked
})

async function held(frameChars: number): Promise<{ frames: Array<{ duringTouch: boolean; view?: { image: string }; note?: string }> }> {
  vi.useFakeTimers()
  vi.stubGlobal('performance', { timeOrigin: 0, now: () => Date.now() })
  motion.sample = () => 'x'.repeat(frameChars)
  vi.stubGlobal('window', { editorShell: { touchPhonePreview: async ({ durationMs }: { durationMs: number }) => {
    const startedAtMs = Date.now()
    await new Promise(resolve => setTimeout(resolve, durationMs))
    return { startedAtMs, endedAtMs: Date.now(), touches: 1 }
  } } })
  const pending = mobileTouch({ touches: [{ x: 0.8, y: 0.8 }], durationMs: 1600, view: true }, new AbortController().signal)
  await vi.runAllTimersAsync()
  return await pending as Awaited<ReturnType<typeof held>>
}

// 136,936 characters: the largest phone frame of a recorded run, where four of them passed the 500,000 one result may hold
it('returns every frame of a hold within one result at the size a phone preview gives', async () => {
  const result = await held(136_936)
  expect(result.frames.every(frame => frame.view !== undefined)).toBe(true)
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(500_000)
})

it('keeps the frame after release and says which picture was left out when the frames are too heavy for one result', async () => {
  const result = await held(200_000)
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(500_000)
  expect(result.frames.at(-1)).toMatchObject({ duringTouch: false, view: { image: expect.any(String) } })
  const left = result.frames.filter(frame => frame.view === undefined)
  expect(left).toEqual([expect.objectContaining({ duringTouch: true, note: expect.stringContaining('left out') })])
})

it('forwards cancellation to the mobile hold and does not report a successful action', async () => {
  vi.useFakeTimers()
  const release = vi.fn()
  vi.stubGlobal('window', { editorShell: { touchPhonePreview: (_request: unknown, signal: AbortSignal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => { release(); reject(signal.reason) }, { once: true })
  }) } })
  const controller = new AbortController()
  const checked = expect(mobileTouch({ touches: [{ x: 0.8, y: 0.8 }], durationMs: 5000, view: true }, controller.signal)).rejects.toThrow()
  controller.abort()
  await checked
  expect(release).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
