import { expect, it } from 'vitest'
import { BACKGROUND_SKIPPED, BACKGROUND_TIMEOUT, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_SKIPPED } from '../../../contract/src/editor-tools.ts'
import { experiment, exposure, measurementRow, observations } from './measurements.ts'
import { measurementReport, recordedRows } from './measurement-report.ts'
import type { TurnRecord } from './session-log.ts'

const call = (id: string, name: string, args: unknown) => ({ type: 'toolCall', id, name, arguments: args })
const result = (toolCallId: string, text: string, isError = false) =>
  ({ role: 'toolResult', toolCallId, isError, content: [{ type: 'text', text }] })
const turn: TurnRecord = {
  prompt: 'private', projectId: 'private', turnId: 'private', conversation: 'private',
  startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T00:00:01Z', ms: 1000,
  outcome: 'completed', steps: [], toolCalls: 0, failedToolCalls: 0, builds: 0, failedBuilds: 0
}

it('separates fixed exposure, literal misses, repeat reads and in-flight tools without copying content', () => {
  const fixed = exposure('private MeshCollider\nAvailable SDK skill documents:\nprivate',
    [{ name: 'private', parameters: { private: 'private' }, description: 'MeshCollider' }])
  expect(fixed.fixedComponents.MeshCollider).toBe(2)
  expect(fixed.catalogChars).toBe(7)
  const m = observations()
  const read = { path: 'private/SKILL.md', query: 'MeshCollider private' }
  m.observe({ role: 'assistant', content: [call('a', 'read_skill', read), call('b', 'read_skill', read),
    call('c', 'private', {}), call('d', 'view', { target: 'mobile' })] })
  m.observe(result('d', 'The mobile preview is still loading', true))
  m.observe(result('b', JSON.stringify({ total: 0, matches: [], nextOffset: 5, content: 'private MeshCollider' })))
  m.observe(result('a', 'private'))
  expect(m.finish()).toMatchObject({
    'calls.other': 1, 'read_skill.miss': 1, 'read_skill.more': 1, 'read_skill.repeat': 1, 'guide.other': 2,
    'query.MeshCollider': 2, 'returned.MeshCollider': 1, 'view.mobileUnavailable': 1, pending: 1
  })
  expect(JSON.stringify([fixed, m.finish(), measurementRow(turn)])).not.toContain('private')
})

it('accounts for individual failures, hoisted fields and cut-short scene batches', () => {
  const m = observations()
  m.observe({ role: 'assistant', content: [call('s', 'scene_request', { request: { type: 'batch', requests: [
    { type: 'createEntity', components: { MeshCollider: {}, private: {} } },
    { type: 'setComponent', component: 'MeshCollider' }, { type: 'placePrefab', slug: 'builtin:private' },
    { type: 'removeComponent', component: 'MeshCollider' }, { type: 'private' }
  ] } })] })
  m.observe(result('s', JSON.stringify({
    results: [{ ok: true, result: { id: 'private' } }, { ok: false, error: 'private' }, { ok: true }],
    same: { createEntity: { failed: ['MeshCollider: private'] } }, cutShort: 'private'
  })))
  expect(m.finish()).toMatchObject({
    'scene.leaves': 5, 'scene.unreported': 2, 'sceneFailure.createEntity': 1, 'sceneFailure.setComponent': 1,
    'component.MeshCollider.createEntity': 1, 'component.MeshCollider.removeComponent': 1, 'componentFailure.MeshCollider': 1,
    'sceneSuccess.placePrefab': 1, 'prefab.builtin': 1
  })
  expect(JSON.stringify(m.finish())).not.toContain('private')
})

it('counts each prefab result in editor order, including nested children, failed copies and missing results', () => {
  const m = observations(10)
  const base = { type: 'placePrefab', slug: 'builtin:private' }
  const grid = { ...base, grid: { columns: 3, rows: 1, dx: 2 }, children: [{ slug: 'private' }] }
  const copies = { ...base, copies: [{ name: 'A' }, { name: 'B' }] }
  m.observe({ role: 'assistant', content: [
    call('g', 'scene_request', { request: { type: 'batch', requests: [grid, copies, { type: 'inspect' }] } }),
    call('a', 'scene_request', { request: base })
  ] })
  m.observe(result('a', '{"ok":true}'), 110)
  m.observe(result('g', JSON.stringify({ results: [...Array(6).fill({ ok: true }), { ok: false }, { ok: true }] })), 220)
  const counts = m.finish()
  expect(counts).toMatchObject({ 'scene.placePrefab': 9, 'sceneSuccess.placePrefab': 8, 'sceneFailure.placePrefab': 1,
    'scene.unreported': 1, 'prefab.orders': 3, 'prefab.gridOrders': 1, 'prefab.copyOrders': 1,
    'prefab.builtin': 6, 'prefab.other': 3, 'prefab.firstConfirmedMs': 100, 'prefab.repeatedCalls': 1 })
  expect(JSON.stringify(counts)).not.toContain('private')
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts }])
  expect(report.groups[0].ratios).toMatchObject({ prefabGridConfirmed: { n: 0, of: 1 },
    prefabGridUse: { n: 1, of: 2 }, firstPrefabConfirmedMs: { p50: 100 } })
})

it('keeps grids within Scene Kit and bounds rejected orders without manufacturing confirmations', () => {
  expect(experiment({ DCL_SCENE_KIT: '1' })).toMatchObject({ prefabGrid: true, collectionField: true })
  expect(experiment({ DCL_SCENE_KIT: '1', DCL_PREFAB_GRID: '0', DCL_COLLECTION_FIELD: '0' }))
    .toMatchObject({ prefabGrid: false, collectionField: false })
  expect(experiment({ DCL_PREFAB_GRID: '1' }).prefabGrid).toBe(false)
  const m = observations(0)
  const request = { type: 'placePrefab', slug: 'seat', grid: { rows: 1e10, columns: 2 } }
  m.observe({ role: 'assistant', content: [call('g', 'scene_request', { request })] })
  m.observe(result('g', 'Too large', true), 90)
  expect(m.finish()).toMatchObject({ 'prefab.gridCalls': 1, 'scene.truncated': 1 })
  expect(m.finish()['prefab.gridConfirmed']).toBeUndefined()
  expect(m.finish()['prefab.firstConfirmedMs']).toBeUndefined()
})

it('distinguishes declined plans, timeouts, stand-ins, mobile failures and successful checks', () => {
  const m = observations()
  m.observe({ role: 'assistant', content: [
    call('p', 'plan_game', { singleView: true, footprint: { width: 3, depth: 2 }, models: [{}] }),
    call('b', 'build', {}), call('v', 'view', {}), call('m', 'mobile_check', {}), call('c', 'build', {})
  ] })
  m.observe(result('p', 'Validation failed', true))
  m.observe(result('b', 'Build did not answer within 30 s', true))
  m.observe(result('v', 'Still building, shown as stand-ins: private'))
  m.observe(result('m', '{"passed":false}'))
  m.observe(result('c', '{"ok":true}'))
  expect(m.finish()).toMatchObject({
    'plan.squareMeters': 6, 'plan.schemaRejected': 1, 'orders.planModels': 1, 'timeout.build': 1,
    'build.clean': 1, 'view.standIns': 1, 'mobile.failed': 1, pending: 0
  })
  expect(m.finish()['plan.accepted']).toBeUndefined()
})

it('keeps absent, replayed and measured turns separate, with denominators and no silent double count', () => {
  const entries = [
    { role: 'system', sections: { preamble: 'private' }, toolsAdded: [] },
    { role: 'assistant', content: [call('a', 'view', {})] }, result('a', 'Still building, shown as stand-ins: private')
  ].map(message => ({ timestamp: turn.startedAt, message }))
  const [replayed] = recordedRows([turn], entries)
  const [missing] = recordedRows([turn], [])
  const live = (label: string) => ({ ...replayed, source: 'live', cohort: experiment({ ASSISTANT_EXPERIMENT: label }),
    counts: { 'models.queued': 2, 'models.succeeded': 1 }, cost: 0 })
  const report = measurementReport([replayed, missing, live('art/control'), live('art/test'), live('art/control')])
  expect(report.groups).toHaveLength(4)
  expect(report.groups[0].ratios?.standInViews).toEqual({ n: 1, of: 1, percent: 100 })
  expect(report.groups[0].ratios?.cleanBuilds.percent).toBeNull()
  expect(report.groups[0].ratios?.modelsSucceeded).toBeUndefined()
  expect(report.groups[1].ratios).toBeUndefined()
  expect(report.groups[2].ratios?.modelsSucceeded).toEqual({ n: 2, of: 4, percent: 50 })
  expect(report.groups[2].cost).toMatchObject({ n: 2, p50: 0 })
  expect(report.groups[0].cost).toMatchObject({ n: 0, p50: null })
  expect(JSON.stringify(report)).not.toContain('private')
  expect(() => experiment({ ASSISTANT_EXPERIMENT: 'raw input' })).toThrow('experiment/variant')
})

it('keeps module waits separate from other waits, unmeasured turns and unfinished batches', () => {
  const m = observations(100)
  m.modulesStarted(2, 200)(2, 400, { gapMs: 210, slotMs: 20, writerMs: 350 })
  m.modulesStarted(1, 700)(1, 100)
  const incomplete = observations(100)
  incomplete.modulesStarted(2, 100)
  const base = { ...measurementRow(turn), source: 'live' }
  const modules = measurementReport([
    { ...base, counts: m.finish(), waits: { 'scene_request:modules': 100, 'build:modules': 20, 'view:art': 40 }, moduleWaitWallMs: 100, firstCleanBuildMs: 830 },
    { ...base, counts: incomplete.finish(), waits: { 'build:modules': 200 }, outcome: 'cancelled' },
    { ...base, waits: {}, moduleWaitWallMs: 0 }, base
  ]).groups[0].modules
  expect(modules.all).toMatchObject({ waiting: { n: 2, of: 3 }, waitMs: { total: 320 }, waitWallMs: { n: 2, total: 100 }, firstStartMs: { n: 2, p50: 0 },
    lastGapMs: { n: 1, p50: 210 }, lastSlotMs: { p50: 20 }, lastWriterMs: { p50: 350 } })
  expect(modules.completed).toMatchObject({ waiting: { n: 1, of: 2 }, waitMs: { total: 120 },
    affectedFirstCleanBuildMs: { n: 1, total: 830 }, firstStartMs: { p50: 100 } })
})

it('separates a hidden timeout and an interrupted capture from the retries that never ran', () => {
  const m = observations()
  const phone = { target: 'mobile' }
  m.observe({ role: 'assistant', content: [
    call('a', 'build', {}), call('b', 'build', {}), call('c', 'view', phone), call('d', 'view', phone), call('e', 'view', phone)
  ] })
  m.observe(result('a', 'The build did not answer within 240 s; ' + BACKGROUND_TIMEOUT, true))
  m.observe(result('b', BACKGROUND_SKIPPED, true))
  m.observe(result('c', MOBILE_VIEW_INTERRUPTED, true))
  m.observe(result('d', MOBILE_VIEW_SKIPPED, true))
  m.observe({ ...result('e', ''), content: [{ type: 'image', data: 'private' }] })
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts: m.finish() }])
  expect(report.groups[0].ratios).toMatchObject({
    buildTimeouts: { n: 1, of: 2 }, backgroundBuildTimeouts: { n: 1, of: 2 }, backgroundBuildSkipped: { n: 1, of: 2 },
    mobileInterruptions: { n: 1, of: 3 }, mobileSkipped: { n: 1, of: 3 }, mobilePictures: { n: 1, of: 3 }
  })
})

it('distinguishes adjacent stops from paired requests and requires evidence of a successful stop', () => {
  const m = observations()
  const check = call('layout', 'mobile_check', {})
  const stop = call('stop', 'playtest', { action: 'stop' })
  const ask = (...content: unknown[]) => m.observe({ role: 'assistant', content })
  ask(check)
  ask(stop)
  m.observe(result('stop', '{"playing":false}'))
  ask(check, call('look', 'view', {}), stop)
  for (const answer of [result('stop', 'timeout', true), result('stop', '{"playing":true}'), result('stop', '{"playing":false}')]) {
    ask(check, stop)
    m.observe(answer)
  }
  ask(check, stop)
  const ratios = measurementReport([{ ...measurementRow(turn), source: 'live', counts: m.finish() }]).groups[0].ratios
  expect(ratios).toMatchObject({
    mobileStopNext: { n: 5, of: 6 }, mobileStopPaired: { n: 4, of: 5 }, mobileStopConfirmed: { n: 1, of: 4 }
  })
})

it('times the first layout verdict, including issues, and sums complete startup intervals only', () => {
  const m = observations(1000)
  for (const id of ['a', 'b', 'c', 'd']) m.observe({ role: 'assistant', content: [call(id, 'mobile_check', {})] })
  m.add('mobile.layoutOnlyRequested', 2)
  m.observe(result('a', 'timeout', true), 1100)
  m.observe({ role: 'toolResult', toolCallId: 'b', content: [
    { type: 'text', text: 'HUD issue' }, { type: 'image' },
    { type: 'text', text: '{"passed":false,"timingMs":{"start":450,"ready":50,"layoutOnly":true}}' }
  ] }, 1700)
  m.observe(result('c', '{"passed":true,"timingMs":{"start":0,"ready":120}}'), 2200)
  m.observe(result('d', '{"passed":true,"timingMs":{"start":-10}}'), 2800)
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts: m.finish() }])
  expect(report.groups[0].ratios).toMatchObject({
    mobileTimed: { n: 2, of: 4 }, mobilePassed: { n: 2, of: 4 },
    mobileLayoutOnlyRequested: { n: 2, of: 4 }, mobileLayoutOnly: { n: 1, of: 2 },
    firstMobileVerdictMs: { n: 1, p50: 700 }, mobileHudReadyMs: { n: 1, total: 620 }
  })
})

it('separates interrupted turns and excludes missing timing from phase shares', () => {
  const row = measurementRow(turn)
  const phase = { ms: 300, calls: 1, output: 5, cacheRead: 0 }
  const report = measurementReport([row, { ...row, phases: { build: phase } },
    { ...row, outcome: 'cancelled', ms: 500, phases: { recovery: phase } }])
  expect(report.groups[0].phaseMs).toMatchObject({
    all: { turns: 2, turnMs: 1500, phases: { build: { n: 1, percent: 20 }, recovery: { percent: 20 } } },
    completed: { turns: 1, turnMs: 1000, phases: { build: { percent: 30 }, recovery: { n: 0, p50: null } } }
  })
})

it('compares phone checks by preceding operation and keeps serial controls separate', () => {
  const m = observations()
  const mobile = call('phone', 'view', { target: 'mobile', openIfClosed: true })
  m.observe({ role: 'assistant', content: [call('editor', 'view', { target: 'editor' }), mobile] }, 100)
  m.observe(result('phone', 'closed', true), 350)
  m.observe({ role: 'assistant', content: [call('play', 'playtest', { action: 'start' }), mobile] }, 400)
  m.observe({ role: 'toolResult', toolCallId: 'phone', content: [{ type: 'image' }] }, 950)
  const row = { ...measurementRow(turn), source: 'live', cohort: experiment({}), counts: m.finish() }
  const report = measurementReport([row, { ...row, cohort: experiment({ DCL_PHONE_OVERLAP: '0' }) }])
  expect(report.groups).toHaveLength(2)
  expect(report.groups[0].ratios?.mobileByLead).toMatchObject({
    editor: { pictures: { n: 0, of: 1 }, groupMs: { p50: 250 }, turnMs: { n: 1, p50: 1000 } },
    playtest: { pictures: { n: 1, of: 1 }, groupMs: { p50: 550 }, turnMs: { n: 1, p50: 1000 } }
  })
})

it('keeps the overlap flag, camera evidence and remaining build wait separate', () => {
  const base = { ...measurementRow(turn), source: 'live', cohort: experiment({}), counts: {} }
  const active = { ...base, cohort: experiment({ DCL_EARLY_MODEL_VIEW: '1' }) }
  const report = measurementReport([base, { ...active, counts: { 'view.preliminary': 1 } },
    { ...active, firstEntityPictureMs: 650, waits: { 'build:art': 120 },
      counts: { 'view.preliminary': 1, 'view.preliminaryPicture': 1, 'build.afterEarlyView': 1 } }])
  expect(report.groups).toHaveLength(2)
  expect(report.groups[0].firstEntityPictureMs.n).toBe(0)
  expect(report.groups[1].firstEntityPictureMs).toMatchObject({ n: 1, p50: 650 })
  expect(report.groups[1].ratios?.preliminaryPictures).toEqual({ n: 1, of: 2, percent: 50 })
  expect(report.groups[1].ratios?.buildAfterEarlyViewMs).toMatchObject({ n: 1, total: 120 })
})

it('counts invalid batch placement once per order, independently of retries and single models', () => {
  const m = observations()
  const model = { into: 'private', nearSpawn: true }
  const batch = (id: string, models: unknown[]) => call(id, 'build_models', { models })
  m.observe({ role: 'assistant', content: [
    batch('a', [model, model]), batch('b', [model, {}]), batch('c', [{}, {}]),
    batch('d', [model]), batch('e', [{ nearSpawn: false }]), call('f', 'plan_game', { models: [model, model] })
  ] })
  m.observe(result('b', 'Other error', true))
  m.observe(result('a', 'Use nearSpawn alone for one new model.', true))
  m.observe(result('c', 'Started 2 model builds.'))
  m.observe(result('d', 'Use nearSpawn alone for one new model.', true))
  m.observe(result('e', 'Started 1 model build.'))
  m.observe(result('f', 'failure', true))
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts: m.finish(), firstModelQueuedMs: 750 }])
  expect(report.groups[0].firstModelQueuedMs).toMatchObject({ n: 1, p50: 750 })
  expect(report.groups[0].ratios).toMatchObject({
    batchNearSpawn: { n: 2, of: 3 }, batchRejected: { n: 2, of: 3 }, batchRejectedNearSpawn: { n: 1, of: 3 },
    batchTurnsRejectedNearSpawn: { n: 1, of: 1 }, singleNearSpawn: { n: 1, of: 2 }
  })
  expect(JSON.stringify(report)).not.toContain('private')
})

it('records field exposure and actual placements without recording names or model data', () => {
  expect(experiment({ DCL_COLLECTION_FIELD: '1' }).collectionField).toBe(false)
  expect(experiment({ DCL_COLLECTION_FIELD: '1', DCL_SCENE_KIT: '1' }).collectionField).toBe(true)
  const m = observations()
  const field = { type: 'placePrefab', slug: 'builtin:collection-field', name: 'private' }
  const other = { ...field, slug: 'private' }
  m.fieldPlacements({ request: field }, '{"rootId":"private"}', false)
  m.fieldPlacements({ request: { type: 'batch', requests: [other, field, field, field] } },
    '{"results":[{"ok":true},{"ok":false},{"ok":true,"result":{"rootId":"private"}}]}', false)
  m.fieldPlacements({ request: field }, 'private', true)
  expect(m.finish()).toEqual({ 'field.attempts': 5, 'field.failed': 2, 'field.placed': 2, 'field.unconfirmed': 1, pending: 0 })
})

it('separates a missed change after walking from a check skipped when the walk failed', () => {
  const m = observations()
  const steps = [{ action: 'walk' }, { action: 'waitFor', changes: true, path: 'private' }]
  m.walkChecks({ steps }, JSON.stringify({ steps: [{}, { action: 'waitFor', ok: true, ms: 0 }] }))
  m.walkChecks({ steps }, JSON.stringify({ steps: [{}, { action: 'waitFor', ok: false, ms: 5000 }] }))
  m.walkChecks({ steps }, JSON.stringify({ steps: [{ ok: false }] }))
  m.walkChecks({ steps: [steps[0], { action: 'waitFor', exists: true }] }, 'private')
  expect(m.finish()).toEqual({ 'walkCheck.requested': 3, 'walkCheck.passed': 1, 'walkCheck.failed': 1,
    'walkCheck.timed': 2, 'walkCheck.ms': 5000, 'walkCheck.unconfirmed': 1, pending: 0 })
})

it('distinguishes delivery from intent for button presses and their following checks', () => {
  const m = observations()
  for (const click of [{ button: 'private' }, { x: 0.5, y: 0.3 }]) {
    m.clickChecks({ action: 'steps', steps: [{ action: 'click', ...click }, { action: 'waitFor' }] },
      JSON.stringify({ steps: [{ action: 'click', ok: true }, { action: 'waitFor', ok: !!click.button, ms: 13 }] }), false)
  }
  m.clickChecks({ action: 'click', button: 'private' }, 'private', true)
  expect(m.finish()).toMatchObject({ 'button.requested': 2, 'button.failed': 1, 'button.dispatched': 1,
    'button.checkPassed': 1, 'xy.dispatched': 1, 'xy.checkFailed': 1, 'xy.waitMs': 13 })
  expect(JSON.stringify(m.finish())).not.toContain('private')
})

it('distinguishes a missing guide, an empty query and partially refused settings from success', () => {
  const m = observations()
  const reads = ['{"content":null}', '{"matches":[]}', '{"lines":"found"}', 'invalid']
  m.observe({ role: 'assistant', content: [
    ...reads.map((_, i) => call(String(i), 'read_file', { path: 'custom/private/ai.md' })),
    call('scene', 'scene_request', { request: { type: 'batch', requests: [{ type: 'placePrefab' }, { type: 'setParams' }] } })
  ] })
  reads.forEach((page, i) => m.observe(result(String(i), page, i === 3)))
  m.observe(result('scene', JSON.stringify({ results: [
    { ok: true, result: { paramOptions: { private: ['private'] } } },
    { ok: true, result: { problems: ['private'] } }
  ] })))
  expect(m.finish()).toMatchObject({ 'prefabGuide.missing': 1, 'prefabGuide.empty': 1,
    'prefabGuide.error': 1, 'prefabGuide.found': 1, 'prefab.options': 1, 'scenePartial.setParams': 1 })
  expect(m.finish()['sceneSuccess.setParams']).toBeUndefined()
  expect(JSON.stringify(m.finish())).not.toContain('private')
})

it('separates project guides from SDK lookups and counts context returned on a miss', () => {
  const m = observations()
  m.observe({ role: 'assistant', content: [
    call('a', 'read_skill', { path: 'custom/private/ai.md' }),
    call('b', 'read_skill', { path: 'game-feel/SKILL.md', query: 'private' }),
    call('c', 'asset_request', { action: 'import_prefab', ref: 'private' }),
    call('d', 'search_files', { query: 'private' })
  ] })
  m.observe(result('a', 'unknown', true))
  m.observe(result('b', '{"total":0,"matches":[],"content":"private"}'))
  m.observe(result('c', '{"guide":"private/ai.md","paramOptions":{"private":["private"]}}'))
  m.observe(result('d', '{"total":0,"hits":[],"hint":"regex:true"}'))
  const counts = m.finish()
  expect(counts).toMatchObject({ 'read_skill.projectGuide': 1, 'read_skill.fallbackChars': 7, 'search_files.miss': 1, 'search_files.regexHint': 1,
    'prefabImport.attempts': 1, 'prefabImport.options': 1, 'prefabImport.guide': 1 })
  expect(counts['read_file.aiGuide']).toBeUndefined()
  expect(JSON.stringify(counts)).not.toContain('private')
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts }])
  expect(report.groups[0].ratios).toMatchObject({ importOptions: { n: 1, of: 1 }, importGuide: { n: 1, of: 1 } })
})

it('compares the full response to an indexed miss and the number of eligible artist briefs', () => {
  const m = observations()
  const reply = '{"matches":[],"total":0,"sections":[{"offset":3,"title":"private"}]}'
  m.observe({ role: 'assistant', content: [call('a', 'read_skill', { path: 'game-feel/SKILL.md', query: 'private' })] })
  m.observe(result('a', reply))
  m.add('field.briefEligible', 2)
  m.add('field.briefSent', 2)
  const counts = m.finish()
  expect(counts).toMatchObject({ 'read_skill.missIndex': 1, 'read_skill.miss': 1, 'read_skill.missReplyChars': reply.length })
  expect(counts['read_skill.fallbackChars']).toBeUndefined()
  expect(JSON.stringify(counts)).not.toContain('private')
  const report = measurementReport([{ ...measurementRow(turn), source: 'live', counts }])
  expect(report.groups[0].ratios).toMatchObject({
    fieldBriefCoverage: { n: 2, of: 2 }, skillMissReplyChars: { n: 1, total: reply.length }
  })
})

it('can isolate the layout and skill experiments from each other', () => {
  const both = { DCL_FIELD_LAYOUT: '1', DCL_SKILL_MISS_INDEX: '1' }
  expect(experiment(both)).toMatchObject({ fieldLayout: false, skillMissIndex: false })
  const env = { ...both, DCL_SCENE_KIT: '1' }
  expect(experiment(env)).toMatchObject({ fieldLayout: true, skillMissIndex: true })
  expect(experiment({ ...env, DCL_COLLECTION_FIELD: '0' })).toMatchObject({ fieldLayout: false, skillMissIndex: true })
  expect(experiment({ ...env, DCL_SKILL_MISS_INDEX: '0' })).toMatchObject({ fieldLayout: true, skillMissIndex: false })
})

it('distinguishes an unexecuted live pickup walk from a reached target and a confirmed score check', () => {
  const m = observations()
  const steps = [{ action: 'walk', nearest: 'collectibles' }, { action: 'waitFor', path: 'leaderboard', changes: true }]
  m.walkChecks({ steps }, '{"steps":[]}')
  m.walkChecks({ steps }, '{"steps":[{"action":"walk","ok":false}]}')
  m.walkChecks({ steps }, '{"steps":[{"action":"walk","ok":true,"ms":100},{"action":"waitFor","ok":true}]}')
  expect(m.finish()).toMatchObject({ 'pickupWalk.requested': 3, 'pickupWalk.unconfirmed': 1, 'pickupWalk.failed': 1,
    'pickupWalk.arrived': 1, 'pickupWalk.ms': 100, 'walkCheck.passed': 1 })
})

it('counts preview decisions once per turn, excluding older runs without the policy', () => {
  const base = { ...measurementRow(turn), source: 'live' }
  const report = measurementReport([
    { ...base, counts: { 'view.previewRequested': 1, 'view.mobilePicture': 2 } },
    { ...base, counts: { 'view.previewRequested': 1 } },
    { ...base, counts: { 'view.previewOff': 1, 'view.previewBlocked': 2 } },
    { ...base, counts: { 'view.previewOff': 1 } },
    { ...base, counts: { 'view.mobilePicture': 1 } }
  ])
  expect(report.groups[0].ratios).toMatchObject({
    previewRequested: { n: 2, of: 4 }, previewBlockedTurns: { n: 1, of: 2 }, previewDeliveredTurns: { n: 1, of: 2 }
  })
})

it('measures restart adoption, UI warnings, layout and edit transitions without recording source or identifiers', () => {
  const m = observations()
  const record = (name: string, args: unknown, value: unknown) => {
    m.observe({ role: 'assistant', content: [call(name, name, args)] })
    m.observe(result(name, JSON.stringify(value)))
  }
  record('write_file', { content: "import { LocalRestart } from './runtime/localRestart' // private" }, {})
  record('build', {}, { ok: true, run: { check: { warnings: [{ code: 'ui-missing-element-ids', title: 'private' }, { code: 'private' }] } } })
  record('mobile_check', {}, { passed: false, issues: [{ rule: 'U1' }] })
  record('scene_request', { request: { type: 'setComponent' } }, { stoppedPlay: { ok: true, ms: 804 } })
  record('scene_request', { request: { type: 'setComponent' } }, { stoppedPlay: { ok: false, ms: 112 } })
  expect(m.finish()).toMatchObject({
    'restart.importAttempt': 1, 'restart.written': 1, 'ui.checkedBuilds': 1, 'ui.missingIdFiles': 1, 'mobile.unmeasured': 1,
    'edit.stopAttempt': 2, 'edit.stopConfirmed': 1, 'edit.stopFailed': 1, 'edit.stopMs': 916
  })
  expect(JSON.stringify(m.finish())).not.toContain('private')
})

it('counts uppercase HUD confirmations, timeouts and skipped waits without the label', () => {
  const m = observations()
  m.walkChecks({ steps: Array(3).fill({ action: 'waitFor', hud: 'private' }) }, JSON.stringify({ steps: [
    { action: 'waitFor', ok: true, uppercaseLabel: true, ms: 7 }, { action: 'waitFor', ok: false, ms: 4000 }
  ] }))
  expect(m.finish()).toMatchObject({
    'hudWait.requested': 3, 'hudWait.passed': 1, 'hudWait.uppercase': 1, 'hudWait.failed': 1, 'hudWait.ms': 4007, 'hudWait.unconfirmed': 1
  })
  expect(JSON.stringify(m.finish())).not.toContain('private')
})

it('counts kitchen exposure and leaves missed deliveries out of elapsed-time percentiles', () => {
  const m = observations()
  m.observe({ role: 'assistant', content: [
    call('a', 'read_skill', { path: 'game-feel/cooking-review.md' }),
    call('b', 'asset_request', { action: 'import_prefab', ref: 'builtin:camera-rig' })
  ] })
  expect(m.finish()).toMatchObject({ 'guide.cooking': 1, 'prefab.cameraRigRequested': 1 })
  const base = { ...measurementRow(turn), source: 'live' }
  const report = measurementReport([
    { ...base, counts: { 'kitchen.required': 1, 'kitchen.verified': 0 } },
    { ...base, counts: { 'kitchen.required': 1, 'kitchen.verified': 1, 'kitchen.firstServedMs': 850, 'kitchen.revised': 1 } },
    { ...base, counts: { 'calls.build': 1 } }
  ])
  expect(report.groups[0].ratios).toMatchObject({
    kitchenDelivery: { n: 1, of: 2, percent: 50 },
    kitchenRevised: { n: 1, of: 2 },
    kitchenFirstServedMs: { n: 1, p50: 850, total: 850 }
  })
})
