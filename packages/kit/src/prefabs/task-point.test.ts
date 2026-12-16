import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { TaskPoint } from '../../prefabs/task-point/scripts/task-point'
import { taskBalance, taskDone, taskFinished, taskWon, taskWins } from '../../runtime-modules/tasks'

const server = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  use: (_data: unknown, _player: string): unknown => undefined,
  reset: (): void => {},
  leave: (_player: string): void => {},
  near: true,
  above: 0,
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
    onPlayerLeave: (fn: (player: string) => void) => { server.leave = fn },
    onRequest: (_name: string, fn: typeof server.use) => { server.use = fn },
    positionOf: () => ({ x: server.near ? 4 : 11, y: -server.above, z: 1 }),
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
  server.above = 3
  expect(server.use('point 512', 'one')).toBe('Move closer')
  server.above = 0
  expect(server.use('point 512', 'one')).toBe('+1 Signal')
  expect(taskBalance('signal', 'ONE')).toBe(1)
  expect(taskBalance('signal', 'two')).toBe(0)
  expect(taskDone('point 512', 'one')).toBe(true)
  expect(server.use('point 513', 'two')).toBe('+1 Signal')
  expect(server.use('point 513', 'one')).toBe('Already complete')
  expect(taskBalance('signal')).toBe(1)
  expect(server.broadcast).toHaveBeenCalledTimes(2)
  server.leave('0xONE')
  server.leave('one')
  expect(taskDone('point 512', 'one')).toBe(false)
  expect(taskBalance('signal')).toBe(1)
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

it('offers replay only at the winning point and never resets a different player or team', () => {
  server.reset()
  const finish = new TaskPoint('', 516 as Entity)
  finish.finish = true
  finish.replayVerb = 'Try another path'
  finish.start()
  const next = new TaskPoint('', 517 as Entity)
  next.afterWin = 'Point 516'
  next.start()
  const shared = new TaskPoint('', 518 as Entity)
  shared.finish = true
  shared.shared = true
  shared.replayVerb = 'Play together again'
  shared.start()
  const replay = { replay: 'point 516', wins: 1 }
  expect(server.use('point 517', 'one')).toBe('Win first: Point 516')
  expect(server.use(replay, 'one')).toBe('Replay unavailable')
  for (const player of ['one', 'two']) expect(server.use('point 516', player)).toBe('Done')
  expect(server.use('point 518', 'one')).toBe('Done')
  expect(server.use('point 516', 'one')).toBe('Run complete')
  server.near = false
  expect(server.use(replay, 'one')).toBe('Move closer')
  server.near = true
  expect(server.use(replay, 'one')).toBe('Try another path')
  expect(server.broadcast).toHaveBeenLastCalledWith('tasks.replayed', { name: 'Point 516', player: 'one', shared: false })
  expect(server.use(replay, 'one')).toBe('Replay unavailable')
  expect(taskFinished('one')).toBe(false)
  expect(taskWon('Point 516', 'ONE')).toBe(true)
  expect(taskWins('one')).toBe(1)
  expect(taskFinished('two')).toBe(true)
  expect(taskFinished()).toBe(true)
  expect(server.use('point 517', 'one')).toBe('Done')
  expect(server.use({ replay: 'point 518', wins: 1 }, 'two')).toBe('Play together again')
  expect(taskFinished()).toBe(false)
  expect(taskWins()).toBe(1)
  expect(taskDone('Point 517', 'one')).toBe(true)
  server.reset()
  expect(taskWins('one')).toBe(0)
  expect(taskWins()).toBe(0)
  expect(taskWon('Point 516', 'one')).toBe(false)
})

it('accepts a use the client offers from straight below a raised point', () => {
  const point = new TaskPoint('', 530 as Entity)
  point.range = 1
  point.gives = 'Signal'
  point.start()
  server.near = true
  server.above = 2.3
  expect(server.use('point 530', 'low')).toBe('+1 Signal')
  server.above = 0
})
