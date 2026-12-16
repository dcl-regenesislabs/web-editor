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
