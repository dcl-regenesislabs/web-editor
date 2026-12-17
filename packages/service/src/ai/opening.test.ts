import { expect, it } from 'vitest'
import { assignMoments, readMoments } from './gameplay.ts'
import { gameReview } from './game-review.ts'
import { firstOpening, openingAdvice, openingEvidence } from './opening.ts'
import { layoutNotes, placementTargets } from './prefab-plan.ts'

const opening = { spawn: [5, 0, 4], stand: [8, 0, 5], entity: 'East console',
  check: { request: 'tune', path: 'signals.east', equals: true } }
const moment = { kind: 'puzzle', requested: true, outcome: 'The receiver lights up', target: 'East console', opening }
const ask = { action: 'steps', steps: [{ action: 'walk' }, { action: 'click', entity: opening.entity },
  { action: 'waitFor', path: opening.check.path, equals: true }] }
const click = { action: 'click', ok: true, aimedAt: { entity: opening.entity }, requests: [{ name: 'tune' }] }
const change = { action: 'waitFor', ok: true, path: 'signals.east', changedFromBaseline: true, value: true }
const reply = { steps: [{ action: 'walk', ok: true }, click, change] }

it('keeps old plans usable and discards an invalid opening without dropping the requested moment', () => {
  const moments = readMoments([{ ...moment, opening: { ...opening, stand: [0, Infinity, 0] } }])
  expect(moments).toEqual([{ ...moment, opening: undefined }])
  expect(openingAdvice(firstOpening(moments))).toBe('')
  expect(openingAdvice(opening)).toContain('"to":{"x":8,"y":0,"z":5}')
  expect(openingAdvice({ ...opening, stand: opening.spawn })).not.toContain('"walk"')
})

it('preserves the exact interaction on a copy while routing art to its writer in local space', () => {
  const models = [
    { into: 'Court', at: [10, 0, 5], face: [8, 5], setSize: [10, 12] },
    { into: 'Panel', at: [7, 0, 9], placePrefab: { slug: 'builtin:task-point', name: 'West console' },
      also: [{ into: 'East panel', rootName: 'East console', at: [10, 0, 5] }] },
    { into: 'Parented', parent: 'Shelf', at: [0, 0, 0], setSize: [6, 6] }
  ]
  const moments = assignMoments({ models, moments: [moment] })
  expect(moments[0]).toMatchObject({ target: 'Panel', opening })
  const rows = placementTargets(models)
  const placed = new Map(rows.map(m => [m.into, m.into]))
  const notes = layoutNotes(rows, placed, { moments })
  expect(notes.get('Court')).toContain('{"spawn":[1,0,-5],"stand":[0,0,-2],"target":[0,0,0]}')
  expect(notes.get('Panel')).toContain('every copy')
  expect(notes.get('Parented')).not.toContain('Opening')
  placed.delete('East panel')
  expect(layoutNotes(rows, placed, { moments }).get('Court')).not.toContain('"target":')
})

it('requires the right click, request and earned value in the same attempt', () => {
  const inspect = (action: unknown, observed: unknown) => openingEvidence(opening, ask, { steps: [reply.steps[0], action, observed] })
  expect(inspect(click, change)).toContain('changed to the planned value')
  expect(inspect({ ...click, requests: [] }, { ...change, requests: click.requests })).toContain('changed to the planned value')
  expect(inspect({ ...click, aimedAt: { entity: 'Other' } }, change)).toContain('click unverified')
  expect(inspect({ ...click, requests: [{ name: 'tune', refused: 'Too far' }] }, change)).toContain('refused')
  expect(inspect({ ...click, requests: [{ name: 'tick' }] }, change)).toContain('unconfirmed')
  for (const wrong of [{ value: false }, { path: 'timer' }, { ok: false }, { changedFromBaseline: false }, { changedFromBaseline: null }])
    expect(inspect(click, { ...change, ...wrong })).toContain('remains unverified')
  expect(openingEvidence(opening, ask, { failedStep: 1, steps: [{ action: 'walk', ok: false }] })).toContain('approach stopped')
})

it('matches a random new entry only on the planned map without inferring who received it', () => {
  const check = { request: 'tune', path: 'notes', addedOneOf: ['low', 'high'] }
  const plan = { ...opening, check }
  const attempt = { ...ask, steps: [...ask.steps.slice(0, 2), { action: 'waitFor', path: 'notes', changes: true }] }
  const inspect = (details: Record<string, unknown>, request = click) => openingEvidence(plan, attempt, {
    steps: [reply.steps[0], request, { ...change, path: 'notes', value: { player: 'low' }, ...details }]
  })
  expect(openingAdvice(plan)).toContain('"changes":true')
  expect(readMoments([{ ...moment, opening: plan }])[0].opening).toEqual(plan)
  for (const bad of [{ ...check, equals: true }, { ...check, addedOneOf: [] }, { ...check, addedOneOf: [false] }])
    expect(readMoments([{ ...moment, opening: { ...opening, check: bad } }])[0].opening).toBeUndefined()
  expect(inspect({ addedEntry: 'low' })).toContain('ownership and visible feedback remain unverified')
  for (const details of [{}, { addedEntry: 'silent' }, { path: 'other', addedEntry: 'low' }])
    expect(inspect(details)).toContain('remains unverified')
  const denial = { name: 'tune', reply: '{"ok":false}' }
  expect(inspect({ addedEntry: 'low' }, { ...click, requests: [denial] })).toContain('refused')
})

it('distinguishes an assignment from a release, a handoff and a missing baseline', () => {
  const check = { request: 'tune', path: 'players.0.holder', assigned: true } as const
  const plan = { ...opening, check }
  const attempt = { ...ask, steps: [...ask.steps.slice(0, 2), { action: 'waitFor', path: check.path, changes: true }] }
  const inspect = (values: Record<string, unknown>) => openingEvidence(plan, attempt, {
    steps: [reply.steps[0], click, { ...change, path: check.path, ...values }]
  })
  expect(readMoments([{ ...moment, opening: plan }])[0].opening).toEqual(plan)
  expect(openingAdvice(plan)).toContain('"changes":true')
  expect(inspect({ before: null, value: 'guest' })).toContain('empty holder was assigned')
  for (const wrong of [{ value: 'guest' }, { before: 'first', value: 'guest' }, { before: 'guest', value: null },
    { before: null, value: '' }, { before: null, value: false }]) expect(inspect(wrong)).toContain('remains unverified')
})

it('forgets the observation across edits, plan changes and turns', () => {
  const review = gameReview()
  review.begin()
  review.plan(readMoments([moment]))
  const verify = () => {
    review.saw('playtest', ask, JSON.stringify(reply))
    return review.interaction()
  }
  expect(verify()).toContain('changed to the planned value')
  review.saw('edit_file', { path: 'src/scripts/Game.ts' }, '{}')
  expect(verify()).toBe('')
  review.saw('build', {}, '{"ok":true}')
  expect(verify()).toContain('changed to the planned value')
  review.plan([])
  expect(verify()).toBe('')
  review.plan(readMoments([moment]))
  review.begin()
  expect(verify()).toBe('')
})

it('briefs the first work surface when the outcome has no model target, leaving scenery alone', () => {
  const models = [{ into: 'Console', at: [10, 0, 5], placePrefab: { slug: 'builtin:work-station', name: opening.entity } },
    { into: 'Backdrop', at: [15, 0, 8] }]
  const moments = assignMoments({ models, moments: [{ ...moment, target: undefined, kind: 'work' }] })
  const rows = placementTargets(models)
  const notes = layoutNotes(rows, new Map(rows.map(m => [m.into, m.into])), { moments })
  expect(notes.get('Console')).toContain('contact point')
  expect(notes.get('Console')).toContain('stationary')
  expect(notes.get('Console')).toContain('[-2,0,0]')
  expect(notes.get('Backdrop')).not.toContain('contact point')
})
