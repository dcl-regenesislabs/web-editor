import { expect, it } from 'vitest'
import { advanceCampaign, newCampaign, resumeRoutes, routeOptions, selectStage, selectRoute, updateRoutes } from '../runtime-modules/pure/campaign'

it('offers a new objective after a win, protects unlocks on retry and pays only once', () => {
  const start = newCampaign(3)
  expect(advanceCampaign(start, 3, 'continue', 0).accepted).toBe(false)
  const win = advanceCampaign(start, 3, 'win', 0)
  expect(win.firstClear).toBe(true)
  expect(advanceCampaign(win.state, 3, 'win', 1).accepted).toBe(false)
  const replay = advanceCampaign(win.state, 3, 'retry', 1)
  expect(replay.state).toMatchObject({ stage: 0, cleared: 1, won: false })
  const again = advanceCampaign(replay.state, 3, 'win', 2)
  expect(again.firstClear).toBe(false)
  const next = advanceCampaign(again.state, 3, 'continue', 3)
  expect(next.state).toMatchObject({ stage: 1, cleared: 1, won: false })
  expect(advanceCampaign(next.state, 3, 'win', 3).accepted).toBe(false)
  expect(newCampaign(3, next.state.cleared)).toMatchObject({ stage: 1, cleared: 1 })
})

it('returns to an earned challenge after replaying the opening without duplicate credit', () => {
  const restored = newCampaign(3, 1)
  const opening = advanceCampaign(restored, 3, 'restart', 0).state
  expect(advanceCampaign(opening, 3, 'retry', 1).state.stage).toBe(0)
  for (const stage of [-1, 0.5, 2, 3, NaN]) {
    expect(selectStage(opening, 3, stage, 1)).toMatchObject({ accepted: false, state: opening })
  }
  const next = selectStage(opening, 3, 1, 1)
  expect(next).toMatchObject({ accepted: true, firstClear: false, state: { stage: 1, won: false, revision: 2 } })
  expect(selectStage(next.state, 3, 0, 1).accepted).toBe(false)
  const clear = advanceCampaign(next.state, 3, 'win', 2)
  expect(clear).toMatchObject({ firstClear: true, state: { cleared: 2 } })
  const again = selectStage(clear.state, 3, 0, 3)
  expect(advanceCampaign(again.state, 3, 'win', 4).firstClear).toBe(false)
  const final = selectStage(newCampaign(3, 2), 3, 1, 0)
  expect(selectStage(final.state, 3, 2, 1).state.stage).toBe(2)
  expect(selectStage(newCampaign(3, 3), 3, 3, 0).accepted).toBe(false)
})

it('restores only earned stages and leaves the final challenge replayable', () => {
  expect(newCampaign(2, '1').stage).toBe(0)
  expect(() => newCampaign(1)).toThrow()
  const last = newCampaign(2, 1)
  const clear = advanceCampaign(last, 2, 'win', 0)
  expect(clear.firstClear).toBe(true)
  expect(advanceCampaign(clear.state, 2, 'continue', 1).accepted).toBe(false)
  const restored = newCampaign(2, clear.state.cleared)
  expect(restored.stage).toBe(1)
  expect(advanceCampaign(restored, 2, 'win', 0).firstClear).toBe(false)
})

it('uses the first victory to open a different rule and survives a failed attempt', () => {
  const count = 2
  let state = newCampaign(count)
  const divert = (west: number, east: number) => {
    const satisfied = state.stage === 0 ? west >= 3 : west === 2 && east === 1
    if (!satisfied) return false
    const result = advanceCampaign(state, count, 'win', state.revision)
    state = result.state
    return result.accepted
  }
  expect(divert(3, 0)).toBe(true)
  state = advanceCampaign(state, count, 'continue', state.revision).state
  expect(divert(3, 0)).toBe(false)
  state = advanceCampaign(state, count, 'retry', state.revision).state
  expect(state).toMatchObject({ stage: 1, cleared: 1 })
  expect(divert(2, 1)).toBe(true)
})

it('offers different abilities after the opening, protects alternate rewards and restores the choice on return', () => {
  const labels = ['Divert water', 'Build a dam']
  const locked = resumeRoutes(labels)
  expect(routeOptions(locked, labels)).toEqual([])
  expect(selectRoute(locked, labels, labels[0], 0).accepted).toBe(false)
  const won = updateRoutes(locked, 'win', 0).state
  const menu = resumeRoutes(labels, JSON.parse(JSON.stringify(won)))
  const replay = updateRoutes(menu, 'retry', menu.revision).state
  expect(selectRoute(replay, labels, labels[0], replay.revision).accepted).toBe(true)
  const [left, right] = routeOptions(menu, labels)
  expect(selectRoute(menu, labels, 'Invented', left.revision).accepted).toBe(false)
  const river = selectRoute(menu, labels, left.label, left.revision).state
  expect(river).toMatchObject({ stage: 1, won: false, route: labels[0] })
  expect(selectRoute(river, labels, right.label, right.revision).accepted).toBe(false)
  const attempt = updateRoutes(river, 'retry', river.revision).state
  expect(attempt.route).toBe(left.label)
  const first = updateRoutes(attempt, 'win', attempt.revision)
  expect(first.firstClear).toBe(true)
  expect(updateRoutes(first.state, 'win', first.state.revision).accepted).toBe(false)
  const back = resumeRoutes(labels, first.state)
  expect(back.finished).toEqual([left.label])
  expect(routeOptions(back, labels)).toEqual([{ ...right, revision: back.revision }])
  const dam = selectRoute(back, labels, right.label, back.revision).state
  const second = updateRoutes(dam, 'win', dam.revision)
  expect(second.firstClear).toBe(true)
  expect(second.state.finished).toEqual(labels)
  const repeat = selectRoute(second.state, labels, left.label, second.state.revision).state
  expect(updateRoutes(repeat, 'win', repeat.revision).firstClear).toBe(false)
})

it('can leave a blocked route, restore a changed catalog and distinguish switching from retry', () => {
  const paths = ['Night patrol', 'Intercept', 'Scout']
  const open = resumeRoutes(paths, { cleared: 1 })
  const patrol = selectRoute(open, paths, paths[0], open.revision).state
  const replacement = selectRoute(patrol, paths, paths[2], patrol.revision)
  expect(replacement.state).toMatchObject({ route: 'Scout', finished: [], cleared: 1 })
  const changed = resumeRoutes(paths.slice(0, 2), replacement.state)
  expect(changed).toMatchObject({ route: null, won: true, cleared: 1 })
  expect(selectRoute(changed, paths.slice(0, 2), 'Intercept', changed.revision).accepted).toBe(true)
  expect(() => resumeRoutes(['A', 'A'])).toThrow('unique label')
})

it('discards an in-flight request when returning before a first victory', () => {
  const labels = ['Valley', 'Pass']
  const start = resumeRoutes(labels)
  const retry = updateRoutes(start, 'retry', start.revision).state
  const back = resumeRoutes(labels, retry)
  expect(routeOptions(back, labels)).toEqual([])
  expect(updateRoutes(back, 'win', retry.revision).accepted).toBe(false)
  expect(updateRoutes(back, 'win', back.revision).firstClear).toBe(true)
})

it('unlocks a joint challenge in either order and pays for it once across retries and returns', () => {
  const paths = ['Irrigate', 'Tow']
  for (const [first, second] of [paths, [...paths].reverse()]) {
    let state = resumeRoutes(paths, undefined, 'Flood')
    const switchTo = (label: string) => selectRoute(state, paths, label, state.revision)
    const complete = () => updateRoutes(state, 'win', state.revision)
    expect(switchTo('Flood').accepted).toBe(false)
    state = complete().state
    state = switchTo(first).state
    state = complete().state
    expect(switchTo('Flood').accepted).toBe(false)
    state = switchTo(second).state
    const pending = state.revision
    state = complete().state
    expect(selectRoute(state, paths, 'Flood', pending).accepted).toBe(false)
    state = resumeRoutes(paths, JSON.parse(JSON.stringify(state)), 'Flood')
    expect(routeOptions(state, paths)[0]).toMatchObject({ label: 'Flood', done: false })
    state = switchTo('Flood').state
    state = updateRoutes(state, 'retry', state.revision).state
    expect(state.route).toBe('Flood')
    const win = complete()
    expect(win.firstClear).toBe(true)
    state = resumeRoutes(paths, win.state, 'Flood')
    expect(state).toMatchObject({ route: 'Flood', won: true, finished: [...paths, 'Flood'] })
    state = switchTo(first).state
    expect(routeOptions(state, paths).find(option => option.label === 'Flood')?.done).toBe(true)
    state = switchTo('Flood').state
    expect(complete().firstClear).toBe(false)
  }
})

it('rechecks a restored finale against the current catalog', () => {
  const labels = ['Weave', 'Dye']
  const saved = { route: 'Festival', finished: ['Dye', 'Festival'], won: true, cleared: 2 }
  const partial = resumeRoutes(labels, saved, 'Festival')
  expect(partial).toMatchObject({ route: null, finished: ['Dye'] })
  expect(selectRoute(partial, labels, 'Festival', partial.revision).accepted).toBe(false)
  expect(() => resumeRoutes(labels, undefined, 'Dye')).toThrow('own label')
  expect(() => resumeRoutes(labels, undefined, ' ')).toThrow('own label')
})

it('restarts from the opening with previous clears and rejects stale or duplicate awards', () => {
  const last = newCampaign(2, 1)
  const finished = advanceCampaign(last, 2, 'win', 0)
  expect(finished.firstClear).toBe(true)
  expect(advanceCampaign(finished.state, 2, 'retry', 1).state.stage).toBe(1)
  expect(advanceCampaign(finished.state, 2, 'restart', 0).accepted).toBe(false)
  const restart = advanceCampaign(finished.state, 2, 'restart', 1)
  expect(restart).toEqual({ accepted: true, firstClear: false, state: { stage: 0, won: false, revision: 2, cleared: 2 } })
  expect(advanceCampaign(restart.state, 2, 'win', 1).accepted).toBe(false)
  const opening = advanceCampaign(restart.state, 2, 'win', 2)
  expect(opening.firstClear).toBe(false)
  const next = advanceCampaign(opening.state, 2, 'continue', 3)
  expect(next.state.stage).toBe(1)
  expect(advanceCampaign(next.state, 2, 'win', 4)).toMatchObject({ accepted: true, firstClear: false })
})
