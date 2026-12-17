import { expect, it } from 'vitest'
import { handoffStatus, nextAction, stationAction } from '../runtime-modules/pure/nextAction'

const dock = { id: 'dock', destination: 'North pier', verb: 'Board', distance: 24.2, range: 4 }
const repeat = { ...dock, id: 'shed', verb: 'Restock', distance: 1, repeat: true }
const locked = { ...dock, id: 'tower', distance: 2, blocked: 'Repair the cable first' }

it('prefers reachable missing objectives over duplicates and blocked selections', () => {
  expect(nextAction([repeat, locked, dock], 'tower')).toEqual({ id: 'dock', ready: false, objective: 'North pier · 25 m' })
  expect(nextAction([repeat, locked, dock], 'shed')?.objective).toBe('Restock')
  expect(nextAction([locked, repeat])?.id).toBe('shed')
})

it('uses the nearest available instance of a selected goal and reveals its verb only in range', () => {
  const option = { ...dock, id: 'shop', distance: 1 }
  expect(nextAction([dock, option])?.id).toBe('shop')
  expect(nextAction([option, dock, { ...dock, distance: 4 }], 'dock')).toEqual({ id: 'dock', ready: true, objective: 'Board' })
  expect(nextAction([locked])).toEqual({ id: 'tower', ready: false, objective: locked.blocked })
})

it('gives no direction for hidden or unavailable positions', () => {
  expect(nextAction([])).toBeNull()
  expect(nextAction([{ ...dock, distance: NaN }, { ...dock, range: -1 }, { ...dock, distance: Infinity }])).toBeNull()
})

it('retires a delivered job even when selected and its contributor is still credited', () => {
  expect(handoffStatus(false, 'a', 'a')).toBe('mine')
  expect(handoffStatus(false, 'a', 'b')).toBe('teammate')
  expect(handoffStatus(false, null, null)).toBe('free')
  for (const me of ['a', 'b', null]) {
    const completed = handoffStatus(true, 'a', me) === 'done'
    expect(completed).toBe(true)
    const delivery = { ...dock, completed, distance: 0 }
    expect(nextAction([delivery, repeat], 'dock')?.id).toBe('shed')
    expect(nextAction([delivery])).toBeNull()
    expect(nextAction([{ ...delivery, repeat: true }])?.ready).toBe(true)
  }
})

it('keeps a solo path through a busy or spoiled station even after an extra pickup', () => {
  expect(stationAction('empty', 'working')).toBe('wait')
  expect(stationAction('empty', 'ready')).toBe('collect')
  for (const hands of ['input', 'other'] as const) {
    for (const state of ['working', 'ready', 'spoiled'] as const)
      expect(stationAction(hands, state)).toBe('putDown')
  }
  expect(stationAction('empty', 'spoiled')).toBe('clear')
  expect(stationAction('other', 'empty')).toBe('putDown')
  expect(stationAction('empty', 'empty')).toBe('fetch')
  expect(stationAction('input', 'empty')).toBe('load')
})

it('recovers a full batch without losing input or another player’s work', () => {
  expect(stationAction('empty', ['working', 'empty'])).toBe('fetch')
  expect(stationAction('input', ['working', 'empty'])).toBe('load')
  expect(stationAction('input', ['spoiled', 'spoiled'])).toBe('putDown')
  expect(stationAction('empty', ['spoiled', 'ready'])).toBe('collect')
  expect(stationAction('empty', ['empty', 'spoiled'])).toBe('clear')
  expect(stationAction('input', ['empty', 'empty'])).toBe('load')
  expect(stationAction('empty', ['working', 'working'])).toBe('wait')
  expect(stationAction('empty', [])).toBe('wait')
})
