import { afterEach, expect, it, vi } from 'vitest'
import { setViewportCovered, withActiveViewport } from './viewport-activity'

const host = vi.hoisted(() => ({ setViewportActive: vi.fn() }))
vi.mock('./hosted', () => ({ getHost: () => host }))
afterEach(() => { setViewportCovered(false); vi.clearAllMocks() })

it('keeps overlapping desktop work active until both operations finish', async () => {
  setViewportCovered(true)
  let finishFirst!: () => void, finishSecond!: () => void
  const first = new Promise<void>(resolve => { finishFirst = resolve })
  const second = new Promise<void>(resolve => { finishSecond = resolve })
  const a = withActiveViewport(() => first)
  const b = withActiveViewport(() => second)
  finishFirst()
  await a
  expect(host.setViewportActive).toHaveBeenLastCalledWith(true, true)
  finishSecond()
  await b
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
    expect(host.setViewportActive).toHaveBeenLastCalledWith(true, true)
  })
  expect(host.setViewportActive).toHaveBeenLastCalledWith(false)
})
