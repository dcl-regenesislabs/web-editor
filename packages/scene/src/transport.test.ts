import { beforeEach, expect, it, vi } from 'vitest'
import { cmd } from './cmd'
import { playScene } from './inspector/transport'
import { state } from './state'

vi.mock('./cmd', () => ({ cmd: { unfreezeScene: vi.fn(), setScene: vi.fn(), time: vi.fn(async () => '') } }))
vi.mock('./inspector/writes', () => ({ reloadSnapshot: vi.fn() }))
vi.mock('./inspector/game-view', () => ({ releaseGameView: vi.fn(), restoreGameView: vi.fn() }))

const unfreeze = vi.mocked(cmd.unfreezeScene)

beforeEach(() => {
  vi.clearAllMocks()
  unfreeze.mockReset()
  state.frozen = true
  state.saveStatus = ''
  state.scene = { hash: 'bafy' } as typeof state.scene
})

it('plays a scene that already runs', async () => {
  unfreeze.mockRejectedValueOnce('scene is not frozen')
  await playScene()
  expect(state.frozen).toBe(false)
  expect(state.saveStatus).toBe('')
})

it('plays the instance a reload left running, once it is pinned again', async () => {
  unfreeze.mockRejectedValueOnce('the inspected scene no longer exists').mockRejectedValueOnce('scene is not frozen')
  await playScene()
  expect(cmd.setScene).toHaveBeenCalledWith('bafy')
  expect(state.frozen).toBe(false)
  expect(state.saveStatus).toBe('')
})

it('says why it could not play', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  unfreeze.mockRejectedValueOnce('no scene')
  await playScene()
  expect(state.frozen).toBe(true)
  expect(state.saveStatus).toBe('play failed: no scene')
})
