import { expect, it } from 'vitest'
import { pendingTransfer, publishTransfer, roundTransfer } from '../runtime-modules/pure/roundTransfer'

const start = { id: '2-entry', position: { x: 64, y: 31, z: 146 } }
const lobby = { id: '2-return', position: { x: 64, y: 4, z: 20 } }

it('recovers a missed shield event from shared state without pulling the runner back on a later frame', () => {
  let now = 12000
  const state = {}
  const game = { round: { id: 'round-1' }, state, now: () => now, setState: (patch: object) => Object.assign(state, patch) }
  const step = roundTransfer()
  const deck = { x: 30.57, y: 15.47, z: 131.38 }
  const gate = { x: 20, y: 13, z: 100 }
  publishTransfer(game, 'A', deck)
  publishTransfer(game, 'B', gate)
  now += 420
  const client = { ...game, state: JSON.parse(JSON.stringify(state)) }
  const target = pendingTransfer(client, 'a')
  expect(target?.position).toEqual(deck)
  expect(pendingTransfer(client, 'b')?.position).toEqual(gate)
  expect(pendingTransfer(client, 'C')).toBeNull()
  expect(step(now, gate, target)).toBe('move')
  expect(step(now + 100, deck, target)).toBe('arrived')
  expect(step(now + 1600, gate, target)).toBe('idle')
  publishTransfer(game, 'a', deck)
  expect(pendingTransfer(game, 'a')?.id).not.toBe(target?.id)
  game.round.id = 'round-2'
  expect(pendingTransfer(game, 'a')).toBeNull()
  publishTransfer(game, 'a', deck)
  now += 6000
  expect(pendingTransfer(game, 'a')).toBeNull()
})

it('remembers arrival when a runner has already left before the retry', () => {
  const step = roundTransfer()
  expect(step(0, lobby.position, start)).toBe('move')
  expect(step(140, { x: 64, y: 30, z: 146 }, start)).toBe('arrived')
  expect(step(1500, { x: 60.46, y: 30, z: 138.78 }, start)).toBe('idle')
  expect(step(3000, null, start)).toBe('idle')
  expect(step(3100, start.position, lobby)).toBe('move')
  expect(step(3200, lobby.position, lobby)).toBe('arrived')
  expect(step(5000, lobby.position, { ...start, id: '3-entry' })).toBe('move')
})

it('retries missed moves without accepting the floor below or retrying a stale transition', () => {
  const step = roundTransfer()
  expect(step(0, null, start)).toBe('move')
  expect(step(300, { ...start.position, y: 5 }, start)).toBe('waiting')
  expect(step(1500, lobby.position, start)).toBe('move')
  expect(step(1600, start.position, lobby)).toBe('move')
  expect(step(1700, start.position, null)).toBe('idle')
  expect(step(4000, start.position, lobby)).toBe('idle')
})

it('signals a missed arrival once and skips a redundant move on late join', () => {
  const step = roundTransfer()
  expect([0, 1500, 3000, 4500, 6000].map(t => step(t, null, start))).toEqual(['move', 'move', 'move', 'missed', 'idle'])
  expect(step(6500, lobby.position, lobby)).toBe('arrived')
})

it('keeps trying when a raised landing shares its coordinates with the floor below', () => {
  const step = roundTransfer()
  const floor = { x: 64, y: 0, z: 12 }
  const target = { id: 'return', position: { ...floor, y: 2 } }
  expect(step(0, floor, target)).toBe('move')
  expect(step(100, floor, target)).toBe('waiting')
  expect(step(1500, floor, target)).toBe('move')
  expect(step(1650, { ...floor, y: 1.5 }, target)).toBe('arrived')
  expect(step(3200, floor, target)).toBe('idle')
})
