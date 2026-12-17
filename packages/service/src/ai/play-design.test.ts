import { expect, it } from 'vitest'
import { designConflict, playDirection } from './play-design.ts'
import { designOf } from './game-plan.ts'
import { gameReview } from './game-review.ts'

const play = { kind: 'creation', first: 'Plant reeds', turn: 'Flood the field', later: 'Weave floating beds',
  cue: 'Reeds bend as the canal rises', revisit: 'Try another layout', check: { path: 'flooded', equals: true } }

const purchase = (net: number, chances?: number) =>
  ({ progression: { purchase: { start: 5, price: 30, net, chances, meanwhile: 'Sell or process stock', finalUse: 'Supply a fleet' } } })

it('computes the first usable upgrade after costs and warns only about demonstrable shortfalls', () => {
  expect(designConflict(purchase(5, 4))).toContain('5 successes')
  expect(designConflict(purchase(0))).toContain('no net income')
  expect(designConflict(purchase(5, 5))).toBeUndefined()
  expect(designConflict(purchase(1))).toBeUndefined()
  expect(playDirection(purchase(6)).budget).toContain('after 5 successes')
  expect(playDirection({ progression: { purchase: { start: 0, net: 0, price: 0 } } }).budget).toContain('after 0')
})

it('asks for a decision during repeated work and keeps the final use in the brief', () => {
  const plan = purchase(5)
  plan.progression.purchase.meanwhile = ''
  expect(designConflict(plan)).toContain('5 successes')
  plan.progression.purchase.price = 10
  expect(designConflict(plan)).toBeUndefined()
  expect(playDirection(plan).budget).toContain('Supply a fleet')
})

it('allows intentionally simple, finite and historical designs', () => {
  const repeated = { ...play, later: '  plant  REEDS ' }
  expect(designConflict({ play: repeated })).toContain('identical')
  expect(designConflict({ play: { ...repeated, kind: 'atmosphere' } })).toBeUndefined()
  expect(playDirection({ play: { ...play, revisit: undefined } }).rules).not.toContain('On return')
  expect(playDirection({ play: { ...play, kind: 'constructor' } }).rules).toBeUndefined()
  expect(designConflict({})).toBeUndefined()
})

it('carries the cue to art and the playable consequence to all script writers', () => {
  const old = { game: '', look: '', place: 'garden', loop: '', content: '', screen: '', session: '', feedback: '', firstTenSeconds: '' }
  const design = designOf({ ...old, play })
  expect(design?.place).toContain(play.cue)
  expect(design?.place).not.toContain(play.revisit)
  expect(design?.text).toContain(play.later)
  expect(design?.text).toContain(play.revisit)
  expect(designOf(old)?.place).toBe('garden')
})

it('uses the existing play check and never promotes a stale or unrelated value to evidence', () => {
  const review = gameReview()
  review.begin()
  review.plan([], playDirection({ play }))
  review.saw('build', {}, '{"ok":true}')
  expect(review.evidence()).toContain(play.later)
  const observe = (step: object) => {
    review.saw('playtest', { action: 'steps' }, JSON.stringify({ steps: [{ action: 'waitFor', path: 'flooded', ok: true, value: true, changedFromBaseline: true, ...step }] }))
    return review.interaction()
  }
  expect(observe({ path: 'timer' })).toBe('')
  for (const patch of [{ ok: false }, { value: false }, { changedFromBaseline: false }]) expect(observe(patch)).toContain('unverified')
  expect(observe({})).toContain('observed')
  review.saw('build', {}, '{"ok":false}')
  expect(observe({})).toBe('')
  review.begin()
  expect(observe({})).toBe('')
})

it('asks collection writers what repeating the opening move would do later', () => {
  const collection = { ...play, kind: 'collection' }
  expect(designConflict({ play: collection })).toBeUndefined()
  expect(designConflict({ play: collection, modules: {} })).toContain('play.repeat')
  const plan = { play: { ...collection, repeat: 'A second cutting sinks in deep water' }, modules: {} }
  expect(designConflict(plan)).toBeUndefined()
  expect(playDirection(plan).rules).toContain(plan.play.repeat)
  expect(playDirection(plan).review).toContain(plan.play.repeat)
})

it('separates a background change, a refused interaction and a confirmed action in the same turn', () => {
  const review = gameReview()
  review.begin()
  review.plan([], playDirection({ play: { ...play, check: { ...play.check, request: 'valve' } } }))
  review.saw('build', {}, '{"ok":true}')
  const click = { action: 'click', ok: true, requests: [{ name: 'valve' }] }
  const change = { action: 'waitFor', path: 'flooded', ok: true, value: true, changedFromBaseline: true }
  function check(...steps: object[]) {
    review.saw('playtest', { action: 'steps' }, JSON.stringify({ steps }))
    return review.progress()
  }
  expect(check(change)).toContain('unverified')
  expect(check({ ...click, action: 'walk', ok: false }, change)).toContain('unverified')
  expect(check({ ...click, requests: [{ name: 'tick' }] }, change)).toContain('unverified')
  expect(check({ ...click, requests: [{ name: 'valve', reply: '{"ok":false}' }] }, change)).toContain('refused')
  expect(check(click, change)).toContain('expected request')
  review.saw('edit_file', { path: 'src/scripts/Garden.ts' }, '{}')
  expect(review.progress()).toBe('')
})

it('asks for the missing decision without requiring a shop or forcing two options', () => {
  const job = { modules: {}, play: { ...play, kind: 'investment' } }
  expect(designConflict(job)).toContain('tradeoff')
  expect(designConflict({ ...job, ...purchase(5) })).toBeUndefined()
  expect(designConflict({ ...job, play: { ...job.play, tradeoff: 'Keep fuel for the trip home' } })).toBeUndefined()
  expect(designConflict({ ...job, play: { ...play, kind: 'cooperation' } })).toContain('play.social')
  expect(designConflict({ ...job, play: { ...play, kind: 'discovery' } })).toBeUndefined()
})

it('asks for a playable alternative after winning and keeps both routes visible to the writers', () => {
  const afterWin = { win: 'Light a kiln', unlock: 'New craft', next: 'Supply the valley',
    rule: 'Choose one tool', cue: 'The workshop opens', mastery: 'Combine crafts' }
  const kiln = { method: 'Timing', miss: 'Early release cracks the bowl. Rewet the clay.', label: 'Potter', ability: 'Spin a wheel', objective: 'Make bowls', tradeoff: 'Spend clay' }
  const lens = { method: 'Position', miss: 'Beam misses. Turn the mirror.', label: 'Optician', ability: 'Shape glass', objective: 'Focus sunlight', tradeoff: 'Need clear sky' }
  const plan = { play: { ...play, afterWin, routes: [kiln, lens] } }
  expect(designConflict(plan)).toBeUndefined()
  const direction = playDirection(plan)
  for (const r of [kiln, lens]) {
    expect(direction.rules).toContain(r.tradeoff)
    expect(direction.art).toContain(r.ability)
  }
  expect(direction.review).toContain('distinct server win rule')
  expect(direction.rules).toContain('Potter uses winsByTiming')
  const finale = { label: 'Beacon', paths: ['Potter', 'Optician'], objective: 'Shape the holder then aim its lens',
    cue: 'Light the empty lighthouse', miss: 'Wrong angle. Reposition the base.', replay: 'Change the destination to illuminate' }
  const withFinale = { play: { ...plan.play, finale } }
  expect(designConflict(withFinale)).toBeUndefined()
  const costs = { resource: 'Glass', start: 4, cost: 2, count: 3, refund: 0 }
  const charged = (patch = {}) => ({ play: { ...plan.play, finale: { ...finale, supply: { ...costs, ...patch } } } })
  expect(designConflict(charged())).toContain('at least 6 upfront but starts with 4')
  expect(designConflict(charged({ start: 6 }))).toBeUndefined()
  expect(designConflict(charged({ refund: 1 }))).toBeUndefined()
  expect(designConflict(charged({ refund: 2, start: 1 }))).toContain('at least 2')
  expect(designConflict(charged({ count: Number.MAX_SAFE_INTEGER }))).toContain('safe integer')
  expect(playDirection(charged({ refund: 1 })).rules).toContain('Minimum opening balance 4')
  expect(playDirection(charged({ refund: 1 })).review).toContain('last use')
  const end = playDirection(withFinale)
  expect(end.rules).toContain('Beacon uses winsByMastery')
  expect(end.review).toContain(finale.replay)
  expect(end.art).toContain(finale.cue)
  for (const paths of [['Potter', 'Potter'], ['Potter', 'Other']])
    expect(designConflict({ play: { ...plan.play, finale: { ...finale, paths } } })).toContain('two different')
  for (const patch of [{ label: 'potter' }, { objective: lens.objective }, { replay: finale.objective }])
    expect(designConflict({ play: { ...plan.play, finale: { ...finale, ...patch } } })).toContain('combined objective')
  expect(designConflict({ play: { ...plan.play, routes: [
    { ...kiln, method: 'Collection', objective: 'Pick three flowers' },
    { ...lens, method: 'Collection', objective: 'Read three scrolls' }
  ] } })).toContain('different winning rules')
  expect(designConflict({ play: { ...plan.play, sequence: 'Linear story' } })).toContain('Pick one')
  expect(designConflict({ play: { ...play, routes: [kiln, lens] } })).toContain('afterWin')
  expect(designConflict({ play: { ...plan.play, routes: [
    { ...kiln, objective: 'Make 2 bowls' }, { ...lens, objective: 'Make 4 bowls' }
  ] } })).toContain('different objective')
})

it('asks for a useful action on both sides of a stock shortage in investment games', () => {
  const investment = playDirection({ play: { ...play, kind: 'investment' } })
  expect(investment.rules).toContain('opening stock before respawns')
  expect(investment.rules).toContain('surplus currency')
  expect(investment.review).toContain('before any refill')
  expect(playDirection({ play: { ...play, kind: 'atmosphere' } }).rules).not.toContain('opening stock')
})

const prices = { start: 0, net: 5, bestNet: 8, price: 30, balancePath: 'shop.coins',
  meanwhile: 'Reserve a slot for a fragile delivery or fill it immediately', finalUse: 'Meet a festival order' }

it('checks the fastest and slowest paths to a purchase without assuming every job pays the maximum', () => {
  const plan = (changes = {}) => ({ progression: { purchase: { ...prices, ...changes } } })
  expect(designConflict(plan({ bestNet: 4 }))).toContain('bestNet')
  expect(designConflict(plan({ chances: 3 }))).toContain('4 successes')
  expect(designConflict(plan({ chances: 4 }))).toBeUndefined()
  expect(playDirection(plan({ chances: 4 })).budget).toContain('not guaranteed')
  expect(playDirection(plan()).budget).toContain('4 to 6 successes')
  expect(playDirection(plan({ net: 0 })).budget).toContain('no guaranteed upper bound')
  expect(designConflict(plan({ price: 8, meanwhile: '' }))).toContain('meanwhile')
  expect(designConflict(plan({ price: 5, meanwhile: '' }))).toBeUndefined()
})

it('shows a measured shortfall on an earning action once and keeps the separate progress check intact', () => {
  const review = gameReview()
  const plan = () => review.plan([], playDirection({ play: { ...play, kind: 'investment' }, progression: { purchase: prices } }))
  plan()
  const see = (before: unknown, after: unknown, path = 'shop.coins') => {
    review.saw('playtest', { action: 'steps' }, JSON.stringify({ playing: true, game: { changed: { [path]: { before, after } } },
      steps: [{ action: 'waitFor', ok: true, changedFromBaseline: true, path: 'flooded', value: true }] }))
    return review.interaction()
  }
  for (const [before, after, path] of [[0, 5, 'coins'], [5, 5], [12, 5], [0, 30], [0, '5']] as const)
    expect(see(before, after, path)).not.toContain('short of')
  const report = see(0, 5)
  expect(report).toContain('25 short of')
  expect(report).toContain('at least 4 more')
  expect(report).toContain('planned state change')
  expect(see(5, 10)).not.toContain('short of')
  plan()
  expect(see(0, 8)).toContain('at least 3 more')
  plan()
  expect(see(0, 12)).toContain('outside the planned range')
})

it('gives the script writer the balance path used by the live check', () => {
  const game = { game: '', look: '', place: '', loop: '', content: '', screen: '', session: '', feedback: '', firstTenSeconds: '' }
  expect(designOf({ ...game, progression: { purchase: prices } })?.text).toContain('game.state.shop.coins')
})
