import { expect, it } from 'vitest'
import { applyTask, balance, completed, type TaskRule, type TaskState } from '../runtime-modules/pure/taskRules'

const source: TaskRule = {
  name: 'Beacon', requires: '', cost: 1, spend: false, gives: 'Light', amount: 1, once: true, cooldown: 0.5
}

function use(state: TaskState, changes: Partial<TaskRule>, now = 0): TaskState {
  const result = applyTask(state, { ...source, ...changes }, now)
  if (!result.ok) throw Error(result.message)
  return result.next
}

it('supports alternate routes, free checks and exclusive spending without changing rejected state', () => {
  const north = use({}, {})
  const gate = { name: 'Chart', requires: 'light', cost: 2, gives: 'Route' }
  expect(() => use(north, gate)).toThrow(/1\/2/)
  expect(() => use(north, {})).toThrow('Already complete')
  const open = use(use(north, { name: 'Hill' }), gate)
  expect(balance(open, 'Light')).toBe(2)
  expect(completed(open, 'CHART')).toBe(true)
  const travel = { name: 'Cross', requires: 'Route', spend: true, gives: 'Pass' }
  const spent = use(open, travel)
  expect(balance(spent, 'Route')).toBe(0)
  expect(balance(open, 'Route')).toBe(1)
  expect(() => use(spent, { ...travel, name: 'Detour' })).toThrow(/Need/)
})

it('supports repeated actions with cooldown and validates atomic debits', () => {
  const repeated = { once: false, name: 'Bell' }
  const first = use({}, repeated)
  expect(() => use(first, repeated, 499)).toThrow('Not ready')
  const next = use(first, repeated, 500)
  const swap = use(next, { requires: 'Light', spend: true, amount: 2 })
  expect(balance(swap, 'light')).toBe(3)
  expect(() => use({}, { cost: -2 })).toThrow(/settings/)
  expect(() => use({}, { amount: 0.5 })).toThrow(/settings/)
  expect(completed({}, 'bell')).toBe(false)
})
