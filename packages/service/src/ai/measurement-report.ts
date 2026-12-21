import { object } from '../../../contract/src/assistant.ts'
import { exposure, measurementRow, observations, type MeasurementRow } from './measurements.ts'
import type { TurnRecord } from './session-log.ts'

// A transcript can be capped while turn records keep growing. Never backfill a silent turn with zeros.
export function recordedRows(turns: TurnRecord[], entries: unknown[]): MeasurementRow[] {
  const messages = entries.filter(object).filter(e => object(e.message))
  let fixed: MeasurementRow['exposure']
  return turns.map((turn, index) => {
    const row = measurementRow(turn)
    if (row.counts) return row
    const from = Date.parse(turn.startedAt)
    const metrics = observations(from)
    let seen = false
    const to = Date.parse(turn.endedAt)
    const next = Date.parse(turns[index + 1]?.startedAt)
    for (const entry of messages) {
      const at = Date.parse(String(entry.timestamp))
      if (!(at >= from && at <= to) || at >= next || !object(entry.message)) continue
      const message = entry.message
      if (message.role === 'system' && object(message.sections) && typeof message.sections.preamble === 'string' &&
        Array.isArray(message.toolsAdded)) fixed = exposure(message.sections.preamble, message.toolsAdded)
      if (message.role === 'assistant') seen = true
      metrics.observe(message, at)
    }
    if (seen) {
      row.source = 'replay'
      row.counts = metrics.finish()
      row.exposure = fixed
    }
    return row
  })
}

function distribution(data: (number | undefined)[]) {
  const values = data.filter((n): n is number => n !== undefined && Number.isFinite(n)).sort((a, b) => a - b)
  const percentile = (p: number) => values[Math.ceil(p * values.length) - 1] ?? null
  return { n: values.length, p50: percentile(.5), p95: percentile(.95), total: values.reduce((a, b) => a + b, 0) }
}

const rate = (n: number, of: number) => ({ n, of, percent: of ? Math.round(n * 1000 / of) / 10 : null })

function phaseTimes(rows: MeasurementRow[]) {
  const measured = rows.filter(row => row.phases !== undefined)
  const turnMs = measured.reduce((sum, row) => sum + row.ms, 0)
  const names = ['build', 'recovery', 'checks', 'loopCheck', 'repair', 'reply', 'unfinished'] as const
  return {
    turns: measured.length, turnMs,
    phases: Object.fromEntries(names.map(name => {
      const ms = distribution(measured.map(row => row.phases?.[name]?.ms))
      return [name, { ...ms, percent: rate(ms.total, turnMs).percent }]
    }))
  }
}

function moduleTimes(rows: MeasurementRow[]) {
  const timed = rows.filter(row => row.waits !== undefined)
  const waiting = timed.flatMap(row => {
    const ms = Object.entries(row.waits ?? {}).reduce((n, [key, value]) => key.endsWith(':modules') ? n + value : n, 0)
    return ms > 0 ? [{ row, ms }] : []
  })
  return {
    waiting: rate(waiting.length, timed.length),
    waitMs: distribution(waiting.map(item => item.ms)),
    waitWallMs: distribution(rows.map(row => row.moduleWaitWallMs)),
    affectedTurnMs: distribution(waiting.map(item => item.row.ms)),
    affectedFirstCleanBuildMs: distribution(waiting.map(item => item.row.firstCleanBuildMs)),
    firstStartMs: distribution(rows.map(row => row.counts?.['files.firstStartMs'])),
    lastGapMs: distribution(rows.map(row => row.counts?.['files.lastGapMs'])),
    lastSlotMs: distribution(rows.map(row => row.counts?.['files.lastSlotMs'])),
    lastWriterMs: distribution(rows.map(row => row.counts?.['files.lastWriterMs']))
  }
}

function summarize(rows: MeasurementRow[]) {
  const first = rows[0]
  const totals: Record<string, number> = Object.create(null)
  const turnsWith: Record<string, number> = Object.create(null)
  for (const { counts } of rows) {
    for (const [key, n] of Object.entries(counts ?? {})) {
      totals[key] = (totals[key] ?? 0) + n
      if (n > 0) turnsWith[key] = (turnsWith[key] ?? 0) + 1
    }
  }
  const sum = (prefix: string) => Object.keys(totals).reduce((n, key) => key.startsWith(prefix) ? n + totals[key] : n, 0)
  const value = (key: string) => totals[key] ?? 0
  const frequency = (key: string, denominator: string) => rate(value(key), value(denominator))
  const count = (predicate: (row: MeasurementRow) => boolean) => rows.filter(predicate).length
  const countTurns = (key: string) => rate(turnsWith[key] ?? 0, rows.length)
  const tokens = (key: 'input' | 'output' | 'cacheRead' | 'cacheWrite') => distribution(rows.map(row => row.tokens?.[key]))
  const measured = first.source !== 'missing'
  const phonePath = (path: 'playtest' | 'editor') => ({
    pictures: frequency('view.mobileGroupPictures.' + path, 'view.mobileGroup.' + path),
    groupMs: distribution(rows.map(row => row.counts?.['view.mobileGroupMs.' + path])),
    turnMs: distribution(rows.map(row => row.counts?.['view.mobileGroup.' + path] ? row.ms : undefined))
  })
  return {
    schema: first.schema, source: first.source, cohort: first.cohort, model: first.model, responseModel: first.responseModel,
    exposure: first.exposure, turns: rows.length,
    outcomes: Object.fromEntries(['completed', 'failed', 'timed_out', 'cancelled', 'disconnected'].map(o => [o, count(row => row.outcome === o)])),
    limited: count(row => row.limit !== undefined),
    ms: distribution(rows.map(row => row.ms)), firstTextMs: distribution(rows.map(row => row.firstTextMs)),
    phaseMs: { all: phaseTimes(rows), completed: phaseTimes(rows.filter(row => row.outcome === 'completed')) },
    modules: { all: moduleTimes(rows), completed: moduleTimes(rows.filter(row => row.outcome === 'completed')) },
    firstCleanBuildMs: distribution(rows.map(row => row.firstCleanBuildMs)),
    firstEntityPictureMs: distribution(rows.map(row => row.firstEntityPictureMs)),
    firstModelQueuedMs: distribution(rows.map(row => row.firstModelQueuedMs)),
    cost: distribution(rows.map(row => row.cost)), incompleteUsage: count(row => !!row.unreported || row.cost === undefined),
    tokens: { input: tokens('input'), output: tokens('output'), cacheRead: tokens('cacheRead'), cacheWrite: tokens('cacheWrite') },
    browserFailures: rate(rows.reduce((n, row) => n + row.failedToolCalls, 0), rows.reduce((n, row) => n + row.toolCalls, 0)),
    waitsMs: distribution(rows.map(row => row.waits && Object.values(row.waits).reduce((a, b) => a + b, 0))),
    ratios: measured ? {
      toolErrors: rate(sum('errors.'), sum('results.')),
      repeatedPrefabs: frequency('prefab.repeatedCalls', 'prefab.calls'),
      guideFound: rate(value('prefabGuide.found'), ['found', 'empty', 'missing', 'error', 'unknown']
        .reduce((total, key) => total + value('prefabGuide.' + key), 0)),
      importOptions: frequency('prefabImport.options', 'prefabImport.attempts'),
      importGuide: frequency('prefabImport.guide', 'prefabImport.attempts'),
      skillMissReplyChars: distribution(rows.map(row => row.counts?.['read_skill.missReplyChars'])),
      fieldBriefCoverage: frequency('field.briefSent', 'field.briefEligible'),
      skillFallbackChars: distribution(rows.map(row => row.counts?.['read_skill.fallbackChars'])),
      paramsWithProblems: frequency('scenePartial.setParams', 'scene.setParams'),
      placementWithProblems: frequency('scenePartial.placePrefab', 'scene.placePrefab'),
      restartWritten: frequency('restart.written', 'restart.importAttempt'),
      buildsWithMissingIds: frequency('ui.buildsMissingIds', 'ui.checkedBuilds'),
      editStopConfirmed: frequency('edit.stopConfirmed', 'edit.stopAttempt'),
      editStopTotalMsPerTurn: distribution(rows.map(row => row.counts?.['edit.stopMs'])),
      hudWaitPassed: frequency('hudWait.passed', 'hudWait.requested'),
      hudWaitUppercase: frequency('hudWait.uppercase', 'hudWait.requested'),
      hudWaitTotalMsPerTurn: distribution(rows.map(row => row.counts?.['hudWait.ms'])),
      buttonCheckPassed: frequency('button.checkPassed', 'button.checks'),
      coordinateCheckPassed: frequency('xy.checkPassed', 'xy.checks'),
      walkCheckPassed: frequency('walkCheck.passed', 'walkCheck.requested'),
      walkCheckFailed: frequency('walkCheck.failed', 'walkCheck.requested'),
      walkCheckUnconfirmed: frequency('walkCheck.unconfirmed', 'walkCheck.requested'),
      walkCheckTotalMsPerTurn: distribution(rows.map(row => row.counts?.['walkCheck.ms'])),
      fieldUse: countTurns('field.attempts'),
      fieldPlaced: frequency('field.placed', 'field.attempts'),
      fieldFailed: frequency('field.failed', 'field.attempts'),
      fieldUnconfirmed: frequency('field.unconfirmed', 'field.attempts'),
      prefabGridUse: frequency('prefab.gridCalls', 'prefab.calls'),
      prefabGridConfirmed: frequency('prefab.gridConfirmed', 'prefab.gridCalls'),
      prefabConfirmed: frequency('sceneSuccess.placePrefab', 'scene.placePrefab'),
      firstPrefabConfirmedMs: distribution(rows.map(row => row.counts?.['prefab.firstConfirmedMs'])),
      prefabOrderChars: distribution(rows.map(row => row.counts?.['prefab.orderChars'])),
      batchNearSpawn: frequency('orders.batchNearSpawn', 'orders.batch'),
      batchRejected: frequency('orders.batchRejected', 'orders.batch'),
      batchRejectedNearSpawn: frequency('orders.batchRejectedNearSpawn', 'orders.batch'),
      singleNearSpawn: frequency('orders.singleNearSpawn', 'orders.single'),
      batchTurnsRejectedNearSpawn: rate(turnsWith['orders.batchRejectedNearSpawn'] ?? 0, turnsWith['orders.batch'] ?? 0),
      standInViews: frequency('view.standIns', 'calls.view'),
      readShareChars: rate(value('chars.read_file') + value('chars.read_skill'), sum('chars.')),
      skillMisses: frequency('read_skill.miss', 'read_skill.queries'),
      skillRepeats: frequency('read_skill.repeat', 'calls.read_skill'),
      planErrors: frequency('errors.plan_game', 'calls.plan_game'),
      mobileUnavailable: frequency('view.mobileUnavailable', 'view.mobile'),
      mobilePictures: frequency('view.mobilePicture', 'view.mobile'),
      mobileOverlapEligible: frequency('view.mobileOverlapEligible', 'view.mobile'),
      mobileGroupPictures: frequency('view.mobileGroupPictures', 'view.mobileOverlapEligible'),
      mobileGroupMs: distribution(rows.map(row => row.counts?.['view.mobileGroupMs'])),
      mobileByLead: { playtest: phonePath('playtest'), editor: phonePath('editor') },
      backgroundBuildTimeouts: frequency('backgroundTimeout.build', 'calls.build'),
      backgroundPlayTimeouts: frequency('backgroundTimeout.playtest', 'calls.playtest'),
      mobilePassed: frequency('mobile.passed', 'calls.mobile_check'),
      mobileTimed: frequency('mobile.timed', 'calls.mobile_check'),
      mobileStopNext: frequency('mobile.stopNext', 'calls.mobile_check'),
      mobileStopPaired: frequency('mobile.stopPaired', 'mobile.stopNext'),
      mobileStopConfirmed: frequency('mobile.stopConfirmed', 'mobile.stopPaired'),
      mobileHudReadyMs: distribution(rows.map(row => row.counts?.['mobile.hudReadyMs'])),
      firstMobileVerdictMs: distribution(rows.map(row => row.counts?.['mobile.firstVerdictMs'])),
      cleanBuilds: frequency('build.clean', 'calls.build'),
      buildTimeouts: frequency('timeout.build', 'calls.build'),
      playTimeouts: frequency('timeout.playtest', 'calls.playtest'),
      ...first.source === 'live' ? {
        mobileLayoutOnlyRequested: frequency('mobile.layoutOnlyRequested', 'calls.mobile_check'),
        mobileLayoutOnly: frequency('mobile.layoutOnly', 'mobile.layoutOnlyRequested'),
        previewRequested: rate(value('view.previewRequested'), value('view.previewRequested') + value('view.previewOff')),
        previewBlockedTurns: rate(turnsWith['view.previewBlocked'] ?? 0, value('view.previewOff')),
        previewDeliveredTurns: rate(count(row => !!row.counts?.['view.previewRequested'] && !!row.counts?.['view.mobilePicture']), value('view.previewRequested')),
        mobileInterruptions: frequency('view.mobileInterrupted', 'view.mobile'),
        mobileSkipped: frequency('view.mobileSkipped', 'view.mobile'),
        mobileOverlapRequested: frequency('view.mobileOverlapRequested', 'view.mobileOverlapEligible'),
        backgroundBuildSkipped: frequency('backgroundSkipped.build', 'calls.build'),
        backgroundPlaySkipped: frequency('backgroundSkipped.playtest', 'calls.playtest'),
        targetWaits: frequency('view.targetWait', 'view.entity'),
        preliminaryPictures: frequency('view.preliminaryPicture', 'view.preliminary'),
        buildAfterEarlyViewMs: distribution(rows.map(row => row.counts?.['build.afterEarlyView'] ? row.waits?.['build:art'] ?? 0 : undefined)),
        targetWaitMs: distribution(rows.map(row => row.counts?.['view.targetWait'] ? row.waits?.['target:art'] ?? 0 : undefined)),
        modelsSucceeded: frequency('models.succeeded', 'models.queued'),
        filesCreated: frequency('files.created', 'files.started'),
        kitchenDelivery: frequency('kitchen.verified', 'kitchen.required'),
        kitchenFirstServedMs: distribution(rows.map(row => row.counts?.['kitchen.firstServedMs'])),
        kitchenRevised: frequency('kitchen.revised', 'kitchen.required'),
        recoveryTurns: countTurns('validation.recovery'), outstandingTurns: countTurns('validation.outstanding'),
        recoveryCleared: rate(count(row => !!row.counts?.['validation.recovery'] && row.counts['validation.outstanding'] === 0),
          value('validation.recovery')),
        completedAndChecked: rate(count(row => row.outcome === 'completed' && !!row.counts?.['validation.required'] &&
          row.counts['validation.outstanding'] === 0), value('validation.required'))
      } : {}
    } : undefined,
    totals, turnsWith
  }
}

export function measurementReport(rows: MeasurementRow[]) {
  const groups = new Map<string, MeasurementRow[]>()
  for (const row of rows) {
    const key = JSON.stringify([row.schema, row.source, row.cohort, row.exposure?.fingerprint, row.model, row.responseModel])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push(row)
  }
  return { turns: rows.length, groups: [...groups.values()].map(summarize) }
}

export function measurementTable(report: ReturnType<typeof measurementReport>) {
  const percent = (r?: ReturnType<typeof rate>) => r?.percent == null ? '—' : r.n + '/' + r.of
  const seconds = (n: number | null) => n === null ? '—' : Math.round(n / 1000)
  const rows = report.groups.map(g => [
    g.cohort?.label ?? g.source, g.cohort?.version ?? '—', g.exposure?.fingerprint ?? '—',
    g.model ?? '—', g.responseModel ?? '—', g.turns, g.outcomes.completed,
    seconds(g.ms.p50), seconds(g.ms.p95), g.cost.p50?.toFixed(3) ?? '—', g.incompleteUsage,
    percent(g.ratios?.toolErrors), percent(g.ratios?.standInViews), percent(g.ratios?.mobileUnavailable),
    percent(g.ratios?.cleanBuilds), percent(g.ratios?.completedAndChecked)
  ])
  const header = ['Experiment', 'Version', 'Context', 'Model', 'Reported', 'Turns', 'Completed', 'p50 s', 'p95 s',
    'p50 cost', 'Usage gaps', 'Tool errors', 'Stand-ins', 'Phone unavailable', 'Clean builds', 'Completed and checked']
  return [header, header.map(() => '---'), ...rows].map(row => '| ' + row.join(' | ') + ' |').join('\n')
}
