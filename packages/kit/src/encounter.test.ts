import { expect, it } from 'vitest'
import { advanceEncounter, encounterPhase } from '../runtime-modules/pure/encounter'

const timing = { warningMs: 1000, activeMs: 1500, recoveryMs: 500 }

it('lets a crossing signal close on either approach, then reopen for everyone including late arrivals', () => {
  for (const side of ['east', 'west']) {
    const event = advanceEncounter(null, side, 100, timing)
    expect(encounterPhase(event, 1099)).toBe('warning')
    expect(advanceEncounter(event, side, 1100, timing)).toBe(event)
    expect(encounterPhase(event, 1100)).toBe('active')
    expect(encounterPhase(event, 2400)).toBe('active')
    expect(encounterPhase(event, 2600)).toBe('recovery')
    expect(advanceEncounter(event, 'other', 2700, timing)).toBe(event)
    expect(encounterPhase(event, 3100)).toBe('idle')
    expect(encounterPhase(advanceEncounter(event, side, 3400, timing), 3400)).toBe('warning')
  }
})

it('lets a timid animal calm down when a visitor backs away, without transferring the reaction', () => {
  expect(advanceEncounter(null, null, 1, timing)).toBeNull()
  const event = advanceEncounter(null, 'first', 2, timing)
  expect(advanceEncounter(event, null, 500, timing)).toBeNull()
  expect(advanceEncounter(event, 'second', 1002, timing)).toBeNull()
  const next = advanceEncounter(null, 'second', 1050, timing)
  expect(encounterPhase(next, 1051)).toBe('warning')
  expect(advanceEncounter(next, null, 2060, timing)).toBeNull()
  expect(encounterPhase(null, 2060)).toBe('idle')
  expect(() => advanceEncounter(null, 'visitor', 1, { ...timing, warningMs: 0 })).toThrow()
})
