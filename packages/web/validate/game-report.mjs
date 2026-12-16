import fs from 'node:fs/promises'
import path from 'node:path'

import { unconfirmedClick } from '../../contract/src/editor-tools.ts'
import { cleanBuild } from '../../service/src/ai/game-review.ts'

const folders = process.argv.slice(2)
if (folders.length === 0) throw new Error('Usage: node packages/web/validate/game-report.mjs RUN_DIR [RUN_DIR ...]')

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
  const samples = (await optional(folder, 'memory.tsv') ?? '').trim().split('\n')
    .map(row => Number(row.split(/\s+/)[1])).filter(Number.isFinite)
  const play = capture?.play
  const elapsed = capture?.sendToPlayMs
  const launched = !turn.failure && !capture?.failed && capture?.assistantMs === turn.totalMs && play?.playing === true &&
    play.errors?.length === 0 && play.serverErrors?.length === 0 && Number.isFinite(elapsed) && elapsed >= turn.totalMs
  const trace = await optional(folder, 'metrics.log') ?? ''
  const deliveries = [...trace.matchAll(/assistant gameplay role=(\w+) revision=(\d+)(?: skill=(\S+) ms=([\d.]+))? sections=([\w,]*) chars=(\d+)/g)]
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
    postTurnPlay: capture ? {
      launched, seconds: Number.isFinite(elapsed) ? elapsed / 1000 : null,
      underSixMinutes: launched && elapsed < 360000, withinEightMinutes: launched && elapsed <= 480000
    } : null,
    memory: samples.length ? { samples: samples.length, peakBrowserRssMB: Math.max(...samples) } : null,
    usage: { calls: turn.usage?.calls, tokens: turn.usage?.tokens, cost: turn.usage?.cost },
    plans: plans.map(([, revision, moments, elapsed]) => ({ revision: Number(revision), moments: Number(moments), elapsedMs: Number(elapsed) })),
    coordinatorReads: coordinatorReads.map(([, path, revision, chars]) => ({ path, revision: Number(revision), chars: Number(chars) })),
    scriptWriters: writers.map(([, index, wait, write, chars, tokens, side]) => ({
      index: Number(index), side: side ?? 'whole', waitMs: Number(wait), writerMs: Number(write),
      characters: Number(chars), outputTokens: Number(tokens)
    })),
    deliveries: deliveries.map(([, role, revision, skill, ms, sections, chars]) => ({
      role, revision: Number(revision), skill, sections, chars: Number(chars), ms: ms === undefined ? null : Number(ms)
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
      passedMobileLayoutChecks: calls.filter((call) => call.name === 'mobile_check' && call.result?.passed === true).length,
      mobileRuntimeImages: calls.filter((call) => call.name === 'view' && call.result?.framed === 'mobile preview' && call.result.image).length
    },
    completedInputKeys: keys.sort(),
    assertedPaths: [...new Set(completed.filter(asserted).map(({ args }) => args.path.replace(/0x[0-9a-f]{40}/gi, '<player>')))]
  }
}

const runs = await Promise.all(folders.map(async (folder) => summarize(JSON.parse(await fs.readFile(path.join(folder, 'turn.json'), 'utf8')), folder)))
console.log(JSON.stringify({
  scope: 'Browser-tool trials, not chat UI or physical-device tests. Compare repeated runs with the same prompt, model, effort and runtime.',
  interpretation: 'Worker times overlap. A clean post-turn launch cannot establish playability. Missing post-turn evidence is unverified. Completed input means the tool returned, not that movement occurred. Assertions and captures need semantic and visual review; an image can show an error. These counts do not certify a working loop, polish or fun.',
  runs
}, null, 2))
