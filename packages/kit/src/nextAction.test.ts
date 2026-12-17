import { expect, it } from 'vitest'
import { nextAction } from '../runtime-modules/pure/nextAction'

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
