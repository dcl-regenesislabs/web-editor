import { expect, it } from 'vitest'
import { roundTransfer } from '../runtime-modules/pure/roundTransfer'

const start = { id: '2-entry', position: { x: 64, y: 31, z: 146 } }
const lobby = { id: '2-return', position: { x: 64, y: 4, z: 20 } }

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
