import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { startShove, type ShoveResult } from '../../runtime-modules/shove'
import type { ContactView } from '../../runtime-modules/contactHistory'
import { createArenaSweep } from '../../runtime-modules/pure/arena'

const server = vi.hoisted(() => {
  type Request = (data: { fx: number; fz: number; view?: ContactView }, attacker: string) => Promise<ShoveResult>
  const positions = {
    me: { x: 0, y: 0, z: 0 }, ally: { x: 0, y: 0, z: 0.2 },
    walled: { x: 0, y: 0, z: 1 }, rival: { x: 1.5, y: 0, z: 1.5 },
    farther: { x: -3, y: 0, z: 1.5 }
  }
  return {
    time: 0,
    opensAt: 0,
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
const origin = { x: 0, y: 0, z: 0 }
const view = { pressedAt: 1000, origin, seen: { rival: { x: 1.5, y: 0, z: 1.5 } } }
const press = { ...dir, view }
beforeAll(() => {
  const cover = createArenaSweep(0.05, [{ a: { x: -0.25, z: 0.65 }, b: { x: 0.25, z: 0.65 } }])
  startShove({ allow: (_, victim) => victim !== 'ally', clear: (a, b, atMs = server.time) => atMs >= server.opensAt && !cover(a, b, 0, 0), onShove })
})

beforeEach(() => {
  server.rounds.forEach(start => start())
  server.time = 1000
  server.opensAt = 0
  server.positions.me = { ...origin }
  server.positions.rival = { x: 1.5, y: 0, z: 1.5 }
  server.positions.farther.x = -3
  for (const player of Object.keys(server.positions)) {
    for (const leave of server.leaves) leave(player)
    for (const join of server.joins) join(player)
  }
  server.broadcast.mockClear()
  onShove.mockClear()
})

it('checks team, cover and cooldown on the server and sends exactly one directed push', async () => {
  const ask = server.request.mock.calls[0][1]
  expect(await ask(dir, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(await ask(dir, 'me')).toEqual({ ok: false, reason: 'cooldown' })
  expect(server.broadcast.mock.calls.filter(([name]) => name === 'kit.shoved')).toEqual([
    ['kit.shoved', { attacker: 'me', x: expect.closeTo(Math.SQRT1_2), z: expect.closeTo(Math.SQRT1_2) }, 'rival']
  ])
  expect(onShove).toHaveBeenCalledWith('me', 'rival')
  server.time += 801
  for (const leave of server.leaves) leave('rival')
  expect(await ask(dir, 'me')).toEqual({ ok: false, reason: 'refused' })
  expect(onShove).toHaveBeenCalledTimes(1)
})

it('judges a delayed shove at press time, but lands the effect and starts cooldown on receipt', async () => {
  const ask = server.request.mock.calls[0][1]
  server.ticks.forEach(tick => tick())
  server.positions.rival.x = 2.5
  server.time += 240
  expect(await ask(press, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(server.broadcast).toHaveBeenCalledWith('kit.shoveLanded', expect.objectContaining({ x: 2.5 }))
  server.time = 1801
  expect(await ask(dir, 'me')).toEqual({ ok: false, reason: 'cooldown' })
})

it('honors a close contact seen by the player when both position streams lag', async () => {
  server.positions.me.x = -0.15
  server.positions.rival = { ...origin, x: 2.6 }
  server.ticks.forEach(tick => tick())
  server.time += 180
  server.positions.rival.x = 3.1
  const seen = { rival: { ...origin, x: 2.45 } }
  const ask = server.request.mock.calls[0][1]
  expect(await ask({ fx: 1, fz: 0, view: { ...view, seen } }, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(server.broadcast.mock.calls).toEqual([
    ['kit.shoved', { attacker: 'me', x: 1, z: 0 }, 'rival'],
    ['kit.shoveLanded', { attacker: 'me', victim: 'rival', x: 3.1, y: 0, z: 0 }]
  ])
})

it('does not pick a better time when the rival only enters reach after the press', async () => {
  const ask = server.request.mock.calls[0][1]
  server.positions.rival.x = 2.5
  server.ticks.forEach(tick => tick())
  server.time += 200
  server.positions.rival.x = 1.5
  expect(await ask(press, 'me')).toEqual({ ok: false, reason: 'refused' })
  expect(server.broadcast).not.toHaveBeenCalled()
})

it('lets the local view veto a stale contact without redirecting the hit or refunding the miss', async () => {
  const ask = server.request.mock.calls[0][1]
  server.positions.farther.x = -1.8
  server.ticks.forEach(tick => tick())
  server.time += 190
  expect(await ask({ ...dir, view: { ...view, seen: { farther: server.positions.farther } } }, 'me')).toEqual({ ok: false, reason: 'nobody' })
  expect(await ask(press, 'me')).toEqual({ ok: false, reason: 'cooldown' })
  expect(server.broadcast).not.toHaveBeenCalled()
})

it('matches a rendered opponent between packets even when both packets are out of reach', async () => {
  for (const z of [-0.7, 0.7]) {
    server.positions.rival = { x: 2.45, y: 0, z }
    server.ticks.forEach(tick => tick())
    server.time += 100
  }
  const ask = server.request.mock.calls[0][1]
  const seen = { rival: { x: 2.45, y: 0, z: 0 } }
  expect(await ask({ fx: 1, fz: 0, view: { ...view, pressedAt: 1100, seen } }, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(server.broadcast).toHaveBeenCalledWith('kit.shoved', { attacker: 'me', x: 1, z: 0 }, 'rival')
})

it.each([[40, 40], [200, 40], [40, 200], [200, 200]])('handles observation delays of %i and %i ms independently', async (a, b) => {
  for (let dt = -350; dt <= 200; dt += 50) {
    server.time = 1000 + dt
    server.positions.me = { ...origin, x: (dt - a) * 0.005 }
    server.positions.rival = { ...origin, x: 2.2 - (dt - b) * 0.001 }
    server.ticks.forEach(tick => tick())
  }
  const seen = { rival: { ...origin, x: 2.44 } }
  const ask = server.request.mock.calls[0][1]
  expect(await ask({ fx: 1, fz: 0, view: { ...view, seen } }, 'me')).toEqual({ ok: true, victim: 'rival' })
})

it.each(['arrives', 'too late', 'round', 'rejoin', 'target leaves'] as const)('handles movement after the press (%s)', async event => {
  server.positions.me.z = -1
  server.ticks.forEach(tick => tick())
  const pending = server.request.mock.calls[0][1](press, 'me')
  server.positions.me.z = 0
  server.time += event === 'too late' ? 300 : 100
  if (event === 'round') server.rounds.forEach(start => start())
  if (event === 'rejoin') {
    server.leaves.forEach(leave => leave('me'))
    server.joins.forEach(join => join('me'))
  }
  server.ticks.forEach(tick => tick())
  if (event === 'target leaves') server.leaves.forEach(leave => leave('rival'))
  expect((await pending).ok).toBe(event === 'arrives')
})

it.each(['cover', 'teleport', 'rejoin', 'expired', 'gate opened'] as const)('prevents a late hit after %s', async change => {
  server.ticks.forEach(tick => tick())
  server.time += change === 'expired' ? 400 : 200
  if (change === 'gate opened') server.opensAt = view.pressedAt + 100
  if (change === 'cover') server.positions.rival.x = 0
  if (change === 'teleport') server.positions.rival.x = 12
  if (change === 'rejoin') {
    for (const leave of server.leaves) leave('rival')
    for (const join of server.joins) join('rival')
  }
  const ask = server.request.mock.calls[0][1]
  expect((await ask(press, 'me')).ok).toBe(false)
  expect(server.broadcast).not.toHaveBeenCalled()
})
