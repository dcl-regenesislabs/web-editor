import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { TaskPoint } from '../../prefabs/task-point/scripts/task-point'
import { taskBalance, taskDone, taskFinished } from '../../runtime-modules/tasks'

const server = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  use: (_data: unknown, _player: string): unknown => undefined,
  reset: (): void => {},
  near: true,
  broadcast: vi.fn(),
  counter: 0
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => true }))
vi.mock('../../runtime-modules/sceneNames', () => ({ entityPosition: () => ({ x: 4, y: 0, z: 1 }) }))
vi.mock('../../runtime-modules/zoneBus', () => ({ zoneOf: (id: Entity) => 'Point ' + id }))
vi.mock('../../runtime-modules/interactPrompt', () => ({}))
vi.mock('../../runtime-modules/game', () => ({
  game: {
    onReady: (fn: () => void) => fn(),
    onRoundStart: (fn: () => void) => { server.reset = fn },
    onRequest: (_name: string, fn: typeof server.use) => { server.use = fn },
    positionOf: () => ({ x: server.near ? 4 : 11, y: 0, z: 1 }),
    now: () => ++server.counter * 1000,
    broadcast: server.broadcast,
    state: server.state,
    setState: (patch: Record<string, unknown>) => Object.assign(server.state, patch)
  }
}))

it('checks range and ownership on the server, publishes only accepted events and resets each round', () => {
  const point = (id: number, shared: boolean) => {
    const p = new TaskPoint('', id as Entity)
    p.shared = shared
    p.gives = 'Signal'
    p.start()
  }
  point(512, false)
  point(513, true)
  server.near = false
  expect(server.use('point 512', 'one')).toBe('Move closer')
  expect(server.use({ player: 'two', name: 'point 512' }, 'one')).toBe('Unknown task')
  server.near = true
  expect(server.use('point 512', 'one')).toBe('+1 Signal')
  expect(taskBalance('signal', 'ONE')).toBe(1)
  expect(taskBalance('signal', 'two')).toBe(0)
  expect(taskDone('point 512', 'one')).toBe(true)
  expect(server.use('point 513', 'two')).toBe('+1 Signal')
  expect(server.use('point 513', 'one')).toBe('Already complete')
  expect(taskBalance('signal')).toBe(1)
  expect(server.broadcast).toHaveBeenCalledTimes(2)
  server.reset()
  expect(taskBalance('signal')).toBe(0)
  expect(taskDone('point 512', 'one')).toBe(false)
})

it('keeps alternate wins personal and clears the choice and win on replay', () => {
  for (const id of [514, 515]) {
    const point = new TaskPoint('', id as Entity)
    point.choice = 'route'
    point.finish = true
    point.start()
  }
  expect(server.use('point 514', 'one')).toBe('Done')
  expect(taskFinished('ONE')).toBe(true)
  expect(taskFinished('two')).toBe(false)
  expect(taskFinished()).toBe(false)
  expect(server.use('point 515', 'one')).toBe('Another option was chosen')
  expect(server.use('point 515', 'two')).toBe('Done')
  server.reset()
  expect(taskFinished('one')).toBe(false)
  expect(server.use('point 515', 'one')).toBe('Done')
})
