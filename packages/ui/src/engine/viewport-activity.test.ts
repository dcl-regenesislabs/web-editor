import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setConsoleTransport } from './console'
import { setViewportCovered, syncBackgroundRendering, withActiveViewport } from './viewport-activity'

const host = vi.hoisted(() => ({ setViewportActive: vi.fn() }))
vi.mock('./hosted', () => ({ getHost: () => host }))
const send = vi.fn(async (_line: string) => '')
const enable = '/session_graphics run_in_background true'
const pause = '/session_graphics run_in_background false'
beforeEach(() => setConsoleTransport(send))
afterEach(() => { setConsoleTransport(null); setViewportCovered(false); vi.clearAllMocks() })

it('pauses hidden scenes on entry and keeps preview coverage separate', () => {
  syncBackgroundRendering()
  setViewportCovered(true)
  setViewportCovered(false)
  expect(send.mock.calls).toEqual([[pause]])
  expect(host.setViewportActive.mock.calls).toEqual([[false], [true]])
})

it('keeps overlapping desktop work active until both operations finish', async () => {
  setViewportCovered(true)
  let finishFirst!: () => void, finishSecond!: () => void
  const first = new Promise<void>(resolve => { finishFirst = resolve })
  const second = new Promise<void>(resolve => { finishSecond = resolve })
  const a = withActiveViewport(() => first)
  const b = withActiveViewport(() => second)
  finishFirst()
  await a
  expect(host.setViewportActive).toHaveBeenLastCalledWith(true)
  expect(send.mock.calls).toEqual([[enable]])
  finishSecond()
  await b
  expect(send.mock.calls).toEqual([[enable], [pause]])
  expect(host.setViewportActive).toHaveBeenLastCalledWith(false)
})

it('restores the current preview policy after rejection, including changes during work', async () => {
  setViewportCovered(true)
  await expect(withActiveViewport(async () => {
    setViewportCovered(false)
    throw new Error('cancelled')
  })).rejects.toThrow('cancelled')
  expect(host.setViewportActive).toHaveBeenLastCalledWith(true)
  await withActiveViewport(async () => {
    setViewportCovered(true)
    expect(host.setViewportActive).toHaveBeenLastCalledWith(true)
  })
  expect(host.setViewportActive).toHaveBeenLastCalledWith(false)
  expect(send.mock.calls).toEqual([[enable], [pause], [enable], [pause]])
})
