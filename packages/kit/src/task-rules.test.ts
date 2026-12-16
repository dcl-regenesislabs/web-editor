import { expect, it } from 'vitest'
import { applyTask, balance, completed, replayTask, taskPrompt, won, type TaskRule, type TaskState } from '../runtime-modules/pure/taskRules'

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

it('keeps earned endings while clearing choices, resources, prerequisites and timers between runs', () => {
  const sail = { ...source, choice: 'Route', once: false, cooldown: 60 }
  const finish = { ...source, name: 'Dock', requires: 'Light', finish: true, replayVerb: 'Race again' }
  const unlock = { ...source, name: 'Fly', choice: 'Route', afterWin: ' DOCK ' }
  expect(taskHint({}, unlock, 'Fly')).toBe('Win first: DOCK')
  expect(() => use({}, unlock)).toThrow('Win first')
  expect(replayTask({}, finish, 0).ok).toBe(false)
  const victory = use(use({}, sail), finish)
  expect(taskHint(victory, finish, 'Land')).toBe('Race again')
  expect(taskHint(victory, unlock, 'Fly')).toBeNull()
  expect(() => use(victory, finish)).toThrow('Run complete')
  expect(replayTask(victory, { ...finish, name: 'Other' }, 1).ok).toBe(false)
  const replay = replayTask(victory, finish, 1)
  if (!replay.ok) throw Error(replay.message)
  expect(won(replay.next, 'dock')).toBe(true)
  expect(completed(replay.next, 'Dock')).toBe(false)
  expect(balance(replay.next, 'light')).toBe(0)
  expect(taskHint(replay.next, unlock, 'Fly')).toBe('Fly')
  expect(taskHint(replay.next, sail, 'Sail')).toBe('Sail')
  const again = use(use(replay.next, unlock), finish)
  expect(again.wins).toBe(2)
  expect(replayTask(again, finish, 1).ok).toBe(false)
  expect(replayTask(again, finish, 2).ok).toBe(true)
})

it('gives a resource clue without committing the choice and accepts a retry exactly once', () => {
  const gate = { ...source, name: 'Mirror', choice: 'Route', requires: 'Light', cost: 2, spend: true, gives: 'Path', needHint: '  Try the reeds  ' }
  const first = use({}, {})
  expect(taskPrompt(first, gate, 'Reflect', 0)).toEqual({ note: true, verb: 'Light 1/2 · Try the reeds' })
  expect(applyTask(first, gate, 0).ok).toBe(false)
  expect(taskHint(first, { ...gate, name: 'Sail', cost: 1 }, 'Sail')).toBe('Sail · 1 Light')
  const second = use(first, { name: 'Reeds' })
  expect(taskHint(second, gate, 'Reflect')).toBe('Reflect · 2 Light')
  const opened = use(second, gate)
  expect(applyTask(opened, gate, 0).ok).toBe(false)
  expect(balance(opened, 'Path')).toBe(1)
  expect(balance(opened, 'Light')).toBe(0)
})
