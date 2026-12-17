import { expect, it } from 'vitest'
import { gameReview } from './game-review.ts'
import { simulateChoice, type Choice } from './decision-simulation.ts'
import { continuationConflict, designConflict, playDirection } from './play-design.ts'
import { advanceEncounter, encounterPhase } from '../../../kit/runtime-modules/pure/encounter.ts'
import { advanceRun, freshRun } from '../../../kit/runtime-modules/pure/runState.ts'
import { applyTask, replayTask, won, type TaskRule } from '../../../kit/runtime-modules/pure/taskRules.ts'

const choice = {
  safe: { action: 'Reinforce hull', metres: 12, work: 3, effect: 'Armour', use: 'Weather a hit' },
  alternative: { action: 'Hoist sail', metres: 30, work: 2, window: 8, effect: 'Speed', use: 'Outrun squall', cost: 2 },
  recovery: 'Tie up and choose again', funds: 2
}
const play = { kind: 'survival', first: 'Row to port', turn: 'Refit boat', later: 'Cross squall', cue: 'Pennants whip',
  learning: 'Start in calm water', choice, social: { arrival: 'Take the tiller', departure: 'Return the tiller' } }

it('calculates skill margins, missed windows, interruption, partner handoff and replay without the wall clock', () => {
  for (const partner of [false, true]) {
    const result = simulateChoice({ ...choice, partner })
    expect(result.safe).toMatchObject({ fast: 4200, learning: 8000, slack: null, success: true, interrupted: true, expired: null })
    expect(result.alternative).toMatchObject({ fast: 5000, learning: 10000, slack: -2000, success: true, interrupted: true, expired: true })
    expect(result.issues).toEqual([])
    expect(result.safe.canSwitch && result.alternative.canSwitch).toBe(true)
  }
  const direction = playDirection({ play })
  expect(direction.rules).toContain(play.learning)
  expect(direction.rules).toContain(play.social.departure)
  expect(direction.art).toContain('Hoist sail')
  expect(direction.review).toContain('Outrun squall')
  expect(direction.rules).toContain('later server tick')
  expect(direction.review).toContain('without restarting')
  expect(direction.review).toContain('Preserve shared progress')
  expect(playDirection({ play: { ...play, social: undefined } }).review).not.toContain('Preserve shared progress')
})

it('flags unplayable options without forcing a deadline, currency or choice on a visit', () => {
  const reason = (other: Partial<Choice['alternative']>) =>
    designConflict({ play: { ...play, choice: { ...choice, alternative: { ...choice.alternative, ...other } } } })
  expect(reason({ window: 5 })).toContain('5000 ms')
  expect(reason({ window: 5.1 })).toBeUndefined()
  expect(reason({ cost: 3 })).toContain('funds')
  expect(reason({ effect: ' ARMOUR ' })).toContain('distinct')
  expect(reason({ use: choice.safe.use })).toContain('distinct')
  expect(reason({ work: NaN })).toContain('numbers')
  const garden = { play: { ...play, kind: 'atmosphere', choice: undefined, social: undefined } }
  expect(designConflict(garden)).toBeUndefined()
  expect(playDirection(garden).simulation).toBeUndefined()
})

it('applies a return reward only on a second visit with progress intact', () => {
  const rule: TaskRule = { name: 'Light', requires: '', cost: 1, spend: false, gives: '', amount: 1, once: true, cooldown: 0 }
  const echo = { ...rule, name: 'Echo', afterWin: 'Bells' }
  const bells = { ...rule, name: 'Bells', after: 'Light', finish: true, replayVerb: 'Return' }
  expect(applyTask({}, bells, 0).ok).toBe(false)
  expect(applyTask({}, echo, 0).ok).toBe(false)
  const lit = applyTask({}, rule, 100)
  if (!lit.ok) throw Error(lit.message)
  const heard = applyTask(lit.next, bells, 200)
  if (!heard.ok) throw Error(heard.message)
  const again = replayTask(heard.next, bells, 1)
  if (!again.ok) throw Error(again.message)
  expect(won(again.next, 'Bells')).toBe(true)
  expect(applyTask(again.next, echo, 300).ok).toBe(true)
  expect(applyTask(again.next, bells, 300).ok).toBe(false)
})

it('protects a route against skipping but allows a detour, avoidance, retargeting and a faster retry', () => {
  const route = { checkpoints: ['pier', 'lighthouse'], collectibles: [] }
  const start = advanceRun(freshRun(), { type: 'start' }, 0, route).state
  expect(advanceRun(start, { type: 'finish' }, 5000, route).accepted).toBe(false)
  const pier = advanceRun(start, { type: 'checkpoint', index: 0 }, 8000, route).state
  const timing = { warningMs: 1500, activeMs: 1000, recoveryMs: 2000 }
  const event = advanceEncounter(null, 'P', 8000, timing)
  expect(advanceEncounter(event, null, 9000, timing)).toBeNull()
  expect(advanceEncounter(event, 'Q', 9000, timing)).toBeNull()
  expect(encounterPhase(event, 9500)).toBe('active')
  expect(encounterPhase(event, 10500)).toBe('recovery')
  const second = advanceRun(pier, { type: 'checkpoint', index: 1 }, 14500, route).state
  const finish = advanceRun(second, { type: 'finish' }, 16000, route).state
  const retry = advanceRun(finish, { type: 'restart' }, 17000, route).state
  expect(retry).toMatchObject({ bestMs: 16000, checkpoint: 0, attempt: 2 })
  let faster = advanceRun(retry, { type: 'start' }, 18000, route).state
  for (const index of [0, 1]) faster = advanceRun(faster, { type: 'checkpoint', index }, 21000 + index * 3000, route).state
  expect(advanceRun(faster, { type: 'finish' }, 26000, route).state.bestMs).toBe(8000)
})

it('keeps an alternative with a short learning margin playable and exposes costly replay', () => {
  const rules = { ...choice, safe: { ...choice.safe, cost: 2, window: 7 } }
  const trial = simulateChoice(rules)
  expect(trial.issues).toEqual([])
  expect(trial.advice).toContain('practice')
  expect(trial.advice).toContain('replenish')
})

it('separates code hints from evidence of actually using an earned effect', () => {
  const review = gameReview()
  review.begin()
  review.plan([], playDirection({ play }))
  function inspect(calls: number, readsEarned: boolean) {
    review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { decision: { calls, readsEarned } } }))
    return review.evidence()
  }
  expect(inspect(0, false)).toContain('Unknown decision implementation')
  expect(inspect(1, false)).toContain('no earned field read')
  expect(inspect(1, true)).not.toContain('no earned field read')
  expect(review.progress()).toBe('')
  review.saw('edit_file', { path: 'src/scripts/boat.ts' }, '{}')
  expect(review.evidence()).toBe('')
})

it('keeps a planned fork unverified when the game never uses the choice', () => {
  const review = gameReview()
  review.begin()
  const afterWin = { win: 'Reach port', unlock: 'New sails', next: 'Explore the reef',
    rule: 'Pick a crew', cue: 'Fly a pennant', mastery: 'Visit both islands' }
  const routes = ['Trade', 'Salvage'].map(label => ({ label, ability: label, objective: label, tradeoff: 'Pay a fee' }))
  const before = { modules: {}, play: { ...play, afterWin } }
  expect(continuationConflict(before)).toContain('play.routes')
  const plan = { ...before, play: { ...before.play, routes } }
  expect(continuationConflict(plan)).toContain('play.finale')
  const finale = { label: 'Convoy', paths: ['Trade', 'Salvage'], objective: 'Use a towline to bring trade cargo through the reef',
    cue: 'Both pennants at the quay', miss: 'Line breaks on rocks. Reattach.', replay: 'Alternate sheltered passages' }
  expect(continuationConflict({ ...plan, play: { ...plan.play, finale } })).toBeUndefined()
  review.plan([], playDirection(plan))
  const inspect = (selects: boolean, updates: boolean, readsRoute: boolean) => {
    review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { routes: { selects, updates, readsRoute } } }))
    return review.evidence()
  }
  expect(inspect(false, false, true)).toContain('Unknown route implementation')
  expect(inspect(true, false, false)).toContain('updateRoutes, reading .route')
  expect(inspect(true, true, true)).not.toContain('Missing direct evidence')
  const facts = { selects: true, updates: true, readsRoute: true, missingFinale: true }
  const build = () => review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { routes: facts } }))
  build()
  expect(review.evidence()).not.toContain('omits the finale')
  review.plan([], playDirection({ ...plan, play: { ...plan.play, finale } }))
  build()
  expect(review.evidence()).toContain('Check access to Convoy')
  facts.missingFinale = false
  build()
  expect(review.evidence()).not.toContain('omits the finale')
  expect(review.progress()).toBe('')
})

it('requires a new playable action in a sequence even when an old quota can be exceeded', () => {
  const afterWin = { win: 'Sell 3 products', unlock: 'Mixer', next: 'Deliver a blend',
    rule: 'Reject a single ingredient', cue: 'Striped bottles', mastery: 'Alternate blends' }
  const base = { ...play, afterWin, sequence: 'Learn each tool in order' }
  const test = { masteryMiss: 'Serving the same blend perfectly leaves the second order unmet', miss: 'Raw ingredients refused even with full stock', action: 'Mix ingredients before serving' }
  expect(continuationConflict({ modules: {}, play: base })).toContain('play.adaptation')
  expect(continuationConflict({ modules: {}, play: { ...base, adaptation: { ...test, action: 'Sell 9 products' } } })).toContain('quota')
  for (const masteryMiss of ['', test.miss, test.action, 'Sell 8 products']) {
    expect(continuationConflict({ modules: {}, play: { ...base, adaptation: { ...test, masteryMiss } } })).toContain('masteryMiss')
  }
  const plan = { modules: {}, play: { ...base, adaptation: test } }
  expect(continuationConflict(plan)).toBeUndefined()
  const direction = playDirection(plan)
  expect(continuationConflict({ modules: {}, play: { ...plan.play, afterWin: { ...afterWin, mastery: 'Sell 5 products' } } })).toContain('mastery')
  expect(direction.tests).toEqual([{ name: 'winsByAdaptation', label: afterWin.next, miss: test.miss },
    { name: 'winsByMastery', label: afterWin.mastery, miss: test.masteryMiss }])
  const review = gameReview()
  review.begin()
  review.plan([], direction)
  const build = (checked: string[], twoStages = false) => review.saw('build', {}, JSON.stringify({
    ok: true, avatarMotion: { goals: { checked, similar: [] }, routes: { advances: true, twoStages } }
  }))
  build(['winsByAdaptation'])
  expect(review.evidence()).toContain('Trace Alternate blends')
  build(['winsByAdaptation', 'winsByMastery'], true)
  expect(review.evidence()).toContain('two stages')
  build(['winsByAdaptation', 'winsByMastery'])
  expect(review.evidence()).not.toContain('two stages')
  expect(review.evidence()).not.toContain('Trace Alternate blends')
  expect(direction.rules).toContain(test.masteryMiss)
  expect(direction.review).toContain(test.masteryMiss)
  expect(direction.rules).toContain(test.action)
  expect(direction.review).toContain(test.miss)
})

it('reopens the continuation review when a repair drops the campaign transition', () => {
  const review = gameReview()
  review.begin()
  const afterWin = { win: 'Win the regatta', unlock: 'Use a tug', next: 'Tow a stranded crew',
    rule: 'Hold two ships in formation', cue: 'Light the harbour', mastery: 'Rescue in a storm' }
  review.plan([], playDirection({ play: { ...play, afterWin, sequence: 'A crew strands after the race' } }))
  function inspect(advances: boolean) {
    review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { routes: { advances } } }))
    return review.evidence()
  }
  expect(inspect(true)).not.toContain('Unknown continuation')
  review.saw('write_file', { path: 'src/scripts/Race.ts' }, '{}')
  const repaired = inspect(false)
  expect(repaired).toContain('Unknown continuation')
  expect(repaired).toContain(afterWin.rule)
  expect(review.progress()).toBe('')
})

it('returns the concrete counterexample for a missing or duplicated check without awarding a pass', () => {
  const review = gameReview()
  review.begin()
  const afterWin = { win: 'Return to shore', unlock: 'Boat', next: 'Open a sea lane',
    rule: 'Choose a mission', cue: 'The tide turns', mastery: 'Complete both' }
  const routes = [
    { method: 'Timing', label: 'Race', ability: 'Boost', objective: 'Ride the wave', tradeoff: 'Fuel', miss: 'Early boost stalls' },
    { method: 'Delivery', label: 'Trade', ability: 'Tow', objective: 'Unload', tradeoff: 'Speed', miss: 'Empty hull refused' }
  ]
  review.plan([], playDirection({ play: { ...play, afterWin, routes } }))
  const inspect = (checked: string[], similar: string[]) => {
    review.saw('build', {}, JSON.stringify({ ok: true, avatarMotion: { goals: { checked, similar } } }))
    return review.evidence()
  }
  const names = ['winsByTiming', 'winsByDelivery']
  expect(inspect([], [])).toContain('Early boost stalls')
  expect(inspect(names, names)).toContain('Similar rule structure for winsByDelivery')
  expect(inspect(names, [])).not.toContain('Empty hull refused')
  expect(review.progress()).toBe('')
})
