import { expect, it } from 'vitest'
import { taskDeadline } from '../runtime-modules/pure/taskDeadline'

const effort = { distanceM: 24, speedMps: 4, workMs: 3000, decisionMs: 6000 }

it('allows one player to learn and complete two jobs on the same bench before both expire', () => {
  const accepted = 30000
  const first = taskDeadline(accepted, effort)
  expect(first).toBe(45000)
  if (first === null) throw Error('Missing first job')
  expect(taskDeadline(accepted, effort, [first, 1000])).toBe(60000)
  expect(taskDeadline(accepted, effort, [1000, first])).toBe(60000)
  expect(taskDeadline(accepted, effort)).toBe(first)
})

it('allows an interrupted rescue to retry but skips offers too late to finish in the shared round', () => {
  const rescue = { ...effort, speedMps: 2 }
  expect(taskDeadline(5000, rescue, [4900], 30000)).toBe(26000)
  expect(taskDeadline(9000, rescue, [], 30000)).toBeNull()
  expect(taskDeadline(0, rescue, [10000], 30000)).toBeNull()
  expect(taskDeadline(0, rescue, [], 30000)).toBe(21000)
})

it('rounds up travel and rejects invalid rates and clocks', () => {
  expect(taskDeadline(0, { ...effort, distanceM: 1, speedMps: 3 })).toBe(9334)
  for (const change of [{ speedMps: 0 }, { distanceM: -1 }, { workMs: NaN }, { decisionMs: 0 }])
    expect(() => taskDeadline(0, { ...effort, ...change })).toThrow()
  expect(() => taskDeadline(0, effort, [NaN])).toThrow()
  expect(() => taskDeadline(0, effort, [], Infinity)).toThrow()
})
