import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { TaskPoint } from '../../prefabs/task-point/scripts/task-point'

const client = vi.hoisted(() => ({
  state: {} as Record<string, Record<string, number>>,
  providers: [] as Array<() => unknown>,
  replace: vi.fn(),
  children: [[610, { parent: 510 }], [611, { parent: 511 }]],
  report: vi.fn()
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1, getEntitiesWith: () => client.children },
  PlayerIdentityData: { getOrNull: () => ({ address: 'Local' }) },
  Animator: {
    createOrReplace: client.replace,
    getOrNull: () => ({ states: [{ clip: 'Idle', playing: true }, { clip: 'Open', playing: true }] })
  },
  GltfContainer: {}, Transform: {}
}))
vi.mock('../../runtime-modules/zoneBus', () => ({ zoneOf: (id: Entity) => 'Point ' + id }))
vi.mock('../../runtime-modules/sceneNames', () => ({ entityPosition: () => null }))
vi.mock('../../runtime-modules/interactPrompt', () => ({
  declareInteractButtons: () => {},
  addInteractions: (fn: () => unknown) => client.providers.push(fn)
}))
vi.mock('../../runtime-modules/game', () => ({
  game: { state: { taskBalances: client.state }, now: () => 5000 },
  reportProblem: client.report
}))

it('drives personal and shared animation from accepted uses, restarts on repeats and restores idle on replay', () => {
  for (const id of [510, 511, 512]) {
    const point = new TaskPoint('', id as Entity)
    point.successClip = 'Open'
    point.shared = id === 511
    point.once = false
    point.start()
  }
  const frame = () => client.providers.forEach(fn => fn())
  client.state['player:other'] = { 'used:point 510': 100 }
  client.state.team = { 'used:point 511': 0 }
  frame()
  const idle = { states: [{ clip: 'Idle', playing: true }] }
  const rest = { states: [{ clip: 'Open', playing: true, speed: 0, loop: false, shouldReset: true }] }
  const active = { states: [{ clip: 'Open', playing: true, speed: 1, loop: false, shouldReset: true }] }
  expect(client.report).toHaveBeenCalledOnce()
  expect(client.replace.mock.calls).toEqual([[610, idle], [611, active]])
  client.replace.mockClear()
  frame()
  expect(client.replace).not.toHaveBeenCalled()
  client.state['player:local'] = { 'used:point 510': 123 }
  frame()
  client.state['player:local']['used:point 510'] = 900
  frame()
  frame()
  client.state['player:local'] = { wins: 1 }
  frame()
  frame()
  expect(client.replace.mock.calls).toEqual([[610, active], [610, rest], [610, active], [610, rest], [610, idle]])
  expect(client.report).toHaveBeenCalledOnce()
})

it('shows the unlocked route on replay and stops the other option when a player commits', () => {
  client.children.push([620, { parent: 520 }])
  const point = new TaskPoint('', 520 as Entity)
  Object.assign(point, { readyClip: 'Flutter', successClip: 'Open', afterWin: 'Dock', choice: 'Route' })
  point.start()
  const provider = client.providers.at(-1)!
  const frame = (state: Record<string, number>) => {
    client.replace.mockClear()
    client.state['player:local'] = state
    provider()
    return client.replace.mock.calls.map(([, animation]) => animation.states[0])
  }
  const win = { 'won:dock': 1, wins: 1 }
  expect(frame({ replay: 1, ...win })).toEqual([{ clip: 'Idle', playing: true }])
  expect(frame(win)).toMatchObject([{ clip: 'Flutter', loop: true }])
  expect(frame(win)).toEqual([])
  expect(frame({ ...win, 'choice:route': 100 })).toEqual([{ clip: 'Idle', playing: true }])
  expect(frame(win)).toMatchObject([{ clip: 'Flutter', loop: true }])
  expect(frame({ ...win, 'used:point 520': 200 })).toMatchObject([{ clip: 'Open', loop: false }])
  expect(frame({ ...win, 'used:point 520': 200 })).toEqual([])
  expect(frame({})).toMatchObject([{ clip: 'Open', speed: 0 }])
})

it('stops a shared availability loop after a debit even with no success clip', () => {
  client.children.push([621, { parent: 521 }])
  const point = new TaskPoint('', 521 as Entity)
  Object.assign(point, { shared: true, requires: 'Water', readyClip: 'Pour' })
  point.start()
  const provider = client.providers.at(-1)!
  client.replace.mockClear()
  client.state.team = { 'resource:water': 1 }
  provider()
  provider()
  expect(client.replace).toHaveBeenCalledOnce()
  expect(client.replace).toHaveBeenCalledWith(621, { states: [expect.objectContaining({ clip: 'Pour', loop: true })] })
  client.state.team = { 'used:point 521': 20 }
  provider()
  expect(client.replace).toHaveBeenLastCalledWith(621, { states: [expect.objectContaining({ clip: 'Idle' }), expect.objectContaining({ clip: 'Open' })] })
})
