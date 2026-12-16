import { afterEach, expect, it } from 'vitest'
import { clearLaunchParams, patchLaunchParams, setLaunchParams, spawnMove, takeSpawnMove } from './launch-params'

afterEach(clearLaunchParams)

it('returns the default point and its authored aim in world coordinates on restart', () => {
  const first = { cameraTarget: { x: 2, y: 1, z: 6 } }
  const main = { default: true, cameraTarget: { x: 16, y: 5, z: 34 } }
  setLaunchParams(new URLSearchParams({ position: '-3,2', spawn: '-36,4,58', spawnPoints: JSON.stringify([first, main]) }))
  expect(spawnMove()).toEqual([-36, 4, 58, -32, 5, 66])
  patchLaunchParams({ spawnPoints: JSON.stringify([first]) })
  expect(spawnMove()).toEqual([-36, 4, 58, -46, 1, 38])
})

it('still moves to spawn without a usable target and skips invalid positions', () => {
  setLaunchParams(new URLSearchParams({ spawn: '12,4,26' }))
  for (const spawnPoints of ['[]', 'bad', '[null]', '[{"cameraTarget":{"x":12,"y":4,"z":26}}]', '[{"cameraTarget":{"x":3,"y":2}}]']) {
    patchLaunchParams({ spawnPoints })
    expect(spawnMove()).toEqual([12, 4, 26])
  }
  for (const spawn of ['', '4,,6', '1,NaN,3']) {
    patchLaunchParams({ spawn })
    expect(spawnMove()).toBeUndefined()
  }
})

it('applies the camera on first Play, Stop and spawn edits but never on ordinary resume', () => {
  const params = new URLSearchParams({ spawn: '2,3,4', spawnPoints: '[{"cameraTarget":{"x":6,"y":4,"z":9}}]' })
  setLaunchParams(params)
  expect(takeSpawnMove()).toEqual([2, 3, 4, 6, 4, 9])
  expect(takeSpawnMove()).toBeUndefined()
  expect(takeSpawnMove(true)).toEqual([2, 3, 4, 6, 4, 9])
  expect(takeSpawnMove()).toBeUndefined()
  patchLaunchParams({ spawn: '3,3,4', spawnPoints: '[]' })
  expect(takeSpawnMove()).toEqual([3, 3, 4])
  expect(takeSpawnMove()).toBeUndefined()
  setLaunchParams(params)
  expect(takeSpawnMove()).toBeUndefined()
})
