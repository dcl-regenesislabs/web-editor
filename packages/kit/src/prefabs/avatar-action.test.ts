import { beforeEach, expect, it, vi } from 'vitest'
import { playAction, stopAction } from '../../runtime-modules/avatarAction'

type EmoteReply = { success: boolean } | null | undefined

const sdk = vi.hoisted(() => ({
  start: vi.fn<(options: { src: string }) => Promise<EmoteReply>>(),
  stop: vi.fn<() => Promise<EmoteReply>>(),
  mobile: false,
  server: false
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => sdk.server }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => sdk.mobile }))
vi.mock('@dcl/sdk/ecs', () => ({ AvatarMask: { AM_UPPER_BODY: 0 } }))
vi.mock('~system/RestrictedActions', () => ({ triggerSceneEmote: sdk.start, stopEmote: sdk.stop }))

beforeEach(() => {
  sdk.mobile = false
  sdk.server = false
  sdk.start.mockReset().mockResolvedValue({ success: true })
  sdk.stop.mockReset().mockResolvedValue({ success: true })
})

it.each([undefined, null])('tracks a mobile loop through release when both emote calls resolve to %s', async reply => {
  sdk.mobile = true
  sdk.start.mockResolvedValueOnce(reply)
  sdk.stop.mockResolvedValueOnce(reply)
  await playAction('cut', 'knife', true, true)
  await playAction('cut', 'knife', true, true)
  await stopAction('cut')
  await stopAction('cut')
  expect(sdk.start).toHaveBeenCalledOnce()
  expect(sdk.start).toHaveBeenCalledWith({ src: 'knife', loop: true, mask: 0 })
  expect(sdk.stop).toHaveBeenCalledOnce()
})

it.each([undefined, null])('does not take ownership of a desktop emote when the reply is %s', async reply => {
  sdk.start.mockResolvedValueOnce(reply)
  await playAction('cut', 'knife', true)
  await stopAction('cut')
  expect(sdk.stop).not.toHaveBeenCalled()
})

it('leaves other emotes alone when a mobile start fails', async () => {
  sdk.mobile = true
  sdk.start.mockResolvedValueOnce({ success: false }).mockRejectedValueOnce(Error('unavailable'))
  await playAction('cut', 'knife', true)
  await playAction('cut', 'knife', true)
  await stopAction('cut')
  expect(sdk.start).toHaveBeenCalledTimes(2)
  expect(sdk.stop).not.toHaveBeenCalled()
})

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

it('switches from grip to pull and back without showing the resting arms between clips', async () => {
  await playAction('grip', 'hold', true)
  await playAction('pull', 'right', false)
  await playAction('grip', 'hold', true)
  expect(sdk.start.mock.calls.map(([clip]) => clip.src)).toEqual(['hold','right','hold'])
  expect(sdk.stop).not.toHaveBeenCalled()
  await stopAction('pull')
  expect(sdk.stop).not.toHaveBeenCalled()
  await stopAction('grip')
  expect(sdk.stop).toHaveBeenCalledOnce()
})

it('clears the previous loop when a replacement fails or changes masks', async () => {
  await playAction('grip', 'hold', true)
  sdk.start.mockResolvedValueOnce({ success: false })
  await playAction('pull', 'missing', false)
  expect(sdk.stop).toHaveBeenCalledOnce()
  await playAction('grip', 'hold', true, true)
  await playAction('pull', 'right', false)
  expect(sdk.stop).toHaveBeenCalledTimes(2)
  await stopAction('pull')
})

it('serializes a late stop before a new upper-body gesture and skips cancelled starts', async () => {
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
  sdk.mobile = true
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
  await playAction('cut', 'knife', true)
  await playAction('cut', 'knife', true, false, true)
  expect(sdk.start).toHaveBeenCalledTimes(2)
  await stopAction('cut')
})
