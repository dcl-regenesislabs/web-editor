import fs from 'node:fs/promises'
import path from 'node:path'

import { cleanBuild, unconfirmedClick } from '../../contract/src/editor-tools.ts'

const folders = process.argv.slice(2)
const paired = folders[0] === '--compare'
if (paired) folders.shift()
if (folders.length === 0) throw new Error('Usage: node packages/web/validate/game-report.mjs [--compare] RUN_DIR [RUN_DIR ...]')
const targetMs = 8 * 60 * 1000

function actions(tool) {
  if (tool.name !== 'playtest' || tool.error || !tool.result) return []
  if (tool.args.action !== 'steps') return [{ args: tool.args, result: tool.result }]
  return (tool.result.steps ?? []).map((step, index) => ({
    args: tool.args.steps?.[(step.step ?? index + 1) - 1] ?? {}, result: step
  }))
}

async function optional(folder, file) {
  try {
    return await fs.readFile(path.join(folder, file), 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return null
  }
}

async function summarize(turn, folder) {
  const capture = JSON.parse(await optional(folder, 'summary.json') ?? 'null')
  const trial = JSON.parse(await optional(folder, 'trial.json') ?? 'null')
  const samples = (await optional(folder, 'memory.tsv') ?? '').trim().split('\n')
    .map(row => Number(row.split(/\s+/)[1])).filter(Number.isFinite)
  const play = capture?.play
  const elapsed = capture?.sendToPlayMs
  const launched = !turn.failure && !capture?.failed && Number.isFinite(turn.totalMs) && turn.totalMs >= 0 &&
    capture?.assistantMs === turn.totalMs && play?.playing === true &&
    play.errors?.length === 0 && play.serverErrors?.length === 0 && Number.isFinite(elapsed) && elapsed >= turn.totalMs
  const trace = await optional(folder, 'metrics.log') ?? ''
  const deliveries = [...trace.matchAll(/assistant gameplay role=(\w+) revision=(\d+)(?: skill=(\S+) ms=([\d.]+))? sections=([\w,]*) chars=(\d+)(?: compact=([\w,]+))?/g)]
  const plans = [...trace.matchAll(/assistant design revision=(\d+) moments=(\d+) elapsed_ms=(\d+)/g)]
  const writers = [...trace.matchAll(/assistant module index=(\d+) wait_ms=(\d+) writer_ms=(\d+) chars=(\d+) output=(\d+)(?: side=(Server|Client|whole))?/g)]
  const coordinatorReads = [...trace.matchAll(/assistant skill read path=(\S+) role=coordinator revision=(\d+) chars=(\d+)/g)]
  const elapsedTotal = pattern => {
    const values = [...trace.matchAll(pattern)]
    return values.length ? values.reduce((total, match) => total + Number(match[1]), 0) : null
  }
  const models = [...trace.matchAll(/assistant generation .*?writer=(\d+) export=(\d+) previews=(\d+) ms=(\d+) review=(\d+).*?attempts=(\d+).*?geometry=(\d+) surfaces=(\d+) glb=(\d+)/g)]
  const sum = index => models.reduce((total, row) => total + Number(row[index]), 0)
  if (turn.kind !== 'game' || !Array.isArray(turn.tools)) throw new Error(`${folder} is not a recorded game trial`)
  const calls = turn.tools
  const clean = calls.filter(call => call.name === 'build' && !call.error && cleanBuild(JSON.stringify(call.result)))
  const plannedRoutes = [...trace.matchAll(/assistant campaign routes=(\d+)/g)].map(row => Number(row[1]))
  const builds = calls.filter(call => call.name === 'build')
  const predicates = list => Array.isArray(list) && list.every(name => typeof name === 'string' && /^winsBy[A-Z][a-zA-Z]{1,24}$/.test(name))
  const goalsByBuild = builds.map(call => {
    const goals = clean.includes(call) && call.result.avatarMotion?.goals
    if (!predicates(goals?.checked) || !predicates(goals.similar)) return null
    return { checked: goals.checked, similar: goals.similar }
  })
  const campaignChecks = builds.map(call => {
    if (!clean.includes(call)) return null
    const facts = call.result.avatarMotion?.routes
    if (!facts) return null
    const { advances, selects, updates, readsRoute } = facts
    return [advances, selects, updates, readsRoute].every(value => typeof value === 'boolean')
      ? { advances, selects, updates, readsRoute, ...(facts.missingFinale === true && { missingFinale: true }) } : null
  })
  const pending = call => Array.isArray(call.args?.modelBuilds?.building) ? call.args.modelBuilds.building.length : null
  const finished = call => call && Number.isFinite(call.startedMs) && Number.isFinite(call.durationMs)
    ? (call.startedMs + call.durationMs) / 1000 : null
  const phoneViews = calls.filter(call => call.name === 'view' &&
    (call.args?.target === 'mobile' || call.result?.framed === 'mobile preview'))
  const toolsMs = names => calls.reduce((sum, call) => sum + (names.includes(call.name) ? call.durationMs ?? 0 : 0), 0)
  const first = (predicate, returned = false) => {
    const call = calls.find(predicate)
    return call ? (call.startedMs + (returned ? call.durationMs ?? 0 : 0)) / 1000 : null
  }
  const misses = calls.filter(call => call.name === 'playtest' && call.args.action === 'steps' && call.result && unconfirmedClick(call.result))
  const completed = calls.flatMap(actions).filter(({ result }) => result.ok !== false)
  const keys = [...new Set(completed.flatMap(({ args }) => args.action === 'input' ? args.keys ?? [] : []))]
  const asserted = ({ args, result }) => args.action === 'waitFor' && typeof args.path === 'string' && result.ok === true
  const observations = completed.filter(asserted).map(({ args, result }) => {
    if (typeof result.changedFromBaseline === 'boolean') return result.changedFromBaseline
    return args.changes === true ? true : null
  })
  return {
    run: path.basename(path.resolve(folder)), prompt: turn.prompt, model: turn.model, effort: turn.effort,
    assistantFailure: turn.failure ?? null,
    arm: turn.variant,
    trial: trial ? { pair: trial.pair, revision: trial.revision, runtime: trial.runtime, timeoutMs: turn.timeoutMs ?? null,
      source: turn.source, reference: turn.reference, toolOrdering: turn.toolOrdering } : undefined,
    postTurnPlay: capture ? {
      launched, seconds: Number.isFinite(elapsed) ? elapsed / 1000 : null,
      underSevenMinutes: launched && elapsed < 7 * 60 * 1000,
      withinEightMinutes: launched && elapsed <= targetMs
    } : null,
    memory: samples.length ? { samples: samples.length, peakBrowserRssMB: Math.max(...samples) } : null,
    usage: { calls: turn.usage?.calls, tokens: turn.usage?.tokens, cost: turn.usage?.cost },
    campaign: { plannedRoutes, checksByBuild: campaignChecks, goalsByBuild },
    plans: plans.map(([, revision, moments, elapsed]) => ({ revision: Number(revision), moments: Number(moments), elapsedMs: Number(elapsed) })),
    coordinatorReads: coordinatorReads.map(([, path, revision, chars]) => ({ path, revision: Number(revision), chars: Number(chars) })),
    scriptWriters: writers.map(([, index, wait, write, chars, tokens, side]) => ({
      index: Number(index), side: side ?? 'whole', waitMs: Number(wait), writerMs: Number(write),
      characters: Number(chars), outputTokens: Number(tokens)
    })),
    deliveries: deliveries.map(([, role, revision, skill, ms, sections, chars, compact]) => ({
      role, revision: Number(revision), skill, sections, compact, chars: Number(chars), ms: ms === undefined ? null : Number(ms)
    })),
    activityMs: {
      coordinator: elapsedTotal(/assistant coordinator ms=(\d+)/g),
      scriptBatches: elapsedTotal(/assistant modules .*? ms=(\d+)/g),
      build: toolsMs(['build']), playtest: toolsMs(['playtest']), views: toolsMs(['view']),
      phoneViews: phoneViews.reduce((ms, call) => ms + (call.durationMs ?? 0), 0),
      unconfirmedClickWaits: misses.reduce((total, call) => total + (call.result.steps.at(-1).ms ?? 0), 0),
      phone: toolsMs(['mobile_check']), sceneRequests: toolsMs(['scene_request'])
    },
    runtimeReferences: {
      sourceChars: elapsedTotal(/assistant runtime source_chars=(\d+) sent_chars=\d+/g),
      excerptChars: elapsedTotal(/assistant runtime source_chars=\d+ sent_chars=(\d+)/g)
    },
    modelWorkerTotals: models.length ? {
      jobs: models.length, attempts: sum(6), writerMs: sum(1), exportMs: sum(2), previewsMs: sum(3),
      reviewMs: sum(5), geometryMs: sum(7), surfacesMs: sum(8), glbMs: sum(9)
    } : null,
    seconds: {
      total: turn.totalMs / 1000, firstModel: turn.firstModelMs === undefined ? null : turn.firstModelMs / 1000,
      firstCleanBuild: finished(clean[0]),
      firstCleanBuildWithoutPendingModels: finished(clean.find(call => pending(call) === 0)),
      lastCleanBuild: finished(clean.at(-1)),
      launchOverhead: launched ? (elapsed - turn.totalMs) / 1000 : null,
      firstPlaytest: first((call) => call.name === 'playtest' && call.args.action !== 'stop'),
      firstCompletedInput: first((call) => actions(call).some(({ args, result }) =>
        (args.action === 'input' || args.action === 'click') && result.ok !== false), true),
      firstReturnedStateAssertion: first((call) => actions(call).some(asserted), true)
    },
    counts: {
      builds: calls.filter((call) => call.name === 'build').length,
      cleanBuildsWithPendingModels: clean.filter(call => pending(call) > 0).length,
      mobileLayoutChecks: calls.filter((call) => call.name === 'mobile_check').length,
      prefabImports: calls.filter((call) => call.name === 'asset_request' && call.args.action === 'import_prefab').length,
      scriptWrites: calls.filter((call) => ['write_file', 'edit_file'].includes(call.name) && call.args.path?.startsWith('src/scripts/')).length,
      failedScriptJobs: [...trace.matchAll(/assistant module index=\d+ failed=true/g)].length,
      browserCalls: calls.length, modelPlacements: turn.placements?.length ?? 0,
      toolErrors: calls.filter((call) => call.error).length,
      unconfirmedClicks: misses.length,
      playObservationsWithPointerWarnings: calls.filter(call => call.name === 'playtest' &&
        Array.isArray(call.result?.pointerWarnings) && call.result.pointerWarnings.length > 0).length,
      projectedClicks: completed.filter(({ args, result }) => args.action === 'click' && result.aimedAt?.entity === args.entity && typeof args.entity === 'string').length,
      unconfirmedClickImages: misses.filter(call => call.result.view?.image).length,
      failedStepRuns: calls.filter((call) => call.name === 'playtest' && call.args.action === 'steps' && call.result?.ok === false).length,
      passedStateAssertions: observations.length,
      changedStateAssertions: observations.filter(value => value === true).length,
      unchangedStateAssertions: observations.filter(value => value === false).length,
      unknownStateAssertions: observations.filter(value => value === null).length,
      observedReturns: completed.filter(pair => asserted(pair) && Number.isInteger(pair.result.returnedToBeforeStep)).length,
      returnsRechecked: completed.filter(({ args, result }) => args.action === 'wait' && typeof result.stillAtBaseline === 'boolean').length,
      returnsLost: completed.filter(({ args, result }) => args.action === 'wait' && result.stillAtBaseline === false).length,
      otherPathsReturned: completed.filter(pair => asserted(pair) && Number.isInteger(pair.result.otherReturn?.returnedToBeforeStep)).length,
      otherPathsHeld: completed.filter(({ args, result }) => args.action === 'wait' && result.otherReturn?.stillAtBaseline === true).length,
      otherPathsLost: completed.filter(({ args, result }) => args.action === 'wait' && result.otherReturn?.stillAtBaseline === false).length,
      passedMobileLayoutChecks: calls.filter((call) => call.name === 'mobile_check' && call.result?.passed === true).length,
      mobileRuntimeImages: calls.filter((call) => call.name === 'view' && call.result?.framed === 'mobile preview' && call.result.image).length
    },
    completedInputKeys: keys.sort(),
    assertedPaths: [...new Set(completed.filter(asserted).map(({ args }) => args.path.replace(/0x[0-9a-f]{40}/gi, '<player>')))]
  }
}

function armStats(arm, runs) {
  const times = runs.filter(row => row.postTurnPlay?.launched).map(row => row.postTurnPlay.seconds).sort((a, b) => a - b)
  const middle = Math.floor(times.length / 2)
  const total = field => runs.every(row => Number.isFinite(field(row))) ? runs.reduce((n, row) => n + field(row), 0) : null
  return {
    arm, revision: runs[0].trial.revision, attempts: runs.length, launched: times.length,
    withinEightMinutes: runs.filter(row => row.postTurnPlay?.withinEightMinutes).length,
    underSevenMinutes: runs.filter(row => row.postTurnPlay?.underSevenMinutes).length,
    medianLaunchSeconds: times.length ? (times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2 : null,
    slowestLaunchSeconds: times.at(-1) ?? null,
    calls: total(row => row.usage.calls), inputTokens: total(row => row.usage.tokens?.input),
    peakBrowserRssMB: runs.every(row => row.memory) ? Math.max(...runs.map(row => row.memory.peakBrowserRssMB)) : null
  }
}

function compare(runs) {
  if (!runs.some(row => row.trial)) return undefined
  const present = value => typeof value === 'string' && value.trim().length > 0
  if (runs.some(row => ![row.arm, row.model, row.effort, row.prompt, row.trial?.pair, row.trial?.revision, row.trial?.runtime].every(present)))
    return { issue: 'Every run needs a prompt, model, effort, variant and trial.json with pair, revision and runtime.' }
  const arms = [...new Set(runs.map(row => row.arm))].sort()
  if (arms.length !== 2) return { issue: 'Expected two variants.' }
  for (const arm of arms) {
    const revisions = runs.filter(row => row.arm === arm).map(row => row.trial.revision)
    if (new Set(revisions).size !== 1) return { issue: 'Multiple revisions for ' + arm }
  }
  const settings = runs.map(({ model, effort, trial }) =>
    JSON.stringify([model, effort, trial.runtime, trial.timeoutMs, trial.source, trial.toolOrdering]))
  if (new Set(settings).size !== 1) return { issue: 'Model, effort, runtime or trial settings differ.' }
  const pairs = []
  for (const pair of new Set(runs.map(row => row.trial.pair))) {
    const rows = runs.filter(row => row.trial.pair === pair)
    if (rows.length !== 2 || rows[0].arm === rows[1].arm) return { issue: 'Missing or duplicate variant for ' + pair }
    if (rows[0].prompt !== rows[1].prompt || rows.some(row => row.trial.reference))
      return { issue: 'Expected identical text-only prompts for ' + pair }
    const launches = arms.map(arm => rows.find(row => row.arm === arm).postTurnPlay)
    pairs.push({ pair, prompt: rows[0].prompt, seconds: launches.map(play => play?.launched ? play.seconds : null) })
  }
  return { arms: arms.map(arm => armStats(arm, runs.filter(row => row.arm === arm))), pairs }
}

const runs = await Promise.all(folders.map(async (folder) => summarize(JSON.parse(await fs.readFile(path.join(folder, 'turn.json'), 'utf8')), folder)))
console.log(JSON.stringify({
  scope: 'Browser tool trials. Check the first action, visible feedback, next decision and recovery in each project.',
  interpretation: 'Time runs from sending the prompt through a clean post-turn Play launch. Worker times overlap. Missing evidence is unverified. A returned input can miss. Review state changes and captures in context. Verify enjoyment with players and test signed-in chat and physical devices separately.',
  delivery: {
    attempts: runs.length, launched: runs.filter(row => row.postTurnPlay?.launched).length,
    withinEightMinutes: runs.filter(row => row.postTurnPlay?.withinEightMinutes).length,
    underSevenMinutes: runs.filter(row => row.postTurnPlay?.underSevenMinutes).length
  },
  comparison: paired ? compare(runs) : undefined, runs
}, null, 2))
