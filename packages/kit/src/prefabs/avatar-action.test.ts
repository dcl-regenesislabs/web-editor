import { expect, it, vi } from 'vitest'
import { playAction, stopAction } from '../../runtime-modules/avatarAction'

const sdk = vi.hoisted(() => ({
  start: vi.fn(async (_options: { src: string }) => ({ success: true })),
  stop: vi.fn(async () => ({ success: true })),
  server: false
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => sdk.server }))
vi.mock('@dcl/sdk/ecs', () => ({ AvatarMask: { AM_UPPER_BODY: 0 } }))
vi.mock('~system/RestrictedActions', () => ({ triggerSceneEmote: sdk.start, stopEmote: sdk.stop }))

it('plays only on a client and deduplicates held work until release', async () => {
  sdk.server = true
  await playAction('cut', 'knife', true)
  expect(sdk.start).not.toHaveBeenCalled()
  sdk.server = false
  await playAction('cut', 'knife', true)
  await playAction('cut', 'knife', true)
  await stopAction('other')
  expect(sdk.start).toHaveBeenCalledTimes(1)
  expect(sdk.start).toHaveBeenCalledWith({ src: 'knife', loop: true })
  expect(sdk.stop).not.toHaveBeenCalled()
  await stopAction('cut')
  expect(sdk.stop).toHaveBeenCalledTimes(1)
})

it('serializes a late stop before a new upper-body gesture and skips cancelled starts', async () => {
  sdk.start.mockClear()
  await playAction('fish', 'reel', true)
  let complete!: (value: { success: boolean }) => void
  sdk.stop.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
  const stopped = stopAction('fish')
  await Promise.resolve()
  const resumed = playAction('cast', 'rod', false, true)
  expect(sdk.start).toHaveBeenCalledTimes(1)
  complete({ success: true })
  await Promise.all([stopped, resumed])
  expect(sdk.start).toHaveBeenLastCalledWith({ src: 'rod', loop: false, mask: 0 })
  await stopAction('cast')
  void playAction('fish', 'reel', true)
  await stopAction('fish')
  expect(sdk.start).toHaveBeenCalledTimes(2)
})

it.each(['refused', 'rejected'])('can retry a %s stop without cancelling the next owner', async failure => {
  sdk.stop.mockClear()
  await playAction('cut', 'knife', true)
  if (failure === 'refused') sdk.stop.mockResolvedValueOnce({ success: false })
  else sdk.stop.mockRejectedValueOnce(Error('unavailable'))
  await stopAction('cut')
  await stopAction('cut')
  expect(sdk.stop).toHaveBeenCalledTimes(2)
  await playAction('stir', 'ladle', true)
  await stopAction('cut')
  expect(sdk.stop).toHaveBeenCalledTimes(2)
  await stopAction('stir')
})

it('can restart the same held action after the explorer interrupted the emote', async () => {
  sdk.start.mockClear()
  await playAction('cut', 'knife', true)
  await playAction('cut', 'knife', true, false, true)
  expect(sdk.start).toHaveBeenCalledTimes(2)
  await stopAction('cut')
})
