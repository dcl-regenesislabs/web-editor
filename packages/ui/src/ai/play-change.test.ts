import { afterEach, expect, it, vi } from 'vitest'
import { editTransition, ownAssistantPlay, playChange, releaseAssistantPlay } from './play-change'

afterEach(releaseAssistantPlay)
const signal = new AbortController().signal

function start(fail = false) {
  let frozen = false
  let changed = () => {}
  const unsubscribe = vi.fn()
  const stop = vi.fn(() => playChange(async () => {
    if (fail) throw new Error('offline')
    frozen = true
  }))
  ownAssistantPlay(stop, callback => { changed = callback; return unsubscribe }, () => frozen)
  return { stop, unsubscribe, manualStop() { frozen = true; changed(); frozen = false } }
}

it('stops one assistant run once across concurrent scene edits', async () => {
  const { stop, unsubscribe } = start()
  const batch = editTransition()
  await Promise.all([batch.prepare(signal), batch.prepare(signal), editTransition().prepare(signal)])
  expect(stop).toHaveBeenCalledTimes(1)
  expect(unsubscribe).toHaveBeenCalledOnce()
  expect(batch.timing()).toMatchObject({ ok: true })
})

it('leaves a manual game and a game from an earlier turn alone', async () => {
  const manual = start()
  manual.manualStop()
  const first = editTransition()
  await first.prepare(signal)
  expect(first.timing()).toBeUndefined()
  expect(manual.stop).not.toHaveBeenCalled()
  const previous = start()
  releaseAssistantPlay()
  await editTransition().prepare(signal)
  expect(previous.stop).not.toHaveBeenCalled()
})

it('does not stop for a cancelled edit or retry a failed stop for each batch element', async () => {
  const { stop } = start(true)
  const batch = editTransition()
  await expect(batch.prepare(AbortSignal.abort())).rejects.toThrow()
  expect(stop).not.toHaveBeenCalled()
  await expect(batch.prepare(signal)).rejects.toThrow('offline')
  await expect(batch.prepare(signal)).rejects.toThrow('offline')
  expect(stop).toHaveBeenCalledOnce()
  expect(batch.timing()).toMatchObject({ ok: false })
})

it('requires edit mode even after stop resolves', async () => {
  ownAssistantPlay(async () => {}, () => () => {}, () => false)
  const batch = editTransition()
  await expect(batch.prepare(signal)).rejects.toThrow('still playing')
  expect(batch.timing()).toMatchObject({ ok: false })
})
