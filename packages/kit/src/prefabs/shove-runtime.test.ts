import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { startShove, type ShoveResult } from '../../runtime-modules/shove'
import { createArenaSweep } from '../../runtime-modules/pure/arena'

const server = vi.hoisted(() => {
  type Request = (data: { fx: number; fz: number; pressedAt?: number; inReach?: string[] }, attacker: string) => ShoveResult
  const positions = {
    me: { x: 0, y: 0, z: 0 }, ally: { x: 0, y: 0, z: 0.2 },
    walled: { x: 0, y: 0, z: 1 }, rival: { x: 1.5, y: 0, z: 1.5 },
    farther: { x: -3, y: 0, z: 1.5 }
  }
  return {
    time: 0,
    positions,
    joins: new Set<(player: string) => void>(),
    leaves: new Set<(player: string) => void>(),
    ticks: new Set<() => void>(),
    rounds: new Set<() => void>(),
    request: vi.fn<(_name: string, fn: Request) => void>(),
    broadcast: vi.fn()
  }
})

vi.mock('@dcl/sdk/network', () => ({ isServer: () => true }))
vi.mock('../../runtime-modules/timeSync', () => ({ isTimeSyncReady: () => true }))
vi.mock('../../runtime-modules/playerPositions', () => ({
  playerPositions: () => Object.entries(server.positions).map(([address, position]) => ({ address, position: { ...position } }))
}))
vi.mock('../../runtime-modules/game', () => ({
  game: {
    onPlayerJoin: (fn: (player: string) => void) => server.joins.add(fn),
    onPlayerLeave: (fn: (player: string) => void) => server.leaves.add(fn),
    every: (_seconds: number, fn: () => void) => server.ticks.add(fn),
    onRoundStart: (fn: () => void) => server.rounds.add(fn),
    positionOf: (player: keyof typeof server.positions) => server.positions[player],
    now: () => server.time, onRequest: server.request, broadcast: server.broadcast
  }
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: {}, Transform: {}, InputModifier: {}, Physics: {} }))

const onShove = vi.fn()
const dir = { fx: 0, fz: 1 }
const press = { ...dir, pressedAt: 1000, inReach: ['rival'] }
beforeAll(() => {
  const cover = createArenaSweep(0.05, [{ a: { x: -0.25, z: 0.65 }, b: { x: 0.25, z: 0.65 } }])
  startShove({ allow: (_, victim) => victim !== 'ally', clear: (a, b) => !cover(a, b, 0, 0), onShove })
})

beforeEach(() => {
  server.rounds.forEach(start => start())
  server.time = 1000
  server.positions.rival = { x: 1.5, y: 0, z: 1.5 }
  server.positions.farther.x = -3
  for (const player of Object.keys(server.positions)) {
    for (const leave of server.leaves) leave(player)
    for (const join of server.joins) join(player)
  }
  server.broadcast.mockClear()
  onShove.mockClear()
})

it('checks team, cover and cooldown on the server and sends exactly one directed push', () => {
  const ask = server.request.mock.calls[0][1]
  expect(ask(dir, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(ask(dir, 'me')).toEqual({ ok: false, reason: 'cooldown' })
  expect(server.broadcast.mock.calls.filter(([name]) => name === 'kit.shoved')).toEqual([
    ['kit.shoved', { attacker: 'me', x: expect.closeTo(Math.SQRT1_2), z: expect.closeTo(Math.SQRT1_2) }, 'rival']
  ])
  expect(onShove).toHaveBeenCalledWith('me', 'rival')
  server.time += 801
  for (const leave of server.leaves) leave('rival')
  expect(ask(dir, 'me')).toEqual({ ok: false, reason: 'refused' })
  expect(onShove).toHaveBeenCalledTimes(1)
})

it('judges a delayed shove at press time, but lands the effect and starts cooldown on receipt', () => {
  const ask = server.request.mock.calls[0][1]
  server.ticks.forEach(tick => tick())
  server.positions.rival.x = 2.5
  server.time += 240
  expect(ask(press, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(server.broadcast).toHaveBeenCalledWith('kit.shoveLanded', expect.objectContaining({ x: 2.5 }))
  server.time = 1801
  expect(ask(dir, 'me')).toEqual({ ok: false, reason: 'cooldown' })
})

it('does not pick a better time when the rival only enters reach after the press', () => {
  const ask = server.request.mock.calls[0][1]
  server.positions.rival.x = 2.5
  server.ticks.forEach(tick => tick())
  server.time += 200
  server.positions.rival.x = 1.5
  expect(ask(press, 'me')).toEqual({ ok: false, reason: 'refused' })
  expect(server.broadcast).not.toHaveBeenCalled()
})

it('lets the local view veto a stale contact without redirecting the hit or refunding the miss', () => {
  const ask = server.request.mock.calls[0][1]
  server.positions.farther.x = -1.8
  server.ticks.forEach(tick => tick())
  server.time += 190
  expect(ask({ ...press, inReach: ['farther'] }, 'me')).toEqual({ ok: false, reason: 'nobody' })
  expect(ask(press, 'me')).toEqual({ ok: false, reason: 'cooldown' })
  expect(server.broadcast).not.toHaveBeenCalled()
})

it.each(['cover', 'teleport', 'rejoin', 'round', 'expired'] as const)('prevents a late hit after %s', change => {
  server.ticks.forEach(tick => tick())
  server.time += change === 'expired' ? 400 : 200
  server.positions.rival.x = 2.5
  if (change === 'cover') server.positions.rival.x = 0
  if (change === 'teleport') server.positions.rival.x = 12
  if (change === 'rejoin') {
    for (const leave of server.leaves) leave('rival')
    for (const join of server.joins) join('rival')
  }
  if (change === 'round') server.rounds.forEach(start => start())
  const ask = server.request.mock.calls[0][1]
  expect(ask(press, 'me').ok).toBe(false)
  expect(server.broadcast).not.toHaveBeenCalled()
})
