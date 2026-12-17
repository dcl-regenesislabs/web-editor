import { expect, it } from 'vitest'
import { decide, newDecision, type Decision } from '../runtime-modules/pure/decision'

const forge: Decision = {
  safe: { action: 'Hammer', work: 1, effect: 'shield', use: 'Block a hit' },
  alternative: { action: 'Quench', work: 2, window: 6, effect: 'hook', use: 'Swing over the moat', cost: 2 },
  recovery: 'Return to the forge'
}

it('keeps a safe route when broke and charges once on verified completion', () => {
  const initial = newDecision()
  expect(decide(forge, initial, { type: 'choose', pick: 'safe' }, 'A', 0, 0).accepted).toBe(true)
  const pick = { type: 'choose', pick: 'alternative' } as const
  expect(decide(forge, initial, pick, 'A', 0, 0).accepted).toBe(false)
  const picked = decide(forge, initial, pick, 'A', 0, 0, 2)
  expect(picked.charge).toBe(0)
  const working = decide(forge, picked.state, { type: 'work' }, 'A', 1, 1000).state
  const claim = { type: 'claim' } as const
  expect(decide(forge, working, claim, 'A', 2, 2999, 2).accepted).toBe(false)
  expect(decide(forge, working, claim, 'A', 2, 3000, 1).accepted).toBe(false)
  const won = decide(forge, working, claim, 'A', 2, 3000, 2)
  expect(won).toMatchObject({ charge: 2, message: forge.alternative.use, state: { earned: 'alternative' } })
  expect(decide(forge, won.state, claim, 'A', 2, 3000, 2).charge).toBe(0)
  const replay = decide(forge, won.state, { type: 'retry' }, 'A', 3, 5000)
  expect(replay.state).toMatchObject({ history: ['alternative'], active: null, earned: null })
  expect(newDecision(['bad', 'alternative', 'alternative']).history).toEqual(['alternative'])
})

it('releases interrupted work, rejects stale and late claims and permits a different teammate to finish', () => {
  const rescue = { safe: { action: 'Tie line', work: 2, effect: 'lifeline', use: 'Haul up' },
    alternative: { action: 'Light flare', work: 1, window: 8, effect: 'beacon', use: 'Land here' },
    partner: true, recovery: 'Rejoin your crew' }
  const pick = { type: 'choose', pick: 'alternative' } as const
  const held = decide(rescue, newDecision(), pick, 'A', 0, 0).state
  const work = decide(rescue, held, { type: 'work' }, 'A', 1, 1000).state
  const claim = { type: 'claim' } as const
  expect(decide(rescue, work, claim, 'A', 2, 2000).accepted).toBe(false)
  expect(decide(rescue, work, claim, 'B', 2, 8000)).toMatchObject({ accepted: false, state: { active: null, earned: null } })
  expect(decide(rescue, work, { type: 'cancel' }, 'B', 2, 3000).accepted).toBe(false)
  const left = decide(rescue, work, { type: 'cancel' }, 'A', 2, 3000).state
  const resumed = decide(rescue, left, pick, 'B', 3, 4000).state
  expect(decide(rescue, resumed, claim, 'B', 2, 5000).accepted).toBe(false)
  const ready = decide(rescue, resumed, { type: 'work' }, 'B', 4, 5000).state
  expect(decide(rescue, ready, claim, 'C', 5, 6000)).toMatchObject({ accepted: true, state: { earned: 'alternative' } })
})

it('shows why credit on a rejected claim can strand the next pickup', () => {
  const pick = { type: 'choose', pick: 'safe' } as const
  const withItem = decide(forge, newDecision(), pick, 'A', 0, 0)
  const start = decide(forge, withItem.state, { type: 'work' }, 'A', 1, 5000)
  const early = decide(forge, start.state, { type: 'claim' }, 'A', 2, 5000)
  expect(early).toMatchObject({ accepted: false, charge: 0, state: { earned: null } })
  const stuck = decide(forge, early.state, { type: 'retry' }, 'A', early.state.revision, 5000)
  expect(stuck.accepted).toBe(false)
  expect(decide(forge, stuck.state, pick, 'A', stuck.state.revision, 7000).accepted).toBe(false)

  const paid = decide(forge, early.state, { type: 'claim' }, 'A', early.state.revision, 6000)
  expect(paid.accepted).toBe(true)
  const ready = decide(forge, paid.state, { type: 'retry' }, 'A', paid.state.revision, 6000)
  expect(decide(forge, ready.state, pick, 'A', ready.state.revision, 7000).accepted).toBe(true)
})

it('delivers twice without a round reset or a second click on an instant handoff', () => {
  const rules = { ...forge, safe: { ...forge.safe, work: 0 }, alternative: { ...forge.alternative, work: 0 } }
  let state = newDecision()
  for (const pick of ['safe', 'alternative'] as const) {
    const now = state.revision * 5000
    const held = decide(rules, state, { type: 'choose', pick }, 'A', state.revision, now, 2)
    const start = decide(rules, held.state, { type: 'work' }, 'A', held.state.revision, now + 4000, 2)
    const win = decide(rules, start.state, { type: 'claim' }, 'A', start.state.revision, now + 4000, 2)
    expect(win.accepted).toBe(true)
    expect(win.state.earned).toBe(pick)
    state = decide(rules, win.state, { type: 'retry' }, 'A', win.state.revision, now + 4000).state
  }
  expect(state.history).toEqual(['safe', 'alternative'])
})
