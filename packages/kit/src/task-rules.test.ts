import { expect, it } from 'vitest'
import { applyTask, balance, completed, taskPrompt, type TaskRule, type TaskState } from '../runtime-modules/pure/taskRules'

function taskHint(state: TaskState, rule: TaskRule, verb: string) {
  return taskPrompt(state, rule, verb, 1000)?.verb ?? null
}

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
  const bell = { ...source, ...repeated }
  expect(taskPrompt(first, bell, 'Ring', 499)).toEqual({ verb: 'Ring · 1s', note: true })
  expect(taskPrompt(first, bell, 'Ring', 500)).toEqual({ verb: 'Ring', note: false })
  const next = use(first, repeated, 500)
  const swap = use(next, { requires: 'Light', spend: true, amount: 2 })
  expect(balance(swap, 'light')).toBe(3)
  expect(() => use({}, { cost: -2 })).toThrow(/settings/)
  expect(() => use({}, { amount: 0.5 })).toThrow(/settings/)
  expect(completed({}, 'bell')).toBe(false)
})

it('locks a branch only after success, remembers the decision after spending, and allows a different route on replay', () => {
  const sail = { ...source, name: 'Sail', after: 'Beacon', requires: 'Light', spend: true, choice: 'Route', gives: 'Pass' }
  const fly = { ...sail, name: 'Fly', choice: ' route ', once: false, spend: false }
  expect(taskHint({}, sail, 'Sail')).toBe('First: Beacon')
  expect(() => use({}, sail)).toThrow(/First/)
  const lit = use({}, {})
  expect(taskHint(lit, sail, 'Sail')).toBe('Sail · 1 Light')
  expect(taskHint(lit, { ...sail, cost: 3 }, 'Sail')).toBe('Light 1/3')
  expect(() => use(lit, { ...fly, cost: 2 })).toThrow(/Need/)
  const sailed = use(lit, sail)
  expect(balance(sailed, 'Light')).toBe(0)
  expect(taskHint(sailed, fly, 'Fly')).toBeNull()
  expect(taskHint(sailed, sail, 'Sail')).toBeNull()
  expect(() => use(sailed, fly)).toThrow(/Another option/)
  const goal = { name: 'Dock', after: ' sail ', requires: 'Pass', spend: true }
  expect(completed(use(sailed, goal), 'Dock')).toBe(true)
  expect(use(use(use({}, {}), sail), { ...goal, finish: true }).finished).toBe(1)
  const flown = use(use({}, {}), fly)
  expect(balance(use(flown, fly, 500), 'Pass')).toBe(2)
  expect(() => use(flown, goal)).toThrow(/First/)
})
