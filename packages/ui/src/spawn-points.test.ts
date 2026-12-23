import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { clearLaunchParams, setLaunchParams, takeSpawnMove } from './boot/launch-params'
import { entryMode } from './features/editor/entry-mode'
import { updateSpawnPoints } from './spawn-points'

const sceneRpc = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('./engine/bus', () => ({ sceneRpc, sendToScene: vi.fn() }))
vi.mock('./features/editor/entry-mode', () => ({ entryMode: vi.fn(() => true) }))

const points = JSON.stringify([{ default: true, position: { x: 31, y: 3.5, z: 8 }, cameraTarget: { x: 30, y: 4.75, z: 12 } }])

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(entryMode).mockReturnValue(true)
  state.camMode = 'none'
  state.frozen = true
  setLaunchParams(new URLSearchParams({ position: '0,-2', spawn: '32,0,0' }))
})
afterEach(clearLaunchParams)

it('shows a raised arrival in Simple edit mode and still applies it on first Play', () => {
  updateSpawnPoints('31,3.5,-24', points)
  const arrival = [31, 3.5, -24, 30, 4.75, -20]
  expect(sceneRpc).toHaveBeenCalledWith('movePlayerTo', arrival)
  expect(takeSpawnMove()).toEqual(arrival)
})

it('leaves the camera alone without a target, while playing or when the creator controls it', () => {
  updateSpawnPoints('31,3.5,-24', '[]')
  state.frozen = false
  updateSpawnPoints('31,3.5,-24', points)
  state.frozen = true
  state.camMode = 'free'
  updateSpawnPoints('31,3.5,-24', points)
  state.camMode = 'none'
  vi.mocked(entryMode).mockReturnValue(false)
  updateSpawnPoints('31,3.5,-24', points)
  expect(sceneRpc).not.toHaveBeenCalled()
})
