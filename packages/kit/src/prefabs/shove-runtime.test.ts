import { expect, it, vi } from 'vitest'
import { startShove, type ShoveResult } from '../../runtime-modules/shove'
import { createArenaSweep } from '../../runtime-modules/pure/arena'

const server = vi.hoisted(() => {
  type Request = (data: { fx: number; fz: number }, attacker: string) => ShoveResult
  const positions = {
    me: { x: 0, y: 0, z: 0 }, ally: { x: 0, y: 0, z: 0.2 },
    walled: { x: 0, y: 0, z: 1 }, rival: { x: 1.5, y: 0, z: 1.5 }
  }
  return {
    time: 0,
    join: (fn: (player: string) => void) => Object.keys(positions).forEach(fn),
    leave: vi.fn(),
    request: vi.fn<(_name: string, fn: Request) => void>(),
    broadcast: vi.fn(),
    positionOf: (player: keyof typeof positions) => positions[player]
  }
})

vi.mock('@dcl/sdk/network', () => ({ isServer: () => true }))
vi.mock('../../runtime-modules/game', () => ({
  game: { onPlayerJoin: server.join, onPlayerLeave: server.leave, positionOf: server.positionOf,
    now: () => server.time, onRequest: server.request, broadcast: server.broadcast }
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: {}, Transform: {}, InputModifier: {}, Physics: {} }))

it('checks team, cover and cooldown on the server and sends exactly one directed push', () => {
  const cover = createArenaSweep(0.05, [{ a: { x: -0.25, z: 0.65 }, b: { x: 0.25, z: 0.65 } }])
  const onShove = vi.fn()
  startShove({ allow: (_, victim) => victim !== 'ally', clear: (a, b) => !cover(a, b, 0, 0), onShove })
  const ask = server.request.mock.calls[0][1]
  const dir = { fx: 0, fz: 1 }
  expect(ask(dir, 'me')).toEqual({ ok: true, victim: 'rival' })
  expect(ask(dir, 'me')).toEqual({ ok: false, reason: 'cooldown' })
  expect(server.broadcast.mock.calls.filter(([name]) => name === 'kit.shoved')).toEqual([
    ['kit.shoved', { attacker: 'me', x: expect.closeTo(Math.SQRT1_2), z: expect.closeTo(Math.SQRT1_2) }, 'rival']
  ])
  expect(onShove).toHaveBeenCalledWith('me', 'rival')
  server.time = 801
  server.leave.mock.calls[0][0]('rival')
  expect(ask(dir, 'me')).toEqual({ ok: false, reason: 'refused' })
  expect(onShove).toHaveBeenCalledTimes(1)
})
