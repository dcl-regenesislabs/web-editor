import { afterEach, expect, it, vi } from 'vitest'
import { validationDelay, withValidationClock } from './validation-delay'

function setup() {
  vi.useFakeTimers()
  vi.stubGlobal('__EDITOR_VALIDATION_WORKER__', true)
  const tab = { visibilityState: 'hidden' }
  vi.stubGlobal('document', tab)
  const workers: Clock[] = []
  class Clock {
    constructor() { workers.push(this) }
    onmessage?: (message: { data: number }) => void
    onerror?: (error: { message: string }) => void
    postMessage = vi.fn<(message: [number, number]) => void>()
    terminate = vi.fn()
    fire(index: number) { this.onmessage?.({ data: this.postMessage.mock.calls[index][0][0] }) }
  }
  vi.stubGlobal('Worker', Clock)
  return { workers, tab }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('measures hidden calls with page timers in the control build', async () => {
  const { workers } = setup()
  vi.stubGlobal('__EDITOR_VALIDATION_WORKER__', false)
  const report = vi.fn()
  const run = withValidationClock(() => validationDelay(50), report)
  await vi.advanceTimersByTimeAsync(50)
  await run
  expect(workers).toHaveLength(0)
  expect(report).toHaveBeenCalledWith({ visibility: 'hidden', clock: 'control' })
})

it('uses ordinary timers outside a validation and while visible, including on returning to the tab', async () => {
  const { workers, tab } = setup()
  const plain = validationDelay(50)
  await vi.advanceTimersByTimeAsync(50)
  await plain
  tab.visibilityState = 'visible'
  await withValidationClock(async () => {
    const visible = validationDelay(20)
    await vi.advanceTimersByTimeAsync(20)
    await visible
    expect(workers).toHaveLength(0)
    tab.visibilityState = 'hidden'
    const hidden = validationDelay(100)
    workers[0].fire(0)
    await hidden
    tab.visibilityState = 'visible'
    const back = validationDelay(10)
    await vi.advanceTimersByTimeAsync(10)
    await back
    expect(workers[0].postMessage).toHaveBeenCalledTimes(1)
  })
  expect(workers[0].terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('matches overlapping waits by id and releases the worker after the last validation even on error', async () => {
  const { workers } = setup()
  const first = withValidationClock(async () => { await validationDelay(500); throw Error('cancelled') })
  const second = withValidationClock(() => validationDelay(50))
  expect(workers).toHaveLength(1)
  const clock = workers[0]
  expect(clock.postMessage.mock.calls.map(([args]) => args[1])).toEqual([500, 50])
  clock.fire(1)
  await second
  expect(clock.terminate).not.toHaveBeenCalled()
  clock.fire(0)
  await expect(first).rejects.toThrow('cancelled')
  expect(clock.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('detects visibility changes even if a validation finishes in its original state', async () => {
  const { workers } = setup()
  const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
  vi.stubGlobal('document', doc)
  const report = vi.fn()
  const run = withValidationClock(() => validationDelay(50), report)
  doc.dispatchEvent(new Event('visibilitychange'))
  workers[0].fire(0)
  await run
  expect(report).toHaveBeenCalledWith({ visibility: 'mixed', clock: 'worker' })
})

it.each(['blocked', 'error', 'silent'])('retains page timers if a validation worker is %s', async mode => {
  const { workers } = setup()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  if (mode === 'blocked') vi.stubGlobal('Worker', class { constructor() { throw Error('blocked') } })
  const done = vi.fn()
  const report = vi.fn()
  const group = withValidationClock(async () => {
    await validationDelay(50)
    await validationDelay(50)
    done()
  }, report)
  if (mode === 'error') workers[0].onerror?.({ message: 'failed' })
  await vi.advanceTimersByTimeAsync(99)
  expect(done).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await group
  expect(done).toHaveBeenCalledOnce()
  expect(report).toHaveBeenCalledWith({ visibility: 'hidden', clock: mode === 'silent' ? 'page' : 'fallback' })
  if (mode === 'error') expect(workers).toHaveLength(1)
  expect(vi.getTimerCount()).toBe(0)
})
